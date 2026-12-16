# ভিডিও ভল্ট — Telegram Video Sharing Bot & 3-Step Unlock System

## 1. Environment Variables (`.env`)
Copy `.env.example` to `.env` and fill in your credentials:
- `BOT_TOKEN`: Token from `@BotFather`
- `APP_URL`: Public HTTPS URL of your deployed server (e.g. `https://yourdomain.com`)
- `ADMIN_TELEGRAM_IDS`: Comma-separated Telegram numeric user IDs allowed to upload videos directly via the bot (run `/myid` in the bot)
- `TELEGRAM_STORAGE_CHAT_ID`: Optional channel/chat ID used when uploading video files from the Admin Dashboard
- `ADMIN_PASSWORD`: Optional password override for `/admin` (leave blank to claim your admin account on first launch)
- `SQLITE_DB_PATH`: Path to SQLite database (defaults to `./data/app.sqlite`)

## 2. Connecting the Telegram Bot
1. Message `@BotFather` on Telegram and send `/newbot`.
2. Copy the API token into `BOT_TOKEN`.
3. Start the server and send `/myid` to your bot to copy your Telegram numeric ID into `ADMIN_TELEGRAM_IDS`.
4. Send any video directly to the bot chat. Put the video title on the first line of the caption and the description on the following lines. The bot saves the Telegram `file_id` and creates a dedicated `"🎬 ভিডিও দেখুন"` button automatically.

## 3. Advertisement Configuration
1. Open `/admin` in your browser and claim/log into your Admin account.
2. Open the **বিজ্ঞাপন ও টাইমার (Ad & Timer Settings)** tab.
3. Configure:
   - **Ad Network 1 (Adsterra)**: ID `32894147`, URL `https://auctionr.org/4/5b78896c9d41c37fd95e53917ac2718d`, plus optional HTTPS ad script URL.
   - **Ad Network 2 (Theadbid)**: URL `https://nexoratranslation.com/go/hub`, plus optional HTTPS ad script URL.
   - **Countdown Duration**: Default `10` seconds per step.
   - **Unlock Steps**: Default `3` steps.

## 4. Production Deployment
```bash
npm install
npm run build
NODE_ENV=production npm start
```
