import { Markup, Telegraf } from 'telegraf';
import {
  clearPendingUpload,
  createVideoRecord,
  db,
  deleteVideoRecord,
  getAdSettings,
  getAdminStats,
  getPendingUpload,
  getUnlockSessionById,
  getVideoById,
  listAllTelegramUserIds,
  listVideos,
  setPendingUpload,
  updateAdSettings,
  updateVideoRecord,
  upsertTelegramUser,
  type VideoRecord,
} from './db.ts';
import { signTelegramLink } from './security.ts';

export interface BotStatusInfo {
  configured: boolean;
  connected: boolean;
  username: string;
  firstName: string;
  botId: string;
  lastError: string;
}

let botInstance: Telegraf | null = null;
const botStatus: BotStatusInfo = {
  configured: false,
  connected: false,
  username: '',
  firstName: '',
  botId: '',
  lastError: '',
};

function getAppBaseUrl(): string {
  const raw = process.env.APP_URL || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

function getAdminTelegramIds(): Set<string> {
  const set = new Set<string>();
  const singleAdmin = (process.env.ADMIN_ID || '').trim();
  if (singleAdmin) set.add(singleAdmin);

  const rawList = process.env.ADMIN_TELEGRAM_IDS || '';
  for (const part of rawList.split(',')) {
    const trimmed = part.trim();
    if (trimmed) set.add(trimmed);
  }
  return set;
}

function isTelegramAdmin(telegramId: string, dbIsAdmin = 0): boolean {
  if (dbIsAdmin === 1) return true;
  const adminIds = getAdminTelegramIds();
  return adminIds.has(telegramId);
}

function getConfiguredPrivateGroupIds(): Set<string> {
  const set = new Set<string>();
  for (const val of [
    process.env.PRIVATE_GROUP_ID,
    process.env.TELEGRAM_STORAGE_CHAT_ID,
    getAdSettings().private_group_id,
  ]) {
    const trimmed = (val || '').trim();
    if (trimmed) set.add(trimmed);
  }
  return set;
}

function isConfiguredPrivateGroup(chatId: string | number): boolean {
  return getConfiguredPrivateGroupIds().has(String(chatId));
}

export function buildSignedVerificationUrl(videoId: number, tgUserId: string): string {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 6; // 6 hours validity
  const sig = signTelegramLink(videoId, tgUserId, exp);
  return `${getAppBaseUrl()}/unlock/${videoId}?tg=${encodeURIComponent(tgUserId)}&exp=${exp}&sig=${encodeURIComponent(sig)}`;
}

function escapeMarkdown(input: string): string {
  return input.replace(/([_*`\[])/g, '\\$1');
}

function formatBanglaDate(isoDate: string): string {
  try {
    return new Date(isoDate).toLocaleDateString('bn-BD', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return isoDate.slice(0, 10);
  }
}

function buildWatchButtonKeyboard(verificationUrl: string) {
  if (verificationUrl.startsWith('https://')) {
    return Markup.inlineKeyboard([[Markup.button.webApp('🎬 ভিডিও দেখুন', verificationUrl)]]);
  }
  return Markup.inlineKeyboard([[Markup.button.url('🎬 ভিডিও দেখুন', verificationUrl)]]);
}

async function sendVideoCardMessage(
  ctx: {
    reply: (text: string, extra?: Record<string, unknown>) => Promise<unknown>;
    replyWithPhoto?: (photo: string, extra?: Record<string, unknown>) => Promise<unknown>;
  },
  video: VideoRecord,
  tgUserId: string,
  indexLabel?: number
): Promise<void> {
  const verificationUrl = buildSignedVerificationUrl(video.id, tgUserId);
  const durationLabel =
    video.duration_seconds > 0
      ? `⏱ সময়কাল: ${Math.floor(video.duration_seconds / 60)}:${String(video.duration_seconds % 60).padStart(2, '0')}\n`
      : '';
  const prefix = indexLabel ? `ভিডিও ${indexLabel}: ` : '🎬 ';

  const text =
    `${prefix}*${escapeMarkdown(video.title)}*\n` +
    (video.description ? `${escapeMarkdown(video.description)}\n` : '') +
    durationLabel +
    `📅 আপলোড: ${formatBanglaDate(video.created_at)}\n` +
    `🔓 নিচের বাটনে ক্লিক করে ধাপগুলো সম্পন্ন করুন।`;

  const keyboard = buildWatchButtonKeyboard(verificationUrl);

  if (video.thumbnail_file_id && ctx.replyWithPhoto) {
    try {
      await ctx.replyWithPhoto(video.thumbnail_file_id, {
        caption: text,
        parse_mode: 'Markdown',
        ...keyboard,
      });
      return;
    } catch {
      // Fallback to text card
    }
  }

  await ctx.reply(text, {
    parse_mode: 'Markdown',
    ...keyboard,
  });
}

export async function broadcastToAllUsers(messageText: string): Promise<{
  total: number;
  sent: number;
  failed: number;
}> {
  if (!botInstance || !botStatus.connected) {
    return { total: 0, sent: 0, failed: 0 };
  }
  const userIds = listAllTelegramUserIds();
  let sent = 0;
  let failed = 0;

  for (const tgId of userIds) {
    try {
      await botInstance.telegram.sendMessage(tgId, `📢 *ঘোষণা*\n\n${escapeMarkdown(messageText)}`, {
        parse_mode: 'Markdown',
      });
      sent += 1;
    } catch {
      failed += 1;
    }
  }

  return { total: userIds.length, sent, failed };
}

export async function getTelegramThumbnailStreamUrl(fileId: string): Promise<string | null> {
  if (!botInstance || !botStatus.connected || !fileId) return null;
  try {
    const link = await botInstance.telegram.getFileLink(fileId);
    return link.toString();
  } catch {
    return null;
  }
}

export async function startTelegramBot(): Promise<BotStatusInfo> {
  const token = (process.env.BOT_TOKEN || '').trim();
  if (!token) {
    botStatus.configured = false;
    botStatus.connected = false;
    botStatus.lastError = 'BOT_TOKEN সেট করা হয়নি';
    return botStatus;
  }

  botStatus.configured = true;
  const bot = new Telegraf(token);

  bot.catch((err) => {
    console.error('Telegram Bot runtime error:', err);
  });

  bot.start(async (ctx) => {
    try {
      const from = ctx.from;
      const tgId = String(from.id);
      const adminFlag = isTelegramAdmin(tgId);
      upsertTelegramUser({
        telegramId: tgId,
        username: from.username || '',
        firstName: from.first_name || '',
        lastName: from.last_name || '',
        isAdmin: adminFlag,
      });

      const payload = (ctx.startPayload || '').trim();

      // Handle deferred delivery if user hadn't started bot before unlocking
      if (payload.startsWith('deliver_')) {
        const sessionId = payload.replace('deliver_', '').trim();
        const session = getUnlockSessionById(sessionId);
        if (!session) {
          await ctx.reply('দুঃখিত, আনলক সেশনটি খুঁজে পাওয়া যায়নি।');
          return;
        }
        if (session.telegram_message_id) {
          await ctx.reply('এই ভিডিওটি ইতিমধ্যেই আপনার চ্যাটে পাঠানো হয়েছে।');
          return;
        }
        if (session.status !== 'completed' && session.status !== 'delivered') {
          await ctx.reply('ভিডিওটি পেতে অনুগ্রহ করে আগে সবগুলো ধাপ সম্পন্ন করুন।');
          return;
        }
        const video = getVideoById(session.video_id);
        if (!video) {
          await ctx.reply('ভিডিওটি ডাটাবেসে পাওয়া যায়নি।');
          return;
        }
        const delivery = await deliverVideoToTelegram({
          telegramUserId: tgId,
          video,
          sessionId: session.id,
        });
        if (delivery.ok) {
          db.prepare(
            "UPDATE unlock_sessions SET status = 'delivered', delivered_at = ?, telegram_message_id = ?, telegram_user_id = ? WHERE id = ?"
          ).run(new Date().toISOString(), delivery.messageId || null, tgId, session.id);
          db.prepare('UPDATE videos SET unlock_count = unlock_count + 1 WHERE id = ?').run(video.id);
          db.prepare('UPDATE users SET total_unlocks = total_unlocks + 1 WHERE telegram_id = ?').run(tgId);
        } else {
          await ctx.reply(delivery.error || 'ভিডিও পাঠানো যায়নি।');
        }
        return;
      }

      if (payload.startsWith('video_')) {
        const videoId = Number(payload.replace('video_', ''));
        const video = Number.isFinite(videoId) ? getVideoById(videoId) : undefined;
        if (!video || video.is_enabled !== 1) {
          await ctx.reply('দুঃখিত, এই ভিডিওটি বর্তমানে পাওয়া যাচ্ছে না অথবা বন্ধ রয়েছে।');
          return;
        }
        await sendVideoCardMessage(ctx, video, tgId);
        return;
      }

      const videos = listVideos(true);
      await ctx.reply(
        `স্বাগতম ${from.first_name || 'বন্ধু'}!\n` +
          `আমাদের ভিডিও শেয়ারিং বটে আপনাকে স্বাগতম।\n\n` +
          `নিচের তালিকা থেকে যেকোনো ভিডিওর নিচে থাকা "🎬 ভিডিও দেখুন" বাটনে ক্লিক করে ভিডিওটি আনলক করুন।` +
          (adminFlag
            ? `\n\n👑 অ্যাডমিন মেনু:\n/upload — ভিডিও আপলোড\n/setgroup — প্রাইভেট গ্রুপ সংযুক্ত করুন\n/videos — সব ভিডিও\n/delete — ভিডিও ডিলিট\n/stats — পরিসংখ্যান\n/broadcast — ঘোষণা`
            : '')
      );

      if (videos.length === 0) {
        await ctx.reply('এখনো কোনো ভিডিও প্রকাশ করা হয়নি। অনুগ্রহ করে পরে আবার চেষ্টা করুন।');
        return;
      }

      for (let i = 0; i < Math.min(videos.length, 15); i++) {
        await sendVideoCardMessage(ctx, videos[i], tgId, i + 1);
      }
    } catch (err) {
      console.error('Error in /start handler:', err);
    }
  });

  bot.command('videos', async (ctx) => {
    try {
      const tgId = String(ctx.from.id);
      upsertTelegramUser({
        telegramId: tgId,
        username: ctx.from.username || '',
        firstName: ctx.from.first_name || '',
        lastName: ctx.from.last_name || '',
        isAdmin: isTelegramAdmin(tgId),
      });

      const videos = listVideos(true);
      if (videos.length === 0) {
        await ctx.reply('বর্তমানে কোনো সক্রিয় ভিডিও নেই।');
        return;
      }

      for (let i = 0; i < Math.min(videos.length, 15); i++) {
        await sendVideoCardMessage(ctx, videos[i], tgId, i + 1);
      }
    } catch (err) {
      console.error('Error in /videos handler:', err);
    }
  });

  bot.command('myid', async (ctx) => {
    await ctx.reply(`আপনার টেলিগ্রাম ইউজার আইডি: \`${ctx.from.id}\``, {
      parse_mode: 'Markdown',
    });
  });

  bot.command('groupid', async (ctx) => {
    await ctx.reply(`এই চ্যাট/গ্রুপের আইডি: \`${ctx.chat.id}\``, {
      parse_mode: 'Markdown',
    });
  });

  bot.command('setgroup', async (ctx) => {
    const tgId = String(ctx.from.id);
    if (!isTelegramAdmin(tgId)) {
      await ctx.reply('দুঃখিত, শুধুমাত্র অ্যাডমিন প্রাইভেট গ্রুপ সেট করতে পারবেন।');
      return;
    }
    const textArg = ('text' in ctx.message ? ctx.message.text : '')
      .replace(/^\/setgroup(@\w+)?\s*/i, '')
      .trim();
    if (textArg) {
      if (!/^-?\d{5,25}$/.test(textArg)) {
        await ctx.reply('সঠিক গ্রুপ/চ্যানেল আইডি দিন (যেমন: `/setgroup -1001234567890`)।', {
          parse_mode: 'Markdown',
        });
        return;
      }
      updateAdSettings({ private_group_id: textArg });
      await ctx.reply(
        `✅ প্রাইভেট গ্রুপ/চ্যানেল (${textArg}) সফলভাবে ভিডিও স্টোরেজ হিসেবে সংযুক্ত হয়েছে!`
      );
      return;
    }

    const chatId = String(ctx.chat.id);
    if (ctx.chat.type === 'private') {
      await ctx.reply('এই কমান্ডটি আপনার প্রাইভেট গ্রুপ বা চ্যানেলে গিয়ে দিন, অথবা `/setgroup -100...` লিখুন।', {
        parse_mode: 'Markdown',
      });
      return;
    }
    updateAdSettings({ private_group_id: chatId });
    await ctx.reply(
      `✅ এই প্রাইভেট গ্রুপ (${chatId}) সফলভাবে ভিডিও স্টোরেজ হিসেবে সংযুক্ত হয়েছে!\n\nএখন এই গ্রুপে কোনো ভিডিও পোস্ট করলেই বট স্বয়ংক্রিয়ভাবে সেটি সেভ ও পাবলিশ করবে।`
    );
  });

  bot.command('cancel', async (ctx) => {
    clearPendingUpload(String(ctx.from.id));
    await ctx.reply('চলমান প্রক্রিয়া বাতিল করা হয়েছে।');
  });

  bot.command('upload', async (ctx) => {
    const tgId = String(ctx.from.id);
    const user = upsertTelegramUser({
      telegramId: tgId,
      username: ctx.from.username || '',
      firstName: ctx.from.first_name || '',
      lastName: ctx.from.last_name || '',
    });

    if (!isTelegramAdmin(tgId, user.is_admin)) {
      await ctx.reply(
        `দুঃখিত, এই কমান্ডটি শুধুমাত্র অ্যাডমিনের জন্য।\nআপনার আইডি (${tgId}) ADMIN_ID-এ সেট করুন।`
      );
      return;
    }

    setPendingUpload({
      telegram_user_id: tgId,
      mode: 'awaiting_video',
      file_id: '',
      file_unique_id: '',
      file_size: 0,
      mime_type: 'video/mp4',
      duration_seconds: 0,
      thumbnail_file_id: '',
    });

    await ctx.reply(
      '📤 নতুন ভিডিও আপলোড শুরু হয়েছে!\n\n' +
        'এখন সরাসরি এই চ্যাটে অথবা সংযুক্ত প্রাইভেট গ্রুপে ভিডিও ফাইল পাঠান।\n' +
        '(বাতিল করতে /cancel লিখুন)'
    );
  });

  bot.command('stats', async (ctx) => {
    const tgId = String(ctx.from.id);
    const user = upsertTelegramUser({
      telegramId: tgId,
      username: ctx.from.username || '',
      firstName: ctx.from.first_name || '',
      lastName: ctx.from.last_name || '',
    });

    if (!isTelegramAdmin(tgId, user.is_admin)) {
      await ctx.reply('দুঃখিত, এই কমান্ডটি শুধুমাত্র অ্যাডমিনদের জন্য।');
      return;
    }

    const stats = getAdminStats();
    const videos = listVideos(false).slice(0, 5);
    const topLines = videos
      .map((v, i) => `${i + 1}. ${v.title} — ${v.unlock_count} আনলক`)
      .join('\n');

    await ctx.reply(
      `📊 *বটের লাইভ পরিসংখ্যান*\n\n` +
        `🎬 মোট ভিডিও: ${stats.totalVideos}টি (সক্রিয়: ${stats.activeVideos}টি)\n` +
        `👥 মোট ইউজার: ${stats.totalUsers} জন\n` +
        `🔓 মোট ভিডিও আনলক: ${stats.totalUnlocks} বার\n` +
        `✅ সফল ডেলিভারি সেশন: ${stats.deliveredSessions}টি\n\n` +
        (topLines ? `*ভিডিও ভিত্তিক তথ্য:*\n${escapeMarkdown(topLines)}` : ''),
      { parse_mode: 'Markdown' }
    );
  });

  bot.command('delete', async (ctx) => {
    const tgId = String(ctx.from.id);
    const user = upsertTelegramUser({
      telegramId: tgId,
      username: ctx.from.username || '',
      firstName: ctx.from.first_name || '',
      lastName: ctx.from.last_name || '',
    });

    if (!isTelegramAdmin(tgId, user.is_admin)) {
      await ctx.reply('দুঃখিত, এই কমান্ডটি শুধুমাত্র অ্যাডমিনদের জন্য।');
      return;
    }

    const text = (ctx.message.text || '').trim();
    const parts = text.split(/\s+/);
    if (parts.length >= 2 && /^\d+$/.test(parts[1])) {
      const vidId = Number(parts[1]);
      const ok = deleteVideoRecord(vidId);
      await ctx.reply(ok ? `🗑 ভিডিও #${vidId} ডিলিট করা হয়েছে।` : `ভিডিও #${vidId} খুঁজে পাওয়া যায়নি।`);
      return;
    }

    const videos = listVideos(false);
    if (videos.length === 0) {
      await ctx.reply('ডিলিট করার মতো কোনো ভিডিও নেই।');
      return;
    }

    const buttons = videos.slice(0, 10).map((v) => [
      Markup.button.callback(`🗑 #${v.id} — ${v.title.slice(0, 32)}`, `del:${v.id}`),
    ]);

    await ctx.reply('কোন ভিডিওটি ডিলিট করতে চান নির্বাচন করুন:', Markup.inlineKeyboard(buttons));
  });

  bot.command('broadcast', async (ctx) => {
    const tgId = String(ctx.from.id);
    const user = upsertTelegramUser({
      telegramId: tgId,
      username: ctx.from.username || '',
      firstName: ctx.from.first_name || '',
      lastName: ctx.from.last_name || '',
    });

    if (!isTelegramAdmin(tgId, user.is_admin)) {
      await ctx.reply('দুঃখিত, এই কমান্ডটি শুধুমাত্র অ্যাডমিনদের জন্য।');
      return;
    }

    const messageArg = (ctx.message.text || '').replace(/^\/broadcast\s*/i, '').trim();
    if (!messageArg) {
      setPendingUpload({
        telegram_user_id: tgId,
        mode: 'awaiting_broadcast',
        file_id: '',
        file_unique_id: '',
        file_size: 0,
        mime_type: '',
        duration_seconds: 0,
        thumbnail_file_id: '',
      });
      await ctx.reply(
        '📢 সব ইউজারকে পাঠানোর জন্য এখন আপনার ঘোষণাটি লিখুন (বাতিল করতে /cancel লিখুন):'
      );
      return;
    }

    await ctx.reply('⏳ ঘোষণা পাঠানো হচ্ছে...');
    const res = await broadcastToAllUsers(messageArg);
    await ctx.reply(`✅ ব্রডকাস্ট সম্পন্ন!\nমোট ইউজার: ${res.total}\nসফল: ${res.sent}\nব্যর্থ: ${res.failed}`);
  });

  bot.command('help', async (ctx) => {
    const tgId = String(ctx.from.id);
    const admin = isTelegramAdmin(tgId);
    let msg =
      `📌 কমান্ড তালিকা:\n` +
      `/start - বট চালু করুন এবং ভিডিও দেখুন\n` +
      `/videos - সব ভিডিওর তালিকা দেখুন\n` +
      `/myid - আপনার টেলিগ্রাম আইডি জানুন\n`;
    if (admin) {
      msg +=
        `\n👑 অ্যাডমিন কমান্ড:\n` +
        `/upload - ভিডিও আপলোড শুরু করুন\n` +
        `/setgroup - প্রাইভেট গ্রুপ সংযুক্ত করুন\n` +
        `/groupid - গ্রুপের আইডি দেখুন\n` +
        `/delete - ভিডিও ডিলিট করুন\n` +
        `/stats - পরিসংখ্যান দেখুন\n` +
        `/broadcast - ঘোষণা পাঠান\n` +
        `/settitle <ID> <নতুন শিরোনাম> - শিরোনাম পরিবর্তন করুন`;
    }
    await ctx.reply(msg);
  });

  bot.command('settitle', async (ctx) => {
    const tgId = String(ctx.from.id);
    const user = upsertTelegramUser({
      telegramId: tgId,
      username: ctx.from.username || '',
      firstName: ctx.from.first_name || '',
      lastName: ctx.from.last_name || '',
    });

    if (!isTelegramAdmin(tgId, user.is_admin)) {
      await ctx.reply('দুঃখিত, এই কমান্ডটি শুধুমাত্র অ্যাডমিনদের জন্য।');
      return;
    }

    const text = ctx.message.text || '';
    const match = text.match(/^\/settitle\s+(\d+)\s+(.+)$/s);
    if (!match) {
      await ctx.reply('ব্যবহার: /settitle <ভিডিও_আইডি> <নতুন শিরোনাম>');
      return;
    }
    const videoId = Number(match[1]);
    const newTitle = match[2].trim();
    const updated = updateVideoRecord(videoId, { title: newTitle });
    if (!updated) {
      await ctx.reply(`ভিডিও আইডি #${videoId} খুঁজে পাওয়া যায়নি।`);
      return;
    }
    await ctx.reply(`✅ ভিডিও #${videoId}-এর শিরোনাম আপডেট করা হয়েছে:\n${updated.title}`);
  });

  // Handle videos sent in Private DM OR Private Group
  bot.on('video', async (ctx) => {
    try {
      const tgId = String(ctx.from.id);
      const chatId = String(ctx.chat.id);
      const isPrivateDm = ctx.chat.type === 'private';
      const inPrivateGroup = isConfiguredPrivateGroup(chatId);

      const user = upsertTelegramUser({
        telegramId: tgId,
        username: ctx.from.username || '',
        firstName: ctx.from.first_name || '',
        lastName: ctx.from.last_name || '',
      });

      if (!inPrivateGroup && !isTelegramAdmin(tgId, user.is_admin)) {
        if (isPrivateDm) {
          await ctx.reply(
            `দুঃখিত, শুধুমাত্র অনুমোদিত অ্যাডমিনরা ভিডিও আপলোড করতে পারবেন।\nআপনার আইডি (${tgId}) ADMIN_ID-এ যোগ করুন।`
          );
        }
        return;
      }

      const videoMsg = ctx.message.video;
      const thumbFileId = videoMsg.thumbnail?.file_id || '';
      const caption = (ctx.message.caption || '').trim();

      // In Private Group or when caption is provided: publish immediately
      if (!isPrivateDm || caption) {
        const lines = caption.split('\n').map((l) => l.trim()).filter(Boolean);
        const title =
          lines[0] ||
          videoMsg.file_name?.replace(/\.[^/.]+$/, '') ||
          `নতুন ভিডিও (${formatBanglaDate(new Date().toISOString())})`;
        const description = lines.slice(1).join('\n') || 'টেলিগ্রাম বটের মাধ্যমে আপলোডকৃত ভিডিও।';

        const created = createVideoRecord({
          title,
          description,
          durationSeconds: videoMsg.duration || 0,
          thumbnailFileId: thumbFileId,
          fileId: videoMsg.file_id,
          fileUniqueId: videoMsg.file_unique_id || '',
          fileSize: videoMsg.file_size || 0,
          mimeType: videoMsg.mime_type || 'video/mp4',
          uploadedByTelegramId: tgId,
          sourceChatId: chatId,
          sourceMessageId: ctx.message.message_id,
          isEnabled: true,
        });
        clearPendingUpload(tgId);

        const verificationUrl = buildSignedVerificationUrl(created.id, tgId);
        await ctx.reply(
          `✅ ভিডিও সফলভাবে সংরক্ষণ ও প্রকাশিত হয়েছে!\n\n` +
            `🆔 আইডি: ${created.id}\n` +
            `🎬 শিরোনাম: ${created.title}\n` +
            `সব ইউজার এখন পাবলিক লিস্টে দেখতে পাবে।`,
          buildWatchButtonKeyboard(verificationUrl)
        );
        return;
      }

      // Interactive 2-step mobile upload in Private DM
      setPendingUpload({
        telegram_user_id: tgId,
        mode: 'awaiting_title',
        file_id: videoMsg.file_id,
        file_unique_id: videoMsg.file_unique_id || '',
        file_size: videoMsg.file_size || 0,
        mime_type: videoMsg.mime_type || 'video/mp4',
        duration_seconds: videoMsg.duration || 0,
        thumbnail_file_id: thumbFileId,
      });

      await ctx.reply(
        '✅ ভিডিও ফাইল গ্রহণ করা হয়েছে!\n\n' +
          'এখন অনুগ্রহ করে এই ভিডিওটির শিরোনাম (নাম) লিখুন:\n' +
          '(বিস্তারিত বিবরণ দিতে চাইলে দ্বিতীয় লাইনে লিখতে পারেন)'
      );
    } catch (err) {
      console.error('Error handling video upload:', err);
      await ctx.reply('ভিডিও গ্রহণ করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।');
    }
  });

  // Handle Private Channel posts automatically (when bot is admin in a private channel)
  bot.on('channel_post', async (ctx) => {
    try {
      const post = ctx.channelPost;
      const chatId = String(ctx.chat.id);
      if (!isConfiguredPrivateGroup(chatId) && getConfiguredPrivateGroupIds().size > 0) {
        return;
      }

      let fileId = '';
      let fileUniqueId = '';
      let fileSize = 0;
      let mimeType = 'video/mp4';
      let duration = 0;
      let thumbFileId = '';
      let fallbackName = '';
      let caption = '';

      if ('video' in post && post.video) {
        fileId = post.video.file_id;
        fileUniqueId = post.video.file_unique_id || '';
        fileSize = post.video.file_size || 0;
        mimeType = post.video.mime_type || 'video/mp4';
        duration = post.video.duration || 0;
        thumbFileId = post.video.thumbnail?.file_id || '';
        fallbackName = post.video.file_name || '';
        caption = (post.caption || '').trim();
      } else if ('document' in post && post.document && post.document.mime_type?.startsWith('video/')) {
        fileId = post.document.file_id;
        fileUniqueId = post.document.file_unique_id || '';
        fileSize = post.document.file_size || 0;
        mimeType = post.document.mime_type;
        thumbFileId = post.document.thumbnail?.file_id || '';
        fallbackName = post.document.file_name || '';
        caption = (post.caption || '').trim();
      }

      if (!fileId) return;

      const lines = caption.split('\n').map((l) => l.trim()).filter(Boolean);
      const title =
        lines[0] || fallbackName.replace(/\.[^/.]+$/, '') || `চ্যানেল ভিডিও #${post.message_id}`;
      const description = lines.slice(1).join('\n') || 'প্রাইভেট চ্যানেল থেকে প্রকাশিত ভিডিও।';

      createVideoRecord({
        title,
        description,
        durationSeconds: duration,
        thumbnailFileId: thumbFileId,
        fileId,
        fileUniqueId,
        fileSize,
        mimeType,
        uploadedByTelegramId: `channel_${chatId}`,
        sourceChatId: chatId,
        sourceMessageId: post.message_id,
        isEnabled: true,
      });
    } catch (err) {
      console.error('Error handling channel_post video:', err);
    }
  });

  bot.on('document', async (ctx) => {
    try {
      const doc = ctx.message.document;
      if (!doc.mime_type || !doc.mime_type.startsWith('video/')) {
        return;
      }

      const tgId = String(ctx.from.id);
      const chatId = String(ctx.chat.id);
      const isPrivateDm = ctx.chat.type === 'private';
      const inPrivateGroup = isConfiguredPrivateGroup(chatId);

      const user = upsertTelegramUser({
        telegramId: tgId,
        username: ctx.from.username || '',
        firstName: ctx.from.first_name || '',
        lastName: ctx.from.last_name || '',
      });

      if (!inPrivateGroup && !isTelegramAdmin(tgId, user.is_admin)) {
        if (isPrivateDm) {
          await ctx.reply('দুঃখিত, শুধুমাত্র অনুমোদিত অ্যাডমিনরা ভিডিও আপলোড করতে পারবেন।');
        }
        return;
      }

      const thumbFileId = doc.thumbnail?.file_id || '';
      const caption = (ctx.message.caption || '').trim();

      if (!isPrivateDm || caption) {
        const lines = caption.split('\n').map((l) => l.trim()).filter(Boolean);
        const created = createVideoRecord({
          title: lines[0] || doc.file_name?.replace(/\.[^/.]+$/, '') || 'নতুন ভিডিও ডকুমেন্ট',
          description: lines.slice(1).join('\n') || 'টেলিগ্রাম বটের মাধ্যমে আপলোডকৃত ভিডিও।',
          thumbnailFileId: thumbFileId,
          fileId: doc.file_id,
          fileUniqueId: doc.file_unique_id || '',
          fileSize: doc.file_size || 0,
          mimeType: doc.mime_type,
          uploadedByTelegramId: tgId,
          sourceChatId: chatId,
          sourceMessageId: ctx.message.message_id,
          isEnabled: true,
        });
        clearPendingUpload(tgId);

        const verificationUrl = buildSignedVerificationUrl(created.id, tgId);
        await ctx.reply(
          `✅ ভিডিও প্রকাশিত হয়েছে!\n🆔 আইডি: ${created.id}\n🎬 শিরোনাম: ${created.title}`,
          buildWatchButtonKeyboard(verificationUrl)
        );
        return;
      }

      setPendingUpload({
        telegram_user_id: tgId,
        mode: 'awaiting_title',
        file_id: doc.file_id,
        file_unique_id: doc.file_unique_id || '',
        file_size: doc.file_size || 0,
        mime_type: doc.mime_type,
        duration_seconds: 0,
        thumbnail_file_id: thumbFileId,
      });

      await ctx.reply(
        '✅ ভিডিও ফাইল গ্রহণ করা হয়েছে!\n\nএখন অনুগ্রহ করে এই ভিডিওটির শিরোনাম (নাম) লিখুন:'
      );
    } catch (err) {
      console.error('Error handling document video upload:', err);
    }
  });

  bot.on('text', async (ctx) => {
    const text = (ctx.message.text || '').trim();
    if (!text || text.startsWith('/')) return;

    const tgId = String(ctx.from.id);
    const pending = getPendingUpload(tgId);
    if (!pending) return;

    if (!isTelegramAdmin(tgId)) {
      clearPendingUpload(tgId);
      return;
    }

    if (pending.mode === 'awaiting_title' && pending.file_id) {
      const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
      const title = lines[0] || 'নতুন ভিডিও';
      const description = lines.slice(1).join('\n') || 'মোবাইল থেকে টেলিগ্রাম বটে আপলোডকৃত ভিডিও।';

      const created = createVideoRecord({
        title,
        description,
        durationSeconds: pending.duration_seconds,
        thumbnailFileId: pending.thumbnail_file_id,
        fileId: pending.file_id,
        fileUniqueId: pending.file_unique_id,
        fileSize: pending.file_size,
        mimeType: pending.mime_type || 'video/mp4',
        uploadedByTelegramId: tgId,
        isEnabled: true,
      });
      clearPendingUpload(tgId);

      const verificationUrl = buildSignedVerificationUrl(created.id, tgId);
      await ctx.reply(
        `✅ ভিডিও সফলভাবে সংরক্ষণ ও পাবলিক লিস্টে প্রকাশিত হয়েছে!\n\n` +
          `🆔 আইডি: ${created.id}\n` +
          `🎬 শিরোনাম: ${created.title}\n` +
          `📅 তারিখ: ${formatBanglaDate(created.created_at)}\n\n` +
          `সব ইউজার এখন /start অথবা /videos দিয়ে এই ভিডিওটি দেখতে পাবে।`,
        buildWatchButtonKeyboard(verificationUrl)
      );
      return;
    }

    if (pending.mode === 'awaiting_broadcast') {
      clearPendingUpload(tgId);
      await ctx.reply('⏳ ঘোষণা পাঠানো হচ্ছে...');
      const res = await broadcastToAllUsers(text);
      await ctx.reply(
        `✅ ব্রডকাস্ট সম্পন্ন!\nমোট ইউজার: ${res.total}\nসফল: ${res.sent}\nব্যর্থ: ${res.failed}`
      );
    }
  });

  bot.on('callback_query', async (ctx) => {
    try {
      const data = 'data' in ctx.callbackQuery ? ctx.callbackQuery.data : '';
      const tgId = String(ctx.from.id);

      if (data && data.startsWith('watch:')) {
        const videoId = Number(data.replace('watch:', ''));
        const video = getVideoById(videoId);
        if (!video || video.is_enabled !== 1) {
          await ctx.answerCbQuery('ভিডিওটি বর্তমানে উপলব্ধ নয়।', { show_alert: true });
          return;
        }
        await ctx.answerCbQuery('ভেরিফিকেশন লিংক তৈরি হচ্ছে...');
        await sendVideoCardMessage(ctx, video, tgId);
        return;
      }

      if (data && data.startsWith('del:')) {
        if (!isTelegramAdmin(tgId)) {
          await ctx.answerCbQuery('শুধুমাত্র অ্যাডমিন ডিলিট করতে পারবেন।', { show_alert: true });
          return;
        }
        const videoId = Number(data.replace('del:', ''));
        const deleted = deleteVideoRecord(videoId);
        await ctx.answerCbQuery(deleted ? 'ভিডিও ডিলিট হয়েছে!' : 'পাওয়া যায়নি।');
        if (deleted) {
          await ctx.reply(`🗑 ভিডিও #${videoId} ডাটাবেস থেকে মুছে ফেলা হয়েছে।`);
        }
      }
    } catch (err) {
      console.error('Callback query error:', err);
    }
  });

  try {
    const me = await bot.telegram.getMe();
    botStatus.connected = true;
    botStatus.username = me.username || '';
    botStatus.firstName = me.first_name || '';
    botStatus.botId = String(me.id);
    botStatus.lastError = '';
    botInstance = bot;

    bot.launch({ dropPendingUpdates: false }).catch((err) => {
      console.error('Telegraf polling stopped:', err);
      botStatus.connected = false;
      botStatus.lastError = err instanceof Error ? err.message : 'বট পোলিং ব্যর্থ হয়েছে';
    });

    console.log(`Telegram bot connected: @${botStatus.username}`);
  } catch (err) {
    botStatus.connected = false;
    botStatus.lastError = err instanceof Error ? err.message : 'টেলিগ্রাম বটে সংযোগ করা যায়নি';
    console.error('Failed to initialize Telegram bot:', botStatus.lastError);
  }

  return botStatus;
}

export function getBotStatus(): BotStatusInfo {
  return { ...botStatus };
}

export function stopTelegramBot(): void {
  if (botInstance) {
    try {
      botInstance.stop('SIGTERM');
    } catch {
      // ignore
    }
    botInstance = null;
  }
}

export async function deliverVideoToTelegram(params: {
  telegramUserId: string;
  video: VideoRecord;
  sessionId?: string;
}): Promise<{
  ok: boolean;
  messageId?: number;
  reason?: string;
  claimUrl?: string;
  error?: string;
}> {
  if (!botInstance || !botStatus.connected) {
    return {
      ok: false,
      reason: 'bot_not_connected',
      error: 'টেলিগ্রাম বট সংযুক্ত নয় (BOT_TOKEN সেট করুন)।',
    };
  }

  if (params.video.file_id.startsWith('SAMPLE_FILE_ID_')) {
    return {
      ok: false,
      reason: 'sample_file_id',
      error:
        'এটি একটি ডেমো ভিডিও। আসল ডেলিভারির জন্য বটে অথবা প্রাইভেট গ্রুপে একটি বাস্তব ভিডিও পাঠান।',
    };
  }

  const stepsCount = getAdSettings().unlock_steps;
  const caption =
    `🎬 *${escapeMarkdown(params.video.title)}*\n\n` +
    (params.video.description ? `${escapeMarkdown(params.video.description)}\n\n` : '') +
    `✅ আপনার ${stepsCount}-ধাপের ভেরিফিকেশন সম্পন্ন হয়েছে। উপভোগ করুন!`;

  try {
    const sent = await botInstance.telegram.sendVideo(params.telegramUserId, params.video.file_id, {
      caption,
      parse_mode: 'Markdown',
      protect_content: false,
    });
    return { ok: true, messageId: sent.message_id };
  } catch (videoErr) {
    // Fallback 1: copy directly from Private Group/Channel storage if available
    if (params.video.source_chat_id && params.video.source_message_id > 0) {
      try {
        const copied = await botInstance.telegram.copyMessage(
          params.telegramUserId,
          params.video.source_chat_id,
          params.video.source_message_id,
          { caption, parse_mode: 'Markdown' }
        );
        return { ok: true, messageId: copied.message_id };
      } catch {
        // continue to document / 403 handling
      }
    }

    // Fallback 2: sendDocument
    try {
      const sentDoc = await botInstance.telegram.sendDocument(
        params.telegramUserId,
        params.video.file_id,
        {
          caption,
          parse_mode: 'Markdown',
        }
      );
      return { ok: true, messageId: sentDoc.message_id };
    } catch (docErr) {
      const errMsg = docErr instanceof Error ? docErr.message : String(videoErr);
      const lower = errMsg.toLowerCase();
      if (
        (lower.includes('403') ||
          lower.includes("can't initiate conversation") ||
          lower.includes('chat not found') ||
          lower.includes('blocked')) &&
        botStatus.username &&
        params.sessionId
      ) {
        return {
          ok: false,
          reason: 'needs_bot_start',
          claimUrl: `https://web.telegram.org/k/#?tgaddr=${encodeURIComponent(
            `tg://resolve?domain=${botStatus.username}&start=deliver_${params.sessionId}`
          )}`,
          error:
            'বট সরাসরি মেসেজ পাঠাতে পারছে না কারণ আপনি এখনো বটে /start চাপেননি। নিচের বাটনে ক্লিক করে টেলিগ্রাম ওয়েব থেকে বট চালু করলেই ভিডিও চলে যাবে।',
        };
      }

      return {
        ok: false,
        reason: 'telegram_api_error',
        error: `টেলিগ্রামে ভিডিও পাঠাতে সমস্যা হয়েছে: ${errMsg}`,
      };
    }
  }
}

export async function uploadVideoFileToTelegramStorage(params: {
  buffer: Buffer;
  filename: string;
  title: string;
}): Promise<{
  ok: boolean;
  fileId?: string;
  fileUniqueId?: string;
  fileSize?: number;
  thumbnailFileId?: string;
  sourceChatId?: string;
  sourceMessageId?: number;
  error?: string;
}> {
  if (!botInstance || !botStatus.connected) {
    return { ok: false, error: 'টেলিগ্রাম বট সংযুক্ত নয়। আগে BOT_TOKEN কনফিগার করুন।' };
  }

  const storageChatId =
    getAdSettings().private_group_id.trim() ||
    (process.env.PRIVATE_GROUP_ID || '').trim() ||
    (process.env.TELEGRAM_STORAGE_CHAT_ID || '').trim() ||
    (process.env.ADMIN_ID || '').trim() ||
    (process.env.ADMIN_TELEGRAM_IDS || '').split(',')[0]?.trim() ||
    '';

  if (!storageChatId) {
    return {
      ok: false,
      error:
        'সরাসরি ফাইল আপলোড করতে অ্যাডমিন প্যানেলে Private Group ID দিন অথবা প্রাইভেট গ্রুপে /setgroup কমান্ড দিন।',
    };
  }

  try {
    const sent = await botInstance.telegram.sendVideo(
      storageChatId,
      { source: params.buffer, filename: params.filename },
      { caption: `📦 স্টোরেজ আপলোড: ${params.title}` }
    );
    return {
      ok: true,
      fileId: sent.video.file_id,
      fileUniqueId: sent.video.file_unique_id,
      fileSize: sent.video.file_size,
      thumbnailFileId: sent.video.thumbnail?.file_id || '',
      sourceChatId: storageChatId,
      sourceMessageId: sent.message_id,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'টেলিগ্রাম স্টোরেজে আপলোড ব্যর্থ হয়েছে।',
    };
  }
}

export async function sendOtpToTelegramUser(params: {
  telegramUserId: string;
  otpCode: string;
  videoTitle: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!botInstance || !botStatus.connected) {
    return { ok: false, error: 'টেলিগ্রাম বট সংযুক্ত নয়।' };
  }
  try {
    await botInstance.telegram.sendMessage(
      params.telegramUserId,
      `🔐 *ভেরিফিকেশন কোড*\n\n` +
        `ভিডিও: ${escapeMarkdown(params.videoTitle)}\n` +
        `আপনার ওটিপি কোড: \`${params.otpCode}\`\n\n` +
        `এই কোডটি ৫ মিনিটের মধ্যে ওয়েবপেজে প্রবেশ করান।`,
      { parse_mode: 'Markdown' }
    );
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'ইউজারকে ওটিপি পাঠানো যায়নি (ইউজারকে আগে বটে /start পাঠাতে হবে)।',
    };
  }
}
