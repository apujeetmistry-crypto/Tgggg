import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  broadcastToAllUsers,
  buildSignedVerificationUrl,
  deliverVideoToTelegram,
  getBotStatus,
  getTelegramThumbnailStreamUrl,
  sendOtpToTelegramUser,
  startTelegramBot,
  stopTelegramBot,
  uploadVideoFileToTelegramStorage,
} from './server/bot.ts';
import {
  createVideoRecord,
  db,
  deleteVideoRecord,
  getAdSettings,
  getAdminStats,
  getVideoById,
  initializeDatabase,
  listVideos,
  updateAdSettings,
  updateVideoRecord,
  upsertTelegramUser,
  type AdminAccountRecord,
  type UnlockSessionRecord,
} from './server/db.ts';
import {
  createRateLimiter,
  hashPassword,
  isSafeHttpUrl,
  isStrictHttpsUrl,
  signToken,
  timingSafeEqualString,
  verifyPassword,
  verifyTelegramLink,
  verifyTelegramWebAppInitData,
  verifyToken,
} from './server/security.ts';

interface AdminTokenPayload extends Record<string, unknown> {
  role: 'admin';
  username: string;
  displayName: string;
}

interface UnlockTokenPayload extends Record<string, unknown> {
  type: 'unlock_session';
  sid: string;
  vid: number;
  tg: string;
}

interface OtpTokenPayload extends Record<string, unknown> {
  type: 'otp_verified';
  vid: number;
  tg: string;
}

interface AuthenticatedRequest extends Request {
  admin?: AdminTokenPayload;
}

initializeDatabase();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

const generalApiLimiter = createRateLimiter(150, 60_000);
const sensitiveActionLimiter = createRateLimiter(30, 60_000);

app.use('/api', generalApiLimiter);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

function extractBearerAdmin(req: Request): AdminTokenPayload | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyToken<AdminTokenPayload>(token);
  if (!payload || payload.role !== 'admin') return null;
  return payload;
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const admin = extractBearerAdmin(req);
  if (!admin) {
    res.status(401).json({ error: 'অ্যাডমিন অনুমোদন প্রয়োজন। অনুগ্রহ করে লগইন করুন।' });
    return;
  }
  req.admin = admin;
  next();
}

function serializePublicVideo(v: ReturnType<typeof listVideos>[number]) {
  const defaultThumb = '/src/assets/images/thumb_cinema_stream_1797443388639.jpg';
  const resolvedThumb =
    v.thumbnail_file_id && (!v.thumbnail_url || v.thumbnail_url === defaultThumb)
      ? `/api/public/videos/${v.id}/thumbnail`
      : v.thumbnail_url;

  return {
    id: v.id,
    slug: v.slug,
    title: v.title,
    subtitle: v.subtitle,
    description: v.description,
    thumbnail_url: resolvedThumb,
    duration_seconds: v.duration_seconds,
    view_count: v.view_count,
    unlock_count: v.unlock_count,
    has_real_file_id: !v.file_id.startsWith('SAMPLE_FILE_ID_'),
    created_at: v.created_at,
  };
}

// Health & Bot public info
app.get('/api/health', (_req, res) => {
  const status = getBotStatus();
  res.json({
    ok: true,
    bot: {
      configured: status.configured,
      connected: status.connected,
      username: status.username,
    },
  });
});

// Public video catalog
app.get('/api/public/videos', (_req, res) => {
  const videos = listVideos(true).map(serializePublicVideo);
  const bot = getBotStatus();
  const settings = getAdSettings();
  res.json({
    videos,
    bot: {
      connected: bot.connected,
      username: bot.username,
      configured: bot.configured,
    },
    unlockSteps: settings.unlock_steps,
    countdownSeconds: settings.countdown_seconds,
  });
});

// Single video & ad config for unlock page
app.get('/api/public/videos/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'সঠিক ভিডিও আইডি প্রদান করুন।' });
    return;
  }
  const video = getVideoById(id);
  if (!video || video.is_enabled !== 1) {
    res.status(404).json({ error: 'ভিডিওটি খুঁজে পাওয়া যায়নি অথবা বর্তমানে বন্ধ রয়েছে।' });
    return;
  }
  const settings = getAdSettings();
  const bot = getBotStatus();

  res.json({
    video: serializePublicVideo(video),
    settings: {
      ad1_name: settings.ad1_name,
      ad1_id: settings.ad1_id,
      ad1_url: settings.ad1_url,
      ad1_script_url: settings.ad1_script_url,
      ad1_enabled: settings.ad1_enabled === 1,
      ad2_name: settings.ad2_name,
      ad2_id: settings.ad2_id,
      ad2_url: settings.ad2_url,
      ad2_script_url: settings.ad2_script_url,
      ad2_enabled: settings.ad2_enabled === 1,
      countdown_seconds: settings.countdown_seconds,
      unlock_steps: settings.unlock_steps,
      extra_ad_urls: settings.extra_ad_urls || '',
    },
    bot: {
      configured: bot.configured,
      connected: bot.connected,
      username: bot.username,
    },
  });
});

// Safe Telegram thumbnail proxy (never exposes BOT_TOKEN)
app.get('/api/public/videos/:id/thumbnail', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).end();
    return;
  }
  const video = getVideoById(id);
  if (!video || video.is_enabled !== 1 || !video.thumbnail_file_id) {
    res.status(404).end();
    return;
  }

  const fileUrl = await getTelegramThumbnailStreamUrl(video.thumbnail_file_id);
  if (!fileUrl) {
    res.status(404).end();
    return;
  }

  try {
    const parsed = new URL(fileUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'api.telegram.org') {
      res.status(403).end();
      return;
    }
    const upstream = await fetch(parsed.toString());
    if (!upstream.ok) {
      res.status(404).end();
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buf);
  } catch {
    res.status(502).end();
  }
});

// Request OTP via Telegram bot
app.post('/api/unlock/request-otp', sensitiveActionLimiter, async (req, res) => {
  const videoId = Number(req.body?.videoId);
  const telegramUserId = String(req.body?.telegramUserId || '').trim();

  if (!Number.isInteger(videoId) || videoId <= 0) {
    res.status(400).json({ error: 'সঠিক ভিডিও আইডি প্রয়োজন।' });
    return;
  }
  if (!/^\d{5,20}$/.test(telegramUserId)) {
    res.status(400).json({ error: 'সঠিক সংখ্যাসূচক টেলিগ্রাম ইউজার আইডি লিখুন।' });
    return;
  }
  const video = getVideoById(videoId);
  if (!video || video.is_enabled !== 1) {
    res.status(404).json({ error: 'ভিডিওটি পাওয়া যায়নি।' });
    return;
  }

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = crypto.createHash('sha256').update(`${telegramUserId}:${videoId}:${code}`).digest('hex');
  const expiresAt = Date.now() + 5 * 60 * 1000;

  db.prepare(`
    INSERT INTO otp_verifications (telegram_user_id, video_id, code_hash, expires_at, used, created_at)
    VALUES (?, ?, ?, ?, 0, ?)
  `).run(telegramUserId, videoId, codeHash, expiresAt, new Date().toISOString());

  const sent = await sendOtpToTelegramUser({
    telegramUserId,
    otpCode: code,
    videoTitle: video.title,
  });

  if (!sent.ok) {
    res.status(400).json({ error: sent.error || 'ওটিপি পাঠানো যায়নি।' });
    return;
  }

  res.json({ ok: true, message: 'আপনার টেলিগ্রাম চ্যাটে ৬ ডিজিটের ভেরিফিকেশন কোড পাঠানো হয়েছে।' });
});

// Verify OTP
app.post('/api/unlock/verify-otp', sensitiveActionLimiter, (req, res) => {
  const videoId = Number(req.body?.videoId);
  const telegramUserId = String(req.body?.telegramUserId || '').trim();
  const otpCode = String(req.body?.otpCode || '').trim();

  if (!Number.isInteger(videoId) || !/^\d{5,20}$/.test(telegramUserId) || !/^\d{6}$/.test(otpCode)) {
    res.status(400).json({ error: 'সঠিক টেলিগ্রাম আইডি এবং ৬ ডিজিটের কোড প্রদান করুন।' });
    return;
  }

  const latest = db
    .prepare(`
      SELECT * FROM otp_verifications
      WHERE telegram_user_id = ? AND video_id = ? AND used = 0
      ORDER BY id DESC LIMIT 1
    `)
    .get(telegramUserId, videoId) as
    | { id: number; code_hash: string; expires_at: number }
    | undefined;

  if (!latest || latest.expires_at < Date.now()) {
    res.status(400).json({ error: 'কোডের মেয়াদ শেষ হয়েছে বা পাওয়া যায়নি। নতুন কোড চান।' });
    return;
  }

  const candidateHash = crypto.createHash('sha256').update(`${telegramUserId}:${videoId}:${otpCode}`).digest('hex');
  if (!timingSafeEqualString(candidateHash, latest.code_hash)) {
    res.status(400).json({ error: 'ভুল ভেরিফিকেশন কোড।' });
    return;
  }

  db.prepare('UPDATE otp_verifications SET used = 1 WHERE id = ?').run(latest.id);
  const otpToken = signToken({ type: 'otp_verified', vid: videoId, tg: telegramUserId }, 600);
  res.json({ ok: true, otpToken });
});

// Start a verified 3-step unlock session
app.post('/api/unlock/start', sensitiveActionLimiter, (req, res) => {
  const videoId = Number(req.body?.videoId);
  if (!Number.isInteger(videoId) || videoId <= 0) {
    res.status(400).json({ error: 'সঠিক ভিডিও আইডি প্রয়োজন।' });
    return;
  }

  const video = getVideoById(videoId);
  if (!video || video.is_enabled !== 1) {
    res.status(404).json({ error: 'ভিডিওটি খুঁজে পাওয়া যায়নি অথবা বর্তমানে নিষ্ক্রিয়।' });
    return;
  }

  const tg = typeof req.body?.tg === 'string' ? req.body.tg.trim() : '';
  const exp = typeof req.body?.exp === 'string' ? req.body.exp.trim() : '';
  const sig = typeof req.body?.sig === 'string' ? req.body.sig.trim() : '';
  const initData = typeof req.body?.initData === 'string' ? req.body.initData.trim() : '';
  const otpToken = typeof req.body?.otpToken === 'string' ? req.body.otpToken.trim() : '';
  const previewMode = req.body?.previewMode === true;

  let verifiedTgId = '';
  let isPreview = false;

  if (tg && exp && sig && verifyTelegramLink(videoId, tg, exp, sig)) {
    verifiedTgId = tg;
  } else if (initData && process.env.BOT_TOKEN) {
    const webUser = verifyTelegramWebAppInitData(initData, process.env.BOT_TOKEN);
    if (webUser) {
      verifiedTgId = webUser.id;
      upsertTelegramUser({
        telegramId: webUser.id,
        username: webUser.username,
        firstName: webUser.first_name,
        lastName: webUser.last_name,
      });
    }
  } else if (otpToken) {
    const parsed = verifyToken<OtpTokenPayload>(otpToken);
    if (parsed && parsed.type === 'otp_verified' && parsed.vid === videoId) {
      verifiedTgId = parsed.tg;
      upsertTelegramUser({ telegramId: verifiedTgId });
    }
  } else if (previewMode) {
    const admin = extractBearerAdmin(req);
    const bot = getBotStatus();
    if (!bot.connected || admin) {
      verifiedTgId = `preview_${crypto.randomBytes(4).toString('hex')}`;
      isPreview = true;
    }
  }

  if (!verifiedTgId) {
    res.status(401).json({
      error: 'টেলিগ্রাম পরিচয় যাচাই ব্যর্থ হয়েছে। অনুগ্রহ করে টেলিগ্রাম বট থেকে "🎬 ভিডিও দেখুন" বাটনে ক্লিক করে আসুন অথবা ওটিপি দিয়ে যাচাই করুন।',
      requiresTelegramAuth: true,
    });
    return;
  }

  if (!isPreview && /^\d+$/.test(verifiedTgId)) {
    upsertTelegramUser({ telegramId: verifiedTgId });
  }

  const settings = getAdSettings();
  const sessionId = crypto.randomUUID();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + 2 * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO unlock_sessions (
      id, video_id, telegram_user_id, required_steps, countdown_seconds,
      current_step, step_started_at, status, ip_address, created_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, 1, ?, 'in_progress', ?, ?, ?)
  `).run(
    sessionId,
    videoId,
    verifiedTgId,
    settings.unlock_steps,
    settings.countdown_seconds,
    nowMs,
    req.ip || '',
    nowIso,
    expiresIso
  );

  db.prepare('UPDATE videos SET view_count = view_count + 1 WHERE id = ?').run(videoId);

  const sessionToken = signToken(
    {
      type: 'unlock_session',
      sid: sessionId,
      vid: videoId,
      tg: verifiedTgId,
    },
    7200
  );

  res.json({
    sessionToken,
    session: {
      id: sessionId,
      videoId,
      currentStep: 1,
      requiredSteps: settings.unlock_steps,
      countdownSeconds: settings.countdown_seconds,
      stepStartedAt: nowMs,
      serverNow: nowMs,
      status: 'in_progress',
      isPreview,
    },
  });
});

// Advance to the next step (enforces sequential order & real elapsed countdown)
app.post('/api/unlock/advance', sensitiveActionLimiter, (req, res) => {
  const sessionToken = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : '';
  const stepNumber = Number(req.body?.stepNumber);
  const adNetwork = typeof req.body?.adNetwork === 'string' ? req.body.adNetwork.slice(0, 64) : 'Adsterra';

  const tokenPayload = verifyToken<UnlockTokenPayload>(sessionToken);
  if (!tokenPayload || tokenPayload.type !== 'unlock_session') {
    res.status(401).json({ error: 'সেশন টোকেন অবৈধ বা মেয়াদোত্তীর্ণ।' });
    return;
  }

  const session = db
    .prepare('SELECT * FROM unlock_sessions WHERE id = ?')
    .get(tokenPayload.sid) as UnlockSessionRecord | undefined;

  if (!session) {
    res.status(404).json({ error: 'আনলক সেশন খুঁজে পাওয়া যায়নি।' });
    return;
  }

  if (Date.now() > Date.parse(session.expires_at)) {
    res.status(410).json({ error: 'সেশনের মেয়াদ শেষ হয়ে গেছে। নতুন করে শুরু করুন।' });
    return;
  }

  if (session.status !== 'in_progress') {
    res.status(400).json({ error: 'এই সেশনটি ইতিমধ্যেই সম্পন্ন হয়েছে বা বাতিল করা হয়েছে।' });
    return;
  }

  if (!Number.isInteger(stepNumber) || stepNumber !== session.current_step) {
    res.status(403).json({
      error: `ধাপ এড়িয়ে যাওয়া অনুমোদিত নয়। অনুগ্রহ করে ধাপ ${session.current_step} সম্পন্ন করুন।`,
      expectedStep: session.current_step,
    });
    return;
  }

  const nowMs = Date.now();
  const elapsedMs = nowMs - session.step_started_at;
  const requiredMs = Math.max(0, session.countdown_seconds * 1000 - 800);

  if (elapsedMs < requiredMs) {
    const remainingSeconds = Math.ceil((requiredMs - elapsedMs) / 1000);
    res.status(400).json({
      error: `কাউন্টডাউন শেষ হয়নি। আরও ${remainingSeconds} সেকেন্ড অপেক্ষা করুন।`,
      remainingSeconds,
    });
    return;
  }

  const advanceTx = db.transaction(() => {
    db.prepare(`
      INSERT OR IGNORE INTO completed_steps (session_id, step_number, ad_network, started_at, completed_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(session.id, stepNumber, adNetwork, session.step_started_at, nowMs);

    if (session.current_step < session.required_steps) {
      const nextStep = session.current_step + 1;
      db.prepare(`
        UPDATE unlock_sessions
        SET current_step = ?, step_started_at = ?
        WHERE id = ?
      `).run(nextStep, nowMs, session.id);

      return {
        currentStep: nextStep,
        requiredSteps: session.required_steps,
        countdownSeconds: session.countdown_seconds,
        stepStartedAt: nowMs,
        serverNow: nowMs,
        status: 'in_progress' as const,
        readyToDeliver: false,
      };
    }

    db.prepare(`
      UPDATE unlock_sessions
      SET status = 'completed'
      WHERE id = ?
    `).run(session.id);

    return {
      currentStep: session.required_steps,
      requiredSteps: session.required_steps,
      countdownSeconds: session.countdown_seconds,
      stepStartedAt: session.step_started_at,
      serverNow: nowMs,
      status: 'completed' as const,
      readyToDeliver: true,
    };
  });

  const result = advanceTx();
  res.json({ ok: true, session: result });
});

// Deliver video to Telegram after verifying all steps completed
app.post('/api/unlock/deliver', sensitiveActionLimiter, async (req, res) => {
  const sessionToken = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : '';
  const tokenPayload = verifyToken<UnlockTokenPayload>(sessionToken);
  if (!tokenPayload || tokenPayload.type !== 'unlock_session') {
    res.status(401).json({ error: 'সেশন টোকেন অবৈধ বা মেয়াদোত্তীর্ণ।' });
    return;
  }

  const session = db
    .prepare('SELECT * FROM unlock_sessions WHERE id = ?')
    .get(tokenPayload.sid) as UnlockSessionRecord | undefined;

  if (!session) {
    res.status(404).json({ error: 'সেশন খুঁজে পাওয়া যায়নি।' });
    return;
  }

  if (session.status === 'delivered' || session.delivered_at !== null) {
    res.status(409).json({
      error: 'এই সেশনের ভিডিও ইতিমধ্যেই পাঠানো হয়েছে (ডুপ্লিকেট ডেলিভারি প্রতিরোধ করা হয়েছে)।',
      alreadyDelivered: true,
    });
    return;
  }

  const completedCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM completed_steps WHERE session_id = ?')
    .get(session.id) as { cnt: number };

  if (session.status !== 'completed' || completedCountRow.cnt < session.required_steps) {
    res.status(403).json({
      error: 'সবগুলো ধাপ সম্পন্ন না করে ভিডিও সংগ্রহ করা যাবে না।',
      completedSteps: completedCountRow.cnt,
      requiredSteps: session.required_steps,
    });
    return;
  }

  const video = getVideoById(session.video_id);
  if (!video) {
    res.status(404).json({ error: 'ভিডিওটি ডাটাবেসে পাওয়া যায়নি।' });
    return;
  }

  const nowIso = new Date().toISOString();

  if (session.telegram_user_id.startsWith('preview_')) {
    db.prepare(`
      UPDATE unlock_sessions
      SET status = 'delivered', delivered_at = ?
      WHERE id = ? AND delivered_at IS NULL
    `).run(nowIso, session.id);

    res.json({
      ok: true,
      mode: 'preview',
      verifiedOnServer: true,
      message:
        '৩-ধাপের সেশন যাচাই সফলভাবে সম্পন্ন হয়েছে! বাস্তব টেলিগ্রাম চ্যাটে ভিডিও পেতে টেলিগ্রাম বটের "🎬 ভিডিও দেখুন" বাটন থেকে লিংক খুলুন।',
    });
    return;
  }

  const delivery = await deliverVideoToTelegram({
    telegramUserId: session.telegram_user_id,
    video,
    sessionId: session.id,
  });

  if (!delivery.ok) {
    if (delivery.reason === 'needs_bot_start' && delivery.claimUrl) {
      res.json({
        ok: true,
        mode: 'needs_bot_start',
        verifiedOnServer: true,
        claimUrl: delivery.claimUrl,
        message: delivery.error,
      });
      return;
    }

    if (delivery.reason === 'bot_not_connected' || delivery.reason === 'sample_file_id') {
      db.prepare(`
        UPDATE unlock_sessions
        SET status = 'delivered', delivered_at = ?
        WHERE id = ? AND delivered_at IS NULL
      `).run(nowIso, session.id);

      res.json({
        ok: true,
        mode: delivery.reason,
        verifiedOnServer: true,
        message: delivery.error,
      });
      return;
    }

    res.status(502).json({
      error: delivery.error || 'টেলিগ্রামে ভিডিও পাঠাতে ব্যর্থ হয়েছে। আবার চেষ্টা করুন।',
    });
    return;
  }

  const finalizeTx = db.transaction(() => {
    const updateRes = db
      .prepare(`
        UPDATE unlock_sessions
        SET status = 'delivered', delivered_at = ?, telegram_message_id = ?
        WHERE id = ? AND delivered_at IS NULL
      `)
      .run(nowIso, delivery.messageId || null, session.id);

    if (updateRes.changes > 0) {
      db.prepare('UPDATE videos SET unlock_count = unlock_count + 1 WHERE id = ?').run(video.id);
      db.prepare('UPDATE users SET total_unlocks = total_unlocks + 1 WHERE telegram_id = ?').run(
        session.telegram_user_id
      );
    }
  });
  finalizeTx();

  res.json({
    ok: true,
    mode: 'telegram',
    verifiedOnServer: true,
    messageId: delivery.messageId,
    message: `অভিনন্দন! আপনার ${session.required_steps}টি ধাপ যাচাই হয়েছে এবং ভিডিওটি সরাসরি আপনার টেলিগ্রাম চ্যাটে পাঠানো হয়েছে।`,
  });
});

// ==================== Admin Auth ====================

app.get('/api/admin/auth/status', (req, res) => {
  const envOverride = Boolean((process.env.ADMIN_PASSWORD || '').trim());
  const accountCount = (db.prepare('SELECT COUNT(*) as cnt FROM admin_accounts').get() as { cnt: number }).cnt;
  const admin = extractBearerAdmin(req);
  res.json({
    configured: envOverride || accountCount > 0,
    envOverride,
    authenticated: Boolean(admin),
    admin: admin ? { username: admin.username, displayName: admin.displayName } : null,
  });
});

app.post('/api/admin/auth/claim', sensitiveActionLimiter, (req, res) => {
  if ((process.env.ADMIN_PASSWORD || '').trim()) {
    res.status(403).json({ error: 'সার্ভার এনভায়রনমেন্টে ADMIN_PASSWORD আগে থেকেই সেট করা আছে।' });
    return;
  }
  const accountCount = (db.prepare('SELECT COUNT(*) as cnt FROM admin_accounts').get() as { cnt: number }).cnt;
  if (accountCount > 0) {
    res.status(403).json({ error: 'অ্যাডমিন অ্যাকাউন্ট ইতিমধ্যেই তৈরি করা হয়েছে।' });
    return;
  }

  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const displayName = String(req.body?.displayName || 'প্রধান অ্যাডমিন').trim() || 'প্রধান অ্যাডমিন';

  if (username.length < 3 || username.length > 40 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
    res.status(400).json({ error: 'ইউজারনেম ৩ থেকে ৪০ অক্ষরের মধ্যে (ইংরেজি অক্ষর/সংখ্যা) হতে হবে।' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' });
    return;
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  const claimTx = db.transaction(() => {
    const check = (db.prepare('SELECT COUNT(*) as cnt FROM admin_accounts').get() as { cnt: number }).cnt;
    if (check > 0) return false;
    db.prepare(`
      INSERT INTO admin_accounts (username, password_hash, display_name, created_at, last_login_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(username, passwordHash, displayName, now, now);
    return true;
  });

  if (!claimTx()) {
    res.status(403).json({ error: 'অ্যাডমিন অ্যাকাউন্ট ইতিমধ্যেই তৈরি হয়েছে।' });
    return;
  }

  const token = signToken({ role: 'admin', username, displayName }, 60 * 60 * 12);
  res.json({ ok: true, token, admin: { username, displayName } });
});

app.post('/api/admin/auth/login', sensitiveActionLimiter, (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const envPass = (process.env.ADMIN_PASSWORD || '').trim();

  if (envPass) {
    if (!timingSafeEqualString(password, envPass)) {
      res.status(401).json({ error: 'ভুল অ্যাডমিন পাসওয়ার্ড।' });
      return;
    }
    const adminName = username || 'admin';
    const token = signToken({ role: 'admin', username: adminName, displayName: 'প্রধান অ্যাডমিন' }, 60 * 60 * 12);
    res.json({ ok: true, token, admin: { username: adminName, displayName: 'প্রধান অ্যাডমিন' } });
    return;
  }

  const account = db
    .prepare('SELECT * FROM admin_accounts WHERE username = ?')
    .get(username) as AdminAccountRecord | undefined;

  if (!account || !verifyPassword(password, account.password_hash)) {
    res.status(401).json({ error: 'ইউজারনেম বা পাসওয়ার্ড সঠিক নয়।' });
    return;
  }

  db.prepare('UPDATE admin_accounts SET last_login_at = ? WHERE id = ?').run(new Date().toISOString(), account.id);
  const token = signToken(
    { role: 'admin', username: account.username, displayName: account.display_name },
    60 * 60 * 12
  );
  res.json({
    ok: true,
    token,
    admin: { username: account.username, displayName: account.display_name },
  });
});

// ==================== Protected Admin Routes ====================

app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  res.json({
    stats: getAdminStats(),
    videos: listVideos(false),
    adSettings: getAdSettings(),
    botStatus: getBotStatus(),
  });
});

app.post('/api/admin/videos', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
  const title = String(req.body?.title || '').trim();
  const subtitle = String(req.body?.subtitle || '').trim();
  const description = String(req.body?.description || '').trim();
  const fileId = String(req.body?.fileId || '').trim();
  const thumbnailUrl = String(req.body?.thumbnailUrl || '').trim();
  const durationSeconds = Number(req.body?.durationSeconds || 0);
  const isEnabled = req.body?.isEnabled !== false;

  if (!title) {
    res.status(400).json({ error: 'ভিডিওর শিরোনাম লিখুন।' });
    return;
  }
  if (!fileId) {
    res.status(400).json({ error: 'টেলিগ্রাম file_id প্রদান করুন।' });
    return;
  }
  if (!isSafeHttpUrl(thumbnailUrl, true)) {
    res.status(400).json({ error: 'থাম্বনেইল লিংকটি বৈধ http/https বা লোকাল অ্যাসেট হতে হবে।' });
    return;
  }

  const created = createVideoRecord({
    title,
    subtitle,
    description,
    thumbnailUrl,
    durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : 0,
    fileId,
    uploadedByTelegramId: req.admin?.username || 'admin',
    isEnabled,
  });

  res.status(201).json({ ok: true, video: created });
});

app.post('/api/admin/videos/upload', requireAdmin, upload.single('videoFile'), async (req: AuthenticatedRequest, res: Response) => {
  const title = String(req.body?.title || '').trim();
  const subtitle = String(req.body?.subtitle || '').trim();
  const description = String(req.body?.description || '').trim();
  const thumbnailUrl = String(req.body?.thumbnailUrl || '').trim();
  const durationSeconds = Number(req.body?.durationSeconds || 0);

  if (!req.file) {
    res.status(400).json({ error: 'ভিডিও ফাইল নির্বাচন করুন।' });
    return;
  }
  if (!title) {
    res.status(400).json({ error: 'ভিডিওর শিরোনাম লিখুন।' });
    return;
  }
  if (!isSafeHttpUrl(thumbnailUrl, true)) {
    res.status(400).json({ error: 'থাম্বনেইল URL বৈধ নয়।' });
    return;
  }

  const uploaded = await uploadVideoFileToTelegramStorage({
    buffer: req.file.buffer,
    filename: req.file.originalname || 'video.mp4',
    title,
  });

  if (!uploaded.ok || !uploaded.fileId) {
    res.status(400).json({ error: uploaded.error || 'টেলিগ্রামে ভিডিও আপলোড ব্যর্থ হয়েছে।' });
    return;
  }

  const created = createVideoRecord({
    title,
    subtitle,
    description,
    thumbnailUrl,
    thumbnailFileId: uploaded.thumbnailFileId || '',
    durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : 0,
    fileId: uploaded.fileId,
    fileUniqueId: uploaded.fileUniqueId || '',
    fileSize: uploaded.fileSize || req.file.size,
    mimeType: req.file.mimetype || 'video/mp4',
    uploadedByTelegramId: req.admin?.username || 'admin',
    sourceChatId: uploaded.sourceChatId || '',
    sourceMessageId: uploaded.sourceMessageId || 0,
    isEnabled: true,
  });

  res.status(201).json({ ok: true, video: created });
});

app.put('/api/admin/videos/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'সঠিক ভিডিও আইডি প্রয়োজন।' });
    return;
  }

  const thumbnailUrl = req.body?.thumbnailUrl !== undefined ? String(req.body.thumbnailUrl).trim() : undefined;
  if (thumbnailUrl !== undefined && !isSafeHttpUrl(thumbnailUrl, true)) {
    res.status(400).json({ error: 'থাম্বনেইল URL বৈধ নয়।' });
    return;
  }

  const title = req.body?.title !== undefined ? String(req.body.title).trim() : undefined;
  if (title !== undefined && !title) {
    res.status(400).json({ error: 'শিরোনাম খালি রাখা যাবে না।' });
    return;
  }

  const updated = updateVideoRecord(id, {
    title,
    subtitle: req.body?.subtitle !== undefined ? String(req.body.subtitle) : undefined,
    description: req.body?.description !== undefined ? String(req.body.description) : undefined,
    thumbnailUrl,
    durationSeconds: req.body?.durationSeconds !== undefined ? Number(req.body.durationSeconds) : undefined,
    fileId: req.body?.fileId !== undefined ? String(req.body.fileId) : undefined,
    isEnabled: req.body?.isEnabled !== undefined ? Boolean(req.body.isEnabled) : undefined,
  });

  if (!updated) {
    res.status(404).json({ error: 'ভিডিও খুঁজে পাওয়া যায়নি।' });
    return;
  }

  res.json({ ok: true, video: updated });
});

app.patch('/api/admin/videos/:id/toggle', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const existing = getVideoById(id);
  if (!existing) {
    res.status(404).json({ error: 'ভিডিও খুঁজে পাওয়া যায়নি।' });
    return;
  }
  const updated = updateVideoRecord(id, { isEnabled: existing.is_enabled !== 1 });
  res.json({ ok: true, video: updated });
});

app.delete('/api/admin/videos/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const deleted = deleteVideoRecord(id);
  if (!deleted) {
    res.status(404).json({ error: 'ভিডিও খুঁজে পাওয়া যায়নি।' });
    return;
  }
  res.json({ ok: true });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const ad1Url = String(req.body?.ad1_url ?? '');
  const ad2Url = String(req.body?.ad2_url ?? '');
  const ad1ScriptUrl = String(req.body?.ad1_script_url ?? '');
  const ad2ScriptUrl = String(req.body?.ad2_script_url ?? '');
  const privateGroupId = String(req.body?.private_group_id ?? '').trim();
  const extraAdUrls = String(req.body?.extra_ad_urls ?? '').trim();

  if (!isSafeHttpUrl(ad1Url, false) || !isSafeHttpUrl(ad2Url, false)) {
    res.status(400).json({ error: 'বিজ্ঞাপনের গন্তব্য URL অবশ্যই বৈধ http/https লিংক হতে হবে।' });
    return;
  }
  if (!isStrictHttpsUrl(ad1ScriptUrl) || !isStrictHttpsUrl(ad2ScriptUrl)) {
    res.status(400).json({ error: 'অফিশিয়াল অ্যাড স্ক্রিপ্ট URL অবশ্যই https:// দিয়ে শুরু হতে হবে।' });
    return;
  }
  if (privateGroupId && !/^-?\d{5,25}$/.test(privateGroupId)) {
    res.status(400).json({ error: 'Private Group ID অবশ্যই বৈধ সংখ্যাসূচক চ্যাট আইডি (যেমন -100...) হতে হবে।' });
    return;
  }
  if (extraAdUrls) {
    const urls = extraAdUrls
      .split(/[\n,]+/)
      .map((u) => u.trim())
      .filter(Boolean);
    for (const u of urls) {
      if (!isSafeHttpUrl(u, false)) {
        res.status(400).json({ error: `অতিরিক্ত বিজ্ঞাপনের URL বৈধ নয়: ${u}` });
        return;
      }
    }
  }

  const updated = updateAdSettings({
    ad1_name: req.body?.ad1_name !== undefined ? String(req.body.ad1_name) : undefined,
    ad1_id: req.body?.ad1_id !== undefined ? String(req.body.ad1_id) : undefined,
    ad1_url: ad1Url,
    ad1_script_url: ad1ScriptUrl,
    ad1_enabled: req.body?.ad1_enabled ? 1 : 0,
    ad2_name: req.body?.ad2_name !== undefined ? String(req.body.ad2_name) : undefined,
    ad2_id: req.body?.ad2_id !== undefined ? String(req.body.ad2_id) : undefined,
    ad2_url: ad2Url,
    ad2_script_url: ad2ScriptUrl,
    ad2_enabled: req.body?.ad2_enabled ? 1 : 0,
    countdown_seconds: req.body?.countdown_seconds !== undefined ? Number(req.body.countdown_seconds) : undefined,
    unlock_steps: req.body?.unlock_steps !== undefined ? Number(req.body.unlock_steps) : undefined,
    private_group_id: privateGroupId,
    extra_ad_urls: extraAdUrls,
  });

  res.json({ ok: true, adSettings: updated });
});

app.post('/api/admin/test-link', requireAdmin, (req, res) => {
  const videoId = Number(req.body?.videoId);
  const telegramUserId = String(req.body?.telegramUserId || '').trim();
  if (!Number.isInteger(videoId) || !getVideoById(videoId)) {
    res.status(400).json({ error: 'সঠিক ভিডিও নির্বাচন করুন।' });
    return;
  }
  if (!/^\d{5,20}$/.test(telegramUserId)) {
    res.status(400).json({ error: 'সঠিক সংখ্যাসূচক টেলিগ্রাম ইউজার আইডি লিখুন।' });
    return;
  }
  const fullUrl = buildSignedVerificationUrl(videoId, telegramUserId);
  const parsed = new URL(fullUrl);
  res.json({
    ok: true,
    fullUrl,
    relativeUrl: `${parsed.pathname}${parsed.search}`,
  });
});

app.post('/api/admin/broadcast', requireAdmin, async (req, res) => {
  const message = String(req.body?.message || '').trim();
  if (!message) {
    res.status(400).json({ error: 'ঘোষণার বার্তা লিখুন।' });
    return;
  }
  const result = await broadcastToAllUsers(message);
  res.json({ ok: true, ...result });
});

async function startServer() {
  await startTelegramBot();

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });

  const shutdown = () => {
    stopTelegramBot();
    server.close(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
