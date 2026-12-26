/**
 * Comprehensive, lossless audit & repair script for ALL classes:
 *  1. MERGE split/duplicate sessions on the same date + same class + same shift
 *     (including legacy inverted-time sessions like 18:00-14:00 alongside 18:00-20:00).
 *     - Keeps the session with a valid time range & most real check-ins.
 *     - Merges ALL real attendance records from duplicates using priority:
 *       Present > Late > Excused > Absent — ZERO check-ins are lost!
 *     - Recomputes stats on the surviving session and deletes redundant duplicates.
 *  2. FIX standalone inverted-time sessions (endTime <= startTime) by setting
 *     endTime = startTime + 2h (capped at 22:00) while keeping all attendance intact.
 *  3. AUDIT 0-Present all-Absent "ghost" sessions (closed/past sessions where
 *     Present=0, Late=0, Excused=0, and Absent > 0) across all classes.
 *
 * Usage:
 *   node scripts/cleanupBrokenAndGhostSessions.js
 *       -> DRY RUN preview of everything (modifies nothing)
 *
 *   node scripts/cleanupBrokenAndGhostSessions.js --apply
 *       -> Safely merges split/duplicate sessions & fixes inverted times (100% lossless; does NOT delete ghost sessions)
 *
 *   node scripts/cleanupBrokenAndGhostSessions.js --clean-ghosts
 *       -> Deletes ALL 0-Present all-Absent ghost sessions listed in the dry-run preview
 *
 *   node scripts/cleanupBrokenAndGhostSessions.js --clean-ghosts --ids=<id1>,<id2>
 *       -> Deletes ONLY the specific ghost session IDs you choose
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const connectToDatabase = require('../config/db');
const ClassSession = require('../models/education/ClassSession');
const Attendance = require('../models/education/Attendance');
const {
  getEthiopianTimeInfo,
  normalizeShift,
  parseTimeToMinutes,
  formatMinutesToHHMM,
} = require('../services/sessionAutoCloseService');

const isApply = process.argv.includes('--apply');
const isCleanGhosts = process.argv.includes('--clean-ghosts');
const idsArg = process.argv.find((a) => a.startsWith('--ids='));
const specificGhostIds = idsArg
  ? new Set(
      idsArg
        .slice('--ids='.length)
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
    )
  : null;

const STATUS_PRIORITY = {
  Present: 4,
  Late: 3,
  Excused: 2,
  Absent: 1,
};

const normalizeGrade = (g) => {
  if (!g) return '';
  const str = String(g).toLowerCase().trim();
  const m = str.match(/\d+/);
  if (m) return str.includes('batch') || str.includes('ዙር') ? `batch_${m[0]}` : `grade_${m[0]}`;
  return str.replace(/\s+/g, '');
};

const getGradeKey = (doc) => {
  if (doc.sessionType === 'assembly' || doc.sessionType === 'holiday') return doc.sessionType;
  if (doc.isCombinedSession && Array.isArray(doc.targetGrades) && doc.targetGrades.length > 0) {
    return doc.targetGrades.map(normalizeGrade).sort().join('+');
  }
  return normalizeGrade(doc.grade);
};

const isInvertedTime = (startTime, endTime) => {
  const s = parseTimeToMinutes(startTime);
  const e = parseTimeToMinutes(endTime);
  return s !== null && e !== null && e <= s;
};

const doTimesOverlapRobust = (sA, eA, sB, eB) => {
  const a1 = parseTimeToMinutes(sA);
  const a2 = parseTimeToMinutes(eA);
  const b1 = parseTimeToMinutes(sB);
  const b2 = parseTimeToMinutes(eB);
  if (a1 === null || a2 === null || b1 === null || b2 === null) {
    return String(sA) === String(sB);
  }
  const effA2 = a2 <= a1 ? a1 + 120 : a2;
  const effB2 = b2 <= b1 ? b1 + 120 : b2;
  return a1 < effB2 && effA2 > b1;
};

async function getSessionAttendanceSummary(sessionId) {
  const agg = await Attendance.aggregate([
    { $match: { sessionId } },
    { $group: { _id: '$status', n: { $sum: 1 } } },
  ]);
  const counts = { Present: 0, Late: 0, Excused: 0, Absent: 0 };
  for (const row of agg) {
    if (counts[row._id] !== undefined) counts[row._id] = row.n;
  }
  const realCount = counts.Present + counts.Late + counts.Excused;
  return { counts, realCount, total: realCount + counts.Absent };
}

async function mergeSessionsIntoPrimary(primary, duplicates) {
  const allIds = [primary._id, ...duplicates.map((d) => d._id)];
  const allRecords = await Attendance.find({ sessionId: { $in: allIds } }).sort({ updatedAt: -1, createdAt: -1 });

  // Group records by student and pick the highest-priority record (Present > Late > Excused > Absent)
  const bestByStudent = new Map();
  for (const rec of allRecords) {
    const sId = rec.student.toString();
    const existing = bestByStudent.get(sId);
    if (!existing) {
      bestByStudent.set(sId, rec);
    } else {
      const pNew = STATUS_PRIORITY[rec.status] || 0;
      const pOld = STATUS_PRIORITY[existing.status] || 0;
      if (pNew > pOld) {
        bestByStudent.set(sId, rec);
      }
    }
  }

  let upgraded = 0;
  let moved = 0;
  const keepIds = new Set();

  for (const [, best] of bestByStudent.entries()) {
    keepIds.add(best._id.toString());
    if (best.sessionId.toString() !== primary._id.toString()) {
      // Move the winning record to primary session
      await Attendance.updateOne({ _id: best._id }, { $set: { sessionId: primary._id } });
      if (best.status !== 'Absent') upgraded++;
      moved++;
    }
  }

  // Delete all losing duplicate Attendance rows across both primary and duplicates
  const deleteAttIds = allRecords.filter((r) => !keepIds.has(r._id.toString())).map((r) => r._id);
  if (deleteAttIds.length > 0) {
    await Attendance.deleteMany({ _id: { $in: deleteAttIds } });
  }

  // Delete redundant duplicate ClassSession documents
  const dupSessionIds = duplicates.map((d) => d._id);
  await ClassSession.deleteMany({ _id: { $in: dupSessionIds } });

  // Recompute primary session stats accurately
  const summary = await getSessionAttendanceSummary(primary._id);
  await ClassSession.updateOne(
    { _id: primary._id },
    {
      $set: {
        'stats.presentCount': summary.counts.Present,
        'stats.lateCount': summary.counts.Late,
        'stats.excusedCount': summary.counts.Excused,
        'stats.absentCount': summary.counts.Absent,
        'stats.expectedCount': Math.max(primary.stats?.expectedCount || 0, summary.total),
      },
    }
  );

  return { moved, upgraded, deletedAttendance: deleteAttIds.length, finalCounts: summary.counts };
}

async function run() {
  const modeLabel = isApply || isCleanGhosts
    ? `APPLY (${[isApply ? 'merge/fix' : null, isCleanGhosts ? 'clean-ghosts' : null].filter(Boolean).join(' + ')})`
    : 'DRY RUN (safe preview — modifies nothing)';

  console.log(`🧪 Mode: ${modeLabel}`);
  await connectToDatabase();

  const ethToday = getEthiopianTimeInfo().dateString;
  const allSessions = await ClassSession.find({ status: { $ne: 'cancelled' } })
    .sort({ sessionDate: -1, createdAt: 1 })
    .lean();

  // Enrich every session with attendance summary
  const enriched = [];
  for (const s of allSessions) {
    const summary = await getSessionAttendanceSummary(s._id);
    enriched.push({
      ...s,
      ...summary,
      gradeKey: getGradeKey(s),
      shiftKey: normalizeShift(s.shift || 'weekend') || 'weekend',
      inverted: isInvertedTime(s.startTime, s.endTime),
    });
  }

  // =========================================================================
  // 1. Detect Split / Overlapping Duplicate Sessions (including inverted times)
  // =========================================================================
  const buckets = new Map();
  for (const s of enriched) {
    const key = `${s.sessionDate}__${s.gradeKey}__${s.shiftKey}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(s);
  }

  const mergeGroups = [];
  const consumedIds = new Set();

  for (const [, list] of buckets.entries()) {
    if (list.length < 2) continue;
    // Cluster overlapping or inverted-time siblings together
    const visited = new Set();
    for (let i = 0; i < list.length; i++) {
      if (visited.has(i)) continue;
      const cluster = [list[i]];
      visited.add(i);
      let changed = true;
      while (changed) {
        changed = false;
        for (let j = 0; j < list.length; j++) {
          if (visited.has(j)) continue;
          const overlapsAny = cluster.some(
            (c) =>
              doTimesOverlapRobust(c.startTime, c.endTime, list[j].startTime, list[j].endTime) ||
              c.inverted ||
              list[j].inverted
          );
          if (overlapsAny) {
            cluster.push(list[j]);
            visited.add(j);
            changed = true;
          }
        }
      }

      if (cluster.length >= 2) {
        // Choose primary: prefer valid time range first, then highest realCount, then highest total
        cluster.sort((a, b) => {
          if (a.inverted !== b.inverted) return a.inverted ? 1 : -1;
          if (b.realCount !== a.realCount) return b.realCount - a.realCount;
          return b.total - a.total;
        });
        const [primary, ...duplicates] = cluster;
        mergeGroups.push({ primary, duplicates });
        cluster.forEach((c) => consumedIds.add(c._id.toString()));
      }
    }
  }

  console.log(`\n🔀 Split / Overlapping Duplicate Groups Found: ${mergeGroups.length}`);
  for (const { primary, duplicates } of mergeGroups) {
    console.log(
      `   KEEP  [${primary._id}] ${primary.sessionDate} | ${primary.title || primary.grade} | shift=${primary.shift} | ${primary.startTime}-${primary.endTime}${primary.inverted ? ' (INVERTED!)' : ''} | P:${primary.counts.Present} L:${primary.counts.Late} E:${primary.counts.Excused} A:${primary.counts.Absent}`
    );
    for (const d of duplicates) {
      console.log(
        `   MERGE [${d._id}] ${d.sessionDate} | ${d.title || d.grade} | shift=${d.shift} | ${d.startTime}-${d.endTime}${d.inverted ? ' (INVERTED!)' : ''} | P:${d.counts.Present} L:${d.counts.Late} E:${d.counts.Excused} A:${d.counts.Absent}`
      );
    }
  }

  // =========================================================================
  // 2. Detect Standalone Inverted-Time Sessions (endTime <= startTime)
  // =========================================================================
  const standaloneInverted = enriched.filter((s) => s.inverted && !consumedIds.has(s._id.toString()));
  console.log(`\n⏰ Standalone Inverted-Time Sessions (endTime <= startTime): ${standaloneInverted.length}`);
  for (const s of standaloneInverted) {
    const startMin = parseTimeToMinutes(s.startTime);
    const fixedEnd = startMin !== null ? formatMinutesToHHMM(Math.min(startMin + 120, 22 * 60)) : '20:00';
    console.log(
      `   - [${s._id}] ${s.sessionDate} | ${s.title || s.grade} | shift=${s.shift} | ${s.startTime}-${s.endTime} -> will fix endTime to ${fixedEnd} | P:${s.counts.Present} L:${s.counts.Late} E:${s.counts.Excused} A:${s.counts.Absent}`
    );
  }

  // =========================================================================
  // 3. Audit Past/Closed All-Absent Ghost Sessions (0 Present/Late/Excused)
  // =========================================================================
  const ghostSessions = enriched.filter(
    (s) =>
      !consumedIds.has(s._id.toString()) &&
      s.sessionDate < ethToday &&
      s.realCount === 0 &&
      s.counts.Absent > 0
  );

  console.log(`\n👻 Past All-Absent Ghost Sessions (0 Present, 0 Late, 0 Excused, Absent > 0): ${ghostSessions.length}`);
  for (const g of ghostSessions) {
    console.log(
      `   - [${g._id}] ${g.sessionDate} | ${g.title || g.grade} | grade=${g.grade} | shift=${g.shift || 'n/a'} | ${g.startTime}-${g.endTime} | Absent=${g.counts.Absent}`
    );
  }

  // =========================================================================
  // EXECUTE IF FLAGS PASSED
  // =========================================================================
  if (isApply) {
    console.log('\n🛠️ Applying lossless merges & time-range fixes...');
    for (const { primary, duplicates } of mergeGroups) {
      const res = await mergeSessionsIntoPrimary(primary, duplicates);
      // If primary itself had inverted time, fix it too
      if (primary.inverted) {
        const startMin = parseTimeToMinutes(primary.startTime);
        const fixedEnd = startMin !== null ? formatMinutesToHHMM(Math.min(startMin + 120, 22 * 60)) : '20:00';
        await ClassSession.updateOne({ _id: primary._id }, { $set: { endTime: fixedEnd } });
      }
      console.log(
        `   ✅ Merged ${duplicates.length} duplicate(s) into [${primary._id}] (${primary.sessionDate} ${primary.title || primary.grade}): rescued ${res.upgraded} check-in(s), final counts P:${res.finalCounts.Present} L:${res.finalCounts.Late} E:${res.finalCounts.Excused} A:${res.finalCounts.Absent}`
      );
    }

    for (const s of standaloneInverted) {
      const startMin = parseTimeToMinutes(s.startTime);
      const fixedEnd = startMin !== null ? formatMinutesToHHMM(Math.min(startMin + 120, 22 * 60)) : '20:00';
      await ClassSession.updateOne({ _id: s._id }, { $set: { endTime: fixedEnd } });
      console.log(`   ✅ Fixed inverted time on [${s._id}] (${s.sessionDate} ${s.title || s.grade}): ${s.startTime}-${s.endTime} -> ${s.startTime}-${fixedEnd}`);
    }

    if (mergeGroups.length === 0 && standaloneInverted.length === 0) {
      console.log('   🎉 No split duplicates or inverted-time sessions needed fixing.');
    }
  }

  if (isCleanGhosts) {
    const targets = specificGhostIds
      ? ghostSessions.filter((g) => specificGhostIds.has(g._id.toString()))
      : ghostSessions;

    if (targets.length === 0) {
      console.log('\n👻 No matching ghost sessions to delete.');
    } else {
      const targetIds = targets.map((t) => t._id);
      const attDel = await Attendance.deleteMany({ sessionId: { $in: targetIds } });
      await ClassSession.deleteMany({ _id: { $in: targetIds } });
      console.log(
        `\n🧹 Deleted ${targetIds.length} all-absent ghost session(s) and ${attDel.deletedCount} false Absent Attendance record(s).`
      );
    }
  }

  if (!isApply && !isCleanGhosts) {
    console.log('\nℹ️ Dry run complete.');
    console.log('   • Run with --apply to losslessly merge split sessions and fix inverted endTimes.');
    console.log('   • Run with --clean-ghosts (or --clean-ghosts --ids=id1,id2) to remove confirmed ghost sessions.');
  }

  await mongoose.disconnect();
  process.exit(0);
}

run().catch(async (err) => {
  console.error('❌ Script error:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
