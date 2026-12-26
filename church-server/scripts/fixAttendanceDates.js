/**
 * Repairs historical Attendance.date values that drifted 1 day earlier due to
 * server OS timezone (e.g. Europe/Berlin CET = UTC+1/+2 turning YYYY-MM-DD into
 * previous-day T23:00:00.000Z or T22:00:00.000Z).
 *
 * Also audits Student <-> User links to flag any sibling/shared-phone link anomalies.
 *
 * Usage:
 *   node scripts/fixAttendanceDates.js           # Safe DRY RUN preview
 *   node scripts/fixAttendanceDates.js --apply   # Align Attendance.date to sessionDate T12:00:00.000Z
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectToDatabase = require('../config/db');
const Attendance = require('../models/education/Attendance');
const ClassSession = require('../models/education/ClassSession');
const Student = require('../models/Student');
const User = require('../models/User');

const isApply = process.argv.includes('--apply');

async function run() {
  console.log(`🧪 Mode: ${isApply ? 'APPLY FIXES' : 'DRY RUN (preview only — pass --apply to execute)'}`);
  await connectToDatabase();

  // 1. Align every Attendance document linked to a ClassSession so Attendance.date === `${sessionDate}T12:00:00.000Z`
  const sessions = await ClassSession.find({ sessionDate: { $exists: true, $ne: '' } })
    .select('_id sessionDate title grade status')
    .lean();
  const sessionMap = new Map(sessions.map((s) => [s._id.toString(), s]));

  const attendanceWithSession = await Attendance.find({ sessionId: { $ne: null } })
    .select('_id sessionId date status')
    .lean();

  let driftedCount = 0;
  let alreadyCanonicalCount = 0;
  let offByOneDayCount = 0;
  const bulkOps = [];

  for (const att of attendanceWithSession) {
    const sess = sessionMap.get(att.sessionId.toString());
    if (!sess || !/^\d{4}-\d{2}-\d{2}$/.test(sess.sessionDate)) continue;

    const targetDate = new Date(`${sess.sessionDate}T12:00:00.000Z`);
    const currentDate = att.date ? new Date(att.date) : null;
    const currentIsoDay = currentDate && !Number.isNaN(currentDate.getTime())
      ? currentDate.toISOString().slice(0, 10)
      : '';

    if (currentDate && currentDate.getTime() === targetDate.getTime()) {
      alreadyCanonicalCount++;
      continue;
    }

    driftedCount++;
    if (currentIsoDay !== sess.sessionDate) {
      offByOneDayCount++;
    }

    bulkOps.push({
      updateOne: {
        filter: { _id: att._id },
        update: { $set: { date: targetDate } },
      },
    });
  }

  console.log(`\n📅 Attendance records linked to ClassSessions : ${attendanceWithSession.length}`);
  console.log(`   ✅ Already canonical (T12:00:00Z)          : ${alreadyCanonicalCount}`);
  console.log(`   🛠️ Need alignment to sessionDate T12:00Z   : ${driftedCount} (of which ${offByOneDayCount} were shifted to the WRONG UTC day!)`);

  if (isApply && bulkOps.length > 0) {
    const res = await Attendance.bulkWrite(bulkOps, { ordered: false });
    console.log(`   ✅ Updated ${res.modifiedCount} Attendance record(s) to canonical noon UTC dates.`);
  }

  // 2. Audit Student <-> User links (check if any Student.userId points to a User whose phone matches a DIFFERENT student!)
  const students = await Student.find({ userId: { $ne: null } })
    .select('_id firstName middleName lastName grade shift studentPhone emergencyPhone userId')
    .lean();
  const userIds = students.map((s) => s.userId);
  const users = await User.find({ _id: { $in: userIds } })
    .select('_id fullName phone email role')
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  const normPhone = (p) => String(p || '').replace(/\D/g, '').slice(-9);
  const suspiciousLinks = [];

  for (const s of students) {
    const u = userMap.get(s.userId.toString());
    if (!u) continue;
    const sPhone = normPhone(s.studentPhone);
    const uPhone = normPhone(u.phone);
    if (sPhone && uPhone && sPhone !== uPhone) {
      const ePhone = normPhone(s.emergencyPhone);
      suspiciousLinks.push({
        studentId: s._id,
        studentName: [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' '),
        grade: s.grade,
        studentPhone: s.studentPhone,
        userId: u._id,
        userName: u.fullName,
        userPhone: u.phone,
        matchedEmergency: ePhone && ePhone === uPhone,
      });
    }
  }

  console.log(`\n👥 Student <-> User phone mismatch audit (possible sibling hijack): ${suspiciousLinks.length}`);
  suspiciousLinks.slice(0, 20).forEach((item) => {
    console.log(
      `   - Student [${item.studentId}] "${item.studentName}" (${item.grade}, phone=${item.studentPhone}) <-> User "${item.userName}" (phone=${item.userPhone})${item.matchedEmergency ? ' [MATCHED EMERGENCY PHONE!]' : ''}`
    );
  });

  if (!isApply) {
    console.log('\nℹ️ Dry run complete. Re-run with --apply to align all Attendance dates to canonical noon UTC.');
  }

  await mongoose.disconnect();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('❌ Fix script error:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
