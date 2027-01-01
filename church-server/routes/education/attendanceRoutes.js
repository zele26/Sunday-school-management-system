// church-server/routes/education/attendanceRoutes.js
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { protect, authorize } = require('../../middleware/auth');
const Attendance = require('../../models/education/Attendance');
const Student = require('../../models/Student');
const User = require('../../models/User');
const StudentProfile = require('../../models/education/StudentProfile');
const Course = require('../../models/education/Course');
const ClassSession = require('../../models/education/ClassSession');
const { getUtcDayRange } = require('../../services/sessionAutoCloseService');

const escapeRegex = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Collision-free grade/batch regex (prevents Batch 1 from matching Grade 10/11/12)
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

// Ethiopian Timezone (UTC+3) date helpers — server-timezone independent
const getEatDateString = (d = new Date()) =>
  new Date(new Date(d).getTime() + 3 * 60 * 60 * 1000).toISOString().split('T')[0];

const getEatDayRange = (dateStr) => {
  const clean =
    dateStr && /^\d{4}-\d{2}-\d{2}$/.test(String(dateStr).trim())
      ? String(dateStr).trim()
      : getEatDateString(dateStr ? new Date(dateStr) : new Date());
  return {
    start: new Date(`${clean}T00:00:00.000+03:00`),
    end: new Date(`${clean}T23:59:59.999+03:00`),
    dateString: clean,
  };
};

const buildEatDateRange = (startDate, endDate) => {
  const range = {};
  if (startDate) {
    const s = /^\d{4}-\d{2}-\d{2}$/.test(String(startDate).trim())
      ? new Date(`${String(startDate).trim()}T00:00:00.000+03:00`)
      : new Date(startDate);
    if (!Number.isNaN(s.getTime())) range.$gte = s;
  }
  if (endDate) {
    const e = /^\d{4}-\d{2}-\d{2}$/.test(String(endDate).trim())
      ? new Date(`${String(endDate).trim()}T23:59:59.999+03:00`)
      : new Date(endDate);
    if (!Number.isNaN(e.getTime())) range.$lte = e;
  }
  return Object.keys(range).length > 0 ? range : null;
};

const getStudentFullName = (s) => {
  if (!s) return 'ተማሪ';
  return [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim() || 'ተማሪ';
};

const formatGradeAmharic = (g) => {
  if (!g) return '';
  const num = g.match(/\d+/);
  if (g.toLowerCase().includes('batch') || g.includes('ዙር')) return num ? `ዙር ${num[0]} (የርቀት)` : g;
  if (num) return `${num[0]}ኛ ክፍል`;
  return g;
};

const isStudentEligibleForCourse = (student, course) => {
  if (!course) return { eligible: true };

  const studentType = (student.studentType || 'regular').toString().trim().toLowerCase();
  const courseStudentType = (course.studentType || 'regular').toString().trim().toLowerCase();
  if (courseStudentType && studentType && courseStudentType !== studentType) {
    return {
      eligible: false,
      reason: `⚠️ ይህ ተማሪ ለዚህ የትምህርት ዘርፍ አልተመደበም። የተማሪው ዘርፍ፦ ${studentType === 'distance' ? 'የርቀት' : 'መደበኛ'} | የኮርሱ ዘርፍ፦ ${courseStudentType === 'distance' ? 'የርቀት' : 'መደበኛ'}`
    };
  }

  const courseGrades = Array.isArray(course.grades) && course.grades.length > 0
    ? course.grades
    : course.grade
    ? [course.grade]
    : [];

  if (courseGrades.length > 0) {
    const studentGrade = (student.grade || student.batch || '').toString().trim().toLowerCase();

    if (!studentGrade) return { eligible: true };

    const norm = (str) => {
      const m = str.match(/\d+/);
      if (m) return (str.includes('batch') || str.includes('ዙር')) ? `batch_${m[0]}` : `grade_${m[0]}`;
      return str.replace(/\s+/g, '');
    };

    const studentNorm = norm(studentGrade);
    const matchedAny = courseGrades.some((g) => norm(String(g || '').trim().toLowerCase()) === studentNorm);
    if (!matchedAny) {
      return {
        eligible: false,
        reason: `⚠️ ይህ ተማሪ ለተመረጠው ኮርስ (${course.name}) አልተመደበም። የተማሪው ክፍል፦ ${formatGradeAmharic(student.grade || student.batch)} | የኮርሱ ክፍል፦ ${courseGrades.map(formatGradeAmharic).join('፣ ')}`
      };
    }
  }

  return { eligible: true };
};

// All routes require authentication
router.use(protect);

// ============================================================================
// NEW: CLASS SESSION & TIMETABLE-BASED ATTENDANCE ROUTES
// ============================================================================
const sessionCtrl = require('../../controllers/education/attendanceSessionController');

// 1. Taker Sessions & QR Workflow
router.get('/sessions/today', sessionCtrl.getTodayAuthorizedSessions);
router.get('/available-takers', sessionCtrl.getAvailableTakers);
router.post('/sessions/:id/start', sessionCtrl.startSession);
router.post('/sessions/:id/scan', sessionCtrl.scanStudentInSession);
router.post('/sessions/:id/manual', sessionCtrl.scanStudentInSession);
router.post('/sessions/:id/bulk-mark', sessionCtrl.bulkMarkSessionAttendance);
router.post('/sessions/:id/close', sessionCtrl.closeSession);
router.get('/sessions/:id/live-roster', sessionCtrl.getSessionLiveRoster);

// 2. Admin Sessions Management
router.get('/sessions', authorize('admin', 'superadmin'), sessionCtrl.getAllSessions);
router.post('/sessions/makeup', authorize('admin', 'superadmin'), sessionCtrl.createMakeUpSession);
router.post('/sessions/:id/reopen', authorize('admin', 'superadmin'), sessionCtrl.reopenSession);
router.patch('/sessions/:id/reschedule', authorize('admin', 'superadmin'), sessionCtrl.rescheduleSession);
router.patch('/sessions/:id/cancel', authorize('admin', 'superadmin'), sessionCtrl.cancelSession);
router.delete('/sessions/:id', authorize('admin', 'superadmin'), sessionCtrl.deleteSession);

// 3. Admin Timetable & Recurring Schedule Management
router.get('/schedules', sessionCtrl.getSchedules);
router.post('/schedules', authorize('admin', 'superadmin'), sessionCtrl.createSchedule);
router.put('/schedules/:id', authorize('admin', 'superadmin'), sessionCtrl.updateSchedule);
router.delete('/schedules/:id', authorize('admin', 'superadmin'), sessionCtrl.deleteSchedule);

// ---------- Legacy Scan QR and record attendance ----------
router.post('/scan', authorize('admin', 'teacher'), async (req, res) => {
  try {
    const { qrCode, courseId, status: forcedStatus } = req.body;
    if (!qrCode || typeof qrCode !== 'string') {
      return res.status(400).json({ success: false, message: 'QR code data required' });
    }

    const trimmedQr = qrCode.trim();
    let searchId = trimmedQr;

    // 1. Try parsing JSON if encoded
    try {
      const parsed = JSON.parse(trimmedQr);
      if (parsed.studentId) searchId = parsed.studentId;
      else if (parsed.qrCode) searchId = parsed.qrCode;
      else if (parsed.id) searchId = parsed.id;
      else if (parsed.certificateNumber) searchId = parsed.certificateNumber;
    } catch (e) {
      // not JSON
    }

    // 2. Try parsing URL if encoded as a full URL (from Web or Telegram QR badge)
    if (trimmedQr.includes('http://') || trimmedQr.includes('https://') || trimmedQr.includes('verify') || trimmedQr.includes('certificates')) {
      try {
        const urlStr = trimmedQr.startsWith('http') ? trimmedQr : `http://localhost/${trimmedQr.replace(/^\/+/, '')}`;
        const urlObj = new URL(urlStr);
        const queryId = urlObj.searchParams.get('id') ||
          urlObj.searchParams.get('studentId') ||
          urlObj.searchParams.get('certificateNumber') ||
          urlObj.searchParams.get('certNumber');

        if (queryId) {
          searchId = queryId.trim();
        } else {
          const pathParts = urlObj.pathname.split('/').filter(Boolean);
          if (pathParts.length > 0) {
            searchId = pathParts[pathParts.length - 1].trim();
          }
        }
      } catch (urlErr) {
        const paramMatch = trimmedQr.match(/[?&](?:id|studentId|certificateNumber|certNumber)=([^&]+)/i);
        if (paramMatch) {
          searchId = decodeURIComponent(paramMatch[1]).trim();
        }
      }
    }

    const mongoose = require('mongoose');
    const Certificate = require('../../models/education/Certificate');

    // 3. If a certificate number is scanned, check if it maps to a student
    let certStudentId = null;
    try {
      const matchedCert = await Certificate.findOne({
        $or: [
          { certificateNumber: searchId.toUpperCase() },
          { certificateNumber: searchId },
          { certNumber: searchId.toUpperCase() },
          { certNumber: searchId },
        ]
      }).select('studentId');
      if (matchedCert && matchedCert.studentId) {
        certStudentId = matchedCert.studentId;
      }
    } catch (certErr) {}

    const queryConditions = [
      { qrCode: trimmedQr },
      { qrCode: searchId },
      { studentId: searchId },
      { studentId: searchId.toUpperCase() },
      { studentId: trimmedQr },
      { studentId: trimmedQr.toUpperCase() },
      { registrationNumber: searchId },
      { registrationNumber: searchId.toUpperCase() },
      { registrationNumber: trimmedQr },
    ];

    if (certStudentId) {
      queryConditions.push({ _id: certStudentId });
    }

    if (mongoose.Types.ObjectId.isValid(searchId)) {
      queryConditions.push({ _id: searchId });
    }
    if (mongoose.Types.ObjectId.isValid(trimmedQr)) {
      queryConditions.push({ _id: trimmedQr });
    }

    const student = await Student.findOne({ $or: queryConditions });
    if (!student) {
      return res.status(404).json({ success: false, message: `የተማሪው የQR መለያ (${searchId}) አልተገኘም። እባክዎ እንደገና ይሞክሩ።` });
    }

    let courseName = '';
    let teacher = null;
    let teacherName = '';
    if (courseId) {
      const course = await Course.findById(courseId).populate('teacher', 'fullName');
      if (course) {
        // Validate if student is eligible for this course
        const eligibility = isStudentEligibleForCourse(student, course);
        if (!eligibility.eligible) {
          return res.status(400).json({
            success: false,
            notAssigned: true,
            message: eligibility.reason,
            student: {
              id: student._id,
              name: getStudentFullName(student),
              grade: student.grade || student.batch || '',
              studentType: student.studentType || 'regular',
              shift: student.shift || '',
              studentId: student.studentId || '',
            },
          });
        }

        courseName = course.name;
        if (course.teacher) {
          teacher = course.teacher._id;
          teacherName = course.teacher.fullName;
        }
      }
    } else {
      // General Attendance (Course is optional) - Validate Grade, Study Mode & Shift
      const targetGrade = req.body.grade;
      const targetType = req.body.studentType;
      const targetShift = req.body.shift;

      // 1. Validate Grade if specified
      if (targetGrade) {
        const sGrade = (student.grade || student.batch || '').toString().trim().toLowerCase();
        const norm = (str) => {
          const m = str.match(/\d+/);
          if (m) return (str.includes('batch') || str.includes('ዙር')) ? `batch_${m[0]}` : `grade_${m[0]}`;
          return str.replace(/\s+/g, '');
        };
        if (sGrade && norm(sGrade) !== norm(targetGrade.toLowerCase())) {
          return res.status(400).json({
            success: false,
            notAssigned: true,
            message: `⚠️ ይህ ተማሪ ለተመረጠው ክፍል አልተመደበም። የተማሪው ክፍል፦ ${formatGradeAmharic(student.grade || student.batch)} | የተመረጠው ክፍል፦ ${formatGradeAmharic(targetGrade)}`,
            student: {
              id: student._id,
              name: getStudentFullName(student),
              grade: student.grade || student.batch || '',
              studentType: student.studentType || 'regular',
              shift: student.shift || '',
              studentId: student.studentId || '',
            },
          });
        }
      }

      // 2. Validate Student Type (Regular vs Distance) if specified
      if (targetType && student.studentType && student.studentType.toLowerCase() !== targetType.toLowerCase()) {
        const isTargetDist = targetType.toLowerCase() === 'distance';
        const isStudentDist = student.studentType.toLowerCase() === 'distance';
        return res.status(400).json({
          success: false,
          notAssigned: true,
          message: `⚠️ የተማሪው የምዝገባ ዘርፍ (${isStudentDist ? 'የርቀት' : 'መደበኛ'}) ከተመረጠው (${isTargetDist ? 'የርቀት' : 'መደበኛ'}) ጋር አይዛመድም።`,
          student: {
            id: student._id,
            name: getStudentFullName(student),
            grade: student.grade || student.batch || '',
            studentType: student.studentType || 'regular',
            shift: student.shift || '',
            studentId: student.studentId || '',
          },
        });
      }

      // 3. Validate Shift (Day/Weekend vs Night) if specified and regular
      if (targetShift && targetType !== 'distance' && student.shift && student.shift.toLowerCase() !== targetShift.toLowerCase()) {
        const isTargetNight = targetShift.toLowerCase() === 'night';
        const isStudentNight = student.shift.toLowerCase() === 'night';
        return res.status(400).json({
          success: false,
          notAssigned: true,
          message: `⚠️ የተማሪው ፈረቃ (${isStudentNight ? 'ማታ' : 'ቀን'}) ከተመረጠው ፈረቃ (${isTargetNight ? 'ማታ' : 'ቀን'}) ጋር አይዛመድም።`,
          student: {
            id: student._id,
            name: getStudentFullName(student),
            grade: student.grade || student.batch || '',
            studentType: student.studentType || 'regular',
            shift: student.shift || '',
            studentId: student.studentId || '',
          },
        });
      }
    }

    const { start: todayStart, end: todayEnd, dateStr: todayDateStr } = getEatDayRange();
    const canonicalToday = new Date(`${todayDateStr}T12:00:00.000Z`);

    const alreadyMarked = await Attendance.findOne({
      student: student._id,
      date: { $gte: todayStart, $lte: todayEnd },
      ...(courseId ? { course: courseId } : {}),
    });
    if (alreadyMarked) {
      return res.json({
        success: true,
        message: 'ለዛሬ ቀደም ሲል ተመዝግቧል (Already Checked)',
        student: {
          id: student._id,
          name: getStudentFullName(student),
          grade: student.grade || student.batch || '',
          studentType: student.studentType || 'regular',
          shift: student.shift || '',
          studentId: student.studentId || '',
        },
        alreadyRecorded: true,
      });
    }

    const now = new Date();
    const month = now.getMonth();
    const year = now.getFullYear();
    let academicYear, semester;
    if (month >= 5 && month <= 11) {
      academicYear = `${year}/${year + 1}`;
      semester = 'First';
    } else {
      academicYear = `${year - 1}/${year}`;
      semester = 'Second';
    }

    try {
      await Attendance.create({
        student: student._id,
        studentName: getStudentFullName(student),
        grade: student.grade || student.batch || '',
        studentType: student.studentType || 'regular',
        shift: student.shift || '',
        course: courseId || null,
        courseName,
        teacher,
        teacherName,
        date: canonicalToday,
        checkInTime: new Date(),
        status: forcedStatus || 'Present',
        recordedBy: req.user._id,
        academicYear,
        semester,
      });
    } catch (createErr) {
      if (createErr.code === 11000) {
        return res.json({
          success: true,
          message: 'ለዛሬ ቀደም ሲል ተመዝግቧል (Already Checked)',
          student: {
            id: student._id,
            name: getStudentFullName(student),
            grade: student.grade || student.batch || '',
            studentType: student.studentType || 'regular',
            shift: student.shift || '',
            studentId: student.studentId || '',
          },
          alreadyRecorded: true,
        });
      }
      throw createErr;
    }

    res.json({
      success: true,
      message: 'ተገኝነት በተሳካ ሁኔታ ተመዝግቧል!',
      student: {
        id: student._id,
        name: getStudentFullName(student),
        grade: student.grade || student.batch || '',
        studentType: student.studentType || 'regular',
        shift: student.shift || '',
        studentId: student.studentId || '',
      },
    });
  } catch (err) {
    console.error('Attendance scan error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Manual attendance ----------
router.post('/manual', authorize('admin', 'teacher'), async (req, res) => {
  try {
    const {
      studentId,
      studentIdentifier,
      studentName: providedName,
      courseId,
      sessionId,
      session: sessionInput,
      status: forcedStatus,
      excuseReason,
      note,
      date: customDate,
    } = req.body;

    const lookupId = studentId || studentIdentifier;
    if (!lookupId && !providedName) {
      return res.status(400).json({ success: false, message: 'Student ID or name required' });
    }

    let student = null;
    if (lookupId && mongoose.Types.ObjectId.isValid(lookupId)) {
      student = await Student.findById(lookupId);
    }
    if (!student && lookupId) {
      student = await Student.findOne({
        $or: [
          { studentId: lookupId },
          { studentId: String(lookupId).toUpperCase() },
          { registrationNumber: lookupId },
          { phone: lookupId },
          { studentPhone: lookupId },
        ],
      });
    }

    // Fallback search by student name
    if (!student) {
      const nameToSearch = (providedName || lookupId || '').toString().trim();
      if (nameToSearch.length >= 2 && !/^\d+$/.test(nameToSearch)) {
        const parts = nameToSearch.split(/\s+/).filter(Boolean);
        const nameConditions = [];
        if (parts.length >= 2) {
          nameConditions.push({
            firstName: { $regex: new RegExp(`^${escapeRegex(parts[0])}`, 'i') },
            lastName: { $regex: new RegExp(`^${escapeRegex(parts[parts.length - 1])}`, 'i') },
          });
          if (parts.length >= 3) {
            nameConditions.push({
              firstName: { $regex: new RegExp(`^${escapeRegex(parts[0])}`, 'i') },
              middleName: { $regex: new RegExp(`^${escapeRegex(parts[1])}`, 'i') },
              lastName: { $regex: new RegExp(`^${escapeRegex(parts[2])}`, 'i') },
            });
          }
        }
        nameConditions.push(
          { firstName: { $regex: new RegExp(`^${escapeRegex(nameToSearch)}$`, 'i') } },
          { lastName: { $regex: new RegExp(`^${escapeRegex(nameToSearch)}$`, 'i') } },
          { christianName: { $regex: new RegExp(`^${escapeRegex(nameToSearch)}$`, 'i') } }
        );
        student = await Student.findOne({ $or: nameConditions });
      }
    }

    if (!student) {
      return res.status(404).json({ success: false, message: 'Student not found' });
    }

    // 1. Resolve ClassSession if sessionId provided, or try finding a session matching the student and date
    let targetSession = null;
    if (sessionId && mongoose.Types.ObjectId.isValid(sessionId)) {
      targetSession = await ClassSession.findById(sessionId);
    }

    if (!targetSession && sessionInput) {
      if (mongoose.Types.ObjectId.isValid(sessionInput)) {
        targetSession = await ClassSession.findById(sessionInput);
      } else {
        const dateStr = customDate
          ? new Date(customDate).toISOString().split('T')[0]
          : new Date().toISOString().split('T')[0];
        targetSession = await ClassSession.findOne({
          sessionDate: dateStr,
          $or: [
            { title: sessionInput },
            { grade: sessionInput },
            { grade: student.grade || student.batch },
          ],
        });
      }
    }

    // Determine the exact attendance date (UTC-safe — immune to server OS timezone like Europe/Berlin)
    const { start: attendanceDate, end: nextDay, canonicalDate } = getUtcDayRange(
      targetSession && targetSession.sessionDate
        ? targetSession.sessionDate
        : (customDate || new Date())
    );

    const targetStatus = forcedStatus || 'Present';
    const targetReason = excuseReason || note || '';
    const sessionLabel = targetSession
      ? (targetSession.title || targetSession.grade || 'Session')
      : (sessionInput || '');

    // Check for existing record:
    // If targetSession is present, check by sessionId + student FIRST
    let alreadyMarked = null;
    if (targetSession) {
      alreadyMarked = await Attendance.findOne({
        sessionId: targetSession._id,
        student: student._id,
      });
    }
    if (!alreadyMarked) {
      alreadyMarked = await Attendance.findOne({
        student: student._id,
        date: { $gte: attendanceDate, $lt: nextDay },
        ...(courseId ? { course: courseId } : {}),
      });
    }

    if (alreadyMarked) {
      alreadyMarked.status = targetStatus;
      if (targetReason) {
        alreadyMarked.excuseReason = targetReason;
        alreadyMarked.note = targetReason;
      }
      if (targetSession) {
        alreadyMarked.sessionId = targetSession._id;
        alreadyMarked.session = sessionLabel;
      } else if (sessionLabel) {
        alreadyMarked.session = sessionLabel;
      }
      alreadyMarked.scanMethod = 'manual_override';
      alreadyMarked.updatedBy = req.user._id;
      await alreadyMarked.save();

      // STRICT DEDUPLICATION: Purge any conflicting duplicate records for this student on this session or date
      await Attendance.deleteMany({
        _id: { $ne: alreadyMarked._id },
        student: student._id,
        $or: [
          ...(targetSession ? [{ sessionId: targetSession._id }] : []),
          { date: { $gte: attendanceDate, $lt: nextDay }, ...(courseId ? { course: courseId } : {}) }
        ]
      });

      // Recalculate session stats if targetSession
      if (targetSession) {
        const presentCount = await Attendance.countDocuments({ sessionId: targetSession._id, status: 'Present' });
        const lateCount = await Attendance.countDocuments({ sessionId: targetSession._id, status: 'Late' });
        const absentCount = await Attendance.countDocuments({ sessionId: targetSession._id, status: 'Absent' });
        const excusedCount = await Attendance.countDocuments({ sessionId: targetSession._id, status: 'Excused' });
        targetSession.stats = {
          ...targetSession.stats,
          presentCount,
          lateCount,
          absentCount,
          excusedCount,
        };
        await targetSession.save();
      }

      return res.json({
        success: true,
        message: `የተማሪው ተገኝነት ተቀይሯል፦ ${targetStatus}${sessionLabel ? ` (${sessionLabel})` : ''}`,
        student: {
          id: student._id,
          name: getStudentFullName(student),
          grade: student.grade || student.batch || '',
          studentType: student.studentType || 'regular',
          shift: student.shift || '',
          studentId: student.studentId || '',
        },
        session: targetSession
          ? {
              id: targetSession._id,
              title: targetSession.title || targetSession.grade,
              date: targetSession.sessionDate,
            }
          : null,
        status: targetStatus,
        updated: true,
      });
    }

    let courseName = '';
    let teacher = null;
    let teacherName = '';
    if (courseId) {
      const course = await Course.findById(courseId).populate('teacher', 'fullName');
      if (course) {
        // Validate if student is eligible for this course
        const eligibility = isStudentEligibleForCourse(student, course);
        if (!eligibility.eligible) {
          return res.status(400).json({
            success: false,
            notAssigned: true,
            message: eligibility.reason,
            student: {
              id: student._id,
              name: getStudentFullName(student),
              grade: student.grade || student.batch || '',
              studentType: student.studentType || 'regular',
              shift: student.shift || '',
              studentId: student.studentId || '',
            },
          });
        }

        courseName = course.name;
        if (course.teacher) {
          teacher = course.teacher._id;
          teacherName = course.teacher.fullName;
        }
      }
    } else if (req.body.grade) {
      const targetGrade = req.body.grade;
      const sGrade = (student.grade || student.batch || '').toString().trim().toLowerCase();
      const norm = (str) => {
        const m = str.match(/\d+/);
        if (m) return (str.includes('batch') || str.includes('ዙር')) ? `batch_${m[0]}` : `grade_${m[0]}`;
        return str.replace(/\s+/g, '');
      };
      if (sGrade && norm(sGrade) !== norm(targetGrade.toLowerCase())) {
        return res.status(400).json({
          success: false,
          notAssigned: true,
          message: `⚠️ ይህ ተማሪ ለተመረጠው ክፍል አልተመደበም። የተማሪው ክፍል፦ ${formatGradeAmharic(student.grade || student.batch)} | የተመረጠው ክፍል፦ ${formatGradeAmharic(targetGrade)}`,
          student: {
            id: student._id,
            name: getStudentFullName(student),
            grade: student.grade || student.batch || '',
            studentType: student.studentType || 'regular',
            shift: student.shift || '',
            studentId: student.studentId || '',
          },
        });
      }
    }

    const now = new Date();
    const month = now.getMonth();
    const year = now.getFullYear();
    let academicYear, semester;
    if (month >= 5 && month <= 11) {
      academicYear = `${year}/${year + 1}`;
      semester = 'First';
    } else {
      academicYear = `${year - 1}/${year}`;
      semester = 'Second';
    }

    try {
      const createdRecord = await Attendance.create({
        sessionId: targetSession ? targetSession._id : (sessionId || null),
        session: sessionLabel,
        student: student._id,
        studentProfileId: student.studentProfileId || null,
        studentName: getStudentFullName(student),
        grade: student.grade || student.batch || targetSession?.grade || '',
        studentType: student.studentType || 'regular',
        shift: student.shift || targetSession?.shift || '',
        course: courseId || targetSession?.course || null,
        courseName,
        teacher: teacher || (targetSession ? req.user._id : null),
        teacherName: teacherName || req.user.fullName || '',
        date: canonicalDate,
        checkInTime: customDate ? new Date(customDate) : new Date(),
        scannedAt: new Date(),
        scanMethod: 'manual_override',
        status: targetStatus,
        excuseReason: targetReason,
        note: targetReason,
        recordedBy: req.user._id,
        academicYear,
        semester,
      });

      // STRICT DEDUPLICATION: Purge any conflicting duplicate records for this student on this session or date
      await Attendance.deleteMany({
        _id: { $ne: createdRecord._id },
        student: student._id,
        $or: [
          ...(targetSession ? [{ sessionId: targetSession._id }] : []),
          { date: { $gte: attendanceDate, $lt: nextDay }, ...(courseId ? { course: courseId } : {}) }
        ]
      });

      // Update session stats if targetSession
      if (targetSession) {
        const presentCount = await Attendance.countDocuments({ sessionId: targetSession._id, status: 'Present' });
        const lateCount = await Attendance.countDocuments({ sessionId: targetSession._id, status: 'Late' });
        const absentCount = await Attendance.countDocuments({ sessionId: targetSession._id, status: 'Absent' });
        const excusedCount = await Attendance.countDocuments({ sessionId: targetSession._id, status: 'Excused' });
        targetSession.stats = {
          ...targetSession.stats,
          presentCount,
          lateCount,
          absentCount,
          excusedCount,
        };
        await targetSession.save();
      }
    } catch (createErr) {
      if (createErr.code === 11000) {
        return res.json({
          success: true,
          message: 'ለዚህ ቀን/ክፍለ-ጊዜ ቀደም ሲል ተመዝግቧል',
          student: {
            id: student._id,
            name: getStudentFullName(student),
            grade: student.grade || student.batch || '',
            studentType: student.studentType || 'regular',
            shift: student.shift || '',
            studentId: student.studentId || '',
          },
          alreadyRecorded: true,
        });
      }
      throw createErr;
    }

    res.json({
      success: true,
      message: `ተገኝነት በተሳካ ሁኔታ ተመዝግቧል!${sessionLabel ? ` (${sessionLabel})` : ''}`,
      student: {
        id: student._id,
        name: getStudentFullName(student),
        grade: student.grade || student.batch || '',
        studentType: student.studentType || 'regular',
        shift: student.shift || '',
        studentId: student.studentId || '',
      },
      session: targetSession
        ? {
            id: targetSession._id,
            title: targetSession.title || targetSession.grade,
            date: targetSession.sessionDate,
          }
        : null,
    });
  } catch (err) {
    console.error('Manual attendance error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Attendance report ----------
router.get('/report', authorize('admin', 'teacher'), async (req, res) => {
  try {
    const { startDate, endDate, courseId, sessionId, grade, status, teacher, studentId, studentType, shift } = req.query;
    const andConditions = [];

    const dateRange = buildEatDateRange(startDate, endDate);
    if (dateRange) {
      andConditions.push({ date: dateRange });
    }

    if (courseId && mongoose.Types.ObjectId.isValid(courseId)) {
      andConditions.push({ course: courseId });
    }
    if (sessionId && mongoose.Types.ObjectId.isValid(sessionId)) {
      andConditions.push({ sessionId });
    }
    if (grade && grade !== 'all') {
      const gradeRegex = buildGradeRegex(grade);
      if (gradeRegex) {
        andConditions.push({ $or: [{ grade: gradeRegex }, { batch: gradeRegex }] });
      }
    }
    // Note: status filter is applied AFTER deduplication below so a stale 'Absent' duplicate
    // never leaks through when a student has a valid 'Present'/'Late'/'Excused' record for the same session.
    if (teacher && mongoose.Types.ObjectId.isValid(teacher)) {
      andConditions.push({ teacher });
    }
    if (studentId && mongoose.Types.ObjectId.isValid(studentId)) {
      andConditions.push({ student: studentId });
    }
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
    if (shift && shift !== 'all') {
      const sNorm = String(shift).toLowerCase().trim();
      const nightRx = /night|ማታ/i;
      if (sNorm === 'night' || sNorm === 'የማታ' || sNorm === 'ማታ' || sNorm.includes('night') || sNorm.includes('ማታ')) {
        andConditions.push({ shift: nightRx });
      } else if (sNorm === 'weekend' || sNorm === 'day' || sNorm === 'የቀን' || sNorm === 'ቀን') {
        andConditions.push({ shift: { $not: nightRx } });
      } else {
        andConditions.push({ shift });
      }
    }

    if (req.user.role === 'teacher') {
      const teacherCourses = await Course.find({
        $or: [{ teacher: req.user._id }, { instructors: req.user._id }],
      }).select('_id').lean();
      const courseIds = teacherCourses.map(c => c._id);
      andConditions.push({
        $or: [
          ...(courseIds.length > 0 ? [{ course: { $in: courseIds } }] : []),
          { teacher: req.user._id },
          { recordedBy: req.user._id },
        ],
      });
    }

    const query = andConditions.length > 0 ? { $and: andConditions } : {};

    const rawAttendances = await Attendance.find(query)
      .populate('student', 'firstName middleName lastName grade batch studentId shift studentType phone studentPhone telegramChatId')
      .populate('course', 'name code')
      .populate('teacher', 'fullName')
      .populate('recordedBy', 'fullName')
      .sort({ date: -1, checkInTime: -1 })
      .lean();

    // Resolve ClassSessions by explicit ID map so records pointing to DELETED or CANCELLED sessions are always excluded
    const reportSessionIds = Array.from(
      new Set(rawAttendances.map((a) => (a.sessionId ? a.sessionId.toString() : null)).filter(Boolean))
    );
    const reportSessions = reportSessionIds.length > 0
      ? await ClassSession.find({ _id: { $in: reportSessionIds } })
          .select('_id title grade sessionDate startTime endTime sessionType status')
          .lean()
          .catch(() => [])
      : [];
    const reportSessionById = new Map(reportSessions.map((s) => [s._id.toString(), s]));

    // STRICT DEDUPLICATION: If a student has duplicate records for the same session or date,
    // ensure non-Absent status ('Present', 'Late', 'Excused') ALWAYS takes priority over 'Absent',
    // and exclude any records linked to deleted/cancelled sessions or deleted students.
    const deduplicatedMap = new Map();
    const duplicateIdsToPurge = [];

    for (const rawA of rawAttendances) {
      if (!rawA.student) continue;
      let resolvedSession = null;
      if (rawA.sessionId) {
        resolvedSession = reportSessionById.get(rawA.sessionId.toString()) || null;
        if (!resolvedSession || resolvedSession.status === 'cancelled') continue;
      }
      const a = { ...rawA, sessionId: resolvedSession };
      const studentKey = a.student?._id ? a.student._id.toString() : (a.student ? a.student.toString() : (a.studentName || ''));
      const sessionKey = a.sessionId?._id ? a.sessionId._id.toString() : (a.session || (a.date ? getEatDateString(a.date) : ''));
      const dedupeKey = `${studentKey}__${sessionKey}`;

      if (!deduplicatedMap.has(dedupeKey)) {
        deduplicatedMap.set(dedupeKey, a);
      } else {
        const existing = deduplicatedMap.get(dedupeKey);
        if (existing.status === 'Absent' && a.status !== 'Absent') {
          duplicateIdsToPurge.push(existing._id);
          deduplicatedMap.set(dedupeKey, a);
        } else if (a.status === 'Absent' && existing.status !== 'Absent') {
          duplicateIdsToPurge.push(a._id);
        } else {
          // Keep newest, purge older duplicate
          duplicateIdsToPurge.push(a._id);
        }
      }
    }

    if (duplicateIdsToPurge.length > 0) {
      Attendance.deleteMany({ _id: { $in: duplicateIdsToPurge } }).catch(() => {});
    }

    let attendances = Array.from(deduplicatedMap.values());

    // Apply status filter AFTER deduplication so stale duplicates never skew status counts
    if (status && status !== 'all') {
      attendances = attendances.filter((a) => a.status === status);
    }

    const total = attendances.length;
    const present = attendances.filter(a => a.status === 'Present').length;
    const late = attendances.filter(a => a.status === 'Late').length;
    const absent = attendances.filter(a => a.status === 'Absent').length;
    const excused = attendances.filter(a => a.status === 'Excused').length;
    const distance = attendances.filter(a => String(a.studentType || a.student?.studentType || '').toLowerCase() === 'distance').length;
    const regular = total - distance;
    // Approved Excused leave should NOT penalize attendance rate
    const countable = present + late + absent;
    const attendanceRate = countable > 0 ? Math.round(((present + late) / countable) * 100) : (total > 0 ? 100 : 0);
    const onTimeRate = countable > 0 ? Math.round((present / countable) * 100) : (total > 0 ? 100 : 0);

    // Grade / Class breakdown
    const byGrade = {};
    attendances.forEach((a) => {
      const g = a.grade || a.student?.grade || 'አጠቃላይ';
      if (!byGrade[g]) {
        byGrade[g] = { total: 0, present: 0, late: 0, absent: 0, excused: 0 };
      }
      byGrade[g].total++;
      if (a.status === 'Present') byGrade[g].present++;
      else if (a.status === 'Late') byGrade[g].late++;
      else if (a.status === 'Absent') byGrade[g].absent++;
      else if (a.status === 'Excused') byGrade[g].excused++;
    });

    const summary = {
      total,
      present,
      absent,
      late,
      excused,
      regular,
      distance,
      attendanceRate,
      onTimeRate,
      byGrade,
    };

    res.json({
      success: true,
      summary,
      attendances,
    });
  } catch (err) {
    console.error('Attendance report error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Quick student search for manual attendance / QR fallback (Admin, Teacher, Attendance Taker) ----------
router.get('/students/search', authorize('admin', 'teacher', 'attendance:scan'), async (req, res) => {
  try {
    const q = String(req.query.q || req.query.search || '').trim();
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 25, 1), 60);
    if (!q) {
      return res.json({ success: true, data: [], students: [] });
    }
    const rx = new RegExp(escapeRegex(q), 'i');
    const tokens = q.split(/\s+/).filter(Boolean);
    const digitsOnly = q.replace(/\D/g, '');
    const isPureDigits = /^\d+$/.test(q);
    // 1–5 pure digits (e.g. "0001", "0116", "42") => ALWAYS Student ID suffix search ONLY (never match phone numbers!)
    const isIdDigitsQuery = isPureDigits && q.length >= 1 && q.length <= 5;
    // 7+ digits (e.g. "0926871984", "+251926871984", "926871984") => Student's OWN phone number search ONLY (never parent/emergency phones!)
    const isPhoneQuery = !isIdDigitsQuery && /^[\d\s+\-()]+$/.test(q) && digitsOnly.length >= 7;

    const trimmedLeadingZeros = isIdDigitsQuery ? q.replace(/^0+/, '') || '0' : '';
    const idSuffixRx = isIdDigitsQuery
      ? new RegExp(`(?:^|[-_\\s/])0*${escapeRegex(trimmedLeadingZeros)}$`, 'i')
      : null;
    const idExactEndRx = isIdDigitsQuery ? new RegExp(`${escapeRegex(q)}$`, 'i') : null;

    let query;
    if (isIdDigitsQuery) {
      // Strictly match ONLY Student ID ending with these digits — zero unrelated phone or registrationNumber matches!
      query = {
        $or: [
          { studentId: idExactEndRx },
          { studentId: idSuffixRx },
        ],
      };
    } else if (isPhoneQuery) {
      // Match ONLY the student's own phone number (studentPhone or linked User.phone) — never parent/emergency contact phones!
      let phoneCore = digitsOnly;
      if (digitsOnly.startsWith('251') && digitsOnly.length > 3) {
        phoneCore = digitsOnly.slice(3);
      } else if (digitsOnly.startsWith('0') && digitsOnly.length > 1) {
        phoneCore = digitsOnly.slice(1);
      }
      const phoneRx = new RegExp(`${escapeRegex(phoneCore)}$`, 'i');
      const matchedUsers = await User.find({ phone: phoneRx }).select('_id').limit(20).lean().catch(() => []);
      const matchedUserIds = matchedUsers.map((u) => u._id);

      const phoneOr = [
        { studentPhone: rx },
        { studentPhone: phoneRx },
      ];
      if (matchedUserIds.length > 0) {
        phoneOr.push({ userId: { $in: matchedUserIds } });
      }
      query = { $or: phoneOr };
    } else {
      // Name or full alphanumeric Student ID (e.g. "TKR-2019-0001" or "ዘላለም ፍስሐ")
      const matchedUsers = await User.find({
        $or: [{ fullName: rx }, { email: rx }],
      })
        .select('_id')
        .limit(40)
        .lean()
        .catch(() => []);
      const matchedUserIds = matchedUsers.map((u) => u._id);

      const searchOr = [
        { firstName: rx },
        { middleName: rx },
        { lastName: rx },
        { christianName: rx },
        { studentId: rx },
      ];
      if (matchedUserIds.length > 0) {
        searchOr.push({ userId: { $in: matchedUserIds } });
      }

      query =
        tokens.length >= 2
          ? {
              $or: [
                ...searchOr,
                {
                  $and: tokens.map((tok) => {
                    const tRx = new RegExp(escapeRegex(tok), 'i');
                    return {
                      $or: [
                        { firstName: tRx },
                        { middleName: tRx },
                        { lastName: tRx },
                        { christianName: tRx },
                        { studentId: tRx },
                      ],
                    };
                  }),
                },
              ],
            }
          : { $or: searchOr };
    }

    const fetchLimit = isIdDigitsQuery ? Math.max(limit * 4, 50) : limit;
    const rawStudents = await Student.find(query)
      .select(
        '_id studentId firstName middleName lastName christianName grade batch shift studentType studentPhone photoUrl'
      )
      .sort({ firstName: 1, middleName: 1 })
      .limit(fetchLimit)
      .lean();

    const qLower = q.toLowerCase();
    const scoreStudent = (s) => {
      const sid = String(s.studentId || '').trim().toLowerCase();
      if (sid === qLower) return 0;
      if (idExactEndRx && idExactEndRx.test(sid)) return 1;
      if (idSuffixRx && idSuffixRx.test(sid)) return 2;
      if (sid.includes(qLower)) return 3;
      return 4;
    };

    const ranked = isIdDigitsQuery
      ? [...rawStudents].sort((a, b) => scoreStudent(a) - scoreStudent(b)).slice(0, limit)
      : rawStudents.slice(0, limit);

    const students = ranked.map((s) => ({
      ...s,
      fullName: [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim() || 'ተማሪ',
      phone: s.studentPhone || '',
    }));

    res.json({ success: true, data: students, students });
  } catch (err) {
    console.error('Attendance student search error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Get attendance by student ID ----------
router.get('/student/:studentId', authorize('admin', 'teacher'), async (req, res) => {
  try {
    const { studentId } = req.params;
    const { courseId, startDate, endDate } = req.query;

    let targetStudentIds = [];
    if (mongoose.Types.ObjectId.isValid(studentId)) {
      targetStudentIds.push(new mongoose.Types.ObjectId(studentId));
    }
    const studentUser = await User.findOne({
      $or: [
        { studentId: studentId },
        ...(mongoose.Types.ObjectId.isValid(studentId) ? [{ _id: new mongoose.Types.ObjectId(studentId) }] : [])
      ]
    });
    if (studentUser) {
      targetStudentIds.push(studentUser._id);
    }
    const profile = await StudentProfile.findOne({ studentId: studentId });
    if (profile) {
      if (profile.userId) targetStudentIds.push(profile.userId);
      if (profile._id) targetStudentIds.push(profile._id);
    }

    const validObjectIds = targetStudentIds.filter(id => mongoose.Types.ObjectId.isValid(id));
    const query = validObjectIds.length > 0
      ? {
          $or: [
            { student: { $in: validObjectIds } },
            { studentProfileId: { $in: validObjectIds } },
          ]
        }
      : { studentName: studentId };

    if (courseId && mongoose.Types.ObjectId.isValid(courseId)) query.course = courseId;
    if (startDate || endDate) {
      const dateQuery = {};
      if (startDate) {
        const sRange = getEatDayRange(startDate);
        dateQuery.$gte = sRange.start;
      }
      if (endDate) {
        const eRange = getEatDayRange(endDate);
        dateQuery.$lte = eRange.end;
      }
      query.date = dateQuery;
    }

    const rawAttendances = await Attendance.find(query)
      .populate('course', 'name')
      .populate('teacher', 'fullName')
      .populate('sessionId', 'title grade sessionDate startTime endTime status')
      .sort({ date: -1, updatedAt: -1 })
      .lean();

    // Filter out cancelled sessions & deduplicate (Present/Late/Excused overrides Absent)
    const dedupeMap = new Map();
    for (const a of rawAttendances) {
      if (a.sessionId && a.sessionId.status === 'cancelled') continue;
      const sessKey = a.sessionId?._id
        ? a.sessionId._id.toString()
        : (a.session || a.course?._id?.toString() || 'general');
      const dateKey = a.sessionId?.sessionDate || (a.date ? new Date(a.date).toISOString().slice(0, 10) : '');
      const key = a.sessionId?._id ? sessKey : `${sessKey}__${dateKey}`;
      if (!dedupeMap.has(key)) {
        dedupeMap.set(key, a);
      } else if (dedupeMap.get(key).status === 'Absent' && a.status !== 'Absent') {
        dedupeMap.set(key, a);
      }
    }
    const attendances = Array.from(dedupeMap.values());

    const presentCount = attendances.filter(a => a.status === 'Present').length;
    const lateCount = attendances.filter(a => a.status === 'Late').length;
    const absentCount = attendances.filter(a => a.status === 'Absent').length;
    const excusedCount = attendances.filter(a => a.status === 'Excused').length;
    const countable = presentCount + lateCount + absentCount;

    const stats = {
      total: attendances.length,
      present: presentCount,
      absent: absentCount,
      late: lateCount,
      excused: excusedCount,
      attendanceRate: countable > 0
        ? (((presentCount + lateCount) / countable) * 100).toFixed(2)
        : (attendances.length > 0 ? '100.00' : 0),
    };

    res.json({
      success: true,
      stats,
      attendances,
    });
  } catch (err) {
    console.error('Student attendance error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Get today's attendance summary ----------
router.get('/today', authorize('admin', 'teacher'), async (req, res) => {
  try {
    const { start: todayStart, end: todayEnd } = getEatDayRange();

    const query = {
      date: { $gte: todayStart, $lte: todayEnd }
    };

    if (req.user.role === 'teacher') {
      const teacherCourses = await Course.find({
        $or: [{ teacher: req.user._id }, { instructors: req.user._id }],
      }).select('_id').lean();
      const courseIds = teacherCourses.map(c => c._id);
      query.$or = [
        ...(courseIds.length > 0 ? [{ course: { $in: courseIds } }] : []),
        { teacher: req.user._id },
        { recordedBy: req.user._id },
      ];
    }

    const rawAttendances = await Attendance.find(query)
      .populate('student', 'firstName middleName lastName grade')
      .populate('course', 'name')
      .populate('sessionId', 'title grade sessionDate startTime endTime sessionType status')
      .sort({ checkInTime: -1, updatedAt: -1 })
      .lean();

    // Filter out cancelled sessions & deduplicate per student + session
    const dedupeMap = new Map();
    for (const att of rawAttendances) {
      if (att.sessionId && att.sessionId.status === 'cancelled') continue;
      const sId = att.student?._id ? att.student._id.toString() : (att.studentName || att._id.toString());
      const sessKey = att.sessionId?._id
        ? att.sessionId._id.toString()
        : (att.session || att.course?._id?.toString() || 'general');
      const key = `${sId}__${sessKey}`;
      if (!dedupeMap.has(key)) {
        dedupeMap.set(key, att);
      } else if (dedupeMap.get(key).status === 'Absent' && att.status !== 'Absent') {
        dedupeMap.set(key, att);
      }
    }
    const attendances = Array.from(dedupeMap.values());

    const grouped = {};
    attendances.forEach(att => {
      const courseId = att.course?._id || 'uncategorized';
      if (!grouped[courseId]) {
        grouped[courseId] = {
          courseName: att.course?.name || 'Uncategorized',
          total: 0,
          present: 0,
          absent: 0,
          late: 0,
          excused: 0,
        };
      }
      grouped[courseId].total++;
      grouped[courseId][att.status?.toLowerCase() || 'absent']++;
    });

    res.json({
      success: true,
      total: attendances.length,
      byCourse: Object.values(grouped),
      attendances,
    });
  } catch (err) {
    console.error('Today attendance error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Bulk update attendance statuses ----------
router.patch('/bulk-status', authorize('admin'), async (req, res) => {
  try {
    const { recordIds, status, note, excuseReason } = req.body;

    if (!Array.isArray(recordIds) || recordIds.length === 0) {
      return res.status(400).json({ success: false, message: 'ቢያንስ አንድ መዝገብ ይምረጡ (At least one record ID is required)' });
    }
    if (!status || !['Present', 'Absent', 'Late', 'Excused'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Valid status (Present, Absent, Late, Excused) is required' });
    }

    const validIds = recordIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
    if (validIds.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid record IDs provided' });
    }

    const affectedRecords = await Attendance.find({ _id: { $in: validIds } }).select('sessionId').lean();
    const affectedSessionIds = Array.from(
      new Set(affectedRecords.map((r) => (r.sessionId ? r.sessionId.toString() : null)).filter(Boolean))
    );

    const updateFields = {
      status,
      updatedBy: req.user._id,
      updatedAt: new Date(),
    };
    if (note !== undefined) updateFields.note = note;
    if (excuseReason !== undefined) {
      updateFields.excuseReason = excuseReason;
      if (note === undefined) updateFields.note = excuseReason;
    }

    const result = await Attendance.updateMany({ _id: { $in: validIds } }, { $set: updateFields });

    // Recalculate stats for every affected ClassSession
    await Promise.all(
      affectedSessionIds.map(async (sessId) => {
        const [presentCount, lateCount, absentCount, excusedCount] = await Promise.all([
          Attendance.countDocuments({ sessionId: sessId, status: 'Present' }),
          Attendance.countDocuments({ sessionId: sessId, status: 'Late' }),
          Attendance.countDocuments({ sessionId: sessId, status: 'Absent' }),
          Attendance.countDocuments({ sessionId: sessId, status: 'Excused' }),
        ]);
        await ClassSession.findByIdAndUpdate(sessId, {
          $set: {
            'stats.presentCount': presentCount,
            'stats.lateCount': lateCount,
            'stats.absentCount': absentCount,
            'stats.excusedCount': excusedCount,
          },
        }).catch(() => {});
      })
    );

    res.json({
      success: true,
      modifiedCount: result.modifiedCount || validIds.length,
      message: `✅ ${validIds.length} የመገኘት መዝገቦች በተሳካ ሁኔታ ተስተካክለዋል!`,
    });
  } catch (err) {
    console.error('Bulk update attendance error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Update attendance status ----------
router.put('/:id', authorize('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const { status, note, excuseReason } = req.body;

    if (!status || !['Present', 'Absent', 'Late', 'Excused'].includes(status)) {
      return res.status(400).json({
        success: false,
        message: 'Valid status (Present, Absent, Late, Excused) is required'
      });
    }

    const updateFields = {
      status,
      updatedBy: req.user._id,
      updatedAt: new Date(),
    };
    if (note !== undefined) updateFields.note = note;
    if (excuseReason !== undefined) {
      updateFields.excuseReason = excuseReason;
      if (note === undefined) updateFields.note = excuseReason;
    }

    const attendance = await Attendance.findByIdAndUpdate(
      id,
      updateFields,
      { new: true }
    ).populate('student', 'firstName middleName lastName grade studentId')
     .populate('course', 'name')
     .populate('sessionId', 'title grade sessionDate');

    if (!attendance) {
      return res.status(404).json({ success: false, message: 'Attendance record not found' });
    }

    // Recalculate linked ClassSession stats if this record belongs to a session
    const sessId = attendance.sessionId?._id || attendance.sessionId;
    if (sessId) {
      const [presentCount, lateCount, absentCount, excusedCount] = await Promise.all([
        Attendance.countDocuments({ sessionId: sessId, status: 'Present' }),
        Attendance.countDocuments({ sessionId: sessId, status: 'Late' }),
        Attendance.countDocuments({ sessionId: sessId, status: 'Absent' }),
        Attendance.countDocuments({ sessionId: sessId, status: 'Excused' }),
      ]);
      await ClassSession.findByIdAndUpdate(sessId, {
        $set: {
          'stats.presentCount': presentCount,
          'stats.lateCount': lateCount,
          'stats.absentCount': absentCount,
          'stats.excusedCount': excusedCount,
        },
      }).catch(() => {});
    }

    res.json({ success: true, message: 'Attendance updated successfully', attendance });
  } catch (err) {
    console.error('Update attendance error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Delete attendance record ----------
router.delete('/:id', authorize('admin'), async (req, res) => {
  try {
    const { id } = req.params;
    const attendance = await Attendance.findByIdAndDelete(id);
    if (!attendance) {
      return res.status(404).json({ success: false, message: 'Attendance record not found' });
    }

    // Recalculate linked ClassSession stats if this record belonged to a session
    if (attendance.sessionId) {
      const [presentCount, lateCount, absentCount, excusedCount] = await Promise.all([
        Attendance.countDocuments({ sessionId: attendance.sessionId, status: 'Present' }),
        Attendance.countDocuments({ sessionId: attendance.sessionId, status: 'Late' }),
        Attendance.countDocuments({ sessionId: attendance.sessionId, status: 'Absent' }),
        Attendance.countDocuments({ sessionId: attendance.sessionId, status: 'Excused' }),
      ]);
      await ClassSession.findByIdAndUpdate(attendance.sessionId, {
        $set: {
          'stats.presentCount': presentCount,
          'stats.lateCount': lateCount,
          'stats.absentCount': absentCount,
          'stats.excusedCount': excusedCount,
        },
      }).catch(() => {});
    }

    res.json({ success: true, message: 'Attendance record deleted successfully' });
  } catch (err) {
    console.error('Delete attendance error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Class Roster with attendance status for a date ----------
router.get('/roster', authorize('admin', 'teacher'), async (req, res) => {
  try {
    const { grade, courseId, date, studentType, shift } = req.query;
    let effectiveGrade = grade ? grade.trim() : '';
    let effectiveStudentType = studentType ? studentType.trim() : '';
    let effectiveShift = shift ? shift.trim() : '';
    let courseObj = null;

    if (courseId && mongoose.Types.ObjectId.isValid(courseId)) {
      courseObj = await Course.findById(courseId).lean();
      if (courseObj) {
        if (!effectiveGrade && courseObj.grade) effectiveGrade = courseObj.grade;
        if (!effectiveStudentType && courseObj.studentType) effectiveStudentType = courseObj.studentType;
        if (!effectiveShift && courseObj.shift) {
          const s = String(courseObj.shift).toLowerCase();
          if (s.includes('night') || s.includes('ማታ')) effectiveShift = 'night';
          else if (s.includes('day') || s.includes('weekend') || s.includes('ቀን')) effectiveShift = 'weekend';
        }
      }
    }

    const query = {};
    const andConditions = [];

    if (effectiveGrade) {
      const gradeRegex = buildGradeRegex(effectiveGrade) || new RegExp(escapeRegex(effectiveGrade), 'i');
      andConditions.push({
        $or: [
          { grade: { $regex: gradeRegex } },
          { batch: { $regex: gradeRegex } },
        ],
      });
    } else if (courseObj) {
      andConditions.push({ courses: courseObj._id });
    }

    if (effectiveStudentType) {
      if (effectiveStudentType.toLowerCase() === 'regular') {
        andConditions.push({
          $or: [
            { studentType: { $regex: /^regular$/i } },
            { studentType: { $exists: false } },
            { studentType: '' },
            { studentType: null },
          ],
        });
      } else {
        andConditions.push({ studentType: { $regex: new RegExp(`^${escapeRegex(effectiveStudentType)}$`, 'i') } });
      }
    }
    if (effectiveShift && effectiveStudentType.toLowerCase() !== 'distance') {
      if (effectiveShift.toLowerCase() === 'night') {
        andConditions.push({ shift: { $in: ['night', 'Night', 'የማታ', 'ማታ'] } });
      } else if (effectiveShift.toLowerCase() === 'weekend' || effectiveShift.toLowerCase() === 'day') {
        andConditions.push({ shift: { $nin: ['night', 'Night', 'የማታ', 'ማታ'] } });
      } else {
        andConditions.push({ shift: { $regex: new RegExp(escapeRegex(effectiveShift), 'i') } });
      }
    }

    if (andConditions.length > 0) {
      query.$and = andConditions;
    }

    const students = await Student.find(query)
      .select('firstName middleName lastName christianName studentId grade batch studentType shift phone studentPhone qrCode photo photoUrl')
      .sort({ firstName: 1, lastName: 1 });

    const { start: dayStart, end: dayEnd } = getEatDayRange(date);

    const attendances = await Attendance.find({
      student: { $in: students.map(s => s._id) },
      date: { $gte: dayStart, $lte: dayEnd },
      ...(courseId ? { course: courseId } : {}),
    });

    const attendanceMap = new Map();
    attendances.forEach(att => {
      attendanceMap.set(att.student.toString(), att);
    });

    const roster = students.map(s => {
      const att = attendanceMap.get(s._id.toString());
      const studentFullName = [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim() || `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'ተማሪ';
      return {
        _id: s._id,
        studentId: s.studentId,
        fullName: studentFullName,
        name: studentFullName,
        studentName: studentFullName,
        firstName: s.firstName || '',
        middleName: s.middleName || '',
        lastName: s.lastName || '',
        christianName: s.christianName || '',
        photoUrl: s.photoUrl || s.photo || '',
        grade: s.grade || s.batch || '',
        studentType: s.studentType || 'regular',
        shift: s.shift || '',
        phone: s.phone || s.studentPhone || '',
        photo: s.photo || '',
        attendanceId: att ? att._id : null,
        status: att ? att.status : null,
        excuseReason: att ? (att.excuseReason || att.note || '') : '',
        note: att ? (att.note || att.excuseReason || '') : '',
        checkInTime: att ? att.checkInTime : null,
      };
    });

    res.json({
      success: true,
      totalStudents: students.length,
      markedCount: attendances.length,
      roster,
    });
  } catch (err) {
    console.error('Roster fetch error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Finalize Attendance / Mark Unscanned as Absent ----------
router.post(['/mark-unscanned-absent', '/finalize-session'], authorize('admin', 'teacher'), async (req, res) => {
  try {
    const { grade, courseId, date, studentType, shift, defaultStatus = 'Absent' } = req.body;
    const { start: attendanceDate, end: dayEnd } = getEatDayRange(date);
    const nextDay = new Date(dayEnd.getTime() + 1);

    let effectiveGrade = grade ? grade.trim() : '';
    let effectiveStudentType = studentType ? studentType.trim() : '';
    let effectiveShift = shift ? shift.trim() : '';

    if (courseId && (!effectiveGrade || !effectiveStudentType || !effectiveShift)) {
      const courseObj = await Course.findById(courseId);
      if (courseObj) {
        if (!effectiveGrade && courseObj.grade) effectiveGrade = courseObj.grade;
        if (!effectiveStudentType && courseObj.studentType) effectiveStudentType = courseObj.studentType;
        if (!effectiveShift && courseObj.shift) {
          const s = String(courseObj.shift).toLowerCase();
          if (s.includes('night') || s.includes('ማታ')) effectiveShift = 'night';
          else if (s.includes('day') || s.includes('weekend') || s.includes('ቀን')) effectiveShift = 'weekend';
        }
      }
    }

    // Normalize shift value if provided in Amharic or 'day'
    if (effectiveShift) {
      const s = effectiveShift.toLowerCase();
      if (s.includes('night') || s.includes('ማታ')) effectiveShift = 'night';
      else if (s.includes('day') || s.includes('weekend') || s.includes('ቀን')) effectiveShift = 'weekend';
    }

    // 🛡️ CRITICAL SAFETY GUARDRAIL: Require grade, studentType, and shift (if regular)
    // to prevent marking students from other classes who had no school today as absent!
    if (!effectiveStudentType) {
      return res.status(400).json({
        success: false,
        message: 'እባክዎ የምዝገባ ዓይነት (መደበኛ ወይም የርቀት) ይምረጡ። ያለ ዘርፍ ምርጫ በጅምላ "አልተገኘም" ማድረግ አይፈቀድም።',
      });
    }

    if (!effectiveGrade) {
      return res.status(400).json({
        success: false,
        message: 'እባክዎ የተወሰነ ክፍል (Class / Grade / Batch) ይምረጡ። ያለ ክፍል ምርጫ ሌሎች ትምህርት የሌላቸውን ተማሪዎች በስህተት "አልተገኘም" እንዳይባሉ ይጠብቃል።',
      });
    }

    if (effectiveStudentType.toLowerCase() === 'regular' && !effectiveShift) {
      return res.status(400).json({
        success: false,
        message: 'ለመደበኛ ተማሪዎች እባክዎ የመማሪያ ፈረቃ (ቀን ወይም ማታ) ይምረጡ።',
      });
    }

    // Build strict collision-free query for enrolled students in this specific class & shift only
    const studentQuery = {};
    const gradeRegex = buildGradeRegex(effectiveGrade) || new RegExp(escapeRegex(effectiveGrade), 'i');
    studentQuery.$or = [
      { grade: { $regex: gradeRegex } },
      { batch: { $regex: gradeRegex } },
    ];

    studentQuery.studentType = { $regex: new RegExp(`^${effectiveStudentType}$`, 'i') };

    if (effectiveStudentType.toLowerCase() === 'regular' && effectiveShift) {
      if (effectiveShift === 'night') {
        studentQuery.shift = { $in: ['night', 'Night', 'የማታ', 'ማታ'] };
      } else {
        studentQuery.shift = { $nin: ['night', 'Night', 'የማታ', 'ማታ'] };
      }
    }

    const students = await Student.find(studentQuery);
    if (!students || students.length === 0) {
      return res.status(404).json({ success: false, message: 'ምንም ተማሪዎች አልተገኙም (No students found matching this criteria)' });
    }

    // Find already recorded students for today (Present, Late, Excused, Absent)
    const existingRecords = await Attendance.find({
      student: { $in: students.map(s => s._id) },
      date: { $gte: attendanceDate, $lt: nextDay },
      ...(courseId ? { course: courseId } : {}),
    });

    const recordedStudentIds = new Set(existingRecords.map(r => r.student.toString()));
    const unscannedStudents = students.filter(s => !recordedStudentIds.has(s._id.toString()));

    if (unscannedStudents.length === 0) {
      return res.json({
        success: true,
        message: `ሁሉም (${students.length}) ተማሪዎች አስቀድመው ተመዝግበዋል። ምንም አዲስ ያልተገኘ ተማሪ የለም።`,
        totalStudents: students.length,
        alreadyRecordedCount: existingRecords.length,
        markedAbsentCount: 0,
      });
    }

    let courseName = '';
    let teacher = null;
    let teacherName = '';
    if (courseId) {
      const course = await Course.findById(courseId).populate('teacher', 'fullName');
      if (course) {
        courseName = course.name;
        if (course.teacher) {
          teacher = course.teacher._id;
          teacherName = course.teacher.fullName;
        }
      }
    }

    const now = new Date();
    const month = now.getMonth();
    const year = now.getFullYear();
    const academicYear = month >= 5 && month <= 11 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
    const semester = month >= 5 && month <= 11 ? 'First' : 'Second';

    const newRecords = [];
    for (const student of unscannedStudents) {
      newRecords.push({
        student: student._id,
        studentName: getStudentFullName(student),
        grade: student.grade || student.batch || '',
        studentType: student.studentType || 'regular',
        shift: student.shift || '',
        course: courseId || null,
        courseName,
        teacher,
        teacherName,
        date: attendanceDate,
        checkInTime: new Date(),
        status: defaultStatus || 'Absent',
        recordedBy: req.user._id,
        academicYear,
        semester,
      });
    }

    if (newRecords.length > 0) {
      await Attendance.insertMany(newRecords, { ordered: false });
    }

    res.json({
      success: true,
      message: unscannedStudents.length > 0
        ? `ክፍለ ጊዜው ተጠናቋል፦ ${unscannedStudents.length} ያልተገኙ ተማሪዎች 'አልተገኘም' (Absent) ተብለው ተመዝግበዋል።`
        : 'ሁሉም ተማሪዎች አስቀድመው ተመዝግበዋል። ምንም አዲስ ያልተገኘ ተማሪ የለም።',
      totalStudents: students.length,
      alreadyRecordedCount: existingRecords.length,
      markedAbsentCount: unscannedStudents.length,
    });
  } catch (err) {
    console.error('Finalize session error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Bulk attendance (Supports roster submission and itemized statuses & notes) ----------
router.post('/bulk', authorize('admin', 'teacher'), async (req, res) => {
  try {
    const { studentIds, records, courseId, status, date } = req.body;

    const items = records && Array.isArray(records) && records.length > 0
      ? records
      : (studentIds || []).map(id => ({ studentId: id, status: status || 'Present' }));

    if (!items || items.length === 0) {
      return res.status(400).json({ success: false, message: 'Student records or IDs array is required' });
    }

    const { start: dayStart, end: dayEnd, dateStr: canonicalDateStr } = getEatDayRange(date);
    const canonicalDate = new Date(`${canonicalDateStr}T12:00:00.000Z`);

    let courseName = '';
    let teacher = null;
    let teacherName = '';
    if (courseId) {
      const course = await Course.findById(courseId).populate('teacher', 'fullName');
      if (course) {
        courseName = course.name;
        if (course.teacher) {
          teacher = course.teacher._id;
          teacherName = course.teacher.fullName;
        }
      }
    }

    const results = [];
    const errors = [];

    for (const item of items) {
      const targetId = item.studentId || item.id || item._id;
      const targetStatus = item.status || status || 'Present';
      const targetReason = item.excuseReason || item.note || '';

      try {
        const student = await Student.findById(targetId);
        if (!student) {
          errors.push({ studentId: targetId, error: 'Student not found' });
          continue;
        }

        const existing = await Attendance.findOne({
          student: student._id,
          date: { $gte: dayStart, $lte: dayEnd },
          ...(courseId ? { course: courseId } : {}),
        });

        if (existing) {
          existing.status = targetStatus;
          if (targetReason) {
            existing.excuseReason = targetReason;
            existing.note = targetReason;
          }
          existing.updatedBy = req.user._id;
          await existing.save();

          await Attendance.deleteMany({
            _id: { $ne: existing._id },
            student: student._id,
            date: { $gte: dayStart, $lte: dayEnd },
            ...(courseId ? { course: courseId } : {}),
          }).catch(() => {});

          results.push({
            studentId: student._id,
            studentName: getStudentFullName(student),
            status: targetStatus,
            action: 'updated',
          });
        } else {
          const created = await Attendance.create({
            student: student._id,
            studentName: getStudentFullName(student),
            grade: student.grade || student.batch || '',
            studentType: student.studentType || 'regular',
            shift: student.shift || '',
            course: courseId || null,
            courseName,
            teacher,
            teacherName,
            date: canonicalDate,
            checkInTime: new Date(),
            status: targetStatus,
            excuseReason: targetReason,
            note: targetReason,
            recordedBy: req.user._id,
          });

          await Attendance.deleteMany({
            _id: { $ne: created._id },
            student: student._id,
            date: { $gte: dayStart, $lte: dayEnd },
            ...(courseId ? { course: courseId } : {}),
          }).catch(() => {});

          results.push({
            studentId: student._id,
            studentName: getStudentFullName(student),
            status: targetStatus,
            action: 'created',
          });
        }
      } catch (err) {
        errors.push({ studentId: targetId, error: err.message });
      }
    }

    res.json({
      success: true,
      message: `ተገኝነት ተመዝግቧል፦ ${results.length} ተማሪዎች በተሳካ ሁኔታ ተመዝግበዋል።`,
      results,
      errors,
    });
  } catch (err) {
    console.error('Bulk attendance error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;

