import asyncio
import base64
import hashlib
import hmac
import json
import os
import secrets
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Optional

import uvicorn
from aiogram import Bot, Dispatcher
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

import bot as tg_bot
import database

load_dotenv()

SIGNING_SECRET = os.getenv("SESSION_SECRET") or secrets.token_hex(32)
tg_bot.set_signing_secret(SIGNING_SECRET)

bot_instance: Optional[Bot] = None


def sign_token(payload: Dict[str, Any], ttl_seconds: int) -> str:
    data = {**payload, "iat": int(time.time()), "exp": int(time.time()) + ttl_seconds}
    encoded = base64.urlsafe_b64encode(json.dumps(data).encode("utf-8")).decode("ascii").rstrip("=")
    sig = base64.urlsafe_b64encode(
        hmac.new(SIGNING_SECRET.encode("utf-8"), encoded.encode("ascii"), hashlib.sha256).digest()
    ).decode("ascii").rstrip("=")
    return f"{encoded}.{sig}"


def verify_token(token: str) -> Optional[Dict[str, Any]]:
    if not token or "." not in token:
        return None
    encoded, sig = token.split(".", 1)
    expected = base64.urlsafe_b64encode(
        hmac.new(SIGNING_SECRET.encode("utf-8"), encoded.encode("ascii"), hashlib.sha256).digest()
    ).decode("ascii").rstrip("=")
    if not hmac.compare_digest(sig, expected):
        return None
    padded = encoded + "=" * (-len(encoded) % 4)
    try:
        parsed = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        if parsed.get("exp", 0) < int(time.time()):
            return None
        return parsed
    except Exception:
        return None


def verify_tg_link(video_id: int, tg_id: str, exp: str, sig: str) -> bool:
    try:
        exp_int = int(exp)
    except ValueError:
        return False
    if exp_int < int(time.time()):
        return False
    msg = f"tg-link:{video_id}:{tg_id}:{exp_int}".encode("utf-8")
    expected = base64.urlsafe_b64encode(
        hmac.new(SIGNING_SECRET.encode("utf-8"), msg, hashlib.sha256).digest()
    ).decode("ascii").rstrip("=")
    return hmac.compare_digest(sig, expected)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global bot_instance
    database.init_db()
    token = os.getenv("BOT_TOKEN", "").strip()
    polling_task = None
    if token:
        bot_instance = Bot(token=token)
        dp = Dispatcher()
        dp.include_router(tg_bot.router)
        polling_task = asyncio.create_task(dp.start_polling(bot_instance))
    yield
    if polling_task:
        polling_task.cancel()
    if bot_instance:
        await bot_instance.session.close()


app = FastAPI(title="Telegram Video Unlock Bot", lifespan=lifespan)


@app.get("/api/health")
async def health():
    return {"ok": True, "bot": {"configured": bool(os.getenv("BOT_TOKEN")), "connected": bot_instance is not None}}


@app.get("/api/public/videos")
async def public_videos():
    settings = database.get_ad_settings()
    return {
        "videos": database.list_videos(only_enabled=True),
        "unlockSteps": settings["unlock_steps"],
        "countdownSeconds": settings["countdown_seconds"],
    }


@app.get("/api/public/videos/{video_id}")
async def public_video_detail(video_id: int):
    video = database.get_video(video_id)
    if not video or video["is_enabled"] != 1:
        raise HTTPException(status_code=404, detail="ভিডিওটি পাওয়া যায়নি")
    settings = database.get_ad_settings()
    return {"video": video, "settings": settings}


@app.post("/api/unlock/start")
async def unlock_start(request: Request):
    body = await request.json()
    video_id = int(body.get("videoId", 0))
    video = database.get_video(video_id)
    if not video or video["is_enabled"] != 1:
        raise HTTPException(status_code=404, detail="ভিডিওটি পাওয়া যায়নি")

    tg = str(body.get("tg", "")).strip()
    exp = str(body.get("exp", "")).strip()
    sig = str(body.get("sig", "")).strip()
    preview = bool(body.get("previewMode", False))

    if tg and exp and sig and verify_tg_link(video_id, tg, exp, sig):
        verified_tg = tg
    elif preview and not bot_instance:
        verified_tg = f"preview_{secrets.token_hex(4)}"
    else:
        raise HTTPException(status_code=401, detail="টেলিগ্রাম পরিচয় যাচাই ব্যর্থ হয়েছে")

    settings = database.get_ad_settings()
    session_id = str(uuid.uuid4())
    now_ms = int(time.time() * 1000)
    now_iso = datetime.now(timezone.utc).isoformat()
    exp_iso = (datetime.now(timezone.utc) + timedelta(hours=2)).isoformat()

    conn = database.get_conn()
    try:
        conn.execute(
            """
            INSERT INTO unlock_sessions (id, video_id, telegram_user_id, required_steps, countdown_seconds, current_step, step_started_at, status, ip_address, created_at, expires_at)
            VALUES (?, ?, ?, ?, ?, 1, ?, 'in_progress', ?, ?, ?)
            """,
            (session_id, video_id, verified_tg, settings["unlock_steps"], settings["countdown_seconds"], now_ms, request.client.host if request.client else "", now_iso, exp_iso),
        )
        conn.execute("UPDATE videos SET view_count = view_count + 1 WHERE id = ?", (video_id,))
        conn.commit()
    finally:
        conn.close()

    token = sign_token({"type": "unlock_session", "sid": session_id, "vid": video_id, "tg": verified_tg}, 7200)
    return {
        "sessionToken": token,
        "session": {
            "id": session_id,
            "videoId": video_id,
            "currentStep": 1,
            "requiredSteps": settings["unlock_steps"],
            "countdownSeconds": settings["countdown_seconds"],
            "stepStartedAt": now_ms,
            "serverNow": now_ms,
            "status": "in_progress",
        },
    }


@app.post("/api/unlock/advance")
async def unlock_advance(request: Request):
    body = await request.json()
    payload = verify_token(str(body.get("sessionToken", "")))
    if not payload or payload.get("type") != "unlock_session":
        raise HTTPException(status_code=401, detail="অবৈধ সেশন টোকেন")

    step_num = int(body.get("stepNumber", 0))
    conn = database.get_conn()
    try:
        session = conn.execute("SELECT * FROM unlock_sessions WHERE id = ?", (payload["sid"],)).fetchone()
        if not session or session["status"] != "in_progress":
            raise HTTPException(status_code=400, detail="সেশন পাওয়া যায়নি বা সম্পন্ন হয়েছে")
        if step_num != session["current_step"]:
            raise HTTPException(status_code=403, detail="ধাপ এড়িয়ে যাওয়া অনুমোদিত নয়")

        now_ms = int(time.time() * 1000)
        elapsed_ms = now_ms - session["step_started_at"]
        required_ms = max(0, session["countdown_seconds"] * 1000 - 800)
        if elapsed_ms < required_ms:
            raise HTTPException(status_code=400, detail="কাউন্টডাউন এখনো শেষ হয়নি")

        conn.execute(
            "INSERT OR IGNORE INTO completed_steps (session_id, step_number, ad_network, started_at, completed_at) VALUES (?, ?, ?, ?, ?)",
            (session["id"], step_num, str(body.get("adNetwork", "Adsterra")), session["step_started_at"], now_ms),
        )
        if session["current_step"] < session["required_steps"]:
            next_step = session["current_step"] + 1
            conn.execute("UPDATE unlock_sessions SET current_step = ?, step_started_at = ? WHERE id = ?", (next_step, now_ms, session["id"]))
            conn.commit()
            return {"ok": True, "session": {"currentStep": next_step, "requiredSteps": session["required_steps"], "countdownSeconds": session["countdown_seconds"], "stepStartedAt": now_ms, "serverNow": now_ms, "status": "in_progress"}}

        conn.execute("UPDATE unlock_sessions SET status = 'completed' WHERE id = ?", (session["id"],))
        conn.commit()
        return {"ok": True, "session": {"currentStep": session["required_steps"], "requiredSteps": session["required_steps"], "countdownSeconds": session["countdown_seconds"], "stepStartedAt": session["step_started_at"], "serverNow": now_ms, "status": "completed", "readyToDeliver": True}}
    finally:
        conn.close()


@app.post("/api/unlock/deliver")
async def unlock_deliver(request: Request):
    body = await request.json()
    payload = verify_token(str(body.get("sessionToken", "")))
    if not payload or payload.get("type") != "unlock_session":
        raise HTTPException(status_code=401, detail="অবৈধ সেশন টোকেন")

    conn = database.get_conn()
    try:
        session = conn.execute("SELECT * FROM unlock_sessions WHERE id = ?", (payload["sid"],)).fetchone()
        if not session:
            raise HTTPException(status_code=404, detail="সেশন পাওয়া যায়নি")
        if session["status"] == "delivered" or session["delivered_at"] is not None:
            raise HTTPException(status_code=409, detail="এই সেশনের ভিডিও ইতিমধ্যেই পাঠানো হয়েছে")
        completed_cnt = conn.execute("SELECT COUNT(*) FROM completed_steps WHERE session_id = ?", (session["id"],)).fetchone()[0]
        if session["status"] != "completed" or completed_cnt < session["required_steps"]:
            raise HTTPException(status_code=403, detail="সবগুলো ধাপ সম্পন্ন করুন")

        video = database.get_video(session["video_id"])
        if not video:
            raise HTTPException(status_code=404, detail="ভিডিও পাওয়া যায়নি")

        now_iso = datetime.now(timezone.utc).isoformat()
        if bot_instance and not str(session["telegram_user_id"]).startswith("preview_"):
            sent = await bot_instance.send_video(
                chat_id=session["telegram_user_id"],
                video=video["file_id"],
                caption=f"🎬 {video['title']}\n\n✅ ৩-ধাপের ভেরিফিকেশন সম্পন্ন হয়েছে!",
            )
            conn.execute(
                "UPDATE unlock_sessions SET status = 'delivered', delivered_at = ?, telegram_message_id = ? WHERE id = ?",
                (now_iso, sent.message_id, session["id"]),
            )
            conn.execute("UPDATE videos SET unlock_count = unlock_count + 1 WHERE id = ?", (video["id"],))
            conn.execute("UPDATE users SET total_unlocks = total_unlocks + 1 WHERE telegram_id = ?", (session["telegram_user_id"],))
            conn.commit()
            return {"ok": True, "mode": "telegram", "message": "অভিনন্দন! ভিডিওটি আপনার টেলিগ্রাম চ্যাটে পাঠানো হয়েছে।"}

        conn.execute("UPDATE unlock_sessions SET status = 'delivered', delivered_at = ? WHERE id = ?", (now_iso, session["id"]))
        conn.commit()
        return {"ok": True, "mode": "preview", "message": "৩-ধাপের যাচাই সফল হয়েছে।"}
    finally:
        conn.close()


# Serve built frontend SPA when available
dist_dir = Path(__file__).resolve().parent.parent / "dist"
if dist_dir.exists():
    app.mount("/assets", StaticFiles(directory=str(dist_dir / "assets")), name="assets")

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str):
        return FileResponse(str(dist_dir / "index.html"))


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8000")), reload=False)
