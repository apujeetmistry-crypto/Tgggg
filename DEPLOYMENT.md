# ভিডিও ভল্ট — ফ্রি লাইভ ডিপ্লয়মেন্ট গাইড (বিলিং কার্ড ছাড়া)

আপনি AI Studio-এর Publish (যাতে Google Cloud Billing লাগে) ব্যবহার না করে **GitHub (`apujeetmistry-crypto/Tgggg`)** থেকে সম্পূর্ণ ফ্রিতে (ক্রেডিট কার্ড ছাড়া) সাইট ও বট লাইভ করতে পারবেন।

## ধাপ ১: GitHub-এ কোড পুশ করুন
- নিচের **GitHub** বাটনে ক্লিক করে আপনার `apujeetmistry-crypto/Tgggg` রিপোজিটরিতে সব ফাইল সিঙ্ক/পুশ করুন।

## ধাপ ২: Render.com-এ ফ্রিতে লাইভ করুন (কোনো কার্ড লাগবে না)
1. [render.com](https://render.com)-এ গিয়ে **"Continue with GitHub"** দিয়ে ফ্রি অ্যাকাউন্ট খুলুন।
2. Dashboard থেকে **New + → Blueprint** (অথবা **Web Service**) সিলেক্ট করে `apujeetmistry-crypto/Tgggg` রিপোজিটরি কানেক্ট করুন।
   - **Build Command:** `npm install --include=dev && npm run build`
   - **Start Command:** `./node_modules/.bin/tsx server.ts`
3. **Environment Variables** অংশে নিচের তথ্যগুলো দিন:
   - `NODE_ENV` = `production`
   - `BOT_TOKEN` = `@BotFather` থেকে পাওয়া আপনার বট টোকেন
   - `ADMIN_ID` = আপনার টেলিগ্রাম ইউজার আইডি (`/myid` লিখে পাওয়া)
   - `ADMIN_PASSWORD` = অ্যাডমিন ড্যাশবোর্ডের পাসওয়ার্ড
   - `APP_URL` = Render থেকে পাওয়া আপনার `https://...onrender.com` লাইভ লিংক (ডিপ্লয় শুরু হওয়ার পর লিংকটি কপি করে `APP_URL`-এ দিয়ে একবার Save/Restart দিন)
   - `PRIVATE_GROUP_ID` = (ঐচ্ছিক) প্রাইভেট গ্রুপের `-100...` আইডি
   - `SESSION_SECRET` = যেকোনো লম্বা র‍্যান্ডম টেক্সট (যেমন ৩২+ অক্ষর)

4. **Create Web Service** চাপলেই ২-৩ মিনিটের মধ্যে আপনার সাইট `https://` ডোমেইনে লাইভ হয়ে যাবে এবং টেলিগ্রাম বটের **"🎬 ভিডিও দেখুন"** বাটন সরাসরি Telegram WebApp-এ ওপেন হবে।

> টিপস: Render-এর ফ্রি প্ল্যান ১৫ মিনিট ইনঅ্যাক্টিভ থাকলে স্লিপ মোডে যায়; সারাক্ষণ চালু রাখতে চাইলে ফ্রি UptimeRobot-এ আপনার লাইভ URL প্রতি ৫ মিনিটে পিং সেট করে দিতে পারেন।

## বিকল্প ফ্রি হোস্টিং অপশন
- **Koyeb (koyeb.com):** GitHub রিপো কানেক্ট করে একই Build (`npm install --include=dev && npm run build`) ও Run (`./node_modules/.bin/tsx server.ts`) কমান্ড দিয়ে ফ্রি মাইক্রো-ইনস্ট্যান্সে চালাতে পারবেন।
- **নিজস্ব VPS / cPanel Node.js:**
  ```bash
  git clone https://github.com/apujeetmistry-crypto/Tgggg.git
  cd Tgggg
  npm install --include=dev
  npm run build
  NODE_ENV=production ./node_modules/.bin/tsx server.ts
  ```
