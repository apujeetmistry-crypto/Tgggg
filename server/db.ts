import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface VideoRecord {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  thumbnail_url: string;
  thumbnail_file_id: string;
  duration_seconds: number;
  is_enabled: number;
  view_count: number;
  unlock_count: number;
  file_id: string;
  file_unique_id: string;
  file_size: number;
  mime_type: string;
  uploaded_by_telegram_id: string;
  source_chat_id: string;
  source_message_id: number;
  created_at: string;
  updated_at: string;
}

export interface UserRecord {
  id: number;
  telegram_id: string;
  username: string;
  first_name: string;
  last_name: string;
  is_admin: number;
  total_unlocks: number;
  created_at: string;
  last_active_at: string;
}

export interface AdSettingsRecord {
  id: number;
  ad1_name: string;
  ad1_id: string;
  ad1_url: string;
  ad1_script_url: string;
  ad1_enabled: number;
  ad2_name: string;
  ad2_id: string;
  ad2_url: string;
  ad2_script_url: string;
  ad2_enabled: number;
  countdown_seconds: number;
  unlock_steps: number;
  private_group_id: string;
  extra_ad_urls: string;
  updated_at: string;
}

export interface UnlockSessionRecord {
  id: string;
  video_id: number;
  telegram_user_id: string;
  required_steps: number;
  countdown_seconds: number;
  current_step: number;
  step_started_at: number;
  status: string;
  delivered_at: string | null;
  telegram_message_id: number | null;
  ip_address: string;
  created_at: string;
  expires_at: string;
}

export interface CompletedStepRecord {
  id: number;
  session_id: string;
  step_number: number;
  ad_network: string;
  started_at: number;
  completed_at: number;
}

export interface AdminAccountRecord {
  id: number;
  username: string;
  password_hash: string;
  display_name: string;
  created_at: string;
  last_login_at: string | null;
}

const rawDbPath = process.env.SQLITE_DB_PATH || './data/app.sqlite';
const resolvedDbPath = path.resolve(process.cwd(), rawDbPath);
fs.mkdirSync(path.dirname(resolvedDbPath), { recursive: true });

export const db = new Database(resolvedDbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initializeDatabase(): void {
  db.exec(`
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
      source_chat_id TEXT NOT NULL DEFAULT '',
      source_message_id INTEGER NOT NULL DEFAULT 0,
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
      countdown_seconds INTEGER NOT NULL DEFAULT 20,
      unlock_steps INTEGER NOT NULL DEFAULT 5,
      private_group_id TEXT NOT NULL DEFAULT '',
      extra_ad_urls TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL DEFAULT 'প্রধান অ্যাডমিন',
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS otp_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telegram_user_id TEXT NOT NULL,
      video_id INTEGER NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pending_uploads (
      telegram_user_id TEXT PRIMARY KEY,
      mode TEXT NOT NULL DEFAULT 'awaiting_video',
      file_id TEXT NOT NULL DEFAULT '',
      file_unique_id TEXT NOT NULL DEFAULT '',
      file_size INTEGER NOT NULL DEFAULT 0,
      mime_type TEXT NOT NULL DEFAULT 'video/mp4',
      duration_seconds INTEGER NOT NULL DEFAULT 0,
      thumbnail_file_id TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_unlock_sessions_video ON unlock_sessions(video_id);
    CREATE INDEX IF NOT EXISTS idx_unlock_sessions_tg ON unlock_sessions(telegram_user_id);
    CREATE INDEX IF NOT EXISTS idx_completed_steps_session ON completed_steps(session_id);
  `);

  // Safe migrations for existing SQLite files
  const videoCols = db.prepare('PRAGMA table_info(videos)').all() as Array<{ name: string }>;
  if (!videoCols.some((c) => c.name === 'thumbnail_file_id')) {
    db.exec("ALTER TABLE videos ADD COLUMN thumbnail_file_id TEXT NOT NULL DEFAULT ''");
  }
  const tfCols = db.prepare('PRAGMA table_info(telegram_file_ids)').all() as Array<{ name: string }>;
  if (!tfCols.some((c) => c.name === 'source_chat_id')) {
    db.exec("ALTER TABLE telegram_file_ids ADD COLUMN source_chat_id TEXT NOT NULL DEFAULT ''");
  }
  if (!tfCols.some((c) => c.name === 'source_message_id')) {
    db.exec('ALTER TABLE telegram_file_ids ADD COLUMN source_message_id INTEGER NOT NULL DEFAULT 0');
  }
  const adCols = db.prepare('PRAGMA table_info(advertisement_settings)').all() as Array<{ name: string }>;
  if (!adCols.some((c) => c.name === 'private_group_id')) {
    db.exec("ALTER TABLE advertisement_settings ADD COLUMN private_group_id TEXT NOT NULL DEFAULT ''");
  }
  if (!adCols.some((c) => c.name === 'extra_ad_urls')) {
    db.exec("ALTER TABLE advertisement_settings ADD COLUMN extra_ad_urls TEXT NOT NULL DEFAULT ''");
  }

  const now = new Date().toISOString();

  // Seed advertisement settings once
  const existingAd = db.prepare('SELECT id FROM advertisement_settings WHERE id = 1').get();
  if (!existingAd) {
    db.prepare(`
      INSERT INTO advertisement_settings (
        id, ad1_name, ad1_id, ad1_url, ad1_script_url, ad1_enabled,
        ad2_name, ad2_id, ad2_url, ad2_script_url, ad2_enabled,
        countdown_seconds, unlock_steps, updated_at
      ) VALUES (1, ?, ?, ?, ?, 1, ?, ?, ?, ?, 1, 20, 5, ?)
    `).run(
      'Adsterra',
      '32894147',
      'https://auctionr.org/4/5b78896c9d41c37fd95e53917ac2718d',
      '',
      'Theadbid',
      '',
      'https://nexoratranslation.com/go/hub',
      '',
      now
    );
  } else {
    const migrated = db
      .prepare('SELECT id FROM app_migrations WHERE id = ?')
      .get('upgrade_5_steps_20s');
    if (!migrated) {
      db.prepare(`
        UPDATE advertisement_settings
        SET countdown_seconds = 20, unlock_steps = 5, updated_at = ?
        WHERE id = 1 AND countdown_seconds = 10 AND unlock_steps = 3
      `).run(now);
      db.prepare('INSERT OR IGNORE INTO app_migrations (id, applied_at) VALUES (?, ?)').run(
        'upgrade_5_steps_20s',
        now
      );
    }
  }

  // Seed initial sample videos if empty so the catalog and 3-step flow work out of the box
  const videoCountRow = db.prepare('SELECT COUNT(*) as cnt FROM videos').get() as { cnt: number };
  if (videoCountRow.cnt === 0) {
    const samples = [
      {
        title: 'সিনেমা কালার গ্রেডিং ও ৪কে এডিটিং মাস্টারক্লাস',
        subtitle: 'পর্ব ০১ · স্টুডিও প্রোডাকশন',
        description:
          'আধুনিক ডার্ক সিনেমা স্টুডিওতে প্রফেশনাল কালার গ্রেডিং, সাউন্ড ডিজাইন এবং হাই-ডায়নামিক রেঞ্জ এক্সপোর্ট সেটিংস নিয়ে সম্পূর্ণ বাংলা টিউটোরিয়াল।',
        thumbnail_url: '/src/assets/images/thumb_cinema_stream_1797443388639.jpg',
        duration_seconds: 845,
        file_id: 'SAMPLE_FILE_ID_CINEMA_01',
      },
      {
        title: 'ডেভেলপার স্টুডিও সেটআপ ও প্রোডাক্টিভিটি গাইড',
        subtitle: 'পর্ব ০২ · টেকনিক্যাল ওয়ার্কফ্লো',
        description:
          'পরিচ্ছন্ন ওয়ার্কস্পেস, লাইটিং সেটআপ এবং দ্রুত কোডিংয়ের জন্য প্রয়োজনীয় শর্টকাট ও টুলস নিয়ে বিস্তারিত ভিডিও গাইড।',
        thumbnail_url: '/src/assets/images/thumb_tech_tutorial_1797443388905.jpg',
        duration_seconds: 620,
        file_id: 'SAMPLE_FILE_ID_TECH_02',
      },
      {
        title: 'নাইট সিটি অ্যানামরফিক সিনেমাটোগ্রাফি রিল',
        subtitle: 'স্পেশাল এডিশন · শর্ট ডকুমেন্টারি',
        description:
          'রাতের শহরের আলো ও পানির প্রতিফলন নিয়ে অ্যানামরফিক লেন্সে ধারণকৃত বিশেষ শর্ট ডকুমেন্টারি ও শুটিং ব্রেকডাউন।',
        thumbnail_url: '/src/assets/images/thumb_creative_film_1797443388896.jpg',
        duration_seconds: 495,
        file_id: 'SAMPLE_FILE_ID_FILM_03',
      },
    ];

    for (const sample of samples) {
      createVideoRecord({
        title: sample.title,
        subtitle: sample.subtitle,
        description: sample.description,
        thumbnailUrl: sample.thumbnail_url,
        durationSeconds: sample.duration_seconds,
        fileId: sample.file_id,
        fileUniqueId: '',
        fileSize: 0,
        mimeType: 'video/mp4',
        uploadedByTelegramId: 'system',
        isEnabled: true,
      });
    }
  }
}

export function listVideos(onlyEnabled = false): VideoRecord[] {
  const whereClause = onlyEnabled ? 'WHERE v.is_enabled = 1' : '';
  return db
    .prepare(`
      SELECT
        v.id, v.slug, vt.title, vt.subtitle, v.description,
        v.thumbnail_url, v.thumbnail_file_id, v.duration_seconds, v.is_enabled,
        v.view_count, v.unlock_count,
        tf.file_id, tf.file_unique_id, tf.file_size, tf.mime_type,
        tf.uploaded_by_telegram_id, tf.source_chat_id, tf.source_message_id,
        v.created_at, v.updated_at
      FROM videos v
      JOIN video_titles vt ON vt.video_id = v.id
      JOIN telegram_file_ids tf ON tf.video_id = v.id
      ${whereClause}
      ORDER BY v.id DESC
    `)
    .all() as VideoRecord[];
}

export function getVideoById(id: number): VideoRecord | undefined {
  return db
    .prepare(`
      SELECT
        v.id, v.slug, vt.title, vt.subtitle, v.description,
        v.thumbnail_url, v.thumbnail_file_id, v.duration_seconds, v.is_enabled,
        v.view_count, v.unlock_count,
        tf.file_id, tf.file_unique_id, tf.file_size, tf.mime_type,
        tf.uploaded_by_telegram_id, tf.source_chat_id, tf.source_message_id,
        v.created_at, v.updated_at
      FROM videos v
      JOIN video_titles vt ON vt.video_id = v.id
      JOIN telegram_file_ids tf ON tf.video_id = v.id
      WHERE v.id = ?
    `)
    .get(id) as VideoRecord | undefined;
}

export interface CreateVideoInput {
  title: string;
  subtitle?: string;
  description: string;
  thumbnailUrl?: string;
  thumbnailFileId?: string;
  durationSeconds?: number;
  fileId: string;
  fileUniqueId?: string;
  fileSize?: number;
  mimeType?: string;
  uploadedByTelegramId?: string;
  sourceChatId?: string;
  sourceMessageId?: number;
  isEnabled?: boolean;
}

export const createVideoRecord = db.transaction((input: CreateVideoInput): VideoRecord => {
  const now = new Date().toISOString();
  const slug = `vid-${crypto.randomBytes(4).toString('hex')}`;
  const defaultThumb = '/src/assets/images/thumb_cinema_stream_1797443388639.jpg';

  const insertVideo = db
    .prepare(`
      INSERT INTO videos (slug, description, thumbnail_url, thumbnail_file_id, duration_seconds, is_enabled, view_count, unlock_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
    `)
    .run(
      slug,
      input.description.trim(),
      (input.thumbnailUrl || '').trim() || defaultThumb,
      (input.thumbnailFileId || '').trim(),
      Math.max(0, Math.floor(input.durationSeconds || 0)),
      input.isEnabled === false ? 0 : 1,
      now,
      now
    );

  const videoId = Number(insertVideo.lastInsertRowid);

  db.prepare(`
    INSERT INTO video_titles (video_id, title, subtitle, updated_at)
    VALUES (?, ?, ?, ?)
  `).run(videoId, input.title.trim(), (input.subtitle || '').trim(), now);

  db.prepare(`
    INSERT INTO telegram_file_ids (video_id, file_id, file_unique_id, file_size, mime_type, uploaded_by_telegram_id, source_chat_id, source_message_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    videoId,
    input.fileId.trim(),
    (input.fileUniqueId || '').trim(),
    Math.max(0, Math.floor(input.fileSize || 0)),
    (input.mimeType || 'video/mp4').trim(),
    (input.uploadedByTelegramId || '').trim(),
    (input.sourceChatId || '').trim(),
    Math.max(0, Math.floor(input.sourceMessageId || 0)),
    now
  );

  return getVideoById(videoId)!;
});

export interface UpdateVideoInput {
  title?: string;
  subtitle?: string;
  description?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  fileId?: string;
  isEnabled?: boolean;
}

export const updateVideoRecord = db.transaction((id: number, input: UpdateVideoInput): VideoRecord | undefined => {
  const existing = getVideoById(id);
  if (!existing) return undefined;

  const now = new Date().toISOString();

  db.prepare(`
    UPDATE videos
    SET description = ?,
        thumbnail_url = ?,
        duration_seconds = ?,
        is_enabled = ?,
        updated_at = ?
    WHERE id = ?
  `).run(
    input.description !== undefined ? input.description.trim() : existing.description,
    input.thumbnailUrl !== undefined ? input.thumbnailUrl.trim() : existing.thumbnail_url,
    input.durationSeconds !== undefined ? Math.max(0, Math.floor(input.durationSeconds)) : existing.duration_seconds,
    input.isEnabled !== undefined ? (input.isEnabled ? 1 : 0) : existing.is_enabled,
    now,
    id
  );

  if (input.title !== undefined || input.subtitle !== undefined) {
    db.prepare(`
      UPDATE video_titles
      SET title = ?,
          subtitle = ?,
          updated_at = ?
      WHERE video_id = ?
    `).run(
      input.title !== undefined ? input.title.trim() : existing.title,
      input.subtitle !== undefined ? input.subtitle.trim() : existing.subtitle,
      now,
      id
    );
  }

  if (input.fileId !== undefined && input.fileId.trim().length > 0) {
    db.prepare(`
      UPDATE telegram_file_ids
      SET file_id = ?
      WHERE video_id = ?
    `).run(input.fileId.trim(), id);
  }

  return getVideoById(id);
});

export function deleteVideoRecord(id: number): boolean {
  const res = db.prepare('DELETE FROM videos WHERE id = ?').run(id);
  return res.changes > 0;
}

export function upsertTelegramUser(params: {
  telegramId: string;
  username?: string;
  firstName?: string;
  lastName?: string;
  isAdmin?: boolean;
}): UserRecord {
  const now = new Date().toISOString();
  const existing = db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(params.telegramId) as UserRecord | undefined;

  if (existing) {
    db.prepare(`
      UPDATE users
      SET username = ?,
          first_name = ?,
          last_name = ?,
          is_admin = CASE WHEN ? = 1 THEN 1 ELSE is_admin END,
          last_active_at = ?
      WHERE telegram_id = ?
    `).run(
      params.username ?? existing.username,
      params.firstName ?? existing.first_name,
      params.lastName ?? existing.last_name,
      params.isAdmin ? 1 : 0,
      now,
      params.telegramId
    );
    return db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(params.telegramId) as UserRecord;
  }

  db.prepare(`
    INSERT INTO users (telegram_id, username, first_name, last_name, is_admin, total_unlocks, created_at, last_active_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, ?)
  `).run(
    params.telegramId,
    params.username || '',
    params.firstName || '',
    params.lastName || '',
    params.isAdmin ? 1 : 0,
    now,
    now
  );

  return db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(params.telegramId) as UserRecord;
}

export function getAdSettings(): AdSettingsRecord {
  return db.prepare('SELECT * FROM advertisement_settings WHERE id = 1').get() as AdSettingsRecord;
}

export function updateAdSettings(input: Partial<Omit<AdSettingsRecord, 'id' | 'updated_at'>>): AdSettingsRecord {
  const current = getAdSettings();
  const now = new Date().toISOString();
  const countdown = input.countdown_seconds !== undefined
    ? Math.min(120, Math.max(3, Math.floor(input.countdown_seconds)))
    : current.countdown_seconds;
  const steps = input.unlock_steps !== undefined
    ? Math.min(10, Math.max(1, Math.floor(input.unlock_steps)))
    : current.unlock_steps;

  db.prepare(`
    UPDATE advertisement_settings
    SET ad1_name = ?,
        ad1_id = ?,
        ad1_url = ?,
        ad1_script_url = ?,
        ad1_enabled = ?,
        ad2_name = ?,
        ad2_id = ?,
        ad2_url = ?,
        ad2_script_url = ?,
        ad2_enabled = ?,
        countdown_seconds = ?,
        unlock_steps = ?,
        private_group_id = ?,
        extra_ad_urls = ?,
        updated_at = ?
    WHERE id = 1
  `).run(
    input.ad1_name !== undefined ? input.ad1_name.trim() : current.ad1_name,
    input.ad1_id !== undefined ? input.ad1_id.trim() : current.ad1_id,
    input.ad1_url !== undefined ? input.ad1_url.trim() : current.ad1_url,
    input.ad1_script_url !== undefined ? input.ad1_script_url.trim() : current.ad1_script_url,
    input.ad1_enabled !== undefined ? (input.ad1_enabled ? 1 : 0) : current.ad1_enabled,
    input.ad2_name !== undefined ? input.ad2_name.trim() : current.ad2_name,
    input.ad2_id !== undefined ? input.ad2_id.trim() : current.ad2_id,
    input.ad2_url !== undefined ? input.ad2_url.trim() : current.ad2_url,
    input.ad2_script_url !== undefined ? input.ad2_script_url.trim() : current.ad2_script_url,
    input.ad2_enabled !== undefined ? (input.ad2_enabled ? 1 : 0) : current.ad2_enabled,
    countdown,
    steps,
    input.private_group_id !== undefined ? input.private_group_id.trim() : current.private_group_id,
    input.extra_ad_urls !== undefined ? input.extra_ad_urls.trim() : current.extra_ad_urls,
    now
  );

  return getAdSettings();
}

export function getUnlockSessionById(sessionId: string): UnlockSessionRecord | undefined {
  return db
    .prepare('SELECT * FROM unlock_sessions WHERE id = ?')
    .get(sessionId) as UnlockSessionRecord | undefined;
}

export function getAdminStats() {
  const totalUsersRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  const totalUnlocksRow = db.prepare('SELECT COALESCE(SUM(unlock_count), 0) as total FROM videos').get() as { total: number };
  const totalViewsRow = db.prepare('SELECT COALESCE(SUM(view_count), 0) as total FROM videos').get() as { total: number };
  const activeVideosRow = db.prepare('SELECT COUNT(*) as cnt FROM videos WHERE is_enabled = 1').get() as { cnt: number };
  const totalVideosRow = db.prepare('SELECT COUNT(*) as cnt FROM videos').get() as { cnt: number };
  const totalSessionsRow = db.prepare('SELECT COUNT(*) as cnt FROM unlock_sessions').get() as { cnt: number };
  const deliveredSessionsRow = db.prepare("SELECT COUNT(*) as cnt FROM unlock_sessions WHERE status = 'delivered'").get() as { cnt: number };

  const recentUsers = db
    .prepare('SELECT * FROM users ORDER BY last_active_at DESC LIMIT 50')
    .all() as UserRecord[];

  const recentSessions = db
    .prepare(`
      SELECT
        s.id, s.video_id, vt.title as video_title, s.telegram_user_id,
        s.current_step, s.required_steps, s.status, s.delivered_at, s.created_at
      FROM unlock_sessions s
      JOIN video_titles vt ON vt.video_id = s.video_id
      ORDER BY s.created_at DESC
      LIMIT 40
    `)
    .all();

  return {
    totalUsers: totalUsersRow.cnt,
    totalUnlocks: totalUnlocksRow.total,
    totalViews: totalViewsRow.total,
    activeVideos: activeVideosRow.cnt,
    totalVideos: totalVideosRow.cnt,
    totalSessions: totalSessionsRow.cnt,
    deliveredSessions: deliveredSessionsRow.cnt,
    recentUsers,
    recentSessions,
  };
}

export interface PendingUploadRecord {
  telegram_user_id: string;
  mode: string;
  file_id: string;
  file_unique_id: string;
  file_size: number;
  mime_type: string;
  duration_seconds: number;
  thumbnail_file_id: string;
  created_at: string;
}

export function setPendingUpload(input: Omit<PendingUploadRecord, 'created_at'>): void {
  db.prepare(`
    INSERT INTO pending_uploads (
      telegram_user_id, mode, file_id, file_unique_id, file_size,
      mime_type, duration_seconds, thumbnail_file_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(telegram_user_id) DO UPDATE SET
      mode = excluded.mode,
      file_id = excluded.file_id,
      file_unique_id = excluded.file_unique_id,
      file_size = excluded.file_size,
      mime_type = excluded.mime_type,
      duration_seconds = excluded.duration_seconds,
      thumbnail_file_id = excluded.thumbnail_file_id,
      created_at = excluded.created_at
  `).run(
    input.telegram_user_id,
    input.mode,
    input.file_id,
    input.file_unique_id,
    input.file_size,
    input.mime_type,
    input.duration_seconds,
    input.thumbnail_file_id,
    new Date().toISOString()
  );
}

export function getPendingUpload(telegramUserId: string): PendingUploadRecord | undefined {
  return db
    .prepare('SELECT * FROM pending_uploads WHERE telegram_user_id = ?')
    .get(telegramUserId) as PendingUploadRecord | undefined;
}

export function clearPendingUpload(telegramUserId: string): void {
  db.prepare('DELETE FROM pending_uploads WHERE telegram_user_id = ?').run(telegramUserId);
}

export function listAllTelegramUserIds(): string[] {
  const rows = db.prepare('SELECT telegram_id FROM users ORDER BY id ASC').all() as Array<{
    telegram_id: string;
  }>;
  return rows.map((r) => r.telegram_id);
}

