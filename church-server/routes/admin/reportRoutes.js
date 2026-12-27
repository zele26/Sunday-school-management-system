// routes/admin/reportRoutes.js
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Student = require('../../models/Student');
const Course = require('../../models/education/Course');
let LegacyCourse = null;
try {
  LegacyCourse = require('../../models/Course');
} catch {
  LegacyCourse = null;
}
const Teacher = require('../../models/Teacher');
const Attendance = require('../../models/education/Attendance');
const User = require('../../models/User');
const ClassSession = require('../../models/education/ClassSession');
const PeriodicAttendanceReport = require('../../models/PeriodicAttendanceReport');
const { getEthiopianTimeInfo } = require('../../services/sessionAutoCloseService');
const { formatEthiopianDate } = require('../../utils/ethiopianDate');

const escapeRegex = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toObjectId = (id) => {
  try {
    return mongoose.Types.ObjectId.isValid(id) ? new mongoose.Types.ObjectId(id) : null;
  } catch {
    return null;
  }
};

const getStudentFullName = (s) => {
  if (!s) return 'ተማሪ';
  return [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim() || s.fullName || 'ተማሪ';
};

// Helper: Convert any Date to Ethiopian local date key (YYYY-MM-DD in UTC+3)
// Safely maps both UTC midnight (YYYY-MM-DDT00:00:00.000Z -> 03:00 EAT) and live EAT timestamps
const toEthiopianDateKey = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + 3 * 60 * 60 * 1000).toISOString().split('T')[0];
};

// Helper: Collision-free grade/batch regex
// Prevents "Batch 1" from matching "Grade 10/11/12" and "Batch 2" from matching "Grade 12"
const buildGradeRegex = (rawGrade) => {
  const clean = String(rawGrade || '').trim();
  if (!clean) return null;
  const numMatch = clean.match(/\d+/);
  const isBatch = /batch|ዙር|distance|ርቀት/i.test(clean);
  if (numMatch) {
    const n = numMatch[0];
    if (isBatch) {
      return new RegExp(`(?:batch|ዙር)[\\s\\-_]*0*${n}(?:$|[^0-9])|^${escapeRegex(clean)}$`, 'i');
    }
    return new RegExp(`^(?!.*(?:batch|ዙር)).*(?:^|[^0-9])0*${n}(?:$|[^0-9])|^${escapeRegex(clean)}$`, 'i');
  }
  return new RegExp(escapeRegex(clean), 'i');
};

// Helper: Normalize shift query (regex-based to match 'night', 'Night', 'የማታ', 'የማታ ፈረቃ', etc.)
const buildShiftFilter = (shift) => {
  if (!shift || shift === 'all') return null;
  const s = String(shift).toLowerCase().trim();
  const nightRx = /night|ማታ/i;
  if (s === 'night' || s === 'የማታ' || s === 'ማታ' || s.includes('night') || s.includes('ማታ')) {
    return nightRx;
  }
  if (s === 'weekend' || s === 'day' || s === 'የቀን' || s === 'ቀን') {
    return { $not: nightRx };
  }
  return shift;
};

// Helper: Resolve ClassSession references via explicit ID lookup so records pointing to
// DELETED or CANCELLED ClassSessions are ALWAYS excluded (unlike .populate() which turns deleted refs into null!).
// Optionally drops records whose populated Student document no longer exists.
const filterAndHydrateValidRecords = async (rawRecords, { requireActiveStudent = false } = {}) => {
  const sessionIds = Array.from(
    new Set(rawRecords.map((r) => (r.sessionId ? r.sessionId.toString() : null)).filter(Boolean))
  );
  const sessions = sessionIds.length > 0
    ? await ClassSession.find({ _id: { $in: sessionIds } })
        .select('_id title grade sessionDate startTime endTime shift status')
        .lean()
        .catch(() => [])
    : [];
  const sessionById = new Map(sessions.map((s) => [s._id.toString(), s]));

  const valid = [];
  for (const r of rawRecords) {
    if (requireActiveStudent && !r.student) continue;
    if (r.sessionId) {
      const resolved = sessionById.get(r.sessionId.toString()) || null;
      if (!resolved || resolved.status === 'cancelled') continue;
      valid.push({ ...r, sessionId: resolved });
    } else {
      valid.push(r);
    }
  }
  return valid;
};

// Helper: Deduplicate attendance records per student + session/date (Present/Late/Excused overrides Absent)
// and exclude any records linked to cancelled sessions.
const deduplicateAttendanceRecords = (records) => {
  const map = new Map();
  for (const r of records) {
    if (r.sessionId && r.sessionId.status === 'cancelled') continue;
    const sId = r.student?._id ? r.student._id.toString() : (r.student ? r.student.toString() : (r.studentName || ''));
    const sessKey = r.sessionId?._id
      ? r.sessionId._id.toString()
      : (r.sessionId ? r.sessionId.toString() : (r.session || (r.course?._id ? r.course._id.toString() : (r.course ? r.course.toString() : 'general'))));
    const dateKey = r.sessionId?.sessionDate || toEthiopianDateKey(r.date);
    const key = r.sessionId ? `${sId}__${sessKey}` : `${sId}__${sessKey}__${dateKey}`;

    if (!map.has(key)) {
      map.set(key, r);
    } else {
      const existing = map.get(key);
      if (existing.status === 'Absent' && r.status !== 'Absent') {
        map.set(key, r);
      }
    }
  }
  return Array.from(map.values());
};

// Helper: Build Ethiopian Timezone (UTC+3) date range query — independent of server OS timezone!
const buildDateRangeFilter = (startDate, endDate) => {
  const dateQuery = {};
  const parseEatStart = (str) => {
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(str).trim())) {
      return new Date(`${String(str).trim()}T00:00:00.000+03:00`);
    }
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const parseEatEnd = (str) => {
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(str).trim())) {
      return new Date(`${String(str).trim()}T23:59:59.999+03:00`);
    }
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d;
  };

  const s = parseEatStart(startDate);
  const e = parseEatEnd(endDate);
  if (s && e) {
    dateQuery.date = { $gte: s, $lte: e };
  } else if (s) {
    dateQuery.date = { $gte: s };
  } else if (e) {
    dateQuery.date = { $lte: e };
  }
  return dateQuery;
};

// ---------- 0. School-Wide Overview, Daily Trend & At-Risk Students Report ----------
router.get('/overview', async (req, res) => {
  try {
    const { startDate, endDate, studentType, shift, grade, threshold = 75 } = req.query;
    const atRiskThreshold = Math.min(100, Math.max(10, parseInt(threshold, 10) || 75));

    const andConditions = [];
    const dateRange = buildDateRangeFilter(startDate, endDate);
    if (dateRange.date) andConditions.push(dateRange);

    if (studentType && studentType !== 'all') {
      if (String(studentType).toLowerCase() === 'regular') {
        andConditions.push({
          $or: [
            { studentType: { $regex: /^regular$/i } },
            { studentType: { $exists: false } },
            { studentType: '' },
            { studentType: null },
          ],
        });
      } else {
        andConditions.push({
          studentType: { $regex: new RegExp(`^${escapeRegex(studentType)}$`, 'i') },
        });
      }
    }

    const shiftFilter = buildShiftFilter(shift);

    if (grade && grade !== 'all') {
      const gradeRegex = buildGradeRegex(grade);
      if (gradeRegex) {
        andConditions.push({ $or: [{ grade: gradeRegex }, { batch: gradeRegex }] });
      }
    }

    const studentCountQuery = {};
    if (studentType && studentType !== 'all') {
      studentCountQuery.studentType =
        String(studentType).toLowerCase() === 'regular'
          ? { $in: ['regular', 'Regular', '', null] }
          : { $regex: new RegExp(`^${escapeRegex(studentType)}$`, 'i') };
    }
    if (grade && grade !== 'all') {
      const gRe = buildGradeRegex(grade);
      if (gRe) studentCountQuery.$or = [{ grade: gRe }, { batch: gRe }];
    }
    if (shiftFilter) {
      studentCountQuery.shift = shiftFilter;
    }

    // When filtering by shift, scope by students CURRENTLY in that shift so students who
    // transferred shifts (e.g. Night -> Weekend) keep their prior-shift attendance history!
    let totalRegisteredStudents = 0;
    if (shiftFilter) {
      const matchingStudents = await Student.find(studentCountQuery).select('_id').lean();
      totalRegisteredStudents = matchingStudents.length;
      andConditions.push({ student: { $in: matchingStudents.map((s) => s._id) } });
    } else {
      totalRegisteredStudents = await Student.countDocuments(studentCountQuery);
    }

    const query = andConditions.length > 0 ? { $and: andConditions } : {};

    const rawRecords = await Attendance.find(query)
      .populate('student', 'firstName middleName lastName studentId grade batch studentType shift studentPhone contactPhone telegramChatId')
      .populate('course', 'name code')
      .sort({ date: -1, checkInTime: -1 })
      .lean();

    const hydratedRecords = await filterAndHydrateValidRecords(rawRecords, { requireActiveStudent: true });
    const records = deduplicateAttendanceRecords(hydratedRecords);

    let present = 0;
    let late = 0;
    let excused = 0;
    let absent = 0;

    const gradeMap = new Map();
    const gradeShiftMap = new Map();
    const dailyMap = new Map();
    const studentMap = new Map();
    const shiftStats = {
      weekend: { total: 0, present: 0, late: 0, excused: 0, absent: 0 },
      night: { total: 0, present: 0, late: 0, excused: 0, absent: 0 },
      distance: { total: 0, present: 0, late: 0, excused: 0, absent: 0 },
    };
    const distinctSessionKeys = new Set();

    for (const r of records) {
      const st = r.status || 'Present';
      if (st === 'Present') present++;
      else if (st === 'Late') late++;
      else if (st === 'Excused') excused++;
      else if (st === 'Absent') absent++;

      // Shift/Program breakdown
      const rType = String(r.studentType || r.student?.studentType || 'regular').toLowerCase();
      const rShift = String(r.shift || r.student?.shift || 'weekend').toLowerCase();
      const bucket = rType === 'distance' ? shiftStats.distance : (rShift === 'night' || rShift.includes('ማታ') ? shiftStats.night : shiftStats.weekend);
      bucket.total++;
      if (st === 'Present') bucket.present++;
      else if (st === 'Late') bucket.late++;
      else if (st === 'Excused') bucket.excused++;
      else if (st === 'Absent') bucket.absent++;

      // Distinct sessions
      if (r.sessionId?._id) distinctSessionKeys.add(r.sessionId._id.toString());
      else if (r.date) {
        const dKey = toEthiopianDateKey(r.date);
        distinctSessionKeys.add(`${dKey}_${r.grade || 'gen'}_${r.session || 'reg'}`);
      }

      // By Grade
      const gKey = r.grade || r.student?.grade || r.student?.batch || 'አጠቃላይ';
      if (!gradeMap.has(gKey)) {
        gradeMap.set(gKey, { grade: gKey, total: 0, present: 0, late: 0, excused: 0, absent: 0 });
      }
      const gEntry = gradeMap.get(gKey);
      gEntry.total++;
      if (st === 'Present') gEntry.present++;
      else if (st === 'Late') gEntry.late++;
      else if (st === 'Excused') gEntry.excused++;
      else if (st === 'Absent') gEntry.absent++;

      // By Grade + Shift
      const gsShift = rType === 'distance' ? 'distance' : (/night|ማታ/i.test(rShift) ? 'night' : 'weekend');
      const gsKey = `${gKey}__${gsShift}`;
      if (!gradeShiftMap.has(gsKey)) {
        gradeShiftMap.set(gsKey, { grade: gKey, shift: gsShift, total: 0, present: 0, late: 0, excused: 0, absent: 0 });
      }
      const gsEntry = gradeShiftMap.get(gsKey);
      gsEntry.total++;
      if (st === 'Present') gsEntry.present++;
      else if (st === 'Late') gsEntry.late++;
      else if (st === 'Excused') gsEntry.excused++;
      else if (st === 'Absent') gsEntry.absent++;

      // By Date (Daily Trend in Ethiopian local date)
      if (r.date) {
        const dateKey = toEthiopianDateKey(r.date);
        if (dateKey) {
          if (!dailyMap.has(dateKey)) {
            dailyMap.set(dateKey, { date: dateKey, total: 0, present: 0, late: 0, excused: 0, absent: 0 });
          }
          const dEntry = dailyMap.get(dateKey);
          dEntry.total++;
          if (st === 'Present') dEntry.present++;
          else if (st === 'Late') dEntry.late++;
          else if (st === 'Excused') dEntry.excused++;
          else if (st === 'Absent') dEntry.absent++;
        }
      }

      // By Student (for At-Risk & Excellent tracking)
      const sObj = r.student;
      const sId = sObj?._id ? sObj._id.toString() : (r.student ? r.student.toString() : null);
      if (sId) {
        if (!studentMap.has(sId)) {
          studentMap.set(sId, {
            studentId: sId,
            studentCustomId: sObj?.studentId || '—',
            studentName: sObj ? getStudentFullName(sObj) : (r.studentName || 'ተማሪ'),
            grade: sObj?.grade || sObj?.batch || r.grade || '—',
            studentType: sObj?.studentType || r.studentType || 'regular',
            shift: sObj?.shift || r.shift || 'weekend',
            phone: sObj?.studentPhone || sObj?.contactPhone || '—',
            hasTelegram: Boolean(sObj?.telegramChatId),
            present: 0,
            late: 0,
            excused: 0,
            absent: 0,
            total: 0,
            otherShiftTotal: 0,
          });
        }
        const sEntry = studentMap.get(sId);
        sEntry.total++;
        const stuIsNight = /night|ማታ/i.test(String(sObj?.shift || ''));
        const recIsNight = /night|ማታ/i.test(String(r.shift || r.sessionId?.shift || sObj?.shift || ''));
        if (stuIsNight !== recIsNight) {
          sEntry.otherShiftTotal++;
        }
        if (st === 'Present') sEntry.present++;
        else if (st === 'Late') sEntry.late++;
        else if (st === 'Excused') sEntry.excused++;
        else if (st === 'Absent') sEntry.absent++;
      }
    }

    const totalRecords = records.length;
    const attendedTotal = present + late;
    const countableAll = present + late + absent;
    const attendanceRate = countableAll > 0 ? Math.round((attendedTotal / countableAll) * 100) : (totalRecords > 0 ? 100 : 0);
    const effectiveAttendanceRate = attendanceRate;
    const onTimeRate = countableAll > 0 ? Math.round((present / countableAll) * 100) : (totalRecords > 0 ? 100 : 0);

    const byGrade = Array.from(gradeMap.values())
      .map((g) => {
        const gCountable = g.present + g.late + g.absent;
        return {
          ...g,
          attended: g.present + g.late,
          rate: gCountable > 0 ? Math.round(((g.present + g.late) / gCountable) * 100) : (g.total > 0 ? 100 : 0),
        };
      })
      .sort((a, b) => a.grade.localeCompare(b.grade, undefined, { numeric: true }));

    const shiftOrder = { weekend: 0, night: 1, distance: 2 };
    const byGradeShift = Array.from(gradeShiftMap.values())
      .map((gs) => {
        const gsCountable = gs.present + gs.late + gs.absent;
        return {
          ...gs,
          attended: gs.present + gs.late,
          rate: gsCountable > 0 ? Math.round(((gs.present + gs.late) / gsCountable) * 100) : (gs.total > 0 ? 100 : 0),
        };
      })
      .sort((a, b) => {
        const gradeCmp = a.grade.localeCompare(b.grade, undefined, { numeric: true });
        if (gradeCmp !== 0) return gradeCmp;
        return (shiftOrder[a.shift] ?? 9) - (shiftOrder[b.shift] ?? 9);
      });

    const dailyTrend = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14)
      .map((d) => {
        const dCountable = d.present + d.late + d.absent;
        return {
          ...d,
          attended: d.present + d.late,
          rate: dCountable > 0 ? Math.round(((d.present + d.late) / dCountable) * 100) : (d.total > 0 ? 100 : 0),
        };
      });

    const studentStatsList = Array.from(studentMap.values()).map((s) => {
      const attended = s.present + s.late;
      const countable = s.present + s.late + s.absent;
      const rate = countable > 0 ? Math.round((attended / countable) * 100) : (s.total > 0 ? 100 : 0);
      return {
        ...s,
        attended,
        effectiveRate: rate,
        rate,
        hasShiftTransferHistory: (s.otherShiftTotal || 0) > 0,
      };
    });

    const atRiskStudents = studentStatsList
      .filter((s) => s.rate < atRiskThreshold && s.absent > 0)
      .sort((a, b) => a.rate - b.rate || b.absent - a.absent);

    const excellentCount = studentStatsList.filter((s) => s.rate >= 90).length;

    // Active students (attended >= 1 session) vs. registered students who have never attended once (0 Present/Late)
    const activeStudentsOnly = studentStatsList.filter((s) => s.attended > 0);
    const neverAttendedCount = studentStatsList.filter((s) => s.attended === 0 && s.absent > 0).length;
    const activeAttendedTotal = activeStudentsOnly.reduce((acc, s) => acc + s.attended, 0);
    const activeAbsentTotal = activeStudentsOnly.reduce((acc, s) => acc + s.absent, 0);
    const activeCountableTotal = activeAttendedTotal + activeAbsentTotal;
    const activeAttendanceRate = activeCountableTotal > 0
      ? Math.round((activeAttendedTotal / activeCountableTotal) * 100)
      : (activeStudentsOnly.length > 0 ? 100 : 0);

    const formatShiftStat = (b) => {
      const bCountable = b.present + b.late + b.absent;
      return {
        ...b,
        attended: b.present + b.late,
        rate: bCountable > 0 ? Math.round(((b.present + b.late) / bCountable) * 100) : (b.total > 0 ? 100 : 0),
      };
    };

    res.json({
      success: true,
      filters: {
        startDate: startDate || null,
        endDate: endDate || null,
        studentType: studentType || 'all',
        shift: shift || 'all',
        grade: grade || 'all',
        threshold: atRiskThreshold,
      },
      summary: {
        totalRegisteredStudents,
        trackedStudents: studentStatsList.length,
        activeTrackedStudents: activeStudentsOnly.length,
        neverAttendedCount,
        activeAttendanceRate,
        totalSessions: distinctSessionKeys.size,
        totalRecords,
        present,
        late,
        excused,
        absent,
        attended: attendedTotal,
        attendanceRate,
        effectiveAttendanceRate,
        onTimeRate,
        atRiskCount: atRiskStudents.length,
        excellentCount,
      },
      byShift: {
        weekend: formatShiftStat(shiftStats.weekend),
        night: formatShiftStat(shiftStats.night),
        distance: formatShiftStat(shiftStats.distance),
      },
      byGrade,
      byGradeShift,
      dailyTrend,
      atRiskStudents,
    });
  } catch (err) {
    console.error('Report overview error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- 1. By Student Report ----------
router.get('/student/:studentId', async (req, res) => {
  try {
    const studentObjId = toObjectId(req.params.studentId);
    if (!studentObjId) {
      return res.status(400).json({ success: false, message: 'Invalid Student ID format' });
    }

    const { startDate, endDate } = req.query;
    const dateFilter = buildDateRangeFilter(startDate, endDate);

    // Parallel fetch: Student info & Attendance history (both with .lean())
    const [student, rawHistory] = await Promise.all([
      Student.findById(studentObjId)
        .populate('userId', 'email phone fullName')
        .populate({
          path: 'courses',
          select: 'name code teacher grade shift',
          populate: { path: 'teacher', select: 'fullName email phone' },
        })
        .lean(),
      Attendance.find({ student: studentObjId, ...dateFilter })
        .populate('course', 'name code')
        .populate('teacher', 'fullName')
        .sort({ date: -1, checkInTime: -1 })
        .lean(),
    ]);

    if (!student) return res.status(404).json({ success: false, message: 'Student not found' });

    const hydratedHistory = await filterAndHydrateValidRecords(rawHistory);
    const history = deduplicateAttendanceRecords(hydratedHistory);
    const studentCourses = student.courses || [];
    const courseIds = studentCourses.map((c) => toObjectId(c._id)).filter(Boolean);

    // Group student's own records by course for exact Present/Late/Excused/Absent counts
    const courseSummaries = [];
    for (const course of studentCourses) {
      const cIdStr = course._id.toString();
      const cRecords = history.filter((r) => (r.course?._id || r.course)?.toString() === cIdStr);
      const present = cRecords.filter((r) => r.status === 'Present').length;
      const late = cRecords.filter((r) => r.status === 'Late').length;
      const excused = cRecords.filter((r) => r.status === 'Excused').length;
      const absent = cRecords.filter((r) => r.status === 'Absent').length;
      const attended = present + late;
      const totalSessions = cRecords.length;
      const rate = totalSessions > 0 ? Math.round((attended / totalSessions) * 100) : 0;

      courseSummaries.push({
        courseId: course._id,
        courseName: course.name,
        courseCode: course.code || '—',
        teacherName: course.teacher?.fullName || 'ያልተመደበ',
        grade: course.grade || student.grade || '—',
        totalSessions,
        present,
        late,
        excused,
        attended,
        missed: absent,
        rate,
      });
    }

    // Also include general grade/session attendance records (where course is null or not in courseIds)
    const generalRecords = history.filter(
      (r) => !r.course || !courseIds.some((cid) => cid.toString() === (r.course._id || r.course).toString())
    );
    if (generalRecords.length > 0) {
      const present = generalRecords.filter((r) => r.status === 'Present').length;
      const late = generalRecords.filter((r) => r.status === 'Late').length;
      const excused = generalRecords.filter((r) => r.status === 'Excused').length;
      const absent = generalRecords.filter((r) => r.status === 'Absent').length;
      const attended = present + late;
      const totalSessions = generalRecords.length;
      const countableGeneral = present + late + absent;
      const rate = countableGeneral > 0 ? Math.round((attended / countableGeneral) * 100) : (totalSessions > 0 ? 100 : 0);

      courseSummaries.push({
        courseId: 'general',
        courseName: 'አጠቃላይ የክፍለ-ጊዜ ተገኝነት (General Sessions)',
        courseCode: 'GEN',
        teacherName: 'የሰንበት ት/ቤት',
        grade: student.grade || '—',
        totalSessions,
        present,
        late,
        excused,
        attended,
        missed: absent,
        rate,
      });
    }

    const totalPresent = history.filter((r) => r.status === 'Present').length;
    const totalLate = history.filter((r) => r.status === 'Late').length;
    const totalExcused = history.filter((r) => r.status === 'Excused').length;
    const totalAbsent = history.filter((r) => r.status === 'Absent').length;
    const totalAttendedAll = totalPresent + totalLate;
    const totalSessionsAll = history.length;
    const countableAll = totalPresent + totalLate + totalAbsent;
    const overallRate = countableAll > 0 ? Math.round((totalAttendedAll / countableAll) * 100) : (totalSessionsAll > 0 ? 100 : 0);
    const effectiveRate = overallRate;
    const fullName = getStudentFullName(student);

    // Current consecutive attended streak (history is sorted newest first)
    let currentStreak = 0;
    for (const r of history) {
      if (r.status === 'Present' || r.status === 'Late') currentStreak++;
      else if (r.status === 'Excused') continue;
      else break;
    }

    res.json({
      success: true,
      filters: { startDate: startDate || null, endDate: endDate || null },
      student: {
        _id: student._id,
        fullName,
        studentId: student.studentId || '—',
        grade: student.grade || student.batch || '—',
        studentType: student.studentType || 'regular',
        shift: student.shift || 'weekend',
        phone: student.studentPhone || student.contactPhone || student.userId?.phone || '—',
        email: student.userId?.email || student.email || '—',
        hasTelegram: Boolean(student.telegramChatId),
      },
      summary: {
        totalCourses: studentCourses.length,
        totalSessions: totalSessionsAll,
        totalPresent,
        totalLate,
        totalExcused,
        totalAttended: totalAttendedAll,
        totalMissed: totalAbsent,
        overallRate,
        effectiveRate,
        currentStreak,
        isAtRisk: countableAll > 0 && overallRate < 75,
      },
      courseSummaries,
      attendanceHistory: history.map((r) => ({
        _id: r._id,
        date: r.date,
        checkInTime: r.checkInTime || r.date,
        courseName: r.sessionId?.title || r.session || r.course?.name || r.courseName || 'አጠቃላይ (General)',
        courseCode: r.course?.code || '—',
        teacherName: r.teacherName || r.teacher?.fullName || '—',
        status: r.status || 'Present',
        shift: r.shift || student.shift || 'weekend',
        session: r.sessionId?.title || r.session || 'መደበኛ',
        note: r.excuseReason || r.note || '',
      })),
    });
  } catch (err) {
    console.error('Report by student error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- 2. By Grade Report (Comprehensive Session & Attendance Aggregations) ----------
router.get('/grade/:grade', async (req, res) => {
  try {
    const rawGrade = req.params.grade;
    const { shift, studentType, startDate, endDate, totalSessionsOverride, customSessions } = req.query;

    // 1. Build collision-free grade/batch matching regex (prevents Batch 1 matching Grade 10/11/12)
    const gradeRegex = buildGradeRegex(rawGrade) || new RegExp(escapeRegex(rawGrade), 'i');

    const studentQuery = {
      $or: [{ grade: gradeRegex }, { batch: gradeRegex }],
    };

    // 2. Shift filtering: weekend vs night
    const shiftFilter = buildShiftFilter(shift);
    if (shiftFilter) {
      studentQuery.shift = shiftFilter;
    }

    // 3. Student type filtering: regular vs distance
    if (studentType && studentType !== 'all') {
      if (String(studentType).toLowerCase() === 'regular') {
        studentQuery.studentType = { $in: ['regular', 'Regular', '', null] };
      } else {
        studentQuery.studentType = { $regex: new RegExp(`^${escapeRegex(studentType)}$`, 'i') };
      }
    }

    const students = await Student.find(studentQuery)
      .populate('userId', 'email phone fullName')
      .populate('courses', 'name code')
      .sort({ firstName: 1, lastName: 1 })
      .lean();

    if (!students || students.length === 0) {
      return res.json({
        success: true,
        grade: rawGrade,
        filters: {
          shift: shift || 'all',
          studentType: studentType || 'all',
          startDate: startDate || null,
          endDate: endDate || null,
        },
        summary: {
          totalStudents: 0,
          totalSessions: 0,
          totalAttended: 0,
          totalLate: 0,
          totalExcused: 0,
          totalAbsent: 0,
          atRiskCount: 0,
          averageRate: 0,
        },
        sessions: [],
        students: [],
      });
    }

    const studentIds = students.map((s) => s._id);

    // 4. Build Date Range Filter (Ethiopian UTC+3 boundaries)
    const dateQuery = buildDateRangeFilter(startDate, endDate);
    let sessionDateQuery = {};
    if (startDate && endDate) {
      sessionDateQuery = { sessionDate: { $gte: startDate, $lte: endDate } };
    } else if (startDate) {
      sessionDateQuery = { sessionDate: { $gte: startDate } };
    } else if (endDate) {
      sessionDateQuery = { sessionDate: { $lte: endDate } };
    }

    // 5. Query ALL valid ClassSessions held for THIS grade in the date range (across shifts)
    //    - selectedShiftSessions drives summary.totalSessions & data.sessions (never inflated by other shift!)
    //    - allGradeValidSessionMap scopes each student's attendance so shift-transfer students (e.g. Night -> Weekend)
    //      keep their full Grade attendance history across both shifts instead of resetting to 100%!
    const allGradeSessionQuery = {
      $or: [
        { grade: gradeRegex },
        { targetGrades: gradeRegex },
        {
          isCombinedSession: true,
          $or: [
            { targetGrades: { $exists: false } },
            { targetGrades: { $size: 0 } },
            { targetGrades: { $regex: /^all$/i } },
            { targetGrades: gradeRegex },
          ],
        },
      ],
      status: { $in: ['closed', 'open', 'completed', 'active'] },
      ...sessionDateQuery,
    };
    const sNorm = shift && shift !== 'all' ? String(shift).toLowerCase().trim() : '';
    const nightRx = /night|ማታ/i;
    const isFilteringNight = Boolean(sNorm && (sNorm === 'night' || sNorm === 'የማታ' || sNorm === 'ማታ' || nightRx.test(sNorm)));
    const isFilteringWeekend = Boolean(sNorm && (sNorm === 'weekend' || sNorm === 'day' || sNorm === 'የቀን' || sNorm === 'ቀን'));

    const sessionMatchesSelectedShift = (cs) => {
      const sh = String(cs.shift || '');
      const tShifts = Array.isArray(cs.targetShifts) ? cs.targetShifts.map((x) => String(x || '')) : [];
      if (isFilteringNight) {
        return nightRx.test(sh) || tShifts.some((t) => nightRx.test(t));
      }
      if (isFilteringWeekend) {
        return !nightRx.test(sh) || tShifts.some((t) => ['weekend', 'day', 'all'].includes(t.toLowerCase()));
      }
      return true;
    };

    const [allGradeClassSessions, rawGradeAttendances] = await Promise.all([
      ClassSession.find(allGradeSessionQuery)
        .select('_id sessionDate title grade shift targetShifts status startTime endTime createdBy stats')
        .populate('createdBy', 'fullName')
        .sort({ sessionDate: -1 })
        .lean()
        .catch(() => []),
      // Keep raw sessionId (unpopulated) so orphaned/deleted sessionIds are never mistaken for null legacy records!
      Attendance.find({
        student: { $in: studentIds },
        ...dateQuery,
      })
        .sort({ date: -1, checkInTime: -1 })
        .lean(),
    ]);

    const classSessions = allGradeClassSessions.filter(sessionMatchesSelectedShift);
    const allGradeSessionMap = new Map(allGradeClassSessions.map((cs) => [cs._id.toString(), cs]));
    const selectedShiftSessionIdSet = new Set(classSessions.map((cs) => cs._id.toString()));
    const selectedShiftSessionDateSet = new Set(classSessions.map((cs) => cs.sessionDate).filter(Boolean));

    // 6. Scope Attendance records to ALL valid (non-deleted, non-cancelled) sessions for THIS Grade
    //    (preserves prior-shift history for students who transferred Night <-> Weekend while excluding
    //     deleted/cancelled sessions and other-grade sessions!)
    const attendanceRecords = rawGradeAttendances.filter((att) => {
      if (att.sessionId) {
        return allGradeSessionMap.has(att.sessionId.toString());
      }
      // Genuine legacy / manual roll-call record (sessionId === null)
      return true;
    });

    // 7. Calculate total distinct sessions held for THIS selected Grade + Shift
    //    (Never inflated by a transferred student's previous-shift sessions!)
    const distinctSessionKeys = new Set(selectedShiftSessionIdSet);
    attendanceRecords.forEach((att) => {
      if (!att.sessionId && att.date) {
        const recIsNight = nightRx.test(String(att.shift || ''));
        const matchesShift = isFilteringNight ? recIsNight : isFilteringWeekend ? !recIsNight : true;
        if (!matchesShift) return;
        const dateStr = toEthiopianDateKey(att.date);
        if (dateStr && !selectedShiftSessionDateSet.has(dateStr)) {
          distinctSessionKeys.add(`legacy_${dateStr}`);
        }
      }
    });

    const parsedOverride = parseInt(totalSessionsOverride || customSessions, 10);
    const hasManualOverride = !isNaN(parsedOverride) && parsedOverride > 0;
    const totalSessionsHeld = hasManualOverride ? parsedOverride : distinctSessionKeys.size;

    // 8. Map attendance per student cleanly (deduplicated per session/date)
    const studentRecordsMap = new Map();
    for (const att of attendanceRecords) {
      const sId = att.student.toString();
      if (!studentRecordsMap.has(sId)) {
        studentRecordsMap.set(sId, new Map());
      }
      const sessionMap = studentRecordsMap.get(sId);
      const sessionKey = att.sessionId
        ? att.sessionId.toString()
        : att.date
        ? `legacy_${toEthiopianDateKey(att.date)}`
        : att._id.toString();

      if (!sessionMap.has(sessionKey)) {
        sessionMap.set(sessionKey, att);
      } else {
        const existing = sessionMap.get(sessionKey);
        if (existing.status === 'Absent' && att.status !== 'Absent') {
          sessionMap.set(sessionKey, att);
        }
      }
    }

    const result = [];
    let grandAttended = 0;
    let grandSessions = 0;
    let grandCountable = 0;
    let grandLate = 0;
    let grandExcused = 0;
    let grandAbsent = 0;
    let atRiskCount = 0;

    for (const student of students) {
      const sId = student._id.toString();
      const sessionMap = studentRecordsMap.get(sId) || new Map();
      const dedupedRecords = Array.from(sessionMap.values());

      let presentOnly = 0;
      let attended = 0;
      let late = 0;
      let excused = 0;
      let recordedAbsent = 0;
      let currentShiftTotal = 0;
      let currentShiftAttended = 0;
      let otherShiftTotal = 0;
      let otherShiftAttended = 0;
      const stuIsNight = nightRx.test(String(student.shift || ''));

      for (const r of dedupedRecords) {
        const sess = r.sessionId ? allGradeSessionMap.get(r.sessionId.toString()) : null;
        const recShiftStr = String(sess?.shift || r.shift || student.shift || '');
        const recIsNight = nightRx.test(recShiftStr);
        const isOtherShift = recIsNight !== stuIsNight;
        const isAtt = r.status === 'Present' || r.status === 'Late';
        if (isOtherShift) {
          otherShiftTotal++;
          if (isAtt) otherShiftAttended++;
        } else {
          currentShiftTotal++;
          if (isAtt) currentShiftAttended++;
        }

        if (r.status === 'Present') {
          presentOnly++;
          attended++;
        } else if (r.status === 'Late') {
          attended++;
          late++;
        } else if (r.status === 'Excused') excused++;
        else if (r.status === 'Absent') recordedAbsent++;
      }

      // Expected sessions for this student:
      // In Auto mode, use the student's actual recorded sessions in this grade/shift so students who
      // transferred shifts (e.g. Night -> Weekend) or registered mid-year are NOT charged fake absences
      // for sessions that happened before they joined this shift!
      // (Every active student already receives explicit Absent records on session close via sessionAutoCloseService.)
      const studentTotalSessions = hasManualOverride
        ? totalSessionsHeld
        : dedupedRecords.length;

      const totalMissed = hasManualOverride
        ? Math.max(recordedAbsent, Math.max(0, studentTotalSessions - attended - excused))
        : recordedAbsent;
      // Approved Excused leave does not penalize attendance %
      const studentCountable = Math.max(0, studentTotalSessions - excused);
      const studentRate =
        studentCountable > 0
          ? Math.min(100, Math.round((attended / studentCountable) * 100))
          : studentTotalSessions > 0 || attended > 0
          ? 100
          : 0;
      const isAtRisk = studentCountable > 0 && studentRate < 75;
      if (isAtRisk) atRiskCount++;

      grandAttended += attended;
      grandSessions += studentTotalSessions;
      grandCountable += studentCountable;
      grandLate += late;
      grandExcused += excused;
      grandAbsent += totalMissed;

      const fullName = getStudentFullName(student);

      result.push({
        studentId: student._id,
        studentCustomId: student.studentId || '—',
        studentName: fullName,
        studentType: student.studentType || 'regular',
        shift: student.shift || 'weekend',
        phone: student.studentPhone || student.contactPhone || '—',
        email: student.userId?.email || '—',
        hasTelegram: Boolean(student.telegramChatId),
        present: presentOnly,
        attended,
        late,
        excused,
        absent: totalMissed,
        overallAttended: attended,
        overallSessions: studentTotalSessions,
        overallMissed: totalMissed,
        overallRate: studentRate,
        isAtRisk,
        hasShiftTransferHistory: otherShiftTotal > 0,
        shiftHistory: otherShiftTotal > 0
          ? {
              currentShift: stuIsNight ? 'night' : 'weekend',
              currentShiftAttended,
              currentShiftTotal,
              otherShift: stuIsNight ? 'weekend' : 'night',
              otherShiftAttended,
              otherShiftTotal,
            }
          : null,
      });
    }

    const averageRate =
      grandCountable > 0
        ? Math.min(100, Math.round((grandAttended / grandCountable) * 100))
        : students.length > 0
        ? Math.round(result.reduce((acc, s) => acc + s.overallRate, 0) / students.length)
        : 0;

    res.json({
      success: true,
      grade: rawGrade,
      filters: {
        shift: shift || 'all',
        studentType: studentType || 'all',
        startDate: startDate || null,
        endDate: endDate || null,
      },
      summary: {
        totalStudents: students.length,
        totalSessions: totalSessionsHeld,
        isManuallyAdjusted: hasManualOverride,
        totalAttended: grandAttended,
        totalLate: grandLate,
        totalExcused: grandExcused,
        totalAbsent: grandAbsent,
        atRiskCount,
        averageRate,
      },
      sessions: classSessions.slice(0, 60).map((cs) => ({
        _id: cs._id,
        title: cs.title || cs.grade,
        sessionDate: cs.sessionDate,
        startTime: cs.startTime,
        endTime: cs.endTime,
        status: cs.status,
        createdBy: cs.createdBy?.fullName || null,
        stats: cs.stats || null,
      })),
      students: result,
    });
  } catch (err) {
    console.error('Report by grade error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- 3. By Course Report (With Grade Fallback & Full Breakdown) ----------
router.get('/course/:courseId', async (req, res) => {
  try {
    const courseObjId = toObjectId(req.params.courseId);
    if (!courseObjId) {
      return res.status(400).json({ success: false, message: 'Invalid Course ID format' });
    }

    const { startDate, endDate } = req.query;
    const dateFilter = buildDateRangeFilter(startDate, endDate);

    let [course, directStudents, rawCourseAttendances] = await Promise.all([
      Course.findById(courseObjId).populate('teacher', 'fullName email phone').lean(),
      Student.find({ courses: courseObjId })
        .populate('userId', 'email phone')
        .sort({ firstName: 1, lastName: 1 })
        .lean(),
      Attendance.find({ course: courseObjId, ...dateFilter })
        .populate('sessionId', 'status sessionDate')
        .lean(),
    ]);

    // Fallback to Legacy Course model if ID originated from legacy collection
    if (!course && LegacyCourse) {
      course = await LegacyCourse.findById(courseObjId).populate('teacher', 'fullName email phone').lean().catch(() => null);
    }

    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

    let students = directStudents;
    if (students.length === 0 && course.grade) {
      const gRegex = buildGradeRegex(course.grade) || new RegExp(escapeRegex(course.grade), 'i');
      const fallbackQuery = { $or: [{ grade: gRegex }, { batch: gRegex }] };
      if (course.studentType) {
        fallbackQuery.studentType =
          String(course.studentType).toLowerCase() === 'regular'
            ? { $in: ['regular', 'Regular', '', null] }
            : course.studentType;
      }
      students = await Student.find(fallbackQuery)
        .populate('userId', 'email phone')
        .sort({ firstName: 1, lastName: 1 })
        .lean();
    }

    const attendances = deduplicateAttendanceRecords(rawCourseAttendances);

    const distinctSessionKeys = new Set(
      attendances
        .map((a) => (a.sessionId?._id ? a.sessionId._id.toString() : a.sessionId ? a.sessionId.toString() : toEthiopianDateKey(a.date)))
        .filter(Boolean)
    );
    const totalSessions = distinctSessionKeys.size;

    const studentMap = new Map();
    for (const a of attendances) {
      const sId = a.student?.toString();
      if (!sId) continue;
      if (!studentMap.has(sId)) {
        studentMap.set(sId, { present: 0, late: 0, excused: 0, absent: 0 });
      }
      const entry = studentMap.get(sId);
      if (a.status === 'Present') entry.present++;
      else if (a.status === 'Late') entry.late++;
      else if (a.status === 'Excused') entry.excused++;
      else if (a.status === 'Absent') entry.absent++;
    }

    const studentSummaries = [];
    let totalAttendedInCourse = 0;
    let totalCountableInCourse = 0;
    let totalLateInCourse = 0;
    let totalExcusedInCourse = 0;
    let totalAbsentInCourse = 0;
    let atRiskCount = 0;

    for (const student of students) {
      const stats = studentMap.get(student._id.toString()) || { present: 0, late: 0, excused: 0, absent: 0 };
      const attended = stats.present + stats.late;
      const missed = Math.max(stats.absent, Math.max(0, totalSessions - attended - stats.excused));
      const countable = Math.max(0, totalSessions - stats.excused);
      const rate = countable > 0 ? Math.min(100, Math.round((attended / countable) * 100)) : (totalSessions > 0 || attended > 0 ? 100 : 0);
      const isAtRisk = countable > 0 && rate < 75;
      if (isAtRisk) atRiskCount++;

      totalAttendedInCourse += attended;
      totalCountableInCourse += countable;
      totalLateInCourse += stats.late;
      totalExcusedInCourse += stats.excused;
      totalAbsentInCourse += missed;

      studentSummaries.push({
        studentId: student._id,
        studentCustomId: student.studentId || '—',
        studentName: getStudentFullName(student),
        grade: student.grade || course.grade || '—',
        phone: student.studentPhone || student.contactPhone || '—',
        email: student.userId?.email || '—',
        hasTelegram: Boolean(student.telegramChatId),
        present: stats.present,
        late: stats.late,
        excused: stats.excused,
        attended,
        missed,
        totalSessions,
        rate,
        isAtRisk,
      });
    }

    const averageRate =
      totalCountableInCourse > 0
        ? Math.min(100, Math.round((totalAttendedInCourse / totalCountableInCourse) * 100))
        : (students.length > 0 && totalSessions > 0 ? 100 : 0);

    res.json({
      success: true,
      filters: { startDate: startDate || null, endDate: endDate || null },
      course: {
        _id: course._id,
        name: course.name,
        code: course.code || '—',
        grade: course.grade || '—',
        shift: course.shift || '—',
        teacherName: course.teacher?.fullName || 'ያልተመደበ',
        teacherEmail: course.teacher?.email || '',
        teacherPhone: course.teacher?.phone || '',
      },
      summary: {
        totalEnrolled: students.length,
        totalSessions,
        totalAttended: totalAttendedInCourse,
        totalLate: totalLateInCourse,
        totalExcused: totalExcusedInCourse,
        totalAbsent: totalAbsentInCourse,
        atRiskCount,
        averageRate,
      },
      students: studentSummaries,
    });
  } catch (err) {
    console.error('Report by course error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- 4. By Teacher Report (Supports Date Range + EducationCourse + Direct Session Records) ----------
router.get('/teacher/:teacherId', async (req, res) => {
  try {
    const teacherObjId = toObjectId(req.params.teacherId);
    if (!teacherObjId) {
      return res.status(400).json({ success: false, message: 'Invalid Teacher ID format' });
    }

    const { startDate, endDate } = req.query;
    const dateFilter = buildDateRangeFilter(startDate, endDate);

    let teacherUser = await User.findById(teacherObjId).lean();
    let teacherDoc = await Teacher.findOne({ $or: [{ _id: teacherObjId }, { userId: teacherObjId }] }).lean();
    if (!teacherUser && teacherDoc?.userId) {
      teacherUser = await User.findById(teacherDoc.userId).lean();
    }

    if (!teacherUser && !teacherDoc) {
      return res.status(404).json({ success: false, message: 'Teacher not found' });
    }

    const teacherIds = [teacherObjId];
    if (teacherUser?._id) teacherIds.push(teacherUser._id);
    if (teacherDoc?._id) teacherIds.push(teacherDoc._id);

    let courses = await Course.find({
      $or: [{ teacher: { $in: teacherIds } }, { instructors: { $in: teacherIds } }],
    }).lean();

    // Also include legacy courses if any exist and aren't duplicated
    if (LegacyCourse) {
      const legacyCourses = await LegacyCourse.find({
        $or: [{ teacher: { $in: teacherIds } }, { instructors: { $in: teacherIds } }],
      }).lean().catch(() => []);
      const existingIds = new Set(courses.map((c) => c._id.toString()));
      for (const lc of legacyCourses) {
        if (!existingIds.has(lc._id.toString())) courses.push(lc);
      }
    }

    const courseIds = courses.map((c) => toObjectId(c._id)).filter(Boolean);

    const attendanceQuery = {
      ...dateFilter,
      $or: [
        ...(courseIds.length > 0 ? [{ course: { $in: courseIds } }] : []),
        { teacher: { $in: teacherIds } },
      ],
    };

    const [allStudents, rawAttendances] = await Promise.all([
      courseIds.length > 0 ? Student.find({ courses: { $in: courseIds } }).populate('userId', 'email').lean() : [],
      Attendance.find(attendanceQuery)
        .populate('student', 'firstName middleName lastName studentId grade batch')
        .populate('sessionId', 'status sessionDate')
        .lean(),
    ]);

    const attendances = deduplicateAttendanceRecords(rawAttendances);

    const coursesData = [];
    let grandTotalStudents = 0;

    for (const course of courses) {
      const cIdStr = course._id.toString();
      const courseAtt = attendances.filter((a) => a.course?.toString() === cIdStr);
      const distinctSessions = new Set(
        courseAtt
          .map((a) => (a.sessionId?._id ? a.sessionId._id.toString() : a.sessionId ? a.sessionId.toString() : toEthiopianDateKey(a.date)))
          .filter(Boolean)
      );
      const totalSessions = distinctSessions.size;

      let courseStudents = allStudents.filter((s) =>
        (s.courses || []).some((c) => (c._id || c).toString() === cIdStr)
      );

      if (courseStudents.length === 0 && course.grade) {
        const gRegex = buildGradeRegex(course.grade) || new RegExp(escapeRegex(course.grade), 'i');
        courseStudents = await Student.find({ $or: [{ grade: gRegex }, { batch: gRegex }] })
          .populate('userId', 'email')
          .lean();
      }

      grandTotalStudents += courseStudents.length;

      const byStudent = new Map();
      for (const a of courseAtt) {
        const sId = (a.student?._id || a.student)?.toString();
        if (!sId) continue;
        if (!byStudent.has(sId)) byStudent.set(sId, { present: 0, late: 0, excused: 0, absent: 0 });
        const entry = byStudent.get(sId);
        if (a.status === 'Present') entry.present++;
        else if (a.status === 'Late') entry.late++;
        else if (a.status === 'Excused') entry.excused++;
        else if (a.status === 'Absent') entry.absent++;
      }

      let courseAttendedSum = 0;
      let courseCountableSum = 0;
      const studentSummaries = courseStudents.map((student) => {
        const stats = byStudent.get(student._id.toString()) || { present: 0, late: 0, excused: 0, absent: 0 };
        const attended = stats.present + stats.late;
        const missed = Math.max(stats.absent, Math.max(0, totalSessions - attended - stats.excused));
        const countable = Math.max(0, totalSessions - stats.excused);
        const rate = countable > 0 ? Math.min(100, Math.round((attended / countable) * 100)) : (totalSessions > 0 || attended > 0 ? 100 : 0);
        courseAttendedSum += attended;
        courseCountableSum += countable;

        return {
          studentId: student._id,
          studentCustomId: student.studentId || '—',
          studentName: getStudentFullName(student),
          grade: student.grade || course.grade || '—',
          present: stats.present,
          late: stats.late,
          excused: stats.excused,
          attended,
          missed,
          totalSessions,
          rate,
          isAtRisk: countable > 0 && rate < 75,
        };
      });

      const courseAverageRate =
        courseCountableSum > 0
          ? Math.min(100, Math.round((courseAttendedSum / courseCountableSum) * 100))
          : (courseStudents.length > 0 && totalSessions > 0 ? 100 : 0);

      coursesData.push({
        courseId: course._id,
        courseName: course.name,
        courseCode: course.code || '—',
        grade: course.grade || '—',
        totalSessions,
        enrolledCount: courseStudents.length,
        averageRate: courseAverageRate,
        students: studentSummaries,
      });
    }

    // Also include attendance directly recorded by this teacher without a linked course (general sessions)
    const courseIdSet = new Set(courses.map((c) => c._id.toString()));
    const directSessionAtt = attendances.filter(
      (a) => !a.course || !courseIdSet.has(a.course.toString())
    );
    if (directSessionAtt.length > 0) {
      const distinctDirectSessions = new Set(
        directSessionAtt
          .map((a) => (a.sessionId?._id ? a.sessionId._id.toString() : a.sessionId ? a.sessionId.toString() : toEthiopianDateKey(a.date)))
          .filter(Boolean)
      );
      const directTotalSessions = distinctDirectSessions.size;
      const byStudentDirect = new Map();
      for (const a of directSessionAtt) {
        const sObj = a.student;
        const sId = (sObj?._id || a.student)?.toString();
        if (!sId) continue;
        if (!byStudentDirect.has(sId)) {
          byStudentDirect.set(sId, {
            studentId: sId,
            studentCustomId: sObj?.studentId || '—',
            studentName: sObj ? getStudentFullName(sObj) : (a.studentName || 'ተማሪ'),
            grade: sObj?.grade || sObj?.batch || a.grade || '—',
            present: 0,
            late: 0,
            excused: 0,
            absent: 0,
          });
        }
        const e = byStudentDirect.get(sId);
        if (a.status === 'Present') e.present++;
        else if (a.status === 'Late') e.late++;
        else if (a.status === 'Excused') e.excused++;
        else if (a.status === 'Absent') e.absent++;
      }

      let directAttSum = 0;
      let directCountableSum = 0;
      const directStudentSummaries = Array.from(byStudentDirect.values()).map((st) => {
        const attended = st.present + st.late;
        const total = Math.max(directTotalSessions, st.present + st.late + st.excused + st.absent);
        const missed = Math.max(st.absent, Math.max(0, total - attended - st.excused));
        const countable = Math.max(0, total - st.excused);
        const rate = countable > 0 ? Math.min(100, Math.round((attended / countable) * 100)) : (total > 0 ? 100 : 0);
        directAttSum += attended;
        directCountableSum += countable;
        return {
          ...st,
          attended,
          missed,
          totalSessions: total,
          rate,
          isAtRisk: countable > 0 && rate < 75,
        };
      });

      const directAvgRate =
        directCountableSum > 0
          ? Math.min(100, Math.round((directAttSum / directCountableSum) * 100))
          : (directStudentSummaries.length > 0 && directTotalSessions > 0 ? 100 : 0);

      grandTotalStudents += directStudentSummaries.length;
      coursesData.push({
        courseId: 'direct-sessions',
        courseName: 'ቀጥተኛ የክፍለ-ጊዜ መገኘት (Direct Sessions Taken)',
        courseCode: 'SESSION',
        grade: 'አጠቃላይ',
        totalSessions: directTotalSessions,
        enrolledCount: directStudentSummaries.length,
        averageRate: directAvgRate,
        students: directStudentSummaries,
      });
    }

    res.json({
      success: true,
      filters: { startDate: startDate || null, endDate: endDate || null },
      teacher: {
        _id: teacherUser?._id || teacherDoc?._id,
        fullName: teacherUser?.fullName || teacherDoc?.fullName || 'መምህር',
        email: teacherUser?.email || teacherDoc?.email || '—',
        phone: teacherUser?.phone || teacherDoc?.phone || '—',
      },
      summary: {
        totalCourses: coursesData.length,
        totalStudents: grandTotalStudents,
      },
      courses: coursesData,
    });
  } catch (err) {
    console.error('Report by teacher error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- 5. By Date Report (Deduplicated, Ethiopian Timezone & Enriched) ----------
router.get('/date', async (req, res) => {
  try {
    const { date, shift, grade } = req.query;
    const effectiveDate = date || getEthiopianTimeInfo().dateString;

    const query = { ...buildDateRangeFilter(effectiveDate, effectiveDate) };

    const shiftFilter = buildShiftFilter(shift);
    if (shiftFilter) {
      query.shift = shiftFilter;
    }

    if (grade && grade !== 'all') {
      const gradeRegex = buildGradeRegex(grade);
      if (gradeRegex) {
        query.$or = [{ grade: gradeRegex }, { batch: gradeRegex }];
      }
    }

    const rawRecords = await Attendance.find(query)
      .select('student course teacher date checkInTime status shift session sessionId studentName studentType grade courseName teacherName excuseReason note')
      .populate('student', 'firstName middleName lastName studentId grade studentType shift')
      .populate('course', 'name code')
      .populate('teacher', 'fullName')
      .sort({ checkInTime: -1, date: 1 })
      .lean();

    const hydratedDateRecords = await filterAndHydrateValidRecords(rawRecords, { requireActiveStudent: true });
    const records = deduplicateAttendanceRecords(hydratedDateRecords);

    const formattedRecords = records.map((r) => {
      const studentName = r.student ? getStudentFullName(r.student) : r.studentName || 'ተማሪ';
      return {
        _id: r._id,
        time: r.checkInTime || r.date,
        studentId: r.student?.studentId || '—',
        studentName,
        studentType: r.studentType || r.student?.studentType || 'regular',
        shift: r.shift || r.student?.shift || 'weekend',
        grade: r.grade || r.student?.grade || '—',
        courseName: r.sessionId?.title || r.session || r.course?.name || r.courseName || 'አጠቃላይ (General)',
        courseCode: r.course?.code || '—',
        teacherName: r.teacherName || r.teacher?.fullName || '—',
        status: r.status || 'Present',
        note: r.excuseReason || r.note || '',
      };
    });

    const totalPresentOnly = formattedRecords.filter((r) => r.status === 'Present').length;
    const totalLate = formattedRecords.filter((r) => r.status === 'Late').length;
    const totalExcused = formattedRecords.filter((r) => r.status === 'Excused').length;
    const totalAbsent = formattedRecords.filter((r) => r.status === 'Absent').length;
    const totalRecords = formattedRecords.length;
    const countable = totalPresentOnly + totalLate + totalAbsent;
    const attendanceRate =
      countable > 0 ? Math.round(((totalPresentOnly + totalLate) / countable) * 100) : (totalRecords > 0 ? 100 : 0);

    res.json({
      success: true,
      date: effectiveDate,
      summary: {
        totalPresent: totalPresentOnly + totalLate,
        totalOnTime: totalPresentOnly,
        totalLate,
        totalAbsent,
        totalExcused,
        totalRecords,
        attendanceRate,
      },
      records: formattedRecords,
    });
  } catch (err) {
    console.error('Report by date error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- 6. Send Formatted Attendance Report to Telegram (Admin DM and/or Class Groups) ----------
router.post('/send-telegram', async (req, res) => {
  try {
    const {
      messageText,
      targetGrade = null,
      targetShift = null,
      sendToSelf = true,
      sendToGroups = false,
      targetGroupId = null,
    } = req.body || {};

    if (!messageText || !String(messageText).trim()) {
      return res.status(400).json({ success: false, message: 'የሚላከው የሪፖርት ጽሑፍ ያስፈልጋል።' });
    }

    const { sendAttendanceReportToTelegram } = require('../../services/telegramBotService');
    const result = await sendAttendanceReportToTelegram({
      adminUser: req.user,
      messageText: String(messageText).trim(),
      targetGrade,
      targetShift,
      sendToSelf: Boolean(sendToSelf),
      sendToGroups: Boolean(sendToGroups),
      targetGroupId,
    });

    if (!result.success) {
      return res.status(400).json(result);
    }

    res.json(result);
  } catch (err) {
    console.error('Send report to Telegram error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- 7. Periodic (Monthly / Quarterly) Attendance Reports -> Student Dashboard + Telegram DM ----------
const formatGradeLabelAm = (g) => {
  if (!g) return '—';
  const m = String(g).match(/\d+/);
  if (m) return `${m[0]}ኛ ክፍል`;
  return String(g);
};

const formatShiftLabelAm = (shift, studentType) => {
  if (String(studentType || '').toLowerCase() === 'distance' || shift === 'distance') return 'የርቀት';
  if (/night|ማታ/i.test(String(shift || ''))) return 'ማታ';
  return 'ቀን';
};

const escapeTgHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const buildVisualProgressBar = (rate) => {
  const clamped = Math.max(0, Math.min(100, Number(rate) || 0));
  const filled = Math.round(clamped / 10);
  const empty = 10 - filled;
  const fillChar = clamped >= 85 ? '🟩' : clamped >= 70 ? '🟨' : '🟧';
  return `${fillChar.repeat(filled)}${'⬜'.repeat(empty)}  <b>${clamped}%</b>`;
};

const getSpiritualEncouragement = (rate, attended = 0) => {
  const r = Number(rate) || 0;
  if (r >= 85) {
    return {
      icon: '🌟',
      title: 'ድንቅ መንፈሳዊ ትጋት!',
      message:
        'በቤተ እግዚአብሔር በመገኘትዎ እጅግ ደስ ተሰኝተናል፤ እግዚአብሔር ጸጋውንና በረከቱን ያብዛልዎት!',
      verse: '«በቤትህ የሚኖሩ ሁሉ ምስጉኖች ናቸው፤ ለዓለምና ለዘላለምም ያመሰግኑሃል።»',
      ref: 'መዝሙረ ዳዊት 84፥4',
    };
  }
  if (r >= 70) {
    return {
      icon: '💛',
      title: 'መልካም መንፈሳዊ ጉዞ!',
      message:
        'ትንሽ ተጨማሪ ትጋት ቢጨምሩ የላቀ መንፈሳዊ ፍሬ ያፈራሉ፤ በሚቀጥሉት ክፍለ-ጊዜያት አብረን እንድንማር እንጠብቅዎታለን!',
      verse: '«መልካምንም ለማድረግ አንታክት፤ ባንዝልም በጊዜው እናጭዳለን።»',
      ref: 'ገላትያ 6፥9',
    };
  }
  if (attended === 0) {
    return {
      icon: '🕊️',
      title: 'በጉባኤያችን እጅግ ናፍቀንዎታል!',
      message:
        'ቤተ ክርስቲያን ሁልጊዜ በፍቅር ትቀበልዎታለች፤ በሚቀጥለው ክፍለ-ጊዜ አብረን እንድንማርና እንድንባረክ በፍቅር እንጋብዝዎታለን።',
      verse: '«ወደ እግዚአብሔር ቤት እንሂድ ባሉኝ ጊዜ ደስ አለኝ።»',
      ref: 'መዝሙረ ዳዊት 122፥1',
    };
  }
  return {
    icon: '🕊️',
    title: 'በጉባኤያችን መገኘትዎ ትልቅ ደስታ ነው!',
    message:
      'ባለፈው ጊዜ ጥቂት ክፍለ-ጊዜያት ቢያልፍዎትም፣ በሚቀጥሉት ቀናት በትጋት በመገኘት መንፈሳዊ ሕይወትዎን እንዲያበለጽጉ በፍቅር እንጋብዝዎታለን።',
    verse: '«ወደ እግዚአብሔር ቤት እንሂድ ባሉኝ ጊዜ ደስ አለኝ።»',
    ref: 'መዝሙረ ዳዊት 122፥1',
  };
};

const buildStudentPeriodicTelegramText = ({
  studentName,
  studentCustomId,
  grade,
  shift,
  studentType,
  periodType,
  periodLabel,
  startDate,
  endDate,
  stats,
  customNote,
}) => {
  const title = periodType === 'quarterly' ? '📆 የሩብ ዓመት የመገኘት ሪፖርት' : '📊 ወርሃዊ የመገኘት ሪፖርት';
  const ethStart = formatEthiopianDate(`${startDate}T12:00:00Z`);
  const ethEnd = formatEthiopianDate(`${endDate}T12:00:00Z`);
  const rate = stats.rate ?? 0;
  const spiritual = getSpiritualEncouragement(rate, stats.attended ?? 0);

  const safeName = escapeTgHtml(studentName);
  const safeId = studentCustomId && studentCustomId !== '—' ? ` <code>${escapeTgHtml(studentCustomId)}</code>` : '';
  const safeGrade = escapeTgHtml(formatGradeLabelAm(grade));
  const safeShift = escapeTgHtml(formatShiftLabelAm(shift, studentType));
  const safePeriod = escapeTgHtml(periodLabel);

  const summaryLines = [
    `👤 <b>${safeName}</b>${safeId}`,
    `🏫 ${safeGrade} (${safeShift})`,
    `🗓 ${safePeriod}`,
    `<i>📅 ${escapeTgHtml(ethStart)} — ${escapeTgHtml(ethEnd)}</i>`,
    '',
    buildVisualProgressBar(rate),
    '',
    `• የተካሄዱ ክፍለ-ጊዜያት፦ <b>${stats.totalSessions}</b>`,
    `• 🟢 የተገኙበት፦ <b>${stats.attended}</b>${stats.late > 0 ? ` <i>(ዘግይቶ: ${stats.late})</i>` : ''}`,
    ...(stats.excused > 0 ? [`• 🔵 በፈቃድ፦ <b>${stats.excused}</b>`] : []),
    `• 🔴 የቀሩበት፦ <b>${stats.absent}</b>`,
  ];

  const spiritualCard = [
    `${spiritual.icon} <b>${spiritual.title}</b>`,
    spiritual.message,
    '',
    `<i>📖 ${spiritual.verse}</i>`,
    `<i>— ${spiritual.ref}</i>`,
  ].join('\n');

  const parts = [
    `✝️ <b>ሰላመ እግዚአብሔር ከእርስዎ ጋር ይሁን!</b>`,
    `<b>${title}</b>`,
    `<i>⛪ ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት</i>`,
    '',
    `<blockquote>${summaryLines.join('\n')}</blockquote>`,
    '',
    `<blockquote>${spiritualCard}</blockquote>`,
  ];

  if (customNote && String(customNote).trim()) {
    parts.push('', `💬 <b>ከሰንበት ት/ቤቱ መልእክት፦</b>\n<i>${escapeTgHtml(String(customNote).trim())}</i>`);
  }

  parts.push(
    '',
    `🙏 <b>እግዚአብሔር ይባርክዎት!</b> <i>በቀጣዩ ክፍለ-ጊዜ እንገናኝ።</i>`
  );

  return parts.join('\n');
};

router.post('/send-periodic', async (req, res) => {
  try {
    const {
      periodType = 'monthly',
      periodLabel = '',
      startDate,
      endDate,
      grade = 'all',
      shift = 'all',
      studentType = 'all',
      customNote = '',
      sendToDashboard = true,
      sendToTelegram = true,
      onlyWithRecords = true,
      dryRun = false,
    } = req.body || {};

    if (!['monthly', 'quarterly'].includes(periodType)) {
      return res.status(400).json({ success: false, message: 'periodType must be monthly or quarterly' });
    }
    if (!startDate || !endDate) {
      return res.status(400).json({ success: false, message: 'እባክዎ የመጀመሪያና የመጨረሻ ቀን ይምረጡ።' });
    }
    if (!dryRun && !sendToDashboard && !sendToTelegram) {
      return res.status(400).json({ success: false, message: 'ቢያንስ ዳሽቦርድ ወይም ቴሌግራም ይምረጡ።' });
    }

    const cleanLabel =
      String(periodLabel || '').trim() ||
      (periodType === 'quarterly' ? 'የሩብ ዓመት ሪፖርት' : 'ወርሃዊ ሪፖርት');

    // 1. Find target active students (using current grade/shift/studentType)
    const studentQuery = {
      status: { $nin: ['rejected', 'inactive', 'disabled', 'suspended'] },
    };
    if (grade && grade !== 'all') {
      const gRe = buildGradeRegex(grade);
      if (gRe) studentQuery.$or = [{ grade: gRe }, { batch: gRe }];
    }
    const shiftFilter = buildShiftFilter(shift);
    if (shiftFilter) {
      studentQuery.shift = shiftFilter;
    }
    if (studentType && studentType !== 'all') {
      studentQuery.studentType =
        String(studentType).toLowerCase() === 'regular'
          ? { $in: ['regular', 'Regular', '', null] }
          : { $regex: new RegExp(`^${escapeRegex(studentType)}$`, 'i') };
    }

    const students = await Student.find(studentQuery)
      .select('firstName middleName lastName studentId grade batch studentType shift telegramChatId userId')
      .populate('userId', 'telegramChatId')
      .sort({ grade: 1, firstName: 1 })
      .lean();

    if (students.length === 0) {
      return res.json({
        success: true,
        dryRun: Boolean(dryRun),
        totalTargetStudents: 0,
        linkedTelegramCount: 0,
        averageRate: 0,
        atRiskCount: 0,
        dashboardSaved: 0,
        telegramSent: 0,
        telegramNotLinked: 0,
        telegramFailed: 0,
        message: 'በተመረጠው ማጣሪያ የተገኘ ተማሪ የለም።',
      });
    }

    const studentIds = students.map((s) => s._id);
    const dateRange = buildDateRangeFilter(startDate, endDate);

    // 2. Load ALL attendance records for these students in the date range (includes prior-shift history!)
    const rawRecords = await Attendance.find({
      student: { $in: studentIds },
      ...dateRange,
    })
      .sort({ date: -1, checkInTime: -1 })
      .lean();

    const hydratedRecords = await filterAndHydrateValidRecords(rawRecords, { requireActiveStudent: false });
    const dedupedRecords = deduplicateAttendanceRecords(hydratedRecords);

    // 3. Aggregate per student using unified Excused-excluded formula
    const byStudent = new Map();
    for (const r of dedupedRecords) {
      const sId = (r.student?._id || r.student || '').toString();
      if (!sId) continue;
      if (!byStudent.has(sId)) byStudent.set(sId, []);
      byStudent.get(sId).push(r);
    }

    const nightRx = /night|ማታ/i;
    const prepared = [];
    let grandAttended = 0;
    let grandCountable = 0;
    let atRiskCount = 0;
    let linkedTelegramCount = 0;

    for (const stu of students) {
      const sId = stu._id.toString();
      const sRecs = byStudent.get(sId) || [];
      if (onlyWithRecords && sRecs.length === 0) continue;

      let present = 0;
      let late = 0;
      let excused = 0;
      let absent = 0;
      let otherShiftCount = 0;
      const stuIsNight = nightRx.test(String(stu.shift || ''));

      for (const r of sRecs) {
        const recShift = String(r.sessionId?.shift || r.shift || stu.shift || '');
        if (nightRx.test(recShift) !== stuIsNight) otherShiftCount++;
        const st = r.status || 'Present';
        if (st === 'Present') present++;
        else if (st === 'Late') late++;
        else if (st === 'Excused') excused++;
        else if (st === 'Absent') absent++;
      }

      const attended = present + late;
      const totalSessions = sRecs.length;
      const countable = present + late + absent;
      const rate = countable > 0 ? Math.min(100, Math.round((attended / countable) * 100)) : (totalSessions > 0 ? 100 : 0);

      grandAttended += attended;
      grandCountable += countable;
      if (countable > 0 && rate < 75) atRiskCount++;

      const chatId = String(stu.telegramChatId || stu.userId?.telegramChatId || '').trim();
      if (chatId) linkedTelegramCount++;

      prepared.push({
        student: stu._id,
        studentCustomId: stu.studentId || '—',
        studentName: getStudentFullName(stu),
        grade: stu.grade || stu.batch || '—',
        shift: stu.shift || 'weekend',
        studentType: stu.studentType || 'regular',
        chatId,
        stats: {
          totalSessions,
          present,
          late,
          excused,
          absent,
          attended,
          rate,
          hasShiftTransferHistory: otherShiftCount > 0,
        },
      });
    }

    const averageRate = grandCountable > 0 ? Math.round((grandAttended / grandCountable) * 100) : 0;

    // Preview mode (zero writes, zero Telegram messages)
    if (dryRun) {
      return res.json({
        success: true,
        dryRun: true,
        periodType,
        periodLabel: cleanLabel,
        startDate,
        endDate,
        totalTargetStudents: prepared.length,
        linkedTelegramCount,
        averageRate,
        atRiskCount,
        sampleStudents: prepared.slice(0, 5).map((p) => ({
          studentName: p.studentName,
          studentCustomId: p.studentCustomId,
          grade: p.grade,
          shift: p.shift,
          rate: p.stats.rate,
          totalSessions: p.stats.totalSessions,
          hasTelegram: Boolean(p.chatId),
        })),
      });
    }

    if (prepared.length === 0) {
      return res.json({
        success: true,
        dryRun: false,
        totalTargetStudents: 0,
        dashboardSaved: 0,
        telegramSent: 0,
        telegramNotLinked: 0,
        telegramFailed: 0,
        message: 'በተመረጠው የቀን ክልል ውስጥ የመገኘት መዝገብ ያለው ተማሪ አልተገኘም።',
      });
    }

    const batchId = `${periodType}_${startDate}_${endDate}_${Date.now()}`;
    const sentById = req.user?._id || req.user?.id || null;
    const sentByName = req.user?.fullName || req.user?.email || 'Admin';

    // 4. Send Telegram DMs (rate-limit safe, never blocks dashboard publish)
    let telegramSent = 0;
    let telegramNotLinked = 0;
    let telegramFailed = 0;
    const telegramOutcomeByStudent = new Map();

    if (sendToTelegram) {
      const { safeSendMessage } = require('../../services/telegramBotService');
      for (const item of prepared) {
        if (!item.chatId) {
          telegramNotLinked++;
          telegramOutcomeByStudent.set(item.student.toString(), { status: 'not_linked', sentAt: null });
          continue;
        }
        try {
          const text = buildStudentPeriodicTelegramText({
            studentName: item.studentName,
            studentCustomId: item.studentCustomId,
            grade: item.grade,
            shift: item.shift,
            studentType: item.studentType,
            periodType,
            periodLabel: cleanLabel,
            startDate,
            endDate,
            stats: item.stats,
            customNote,
          });
          const portalBase = String(process.env.FRONTEND_URL || process.env.WEB_APP_URL || '').replace(/\/+$/, '');
          const tgOpts = {
            parse_mode: 'HTML',
            ...(portalBase.startsWith('https://')
              ? {
                  reply_markup: {
                    inline_keyboard: [
                      [{ text: '🎓 የተማሪ ዳሽቦርድ ክፈት (Open Dashboard)', url: `${portalBase}/dashboard/attendance` }],
                      [{ text: '📊 ሙሉ የመገኘት ታሪኬ', callback_data: 'cmd_attendance' }],
                    ],
                  },
                }
              : {
                  reply_markup: {
                    inline_keyboard: [
                      [{ text: '📊 ሙሉ የመገኘት ታሪኬ', callback_data: 'cmd_attendance' }],
                    ],
                  },
                }),
          };
          const sent = await safeSendMessage(item.chatId, text, tgOpts);
          if (sent) {
            telegramSent++;
            telegramOutcomeByStudent.set(item.student.toString(), { status: 'sent', sentAt: new Date() });
          } else {
            telegramFailed++;
            telegramOutcomeByStudent.set(item.student.toString(), { status: 'failed', sentAt: null });
          }
        } catch {
          telegramFailed++;
          telegramOutcomeByStudent.set(item.student.toString(), { status: 'failed', sentAt: null });
        }
        // ~35ms pacing keeps safely under Telegram's 30 msg/sec broadcast ceiling
        await new Promise((resolve) => setTimeout(resolve, 35));
      }
    }

    // 5. Bulk-upsert to Student Dashboard (PeriodicAttendanceReport)
    let dashboardSaved = 0;
    if (sendToDashboard) {
      const ops = prepared.map((item) => {
        const tg = telegramOutcomeByStudent.get(item.student.toString()) || { status: 'skipped', sentAt: null };
        return {
          updateOne: {
            filter: {
              student: item.student,
              periodType,
              startDate,
              endDate,
            },
            update: {
              $set: {
                studentCustomId: item.studentCustomId,
                studentName: item.studentName,
                grade: item.grade,
                shift: item.shift,
                studentType: item.studentType,
                periodLabel: cleanLabel,
                stats: item.stats,
                customNote: String(customNote || '').trim(),
                telegramStatus: tg.status,
                telegramSentAt: tg.sentAt,
                readAt: null,
                batchId,
                sentBy: sentById,
                sentByName,
              },
            },
            upsert: true,
          },
        };
      });

      const bulkRes = await PeriodicAttendanceReport.bulkWrite(ops, { ordered: false });
      dashboardSaved = (bulkRes.upsertedCount || 0) + (bulkRes.modifiedCount || 0) + (bulkRes.matchedCount || 0);
      // Use prepared.length as exact published count since matched+upserted covers every item
      dashboardSaved = prepared.length;
    }

    const summaryParts = [];
    if (sendToDashboard) summaryParts.push(`📊 ${dashboardSaved} ተማሪዎች ዳሽቦርድ ላይ ተቀምጧል`);
    if (sendToTelegram) summaryParts.push(`✈️ ${telegramSent} ቴሌግራም ተልኳል`);

    res.json({
      success: true,
      dryRun: false,
      batchId,
      periodType,
      periodLabel: cleanLabel,
      startDate,
      endDate,
      totalTargetStudents: prepared.length,
      averageRate,
      atRiskCount,
      dashboardSaved,
      telegramSent,
      telegramNotLinked,
      telegramFailed,
      message: summaryParts.join(' • ') || 'ሪፖርቱ ተልኳል!',
    });
  } catch (err) {
    console.error('Send periodic reports error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/periodic-history', async (req, res) => {
  try {
    const batches = await PeriodicAttendanceReport.aggregate([
      { $sort: { updatedAt: -1 } },
      {
        $group: {
          _id: '$batchId',
          periodType: { $first: '$periodType' },
          periodLabel: { $first: '$periodLabel' },
          startDate: { $first: '$startDate' },
          endDate: { $first: '$endDate' },
          sentByName: { $first: '$sentByName' },
          sentAt: { $max: '$updatedAt' },
          totalStudents: { $sum: 1 },
          telegramSent: {
            $sum: { $cond: [{ $eq: ['$telegramStatus', 'sent'] }, 1, 0] },
          },
          avgRate: { $avg: '$stats.rate' },
        },
      },
      { $sort: { sentAt: -1 } },
      { $limit: 10 },
    ]);

    res.json({
      success: true,
      batches: batches.map((b) => ({
        batchId: b._id,
        periodType: b.periodType,
        periodLabel: b.periodLabel,
        startDate: b.startDate,
        endDate: b.endDate,
        sentByName: b.sentByName || 'Admin',
        sentAt: b.sentAt,
        totalStudents: b.totalStudents,
        telegramSent: b.telegramSent,
        averageRate: Math.round(b.avgRate || 0),
      })),
    });
  } catch (err) {
    console.error('Periodic history error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
