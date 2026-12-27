/**
 * Audit all Student IDs in MongoDB and optionally convert legacy random STU-... IDs
 * into official sequential TKR-{EthiopianYear}-XXXX / TKD-{EthiopianYear}-XXXX IDs,
 * and backfill missing User.studentId links (so students can log in with their ID).
 *
 * Existing official TKR-... and TKD-... IDs are NEVER modified!
 *
 * Usage:
 *   node scripts/auditStudentIds.js           # Safe DRY RUN preview
 *   node scripts/auditStudentIds.js --apply   # Convert non-official STU-... IDs & sync User.studentId
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectToDatabase = require('../config/db');
const Student = require('../models/Student');
const User = require('../models/User');
const Registration = require('../models/Registration');
const { generateOfficialStudentId } = require('../utils/studentIdGenerator');

const isApply = process.argv.includes('--apply');

async function run() {
  console.log(`🧪 Mode: ${isApply ? 'APPLY CLEANUP' : 'DRY RUN (preview only — pass --apply to execute)'}`);
  await connectToDatabase();

  const allStudents = await Student.find({})
    .select('_id firstName middleName lastName grade studentType studentId userId createdAt')
    .sort({ createdAt: 1 })
    .lean();

  const officialRx = /^(TKR|TKD)-\d{4}-\d{4,}$/;
  const official = [];
  const nonOfficial = [];

  for (const s of allStudents) {
    if (s.studentId && officialRx.test(String(s.studentId).trim())) {
      official.push(s);
    } else {
      nonOfficial.push(s);
    }
  }

  console.log(`\n📊 Student ID Audit Summary (Total students: ${allStudents.length})`);
  console.log(`   ✅ Official TKR/TKD-YYYY-XXXX IDs : ${official.length}`);
  console.log(`   ⚠️ Missing or legacy STU-... IDs  : ${nonOfficial.length}`);
  nonOfficial.slice(0, 25).forEach((s) => {
    const name = [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ');
    console.log(`      - [${s._id}] ${name} (${s.grade}, ${s.studentType}) -> current: ${s.studentId || '(empty)'}`);
  });

  // Check Users missing studentId sync
  const userIds = allStudents.map((s) => s.userId).filter(Boolean);
  const users = await User.find({ _id: { $in: userIds } }).select('_id studentId').lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  let usersNeedingSync = 0;
  for (const s of official) {
    if (!s.userId) continue;
    const u = userMap.get(s.userId.toString());
    if (u && u.studentId !== s.studentId) {
      usersNeedingSync++;
    }
  }
  console.log(`   🔗 Linked User accounts missing/mismatched User.studentId: ${usersNeedingSync}`);

  if (isApply) {
    let converted = 0;
    for (const s of nonOfficial) {
      const newId = await generateOfficialStudentId(s.studentType || 'regular', { date: s.createdAt || new Date() });
      await Student.updateOne({ _id: s._id }, { $set: { studentId: newId } });
      if (s.userId) {
        await User.updateOne({ _id: s.userId }, { $set: { studentId: newId } }).catch(() => {});
      }
      converted++;
      console.log(`   ✅ Assigned ${newId} to [${s._id}] ${s.firstName} ${s.lastName} (was: ${s.studentId || 'empty'})`);
    }

    let syncedUsers = 0;
    for (const s of official) {
      if (!s.userId) continue;
      const u = userMap.get(s.userId.toString());
      if (u && u.studentId !== s.studentId) {
        await User.updateOne({ _id: s.userId }, { $set: { studentId: s.studentId } }).catch(() => {});
        syncedUsers++;
      }
    }

    console.log(`\n🎉 Done! Converted ${converted} legacy/missing ID(s) and synced ${syncedUsers} User.studentId link(s).`);
  } else {
    console.log('\nℹ️ Dry run complete. Existing official TKR/TKD IDs are never modified. Re-run with --apply if you want to convert legacy IDs and sync User.studentId.');
  }

  await mongoose.disconnect();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('❌ Audit error:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
