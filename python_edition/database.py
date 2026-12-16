import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional


def get_db_path() -> str:
    raw = os.getenv("SQLITE_DB_PATH", "./data/app.sqlite")
    resolved = Path(raw).resolve()
    resolved.parent.mkdir(parents=True, exist_ok=True)
    return str(resolved)


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(get_db_path(), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db() -> None:
    conn = get_conn()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                telegram_id TEXT UNIQUE NOT NULL,
                username TEXT NOT NULL DEFAULT '',
                first_name TEXT NOT NULL DEFAULT '',
                last_name TEXT NOT NULL DEFAULT '',
                is_admin INTEGER NOT NULL DEFAULT 0,
                total_unlocks INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                last_active_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS videos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                slug TEXT UNIQUE NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                thumbnail_url TEXT NOT NULL DEFAULT '',
                thumbnail_file_id TEXT NOT NULL DEFAULT '',
                duration_seconds INTEGER NOT NULL DEFAULT 0,
                is_enabled INTEGER NOT NULL DEFAULT 1,
                view_count INTEGER NOT NULL DEFAULT 0,
                unlock_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS video_titles (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                video_id INTEGER NOT NULL UNIQUE REFERENCES videos(id) ON DELETE CASCADE,
                title TEXT NOT NULL,
                subtitle TEXT NOT NULL DEFAULT '',
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS telegram_file_ids (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                video_id INTEGER NOT NULL UNIQUE REFERENCES videos(id) ON DELETE CASCADE,
                file_id TEXT NOT NULL,
                file_unique_id TEXT NOT NULL DEFAULT '',
                file_size INTEGER NOT NULL DEFAULT 0,
                mime_type TEXT NOT NULL DEFAULT 'video/mp4',
                uploaded_by_telegram_id TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS unlock_sessions (
                id TEXT PRIMARY KEY,
                video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
                telegram_user_id TEXT NOT NULL,
                required_steps INTEGER NOT NULL,
                countdown_seconds INTEGER NOT NULL,
                current_step INTEGER NOT NULL DEFAULT 1,
                step_started_at INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'in_progress',
                delivered_at TEXT,
                telegram_message_id INTEGER,
                ip_address TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS completed_steps (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL REFERENCES unlock_sessions(id) ON DELETE CASCADE,
                step_number INTEGER NOT NULL,
                ad_network TEXT NOT NULL DEFAULT '',
                started_at INTEGER NOT NULL,
                completed_at INTEGER NOT NULL,
                UNIQUE(session_id, step_number)
            );

            CREATE TABLE IF NOT EXISTS advertisement_settings (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                ad1_name TEXT NOT NULL DEFAULT 'Adsterra',
                ad1_id TEXT NOT NULL DEFAULT '32894147',
                ad1_url TEXT NOT NULL DEFAULT 'https://auctionr.org/4/5b78896c9d41c37fd95e53917ac2718d',
                ad1_script_url TEXT NOT NULL DEFAULT '',
                ad1_enabled INTEGER NOT NULL DEFAULT 1,
                ad2_name TEXT NOT NULL DEFAULT 'Theadbid',
                ad2_id TEXT NOT NULL DEFAULT '',
                ad2_url TEXT NOT NULL DEFAULT 'https://nexoratranslation.com/go/hub',
                ad2_script_url TEXT NOT NULL DEFAULT '',
                ad2_enabled INTEGER NOT NULL DEFAULT 1,
                countdown_seconds INTEGER NOT NULL DEFAULT 10,
                unlock_steps INTEGER NOT NULL DEFAULT 3,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS admin_accounts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                display_name TEXT NOT NULL DEFAULT 'প্রধান অ্যাডমিন',
                created_at TEXT NOT NULL,
                last_login_at TEXT
            );
            """
        )

        now = datetime.now(timezone.utc).isoformat()
        existing_ad = conn.execute("SELECT id FROM advertisement_settings WHERE id = 1").fetchone()
        if not existing_ad:
            conn.execute(
                """
                INSERT INTO advertisement_settings (
                    id, ad1_name, ad1_id, ad1_url, ad1_script_url, ad1_enabled,
                    ad2_name, ad2_id, ad2_url, ad2_script_url, ad2_enabled,
                    countdown_seconds, unlock_steps, updated_at
                ) VALUES (1, 'Adsterra', '32894147', 'https://auctionr.org/4/5b78896c9d41c37fd95e53917ac2718d', '', 1,
                        'Theadbid', '', 'https://nexoratranslation.com/go/hub', '', 1, 10, 3, ?)
                """,
                (now,),
            )
        conn.commit()
    finally:
        conn.close()


def create_video(
    title: str,
    file_id: str,
    description: str = "",
    subtitle: str = "",
    thumbnail_url: str = "",
    thumbnail_file_id: str = "",
    duration_seconds: int = 0,
    file_unique_id: str = "",
    file_size: int = 0,
    mime_type: str = "video/mp4",
    uploaded_by: str = "",
) -> Dict[str, Any]:
    conn = get_conn()
    try:
        now = datetime.now(timezone.utc).isoformat()
        slug = f"vid-{secrets.token_hex(4)}"
        cur = conn.execute(
            """
            INSERT INTO videos (slug, description, thumbnail_url, thumbnail_file_id, duration_seconds, is_enabled, view_count, unlock_count, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, 1, 0, 0, ?, ?)
            """,
            (slug, description.strip(), thumbnail_url.strip(), thumbnail_file_id.strip(), max(0, duration_seconds), now, now),
        )
        video_id = cur.lastrowid
        conn.execute(
            "INSERT INTO video_titles (video_id, title, subtitle, updated_at) VALUES (?, ?, ?, ?)",
            (video_id, title.strip(), subtitle.strip(), now),
        )
        conn.execute(
            """
            INSERT INTO telegram_file_ids (video_id, file_id, file_unique_id, file_size, mime_type, uploaded_by_telegram_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (video_id, file_id.strip(), file_unique_id.strip(), max(0, file_size), mime_type, uploaded_by, now),
        )
        conn.commit()
        return get_video(video_id)  # type: ignore[return-value]
    finally:
        conn.close()


def list_videos(only_enabled: bool = False) -> List[Dict[str, Any]]:
    conn = get_conn()
    try:
        where = "WHERE v.is_enabled = 1" if only_enabled else ""
        rows = conn.execute(
            f"""
            SELECT v.*, vt.title, vt.subtitle, tf.file_id, tf.file_unique_id, tf.file_size, tf.mime_type, tf.uploaded_by_telegram_id
            FROM videos v
            JOIN video_titles vt ON vt.video_id = v.id
            JOIN telegram_file_ids tf ON tf.video_id = v.id
            {where}
            ORDER BY v.id DESC
            """
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_video(video_id: int) -> Optional[Dict[str, Any]]:
    conn = get_conn()
    try:
        row = conn.execute(
            """
            SELECT v.*, vt.title, vt.subtitle, tf.file_id, tf.file_unique_id, tf.file_size, tf.mime_type, tf.uploaded_by_telegram_id
            FROM videos v
            JOIN video_titles vt ON vt.video_id = v.id
            JOIN telegram_file_ids tf ON tf.video_id = v.id
            WHERE v.id = ?
            """,
            (video_id,),
        ).fetchone()
        return dict(row) if row else None
    finally:
        conn.close()


def delete_video(video_id: int) -> bool:
    conn = get_conn()
    try:
        cur = conn.execute("DELETE FROM videos WHERE id = ?", (video_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def upsert_user(telegram_id: str, username: str = "", first_name: str = "", last_name: str = "", is_admin: bool = False) -> None:
    conn = get_conn()
    try:
        now = datetime.now(timezone.utc).isoformat()
        existing = conn.execute("SELECT id FROM users WHERE telegram_id = ?", (telegram_id,)).fetchone()
        if existing:
            conn.execute(
                """
                UPDATE users
                SET username = ?, first_name = ?, last_name = ?,
                    is_admin = CASE WHEN ? = 1 THEN 1 ELSE is_admin END,
                    last_active_at = ?
                WHERE telegram_id = ?
                """,
                (username, first_name, last_name, 1 if is_admin else 0, now, telegram_id),
            )
        else:
            conn.execute(
                """
                INSERT INTO users (telegram_id, username, first_name, last_name, is_admin, total_unlocks, created_at, last_active_at)
                VALUES (?, ?, ?, ?, ?, 0, ?, ?)
                """,
                (telegram_id, username, first_name, last_name, 1 if is_admin else 0, now, now),
            )
        conn.commit()
    finally:
        conn.close()


def get_ad_settings() -> Dict[str, Any]:
    conn = get_conn()
    try:
        row = conn.execute("SELECT * FROM advertisement_settings WHERE id = 1").fetchone()
        return dict(row)
    finally:
        conn.close()


def get_stats() -> Dict[str, Any]:
    conn = get_conn()
    try:
        total_users = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        total_videos = conn.execute("SELECT COUNT(*) FROM videos").fetchone()[0]
        active_videos = conn.execute("SELECT COUNT(*) FROM videos WHERE is_enabled = 1").fetchone()[0]
        total_unlocks = conn.execute("SELECT COALESCE(SUM(unlock_count), 0) FROM videos").fetchone()[0]
        delivered_sessions = conn.execute("SELECT COUNT(*) FROM unlock_sessions WHERE status = 'delivered'").fetchone()[0]
        return {
            "totalUsers": total_users,
            "totalVideos": total_videos,
            "activeVideos": active_videos,
            "totalUnlocks": total_unlocks,
            "deliveredSessions": delivered_sessions,
        }
    finally:
        conn.close()
