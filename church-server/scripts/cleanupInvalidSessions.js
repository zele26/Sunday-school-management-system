/**
 * Audit and clean up invalid or redundant ClassSchedules and ClassSessions:
 *  1. Recurring ClassSchedules violating Shift-Day rules:
 *     - Regular Weekend/Day shift ('weekend') scheduled on Mon-Fri (days 1..5)
 *     - Regular Night shift ('night') scheduled on Sat/Sun (days 0, 6)
 *  2. Duplicate / overlapping ClassSchedules for the same class + shift + dayOfWeek + time
 *  3. Invalid wrong-day ClassSessions (e.g., Grade 10 Weekend on Wednesday) + their false Absent records
 *     (By default protects any session that has real Present/Late/Excused check-ins unless --force is used)
 *  4. Redundant duplicate ClassSessions on the same date + overlapping time + same class/shift
 *
 * Usage:
 *   node scripts/cleanupInvalidSessions.js           # DRY RUN (safe preview, modifies nothing)
 *   node scripts/cleanupInvalidSessions.js --apply   # Apply safe cleanup
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectToDatabase = require('../config/db');
const ClassSchedule = require('../models/education/ClassSchedule');
const ClassSession = require('../models/education/ClassSession');
const Attendance = require('../models/education/Attendance');
const { normalizeShift, parseTimeToMinutes } = require('../services/sessionAutoCloseService');

const isApply = process.argv.includes('--apply');
const isForce = process.argv.includes('--force');

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const getDayOfWeek = (dateStr) => {
  if (!dateStr) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr).trim())
    ? new Date(`${String(dateStr).trim()}T12:00:00+03:00`)
    : new Date(dateStr);
  return Number.isNaN(d.getTime()) ? null : d.getDay();
};

const normalizeGrade = (g) => {
  if (!g) return '';
  const str = String(g).toLowerCase().trim();
  const m = str.match(/\d+/);
  if (m) return str.includes('batch') || str.includes('ዙር') ? `batch_${m[0]}` : `grade_${m[0]}`;
  return str.replace(/\s+/g, '');
};

const isInvalidShiftDay = ({ studentType, shift, sessionType, dayOfWeek }) => {
  const sType = String(studentType || 'regular').toLowerCase().trim();
  const mode = String(sessionType || 'standard').toLowerCase().trim();
  if (sType === 'distance' || sType === 'all' || mode === 'assembly' || mode === 'holiday') {
    return false;
  }
  const normShift = normalizeShift(shift);
  if (!normShift || normShift === 'all') return false;
  const day = Number(dayOfWeek);
  if (normShift === 'weekend' && day !== 0 && day !== 6) return true;
  if (normShift === 'night' && (day === 0 || day === 6)) return true;
  return false;
};

const doTimesOverlap = (sA, eA, sB, eB) => {
  const a1 = parseTimeToMinutes(sA);
  const a2 = parseTimeToMinutes(eA);
  const b1 = parseTimeToMinutes(sB);
  const b2 = parseTimeToMinutes(eB);
  if (a1 === null || a2 === null || b1 === null || b2 === null) return sA === sB && eA === eB;
  return a1 < b2 && a2 > b1;
};

const getGradeKey = (doc) => {
  if (doc.sessionType === 'assembly' || doc.sessionType === 'holiday') return doc.sessionType;
  if (doc.isCombinedSession && Array.isArray(doc.targetGrades) && doc.targetGrades.length > 0) {
    return doc.targetGrades.map(normalizeGrade).sort().join('+');
  }
  return normalizeGrade(doc.grade);
};

async function run() {
  console.log(`🧪 Mode: ${isApply ? 'APPLY CLEANUP' : 'DRY RUN (preview only — pass --apply to execute)'}`);
  await connectToDatabase();

  // 1. Audit ClassSchedules
  const allSchedules = await ClassSchedule.find({ isActive: true }).sort({ createdAt: 1 }).lean();
  const invalidSchedules = [];
  const duplicateSchedules = [];
  const keptSchedules = [];

  for (const sch of allSchedules) {
    if (isInvalidShiftDay(sch)) {
      invalidSchedules.push(sch);
      continue;
    }
    const gKey = getGradeKey(sch);
    const sKey = normalizeShift(sch.shift || 'weekend') || 'weekend';
    const dup = keptSchedules.find(
      (k) =>
        Number(k.dayOfWeek) === Number(sch.dayOfWeek) &&
        getGradeKey(k) === gKey &&
        (normalizeShift(k.shift || 'weekend') || 'weekend') === sKey &&
        doTimesOverlap(k.startTime, k.endTime, sch.startTime, sch.endTime)
    );
    if (dup) {
      duplicateSchedules.push(sch);
    } else {
      keptSchedules.push(sch);
    }
  }

  console.log(`\n📅 Invalid wrong-day ClassSchedules found : ${invalidSchedules.length}`);
  invalidSchedules.forEach((s) =>
    console.log(`   - [${s._id}] ${s.name || s.grade} | shift=${s.shift} | day=${DAY_NAMES[s.dayOfWeek]} (${s.startTime}-${s.endTime})`)
  );

  console.log(`📋 Duplicate ClassSchedules found         : ${duplicateSchedules.length}`);
  duplicateSchedules.forEach((s) =>
    console.log(`   - [${s._id}] ${s.name || s.grade} | shift=${s.shift} | day=${DAY_NAMES[s.dayOfWeek]} (${s.startTime}-${s.endTime})`)
  );

  // 2. Audit ClassSessions
  const allSessions = await ClassSession.find({ status: { $ne: 'cancelled' } }).sort({ sessionDate: -1, createdAt: 1 }).lean();
  const invalidSessions = [];
  const protectedInvalidSessions = [];
  const duplicateSessions = [];
  const keptByDate = new Map();

  for (const sess of allSessions) {
    const day = getDayOfWeek(sess.sessionDate);
    const realAttCount = await Attendance.countDocuments({
      sessionId: sess._id,
      status: { $in: ['Present', 'Late', 'Excused'] },
    });

    if (day !== null && isInvalidShiftDay({ ...sess, dayOfWeek: day })) {
      if (realAttCount === 0 || isForce) {
        invalidSessions.push({ sess, realAttCount });
      } else {
        protectedInvalidSessions.push({ sess, realAttCount });
      }
      continue;
    }

    // Check duplicates on same sessionDate + same class + same shift + overlapping time
    const list = keptByDate.get(sess.sessionDate) || [];
    const gKey = getGradeKey(sess);
    const sKey = normalizeShift(sess.shift || 'weekend') || 'weekend';
    const matchIdx = list.findIndex(
      (entry) =>
        getGradeKey(entry.sess) === gKey &&
        (normalizeShift(entry.sess.shift || 'weekend') || 'weekend') === sKey &&
        doTimesOverlap(entry.sess.startTime, entry.sess.endTime, sess.startTime, sess.endTime)
    );

    if (matchIdx !== -1) {
      const prev = list[matchIdx];
      // Keep the one with MORE real Present/Late/Excused records
      if (realAttCount > prev.realAttCount) {
        duplicateSessions.push(prev);
        list[matchIdx] = { sess, realAttCount };
      } else {
        duplicateSessions.push({ sess, realAttCount });
      }
    } else {
      list.push({ sess, realAttCount });
      keptByDate.set(sess.sessionDate, list);
    }
  }

  console.log(`\n❌ Invalid wrong-day ClassSessions (safe to delete) : ${invalidSessions.length}`);
  invalidSessions.forEach(({ sess }) =>
    console.log(`   - [${sess._id}] ${sess.sessionDate} (${DAY_NAMES[getDayOfWeek(sess.sessionDate)]}) | ${sess.title || sess.grade} | shift=${sess.shift} | ${sess.startTime}-${sess.endTime}`)
  );

  if (protectedInvalidSessions.length > 0) {
    console.log(`🛡️ Wrong-day ClassSessions with real check-ins (kept unless --force): ${protectedInvalidSessions.length}`);
    protectedInvalidSessions.forEach(({ sess, realAttCount }) =>
      console.log(`   - [${sess._id}] ${sess.sessionDate} (${DAY_NAMES[getDayOfWeek(sess.sessionDate)]}) | ${sess.title || sess.grade} | ${realAttCount} real check-ins`)
    );
  }

  console.log(`🔁 Redundant duplicate ClassSessions found          : ${duplicateSessions.length}`);
  duplicateSessions.forEach(({ sess, realAttCount }) =>
    console.log(`   - [${sess._id}] ${sess.sessionDate} | ${sess.title || sess.grade} | shift=${sess.shift} | ${sess.startTime}-${sess.endTime} (${realAttCount} check-ins)`)
  );

  if (isApply) {
    const scheduleIdsToRemove = [...invalidSchedules, ...duplicateSchedules].map((s) => s._id);
    if (scheduleIdsToRemove.length > 0) {
      await ClassSchedule.deleteMany({ _id: { $in: scheduleIdsToRemove } });
      console.log(`\n✅ Deleted ${scheduleIdsToRemove.length} invalid/duplicate ClassSchedule(s).`);
    }

    const sessionIdsToRemove = [...invalidSessions, ...duplicateSessions].map((x) => x.sess._id);
    if (sessionIdsToRemove.length > 0) {
      const attDel = await Attendance.deleteMany({ sessionId: { $in: sessionIdsToRemove } });
      await ClassSession.deleteMany({ _id: { $in: sessionIdsToRemove } });
      console.log(`✅ Deleted ${sessionIdsToRemove.length} invalid/duplicate ClassSession(s) and ${attDel.deletedCount} linked Attendance record(s).`);
    }

    if (scheduleIdsToRemove.length === 0 && sessionIdsToRemove.length === 0) {
      console.log('\n🎉 Nothing to clean up — database schedules and sessions are already clean!');
    }
  } else {
    console.log('\nℹ️ Dry run complete. Re-run with --apply to delete the invalid/duplicate entries listed above.');
  }

  await mongoose.disconnect();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('❌ Cleanup error:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
