/**
 * Broadcast a polite Amharic announcement about the portal URL migration
 * to all active Telegram groups/channels and all linked individual users.
 *
 * Usage:
 *   node scripts/announceUrlChange.js --dry-run            # Preview message, groups & user count
 *   node scripts/announceUrlChange.js                      # Send to both groups AND individuals
 *   node scripts/announceUrlChange.js --groups-only        # Send only to active groups/channels
 *   node scripts/announceUrlChange.js --individuals-only   # Send only to private users
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const TelegramBot = require('node-telegram-bot-api');
const connectToDatabase = require('../config/db');
const User = require('../models/User');
const Student = require('../models/Student');
const TelegramGroup = require('../models/TelegramGroup');

let Registration = null;
try {
  Registration = require('../models/education/Registration');
} catch (e) {
  // Optional model fallback
}

const isDryRun = process.argv.includes('--dry-run');
const groupsOnly = process.argv.includes('--groups-only');
const individualsOnly = process.argv.includes('--individuals-only');

const OLD_URL = 'https://teklesawiros-senbet-timhrt-bet-system.vercel.app';
const NEW_URL = (
  process.env.TELEGRAM_WEBAPP_URL ||
  process.env.FRONTEND_URL ||
  process.env.CLIENT_URL ||
  'https://teklesawiros-senbet-timhrt-bet-system.duckdns.org'
)
  .trim()
  .replace(/\/+$/, '');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isPrivateChatId = (id) => /^\d+$/.test(String(id || '').trim());

const buildAnnouncementHtml = () =>
  `🕊️ <b>ሰላም ለሁላችሁ!</b>\n\n` +
  `📢 <b>የድረ-ገጽ (ፖርታል) አድራሻ ለውጥ ማስታወቂያ</b>\n\n` +
  `የተከበራችሁ የ<b>ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት</b> ተማሪዎች፣ መምህራንና ወላጆች፦\n\n` +
  `አገልግሎታችንን ይበልጥ ፈጣንና አስተማማኝ ለማድረግ የሰንበት ትምህርት ቤታችን የኦንላይን ፖርታል አድራሻ ከነበረው አሮጌ አድራሻ ወደ አዲስ አድራሻ መዘዋወሩን በትህትና እናሳውቃለን።\n\n` +
  `❌ <b>የቀድሞው አድራሻ (አይሠራም)፦</b>\n` +
  `<s>${OLD_URL}</s>\n\n` +
  `✅ <b>አዲሱ የፖርታል አድራሻ፦</b>\n` +
  `🔗 ${NEW_URL}\n\n` +
  `📌 <i>እባክዎ ከዚህ በኋላ ለመግባት፣ ለመመዝገብ እና ትምህርቶችን ለመከታተል አዲሱን አድራሻ ይጠቀሙ፤ በስልክዎ ላይም አዲሱን ሊንክ ያስቀምጡ።</i>\n\n` +
  `🙏 ለመረዳትዎ እና ለትብብርዎ ከልብ እናመሰግናለን!\n` +
  `<b>ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት</b> ⛪`;

async function sendWithRetry(bot, chatId, html, options) {
  try {
    await bot.sendMessage(chatId, html, options);
    return 'sent';
  } catch (err) {
    const statusCode = err?.response?.statusCode;
    const retryAfter = err?.response?.body?.parameters?.retry_after;

    if (statusCode === 429 && retryAfter) {
      console.warn(`⏳ Rate limited by Telegram. Waiting ${retryAfter + 1}s...`);
      await sleep((retryAfter + 1) * 1000);
      try {
        await bot.sendMessage(chatId, html, options);
        return 'sent';
      } catch (retryErr) {
        console.error(`❌ Retry failed for ${chatId}:`, retryErr.message);
        return 'failed';
      }
    }

    if (statusCode === 403 || statusCode === 400) {
      return 'skipped';
    }

    console.error(`❌ Failed for ${chatId}:`, err.message);
    return 'failed';
  }
}

async function run() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    console.error('❌ TELEGRAM_BOT_TOKEN is missing in .env');
    process.exit(1);
  }

  console.log(`🔄 Old URL: ${OLD_URL}`);
  console.log(`✅ New URL: ${NEW_URL}`);
  console.log(`🧪 Mode:    ${isDryRun ? 'DRY RUN (no messages will be sent)' : 'LIVE SEND'}`);

  await connectToDatabase();

  // 1. Collect active Telegram groups/channels
  const groups = individualsOnly
    ? []
    : await TelegramGroup.find({ isActive: { $ne: false } })
        .select('chatId title type')
        .lean();

  // 2. Collect unique private user chat IDs
  const userChatIdSet = new Set();
  if (!groupsOnly) {
    const [users, students, registrations] = await Promise.all([
      User.find({ telegramChatId: { $exists: true, $ne: '' } }).select('telegramChatId').lean(),
      Student.find({ telegramChatId: { $exists: true, $ne: '' } }).select('telegramChatId').lean(),
      Registration
        ? Registration.find({ telegramChatId: { $exists: true, $ne: '' } })
            .select('telegramChatId')
            .lean()
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    for (const doc of [...users, ...students, ...registrations]) {
      const id = String(doc.telegramChatId || '').trim();
      if (isPrivateChatId(id)) userChatIdSet.add(id);
    }

    if (process.env.TELEGRAM_ADMIN_IDS) {
      for (const raw of process.env.TELEGRAM_ADMIN_IDS.split(',')) {
        const id = raw.trim();
        if (isPrivateChatId(id)) userChatIdSet.add(id);
      }
    }
  }

  const userChatIds = Array.from(userChatIdSet);

  console.log(`📣 Active groups/channels found : ${groups.length}`);
  for (const g of groups) {
    console.log(`   - [${g.type || 'group'}] ${g.title} (${g.chatId})`);
  }
  console.log(`👥 Unique private users found   : ${userChatIds.length}`);

  const html = buildAnnouncementHtml();

  if (isDryRun) {
    console.log('\n--- MESSAGE PREVIEW (HTML) ---\n');
    console.log(html);
    console.log('\n------------------------------');
    await mongoose.disconnect();
    process.exit(0);
  }

  const bot = new TelegramBot(token, { polling: false });

  const messageOptions = {
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [{ text: '🌐 አዲሱን ፖርታል ክፈት (Open New Portal)', url: NEW_URL }],
      ],
    },
  };

  // Send to groups/channels first
  let groupSent = 0;
  let groupSkipped = 0;
  let groupFailed = 0;

  for (const group of groups) {
    const res = await sendWithRetry(bot, group.chatId, html, messageOptions);
    if (res === 'sent') {
      groupSent++;
      await TelegramGroup.updateOne(
        { _id: group._id },
        { $set: { lastMessageSentAt: new Date() } }
      ).catch(() => {});
      console.log(`✅ Group sent: ${group.title} (${group.chatId})`);
    } else if (res === 'skipped') {
      groupSkipped++;
      console.warn(`⚠️ Group skipped (no access/removed): ${group.title} (${group.chatId})`);
    } else {
      groupFailed++;
    }
    await sleep(300);
  }

  // Send to individual users
  let userSent = 0;
  let userSkipped = 0;
  let userFailed = 0;

  for (const chatId of userChatIds) {
    const res = await sendWithRetry(bot, chatId, html, messageOptions);
    if (res === 'sent') userSent++;
    else if (res === 'skipped') userSkipped++;
    else userFailed++;
    await sleep(65);
  }

  console.log('\n========================================');
  console.log('✅ Announcement Broadcast Complete');
  console.log(`   Groups      — Sent: ${groupSent} | Skipped: ${groupSkipped} | Failed: ${groupFailed}`);
  console.log(`   Individuals — Sent: ${userSent} | Skipped: ${userSkipped} | Failed: ${userFailed}`);
  console.log('========================================');

  await mongoose.disconnect();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('❌ Fatal error:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
