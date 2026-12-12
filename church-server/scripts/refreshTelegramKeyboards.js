/**
 * One-time / on-demand script to refresh the persistent Telegram Reply Keyboard
 * (and global Chat Menu Button) for all linked Telegram users after a frontend URL change.
 *
 * Usage:
 *   node scripts/refreshTelegramKeyboards.js --dry-run   # Preview target users without sending
 *   node scripts/refreshTelegramKeyboards.js             # Send refreshed keyboard to all users
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const TelegramBot = require('node-telegram-bot-api');
const connectToDatabase = require('../config/db');
const User = require('../models/User');
const Student = require('../models/Student');

let Registration = null;
try {
  Registration = require('../models/education/Registration');
} catch (e) {
  // Optional model fallback
}

const isDryRun = process.argv.includes('--dry-run');

const getWebAppUrl = () => {
  const base =
    process.env.TELEGRAM_WEBAPP_URL ||
    process.env.FRONTEND_URL ||
    process.env.CLIENT_URL ||
    '';
  return base.trim().replace(/\/+$/, '');
};

const buildMainReplyKeyboard = (webAppUrl) => ({
  keyboard: [
    [{ text: '🎓 የተማሪዎች ፖርታል (Open Portal)', web_app: { url: `${webAppUrl}/dashboard?tgWebApp=1` } }],
    [
      { text: '📱 ስልክ ቁጥር ያገናኙ (Link Phone)', request_contact: true },
      { text: '👤 የእኔ መረጃ (My Profile)' },
    ],
    [
      { text: '📚 ትምህርቶች (Courses)' },
      { text: '🏆 የፈተና ውጤት (Results)' },
    ],
    [
      { text: '📝 ሳምንታዊ ፈተና (Quiz)' },
      { text: '🎵 መዝሙርና ትምህርት (Media)' },
    ],
    [
      { text: '🤖 መንፈሳዊ ረዳት (AI Q&A)' },
      { text: '📅 የዕለታዊ ክትትል (Attendance)' },
    ],
    [
      { text: '📜 ሰርተፊኬት (Certificate)' },
      { text: '📢 ማስታወቂያዎች (Announcements)' },
    ],
    [
      { text: '❓ እርዳታ (Help Guide)' },
    ],
  ],
  resize_keyboard: true,
  is_persistent: true,
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Only keep valid private user chat IDs (positive integer strings; exclude groups/channels starting with '-')
const isPrivateChatId = (id) => /^\d+$/.test(String(id || '').trim());

async function collectTargetChatIds() {
  const chatIds = new Set();

  const [users, students, registrations] = await Promise.all([
    User.find({ telegramChatId: { $exists: true, $ne: '' } }).select('telegramChatId').lean(),
    Student.find({ telegramChatId: { $exists: true, $ne: '' } }).select('telegramChatId').lean(),
    Registration
      ? Registration.find({ telegramChatId: { $exists: true, $ne: '' } }).select('telegramChatId').lean().catch(() => [])
      : Promise.resolve([]),
  ]);

  for (const doc of [...users, ...students, ...registrations]) {
    const id = String(doc.telegramChatId || '').trim();
    if (isPrivateChatId(id)) chatIds.add(id);
  }

  // Also include TELEGRAM_ADMIN_IDS from .env
  if (process.env.TELEGRAM_ADMIN_IDS) {
    for (const raw of process.env.TELEGRAM_ADMIN_IDS.split(',')) {
      const id = raw.trim();
      if (isPrivateChatId(id)) chatIds.add(id);
    }
  }

  return Array.from(chatIds);
}

async function run() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const webAppUrl = getWebAppUrl();

  if (!token) {
    console.error('❌ TELEGRAM_BOT_TOKEN is missing in .env');
    process.exit(1);
  }

  if (!webAppUrl || !webAppUrl.toLowerCase().startsWith('https://')) {
    console.error(`❌ Invalid WebApp URL: "${webAppUrl}". Must start with https://`);
    process.exit(1);
  }

  console.log(`🌐 Target WebApp URL: ${webAppUrl}/dashboard?tgWebApp=1`);
  console.log(`🧪 Mode: ${isDryRun ? 'DRY RUN (no messages will be sent)' : 'LIVE SEND'}`);

  await connectToDatabase();

  const chatIds = await collectTargetChatIds();
  console.log(`👥 Found ${chatIds.length} unique private Telegram user(s) to refresh.`);

  if (isDryRun) {
    console.log('Sample chat IDs:', chatIds.slice(0, 10));
    await mongoose.disconnect();
    process.exit(0);
  }

  // IMPORTANT: polling: false so we do not conflict with the running PM2 church-backend bot
  const bot = new TelegramBot(token, { polling: false });

  // 1. Refresh global chat menu button
  try {
    await bot.setChatMenuButton({
      menu_button: {
        type: 'web_app',
        text: '🎓 የተማሪ ፖርታል',
        web_app: { url: `${webAppUrl}/dashboard?tgWebApp=1` },
      },
    });
    console.log('✅ Updated global Telegram Chat Menu Button');
  } catch (err) {
    console.warn('⚠️ Could not update global Chat Menu Button:', err.message);
  }

  // 2. Push fresh persistent Reply Keyboard to every linked user
  const replyMarkup = buildMainReplyKeyboard(webAppUrl);
  const message =
    '🔄 *የፖርታል አድራሻ ዘምኗል (Portal Updated)*\n\n' +
    'የተክለ ሳዊሮስ ሰንበት ትምህርት ቤት ፖርታል አድራሻ ወደ አዲስ እና ፈጣን ሰርቨር ተዘዋውሯል።\n' +
    'ከታች ያለው *«🎓 የተማሪዎች ፖርታል (Open Portal)»* ቁልፍ አሁን ዘምኗል — በቀጥታ መጠቀም ይችላሉ።\n\n' +
    '_The Student Portal has been upgraded to our new server. Your bottom "Open Portal" button is now refreshed and ready to use._';

  let sent = 0;
  let blocked = 0;
  let failed = 0;

  for (let i = 0; i < chatIds.length; i++) {
    const chatId = chatIds[i];
    try {
      await bot.sendMessage(chatId, message, {
        parse_mode: 'Markdown',
        reply_markup: replyMarkup,
        disable_notification: true,
      });
      sent++;
    } catch (err) {
      const statusCode = err?.response?.statusCode;
      const retryAfter = err?.response?.body?.parameters?.retry_after;

      if (statusCode === 429 && retryAfter) {
        console.warn(`⏳ Rate limited by Telegram. Waiting ${retryAfter + 1}s...`);
        await sleep((retryAfter + 1) * 1000);
        try {
          await bot.sendMessage(chatId, message, {
            parse_mode: 'Markdown',
            reply_markup: replyMarkup,
            disable_notification: true,
          });
          sent++;
        } catch (retryErr) {
          failed++;
          console.error(`❌ Retry failed for ${chatId}:`, retryErr.message);
        }
      } else if (statusCode === 403 || statusCode === 400) {
        // User blocked the bot or never initiated private chat
        blocked++;
      } else {
        failed++;
        console.error(`❌ Failed for ${chatId}:`, err.message);
      }
    }

    // Pace at ~15 messages/sec (safely below Telegram's 30 msg/sec broadcast limit)
    await sleep(65);
  }

  console.log('\n========================================');
  console.log(`✅ Refresh Complete`);
  console.log(`   Sent    : ${sent}`);
  console.log(`   Skipped : ${blocked} (blocked bot / chat not found)`);
  console.log(`   Failed  : ${failed}`);
  console.log('========================================');

  await mongoose.disconnect();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('❌ Fatal error:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
