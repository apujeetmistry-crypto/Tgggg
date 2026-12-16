import hmac
import hashlib
import os
import time
from typing import Optional
from urllib.parse import quote

from aiogram import Bot, Dispatcher, F, Router
from aiogram.filters import Command, CommandObject
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from aiogram.types import CallbackQuery, InlineKeyboardButton, InlineKeyboardMarkup, Message

import database

SIGNING_SECRET = os.getenv("SESSION_SECRET", "")


class UploadStates(StatesGroup):
    waiting_for_video = State()
    waiting_for_title = State()


class BroadcastStates(StatesGroup):
    waiting_for_message = State()


def set_signing_secret(secret: str) -> None:
    global SIGNING_SECRET
    SIGNING_SECRET = secret


def is_admin(telegram_id: int) -> bool:
    tg_str = str(telegram_id)
    single = os.getenv("ADMIN_ID", "").strip()
    if single and tg_str == single:
        return True
    multi = {x.strip() for x in os.getenv("ADMIN_TELEGRAM_IDS", "").split(",") if x.strip()}
    return tg_str in multi


def build_signed_unlock_url(video_id: int, tg_user_id: int) -> str:
    app_url = os.getenv("APP_URL", "http://localhost:8000").rstrip("/")
    exp = int(time.time()) + 6 * 3600
    msg = f"tg-link:{video_id}:{tg_user_id}:{exp}".encode("utf-8")
    sig_bytes = hmac.new(SIGNING_SECRET.encode("utf-8"), msg, hashlib.sha256).digest()
    import base64
    sig = base64.urlsafe_b64encode(sig_bytes).decode("ascii").rstrip("=")
    return f"{app_url}/unlock/{video_id}?tg={quote(str(tg_user_id))}&exp={exp}&sig={quote(sig)}"


router = Router()


async def send_video_card(message: Message, video: dict, tg_user_id: int, index: Optional[int] = None) -> None:
    url = build_signed_unlock_url(video["id"], tg_user_id)
    prefix = f"ভিডিও {index}: " if index else "🎬 "
    upload_date = str(video.get("created_at", ""))[:10]
    text = (
        f"{prefix}<b>{video['title']}</b>\n"
        + (f"{video['description']}\n" if video.get("description") else "")
        + f"📅 আপলোড: {upload_date}\n"
        + "🔓 নিচের বাটনে ক্লিক করে ৩টি ধাপ সম্পন্ন করুন।"
    )
    kb = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="🎬 ভিডিও দেখুন", url=url)]])
    if video.get("thumbnail_file_id"):
        try:
            await message.answer_photo(photo=video["thumbnail_file_id"], caption=text, parse_mode="HTML", reply_markup=kb)
            return
        except Exception:
            pass
    await message.answer(text, parse_mode="HTML", reply_markup=kb)


@router.message(Command("start"))
async def cmd_start(message: Message, command: CommandObject) -> None:
    user = message.from_user
    if not user:
        return
    admin_flag = is_admin(user.id)
    database.upsert_user(
        str(user.id),
        user.username or "",
        user.first_name or "",
        user.last_name or "",
        admin_flag,
    )

    if command.args and command.args.startswith("video_"):
        try:
            vid_id = int(command.args.replace("video_", ""))
            video = database.get_video(vid_id)
            if video and video["is_enabled"] == 1:
                await send_video_card(message, video, user.id)
                return
        except ValueError:
            pass

    videos = database.list_videos(only_enabled=True)
    welcome = (
        f"স্বাগতম {user.first_name or 'বন্ধু'}!\n"
        "আমাদের ভিডিও শেয়ারিং বটে আপনাকে স্বাগতম।\n"
        'প্রতিটি ভিডিওর নিচে থাকা "🎬 ভিডিও দেখুন" বাটনে ক্লিক করে আনলক করুন।'
    )
    if admin_flag:
        welcome += "\n\n👑 অ্যাডমিন কমান্ড:\n/upload · /videos · /delete · /stats · /broadcast"

    await message.answer(welcome)
    for idx, v in enumerate(videos[:15], start=1):
        await send_video_card(message, v, user.id, idx)


@router.message(Command("videos"))
async def cmd_videos(message: Message) -> None:
    if not message.from_user:
        return
    videos = database.list_videos(only_enabled=True)
    if not videos:
        await message.answer("বর্তমানে কোনো সক্রিয় ভিডিও নেই।")
        return
    for idx, v in enumerate(videos[:15], start=1):
        await send_video_card(message, v, message.from_user.id, idx)


@router.message(Command("myid"))
async def cmd_myid(message: Message) -> None:
    if message.from_user:
        await message.answer(f"আপনার টেলিগ্রাম আইডি: <code>{message.from_user.id}</code>", parse_mode="HTML")


@router.message(Command("cancel"))
async def cmd_cancel(message: Message, state: FSMContext) -> None:
    await state.clear()
    await message.answer("চলমান প্রক্রিয়া বাতিল করা হয়েছে।")


@router.message(Command("upload"))
async def cmd_upload(message: Message, state: FSMContext) -> None:
    if not message.from_user or not is_admin(message.from_user.id):
        await message.answer("দুঃখিত, শুধুমাত্র অ্যাডমিন ভিডিও আপলোড করতে পারবেন।")
        return
    await state.set_state(UploadStates.waiting_for_video)
    await message.answer("📤 এখন আপনার মোবাইল থেকে ভিডিওটি পাঠান। (বাতিল করতে /cancel)")


@router.message(F.video)
async def handle_video_message(message: Message, state: FSMContext) -> None:
    if not message.from_user or not is_admin(message.from_user.id):
        await message.answer("দুঃখিত, শুধুমাত্র অনুমোদিত অ্যাডমিনরা ভিডিও আপলোড করতে পারবেন।")
        return

    video = message.video
    thumb_id = video.thumbnail.file_id if video.thumbnail else ""
    caption = (message.caption or "").strip()

    if caption:
        lines = [l.strip() for l in caption.splitlines() if l.strip()]
        created = database.create_video(
            title=lines[0],
            description="\n".join(lines[1:]) or "টেলিগ্রাম বটে আপলোডকৃত ভিডিও।",
            file_id=video.file_id,
            thumbnail_file_id=thumb_id,
            duration_seconds=video.duration or 0,
            file_unique_id=video.file_unique_id or "",
            file_size=video.file_size or 0,
            mime_type=video.mime_type or "video/mp4",
            uploaded_by=str(message.from_user.id),
        )
        await state.clear()
        await message.answer("✅ ভিডিও সফলভাবে সংরক্ষণ ও প্রকাশিত হয়েছে!")
        await send_video_card(message, created, message.from_user.id)
        return

    await state.update_data(
        file_id=video.file_id,
        file_unique_id=video.file_unique_id or "",
        file_size=video.file_size or 0,
        mime_type=video.mime_type or "video/mp4",
        duration_seconds=video.duration or 0,
        thumbnail_file_id=thumb_id,
    )
    await state.set_state(UploadStates.waiting_for_title)
    await message.answer("✅ ভিডিও গ্রহণ করা হয়েছে!\n\nএখন অনুগ্রহ করে এই ভিডিওটির শিরোনাম (নাম) লিখুন:")


@router.message(UploadStates.waiting_for_title, F.text)
async def handle_upload_title(message: Message, state: FSMContext) -> None:
    if not message.from_user or not is_admin(message.from_user.id):
        await state.clear()
        return
    data = await state.get_data()
    lines = [l.strip() for l in (message.text or "").splitlines() if l.strip()]
    title = lines[0] if lines else "নতুন ভিডিও"
    desc = "\n".join(lines[1:]) or "মোবাইল থেকে টেলিগ্রাম বটে আপলোডকৃত ভিডিও।"

    created = database.create_video(
        title=title,
        description=desc,
        file_id=data["file_id"],
        thumbnail_file_id=data.get("thumbnail_file_id", ""),
        duration_seconds=int(data.get("duration_seconds", 0)),
        file_unique_id=data.get("file_unique_id", ""),
        file_size=int(data.get("file_size", 0)),
        mime_type=data.get("mime_type", "video/mp4"),
        uploaded_by=str(message.from_user.id),
    )
    await state.clear()
    await message.answer("✅ ভিডিও সফলভাবে সংরক্ষণ ও পাবলিক লিস্টে প্রকাশিত হয়েছে!")
    await send_video_card(message, created, message.from_user.id)


@router.message(Command("stats"))
async def cmd_stats(message: Message) -> None:
    if not message.from_user or not is_admin(message.from_user.id):
        return
    st = database.get_stats()
    await message.answer(
        f"📊 <b>বটের পরিসংখ্যান</b>\n\n"
        f"🎬 মোট ভিডিও: {st['totalVideos']}টি (সক্রিয়: {st['activeVideos']})\n"
        f"👥 মোট ইউজার: {st['totalUsers']} জন\n"
        f"🔓 মোট আনলক: {st['totalUnlocks']} বার\n"
        f"✅ সফল ডেলিভারি: {st['deliveredSessions']}টি",
        parse_mode="HTML",
    )


@router.message(Command("delete"))
async def cmd_delete(message: Message) -> None:
    if not message.from_user or not is_admin(message.from_user.id):
        return
    videos = database.list_videos(only_enabled=False)
    if not videos:
        await message.answer("ডিলিট করার মতো কোনো ভিডিও নেই।")
        return
    rows = [
        [InlineKeyboardButton(text=f"🗑 #{v['id']} — {v['title'][:32]}", callback_data=f"del:{v['id']}")]
        for v in videos[:10]
    ]
    await message.answer("কোন ভিডিও ডিলিট করতে চান নির্বাচন করুন:", reply_markup=InlineKeyboardMarkup(inline_keyboard=rows))


@router.callback_query(F.data.startswith("del:"))
async def cb_delete(callback: CallbackQuery) -> None:
    if not callback.from_user or not is_admin(callback.from_user.id):
        await callback.answer("অনুমতি নেই", show_alert=True)
        return
    vid_id = int(callback.data.split(":")[1])
    ok = database.delete_video(vid_id)
    await callback.answer("ডিলিট সম্পন্ন" if ok else "পাওয়া যায়নি")
    if ok and callback.message:
        await callback.message.answer(f"🗑 ভিডিও #{vid_id} ডিলিট করা হয়েছে।")


@router.message(Command("broadcast"))
async def cmd_broadcast(message: Message, state: FSMContext) -> None:
    if not message.from_user or not is_admin(message.from_user.id):
        return
    await state.set_state(BroadcastStates.waiting_for_message)
    await message.answer("📢 সব ইউজারকে পাঠানোর জন্য ঘোষণাটি লিখুন (বাতিল করতে /cancel):")


@router.message(BroadcastStates.waiting_for_message, F.text)
async def handle_broadcast_text(message: Message, state: FSMContext, bot: Bot) -> None:
    await state.clear()
    text = (message.text or "").strip()
    conn = database.get_conn()
    try:
        user_ids = [r[0] for r in conn.execute("SELECT telegram_id FROM users").fetchall()]
    finally:
        conn.close()
    sent = 0
    for uid in user_ids:
        try:
            await bot.send_message(uid, f"📢 <b>ঘোষণা</b>\n\n{text}", parse_mode="HTML")
            sent += 1
        except Exception:
            pass
    await message.answer(f"✅ ব্রডকাস্ট সম্পন্ন: {sent}/{len(user_ids)} জন ইউজারের কাছে পাঠানো হয়েছে।")
