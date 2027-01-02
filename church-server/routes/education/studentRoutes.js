// routes/education/studentRoutes.js
const express = require('express');
const router = express.Router();
const { protect } = require('../../middleware/auth');
const Student = require('../../models/Student');
const Course = require('../../models/education/Course');
const Attendance = require('../../models/education/Attendance');
const ClassSession = require('../../models/education/ClassSession');
const Lesson = require('../../models/education/Lesson');
const ExamResult = require('../../models/education/ExamResult');
const PeriodicAttendanceReport = require('../../models/PeriodicAttendanceReport');

// All routes require a valid token
router.use(protect);

// Middleware to ensure the user is linked to a Student record (STRICT TIERED LOOKUP — never hijacks a sibling's profile!)
const ensureStudent = async (req, res, next) => {
  try {
    const rawPhone = req.user.phone ? String(req.user.phone).trim() : '';
    const cleanPhoneDigits = rawPhone.replace(/\D/g, '').slice(-9);
    const phoneRegex = cleanPhoneDigits && cleanPhoneDigits.length >= 8 ? new RegExp(cleanPhoneDigits + '$') : null;

    // Tier 1: Direct primary link by userId (ALWAYS wins — never overridden by shared phones)
    let student = await Student.findOne({ userId: req.user._id });

    // Tier 2: Explicit studentProfileId on User
    if (!student && req.user.studentProfileId) {
      const candidate = await Student.findById(req.user.studentProfileId);
      if (candidate && (!candidate.userId || String(candidate.userId) === String(req.user._id))) {
        student = candidate;
      }
    }

    // Tier 3: Student's OWN phone (studentPhone) — only if unlinked or already linked to this user
    if (!student && (rawPhone || phoneRegex)) {
      const ownPhoneOr = [];
      if (rawPhone) ownPhoneOr.push({ studentPhone: rawPhone });
      if (phoneRegex) ownPhoneOr.push({ studentPhone: phoneRegex });
      const candidates = await Student.find({ $or: ownPhoneOr }).limit(5);
      student =
        candidates.find((c) => c.userId && String(c.userId) === String(req.user._id)) ||
        candidates.find((c) => !c.userId) ||
        null;
    }

    // Tier 4: Exact email match — only if unlinked or already linked to this user
    if (!student && req.user.email) {
      const candidate = await Student.findOne({ email: req.user.email.toLowerCase() });
      if (candidate && (!candidate.userId || String(candidate.userId) === String(req.user._id))) {
        student = candidate;
      }
    }

    // Tier 5: Last-resort fallback on contactPhone (NEVER emergencyPhone, and NEVER steal a profile owned by another userId)
    if (!student && (rawPhone || phoneRegex)) {
      const fallbackOr = [];
      if (rawPhone) fallbackOr.push({ contactPhone: rawPhone });
      if (phoneRegex) fallbackOr.push({ contactPhone: phoneRegex });
      const candidate = await Student.findOne({
        $and: [
          { $or: fallbackOr },
          { $or: [{ userId: null }, { userId: { $exists: false } }] },
        ],
      });
      if (candidate) student = candidate;
    }

    // Check student capability
    const isStudentUser =
      req.user.role === 'student' ||
      (Array.isArray(req.user.roles) && req.user.roles.some((r) => r && r.toLowerCase() === 'student')) ||
      Boolean(student) ||
      Boolean(req.user.studentProfileId) ||
      Boolean(req.user.studentId);

    if (!student) {
      if (!isStudentUser) {
        return res.status(403).json({ success: false, message: 'Access denied. Only students can access this resource.' });
      }
      const names = (req.user.fullName || 'Student').trim().split(/\s+/);
      student = await Student.create({
        userId: req.user._id,
        firstName: names[0] || 'Student',
        lastName: names.length > 1 ? names.slice(1).join(' ') : '',
        email: req.user.email ? req.user.email.toLowerCase() : '',
        studentPhone: rawPhone || '',
        contactPhone: rawPhone || '',
        grade: 'Grade 7',
        studentType: 'regular',
      });
      console.log(`✅ Created missing Student document for user ${req.user.email || req.user.phone}`);
    } else if (!student.userId) {
      // Only attach userId when unlinked — NEVER overwrite an existing user's link
      student.userId = req.user._id;
      await student.save();
    }

    req.student = student;
    next();
  } catch (err) {
    console.error('ensureStudent middleware error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

router.use(ensureStudent);

// ---------- Profile ----------
router.get('/profile', async (req, res) => {
  try {
    const student = await Student.findById(req.student._id)
      .populate('userId', 'email phone fullName role roles')
      .populate({
        path: 'courses',
        populate: { path: 'teacher', select: 'fullName email phone' }
      })
      .populate('teacher', 'fullName email phone');

    if (!student) {
      return res.status(404).json({ success: false, message: 'Student profile not found' });
    }

    const studentObj = student.toObject({ virtuals: true });
    if (!studentObj.studentPhone && req.user.phone) studentObj.studentPhone = req.user.phone;
    if (!studentObj.email && req.user.email) studentObj.email = req.user.email;
    if (!studentObj.fullName) {
      studentObj.fullName = [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ') || req.user.fullName;
    }

    res.json(studentObj);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Update My Profile ----------
router.put('/profile', async (req, res) => {
  try {
    const {
      firstName, middleName, lastName, dob, age,
      subcity, woreda, kebele, shift, address,
      educationLevel, profession, gender,
      emergencyFirstName, emergencyMiddleName, emergencyLastName,
      relationship, emergencyPhone, emergencyEmail, emergencyAddress
    } = req.body;

    const student = await Student.findById(req.student._id);
    if (!student) return res.status(404).json({ message: 'Student not found' });

    if (firstName !== undefined) student.firstName = firstName;
    if (middleName !== undefined) student.middleName = middleName;
    if (lastName !== undefined) student.lastName = lastName;
    if (dob !== undefined) student.dob = dob;
    if (age !== undefined) student.age = age ? Number(age) : undefined;
    if (subcity !== undefined) student.subcity = subcity;
    if (woreda !== undefined) student.woreda = woreda;
    if (kebele !== undefined) student.kebele = kebele;
    if (shift !== undefined) student.shift = shift;
    if (address !== undefined) student.address = address;
    if (educationLevel !== undefined) student.educationLevel = educationLevel;
    if (profession !== undefined) student.profession = profession;
    if (gender !== undefined) student.gender = gender;

    if (emergencyFirstName !== undefined) student.emergencyFirstName = emergencyFirstName;
    if (emergencyMiddleName !== undefined) student.emergencyMiddleName = emergencyMiddleName;
    if (emergencyLastName !== undefined) student.emergencyLastName = emergencyLastName;
    if (relationship !== undefined) student.relationship = relationship;
    if (emergencyPhone !== undefined) student.emergencyPhone = emergencyPhone;
    if (emergencyEmail !== undefined) student.emergencyEmail = emergencyEmail;
    if (emergencyAddress !== undefined) student.emergencyAddress = emergencyAddress;

    await student.save();
    res.json({ success: true, message: 'Profile updated successfully', student });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- My Attendance ----------
const getStudentAttendance = async (req, res) => {
  try {
    const rawAttendance = await Attendance.find({ student: req.student._id })
      .populate('course', 'name nameAmharic grade')
      .sort({ date: -1, checkInTime: -1 })
      .lean();

    // Resolve ClassSessions by explicit ID map so records pointing to deleted OR cancelled sessions are excluded!
    const sessionIds = Array.from(
      new Set(rawAttendance.map((a) => (a.sessionId ? a.sessionId.toString() : null)).filter(Boolean))
    );
    const sessions = sessionIds.length > 0
      ? await ClassSession.find({ _id: { $in: sessionIds } })
          .select('_id title grade sessionDate startTime endTime shift sessionType status')
          .lean()
      : [];
    const sessionById = new Map(sessions.map((s) => [s._id.toString(), s]));

    // Deduplicate conflicting records for the same session/date (prioritize Present/Late/Excused over Absent)
    const dedupeMap = new Map();
    for (const a of rawAttendance) {
      let resolvedSession = null;
      if (a.sessionId) {
        resolvedSession = sessionById.get(a.sessionId.toString()) || null;
        // Skip orphaned records whose ClassSession was deleted OR cancelled
        if (!resolvedSession || resolvedSession.status === 'cancelled') continue;
      }

      const hydrated = {
        ...a,
        sessionId: resolvedSession,
      };
      const sessKey = resolvedSession
        ? resolvedSession._id.toString()
        : (a.session || a.course?._id?.toString() || (a.date ? new Date(a.date).toISOString().split('T')[0] : a._id.toString()));
      const dateKey = resolvedSession?.sessionDate
        ? resolvedSession.sessionDate
        : (a.date ? new Date(a.date).toISOString().split('T')[0] : '');
      const key = resolvedSession ? sessKey : `${sessKey}__${dateKey}`;

      if (!dedupeMap.has(key)) {
        dedupeMap.set(key, hydrated);
      } else {
        const existing = dedupeMap.get(key);
        if (existing.status === 'Absent' && hydrated.status !== 'Absent') {
          dedupeMap.set(key, hydrated);
        }
      }
    }

    res.json(Array.from(dedupeMap.values()));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

router.get('/attendance', getStudentAttendance);
router.get('/my-attendance', getStudentAttendance);

// ---------- My Courses (explicitly assigned + active courses for student's grade) ----------
const getStudentCourses = async (req, res) => {
  try {
    const student = await Student.findById(req.student._id)
      .populate({
        path: 'courses',
        populate: { path: 'teacher', select: 'fullName email phone' }
      })
      .lean();

    const explicitCourses = (student?.courses || []).filter(Boolean);
    const byId = new Map();
    for (const c of explicitCourses) {
      if (c && c._id) byId.set(String(c._id), c);
    }

    // Also include active courses created for the student's grade (normalized: "10ኛ ክፍል" === "Grade 10" === "10")
    const rawGrade = student?.grade || student?.batch || '';
    const gradeNumMatch = String(rawGrade).match(/\d+/);
    const normalizedGrade = gradeNumMatch ? `Grade ${parseInt(gradeNumMatch[0], 10)}` : String(rawGrade).trim();
    const isDistance = String(student?.studentType || '').toLowerCase() === 'distance';

    if (normalizedGrade && !isDistance) {
      const gradeCourses = await Course.find({
        $or: [{ grade: normalizedGrade }, { grades: normalizedGrade }],
        studentType: { $ne: 'distance' },
        status: { $in: ['active', 'Active', undefined, null] },
      })
        .populate('teacher', 'fullName email phone')
        .sort({ order: 1, createdAt: -1 })
        .lean();

      for (const gc of gradeCourses) {
        if (gc && gc._id && !byId.has(String(gc._id))) {
          byId.set(String(gc._id), gc);
        }
      }
    }

    res.json(Array.from(byId.values()));
  } catch (err) {
    console.error('Student courses error:', err);
    res.status(500).json({ message: err.message });
  }
};

router.get('/my-courses', getStudentCourses);
router.get('/courses', getStudentCourses);

// ---------- Lessons for my courses ----------
router.get('/lessons', async (req, res) => {
  try {
    const student = await Student.findById(req.student._id).select('courses');
    const courseIds = student?.courses || [];
    const lessons = await Lesson.find({ course: { $in: courseIds } })
      .populate('course', 'name')
      .sort({ course: 1, order: 1 });
    res.json(lessons);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- My Exam Results (list) ----------
const getStudentExamResults = async (req, res) => {
  try {
    const results = await ExamResult.find({ student: req.student._id })
      .populate({
        path: 'quiz',
        select: 'title quizType passingMark maxAttempts showAnswersAfterSubmit course',
        populate: { path: 'course', select: 'name' },
      })
      .sort({ submittedAt: -1 })
      .lean();
    res.json(results);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

router.get('/exam-results', getStudentExamResults);
router.get('/my-exams', getStudentExamResults);
router.get('/results', getStudentExamResults);
router.get('/my-results', getStudentExamResults);

// ---------- Detailed Exam Result ----------
router.get('/exam-results/:resultId', async (req, res) => {
  try {
    const result = await ExamResult.findById(req.params.resultId)
      .populate({
        path: 'quiz',
        select: 'title description quizType passingMark maxAttempts showAnswersAfterSubmit course',
        populate: { path: 'course', select: 'name' },
      })
      .populate('answers.question', 'text type options correctAnswer explanation points')
      .lean();
    if (!result) return res.status(404).json({ message: 'Result not found' });

    if (result.student.toString() !== req.student._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }

    const showAnswers = result.quiz?.showAnswersAfterSubmit !== false;
    const sanitizedAnswers = (result.answers || []).map((a) => {
      if (!a.question || showAnswers) return a;
      const { correctAnswer, explanation, ...safeQ } = a.question;
      return { ...a, question: safeQ };
    });

    res.json({
      ...result,
      showAnswersAfterSubmit: showAnswers,
      answers: sanitizedAnswers,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- My Published Monthly & Quarterly Attendance Reports ----------
router.get('/periodic-reports', async (req, res) => {
  try {
    const reports = await PeriodicAttendanceReport.find({ student: req.student._id })
      .sort({ endDate: -1, updatedAt: -1 })
      .limit(12)
      .lean();
    res.json({ success: true, reports });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.patch('/periodic-reports/:reportId/read', async (req, res) => {
  try {
    const updated = await PeriodicAttendanceReport.findOneAndUpdate(
      { _id: req.params.reportId, student: req.student._id },
      { $set: { readAt: new Date() } },
      { new: true }
    ).lean();
    if (!updated) return res.status(404).json({ success: false, message: 'Report not found' });
    res.json({ success: true, report: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
