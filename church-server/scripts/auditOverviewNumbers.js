/**
 * Read-only diagnostic script to inspect Overview & At-Risk attendance numbers in MongoDB.
 * Usage on VPS: node scripts/auditOverviewNumbers.js
 */
require('dotenv').config();
const mongoose = require('mongoose');
const Student = require('../models/Student');
const Attendance = require('../models/education/Attendance');
const ClassSession = require('../models/education/ClassSession');

(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);
    console.log('Connected to MongoDB\n');

    const [students, sessions, attendances] = await Promise.all([
      Student.find({}).select('_id studentId firstName middleName lastName grade batch shift studentType studentPhone contactPhone registrationDate').lean(),
      ClassSession.find({}).select('_id title grade targetGrades shift targetShifts sessionDate startTime endTime status stats').lean(),
      Attendance.find({}).select('_id student sessionId status date grade shift').lean(),
    ]);

    const studentById = new Map(students.map((s) => [s._id.toString(), s]));
    const sessionById = new Map(sessions.map((s) => [s._id.toString(), s]));

    let orphanSessionRecords = 0;
    let cancelledSessionRecords = 0;
    let deletedStudentRecords = 0;
    let nullSessionRecords = 0;
    let validRecords = 0;

    const perStudent = new Map();
    for (const a of attendances) {
      const stu = a.student ? studentById.get(a.student.toString()) : null;
      if (!stu) {
        deletedStudentRecords++;
        continue;
      }
      if (a.sessionId) {
        const sess = sessionById.get(a.sessionId.toString());
        if (!sess) {
          orphanSessionRecords++;
          continue;
        }
        if (sess.status === 'cancelled') {
          cancelledSessionRecords++;
          continue;
        }
      } else {
        nullSessionRecords++;
      }

      validRecords++;
      const sId = stu._id.toString();
      if (!perStudent.has(sId)) {
        perStudent.set(sId, { student: stu, present: 0, late: 0, excused: 0, absent: 0, total: 0 });
      }
      const entry = perStudent.get(sId);
      entry.total++;
      if (a.status === 'Present') entry.present++;
      else if (a.status === 'Late') entry.late++;
      else if (a.status === 'Excused') entry.excused++;
      else if (a.status === 'Absent') entry.absent++;
    }

    console.log('=== 1. DATABASE HEALTH ===');
    console.log(`Total Students:                 ${students.length}`);
    console.log(`Total ClassSessions:            ${sessions.length} (cancelled: ${sessions.filter((s) => s.status === 'cancelled').length})`);
    console.log(`Total Raw Attendance Records:   ${attendances.length}`);
    console.log(`  - Valid Active Records:       ${validRecords}`);
    console.log(`  - Orphaned (deleted session): ${orphanSessionRecords}`);
    console.log(`  - Cancelled session records:  ${cancelledSessionRecords}`);
    console.log(`  - Deleted student records:    ${deletedStudentRecords}`);
    console.log(`  - Legacy (sessionId = null):  ${nullSessionRecords}\n`);

    // 2. ClassSessions breakdown by Grade + Shift + suspicious low-attendance sessions
    const sessGroup = new Map();
    const suspiciousSessions = [];
    for (const s of sessions) {
      if (s.status === 'cancelled') continue;
      const g = s.grade || (s.targetGrades || []).join(',');
      const sh = /night|ማታ/i.test(String(s.shift || '')) ? 'night' : 'weekend';
      const key = `${g} [${sh}]`;
      sessGroup.set(key, (sessGroup.get(key) || 0) + 1);

      const p = (s.stats?.presentCount || 0) + (s.stats?.lateCount || 0);
      const ab = s.stats?.absentCount || 0;
      if (s.status === 'closed' && ab > 0 && p <= 3) {
        suspiciousSessions.push({ date: s.sessionDate, title: s.title, grade: g, shift: sh, present: p, absent: ab });
      }
    }

    console.log('=== 2. ACTIVE SESSIONS BY GRADE/SHIFT ===');
    for (const [k, v] of Array.from(sessGroup.entries()).sort()) {
      console.log(`  ${k}: ${v} sessions`);
    }

    console.log(`\n=== 3. CLOSED SESSIONS WITH <=3 PRESENT & >0 ABSENT (${suspiciousSessions.length}) ===`);
    suspiciousSessions.slice(0, 20).forEach((s) => {
      console.log(`  ${s.date} | ${s.shift} | ${s.title} | present=${s.present}, absent=${s.absent}`);
    });

    // 4. Zero-attendance students & duplicate check
    const allTracked = Array.from(perStudent.values());
    const neverAttended = allTracked.filter((x) => x.present === 0 && x.late === 0 && x.absent > 0);
    const activeAttenders = allTracked.filter((x) => x.present + x.late > 0);

    const activePhones = new Set(
      activeAttenders
        .map((x) => String(x.student.studentPhone || x.student.contactPhone || '').replace(/\D/g, '').slice(-9))
        .filter((d) => d.length >= 9)
    );
    const activeNames = new Set(
      activeAttenders.map((x) => `${x.student.firstName} ${x.student.middleName}`.trim().toLowerCase())
    );

    const duplicatePhoneNoShows = neverAttended.filter((x) => {
      const d = String(x.student.studentPhone || x.student.contactPhone || '').replace(/\D/g, '').slice(-9);
      return d.length >= 9 && activePhones.has(d);
    });
    const duplicateNameNoShows = neverAttended.filter((x) => {
      const n = `${x.student.firstName} ${x.student.middleName}`.trim().toLowerCase();
      return n.length >= 3 && activeNames.has(n);
    });

    const allPresent = allTracked.reduce((acc, x) => acc + x.present + x.late, 0);
    const allAbsent = allTracked.reduce((acc, x) => acc + x.absent, 0);
    const activePresent = activeAttenders.reduce((acc, x) => acc + x.present + x.late, 0);
    const activeAbsent = activeAttenders.reduce((acc, x) => acc + x.absent, 0);

    console.log('\n=== 4. STUDENT ATTENDANCE DISTRIBUTION ===');
    console.log(`Tracked students total:               ${allTracked.length}`);
    console.log(`Students who attended >=1 session:    ${activeAttenders.length} (avg rate: ${Math.round((activePresent / Math.max(1, activePresent + activeAbsent)) * 100)}%)`);
    console.log(`Students with 0 Present (all Absent): ${neverAttended.length} (total absent logs: ${neverAttended.reduce((a, x) => a + x.absent, 0)})`);
    console.log(`  - Sharing phone w/ active student:  ${duplicatePhoneNoShows.length}`);
    console.log(`  - Sharing name w/ active student:   ${duplicateNameNoShows.length}`);
    console.log(`Overall rate (ALL tracked students):  ${Math.round((allPresent / Math.max(1, allPresent + allAbsent)) * 100)}%`);

    if (neverAttended.length > 0) {
      const byGradeShift = new Map();
      neverAttended.forEach((x) => {
        const sh = /night|ማታ/i.test(String(x.student.shift || '')) ? 'night' : 'weekend';
        const k = `${x.student.grade || x.student.batch} [${sh}]`;
        byGradeShift.set(k, (byGradeShift.get(k) || 0) + 1);
      });
      console.log('\n  Zero-attendance students by Grade/Shift:');
      for (const [k, v] of Array.from(byGradeShift.entries()).sort()) {
        console.log(`    ${k}: ${v} students`);
      }
    }

    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('Audit error:', err);
    process.exit(1);
  }
})();
