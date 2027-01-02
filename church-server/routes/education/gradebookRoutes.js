// church-server/routes/education/gradebookRoutes.js
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { protect, authorize } = require('../../middleware/auth');
const GradeRecord = require('../../models/education/GradeRecord');
const Student = require('../../models/Student');
const EducationCourse = require('../../models/education/Course');
const Quiz = require('../../models/education/Quiz');
const ExamResult = require('../../models/education/ExamResult');

router.use(protect);

const STAFF_ROLES = ['teacher', 'admin', 'superadmin', 'department_admin'];

const normalizeGradeNum = (val) => {
  const m = String(val || '').match(/\d+/);
  return m ? parseInt(m[0], 10) : null;
};

const normalizeGradeCanonical = (val) => {
  const num = normalizeGradeNum(val);
  if (num !== null && num >= 1 && num <= 12) return `Grade ${num}`;
  return String(val || '').trim();
};

const gradeMatches = (studentGrade, targetGrade) => {
  if (!targetGrade || targetGrade === 'all') return true;
  const tNum = normalizeGradeNum(targetGrade);
  const sNum = normalizeGradeNum(studentGrade);
  if (tNum !== null && sNum !== null) return tNum === sNum;
  return String(studentGrade || '').trim().toLowerCase() === String(targetGrade).trim().toLowerCase();
};

const clampScore = (v) => {
  const n = Number(v);
  if (Number.isNaN(n) || !Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Number(n.toFixed(2))));
};

const computeLetterGrade = (score) => {
  const s = Number(score) || 0;
  if (s >= 90) return 'A+';
  if (s >= 85) return 'A';
  if (s >= 80) return 'A-';
  if (s >= 75) return 'B+';
  if (s >= 70) return 'B';
  if (s >= 65) return 'B-';
  if (s >= 60) return 'C+';
  if (s >= 50) return 'C';
  if (s >= 40) return 'D';
  return 'F';
};

// Standard competition ranking (1, 2, 2, 4...)
const assignRanks = (items, getScore) => {
  const sorted = [...items].sort((a, b) => (getScore(b) || 0) - (getScore(a) || 0));
  const rankMap = new Map();
  let lastScore = null;
  let lastRank = 0;
  sorted.forEach((item, idx) => {
    const score = Number(getScore(item) || 0);
    const rank = lastScore !== null && score === lastScore ? lastRank : idx + 1;
    lastScore = score;
    lastRank = rank;
    rankMap.set(String(item._id || item.studentId || idx), rank);
  });
  return rankMap;
};

const resolveStudentForUser = async (user) => {
  if (!user) return null;
  let student = await Student.findOne({ userId: user._id });
  if (!student && user.studentProfileId) {
    student = await Student.findById(user.studentProfileId);
  }
  if (!student && user.phone) {
    const cleanPhone = String(user.phone).trim();
    student = await Student.findOne({
      $or: [{ studentPhone: cleanPhone }, { contactPhone: cleanPhone }, { phone: cleanPhone }],
    });
  }
  if (!student && user.studentId) {
    student = await Student.findOne({ studentId: String(user.studentId).trim() });
  }
  return student;
};

const getStudentsForClassOrCourse = async ({ grade = '', courseId = '' }) => {
  const allStudents = await Student.find({
    status: { $nin: ['rejected', 'deleted'] },
  })
    .select('firstName middleName lastName studentId grade batch shift studentPhone contactPhone courses')
    .sort({ firstName: 1, lastName: 1 })
    .lean();

  if (grade && grade !== 'all') {
    return allStudents.filter((s) => gradeMatches(s.grade || s.batch, grade));
  }

  if (courseId && mongoose.Types.ObjectId.isValid(courseId)) {
    const course = await EducationCourse.findById(courseId).select('grade grades').lean();
    const cGrades = Array.isArray(course?.grades) && course.grades.length > 0
      ? course.grades
      : course?.grade
      ? [course.grade]
      : [];
    return allStudents.filter((s) => {
      const inCourses = Array.isArray(s.courses) && s.courses.some((c) => String(c) === String(courseId));
      const inGrade = cGrades.some((g) => gradeMatches(s.grade || s.batch, g));
      return inCourses || inGrade;
    });
  }

  return allStudents;
};

// =========================================================================
// 1. STAFF: GET ROSTER + GRADES + COURSE RANKS FOR A CLASS & COURSE
// =========================================================================
router.get('/roster', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const {
      grade = '',
      courseId = '',
      academicYear = '2017 ዓ.ም',
      semester = 'First',
    } = req.query;

    if (!courseId || !mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ message: 'እባክዎ ኮርስ ይምረጡ (Valid courseId is required)' });
    }

    const [course, students] = await Promise.all([
      EducationCourse.findById(courseId).populate('teacher', 'fullName').lean(),
      getStudentsForClassOrCourse({ grade, courseId }),
    ]);

    if (!course) return res.status(404).json({ message: 'ኮርሱ አልተገኘም (Course not found)' });

    const studentIds = students.map((s) => s._id);

    const [existingRecords, courseQuizzes] = await Promise.all([
      GradeRecord.find({
        course: courseId,
        academicYear,
        semester,
        student: { $in: studentIds },
      }).lean(),
      Quiz.find({
        $or: [
          { course: courseId },
          ...(grade && grade !== 'all'
            ? [{ audience: 'Grade', targetGrades: { $regex: new RegExp(`\\b${normalizeGradeNum(grade) || ''}\\b`) } }]
            : []),
        ],
      })
        .select('title quizType maxScore passingMark')
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const recordMap = new Map(existingRecords.map((r) => [String(r.student), r]));

    // Rank only students who actually have a recorded grade
    const gradedItems = existingRecords.map((r) => ({ _id: String(r.student), totalScore: r.totalScore || 0 }));
    const rankMap = assignRanks(gradedItems, (x) => x.totalScore);
    const totalGraded = gradedItems.length;

    const roster = students.map((s) => {
      const rec = recordMap.get(String(s._id)) || null;
      const fullName = [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim() || 'ተማሪ';
      return {
        student: {
          _id: s._id,
          fullName,
          firstName: s.firstName,
          lastName: s.lastName,
          studentId: s.studentId || '',
          grade: s.grade || s.batch || '',
          shift: s.shift || '',
        },
        record: rec
          ? {
              ...rec,
              rank: rankMap.get(String(s._id)) || null,
              outOf: totalGraded,
            }
          : null,
      };
    });

    const avgScore =
      totalGraded > 0
        ? Math.round(existingRecords.reduce((sum, r) => sum + (Number(r.totalScore) || 0), 0) / totalGraded)
        : 0;
    const passedCount = existingRecords.filter((r) => r.passFail === 'Pass' || (r.totalScore || 0) >= 50).length;

    res.json({
      course,
      academicYear,
      semester,
      grade: grade || '',
      summary: {
        totalStudents: students.length,
        gradedCount: totalGraded,
        avgScore,
        passedCount,
        passRate: totalGraded > 0 ? Math.round((passedCount / totalGraded) * 100) : 0,
      },
      availableQuizzes: courseQuizzes,
      roster,
    });
  } catch (err) {
    console.error('Gradebook roster error:', err);
    res.status(500).json({ message: err.message });
  }
});

// =========================================================================
// 2. STAFF: SAVE SINGLE STUDENT GRADE RECORD (MANUAL / FLEXIBLE)
// =========================================================================
router.post('/entry', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const {
      studentId,
      courseId,
      academicYear = '2017 ዓ.ም',
      semester = 'First',
      assignmentScore = 0,
      quizScore = 0,
      midExamScore = 0,
      finalExamScore = 0,
      participationScore = 0,
      attendanceScore = 0,
      remarks = '',
      source = 'manual',
      published = true,
    } = req.body;

    if (!studentId || !courseId) {
      return res.status(400).json({ message: 'ተማሪ እና ኮርስ መመረጥ አለባቸው (studentId and courseId are required)' });
    }

    const student = await Student.findById(studentId).select('grade batch').lean();
    if (!student) return res.status(404).json({ message: 'ተማሪው አልተገኘም' });

    const gradeLevel = normalizeGradeCanonical(student.grade || student.batch || '');

    let record = await GradeRecord.findOne({
      student: studentId,
      course: courseId,
      academicYear,
      semester,
    });

    if (!record) {
      record = new GradeRecord({
        student: studentId,
        course: courseId,
        teacher: req.user._id,
        academicYear,
        semester,
      });
    }

    record.gradeLevel = gradeLevel;
    record.assignmentScore = clampScore(assignmentScore);
    record.quizScore = clampScore(quizScore);
    record.midExamScore = clampScore(midExamScore);
    record.finalExamScore = clampScore(finalExamScore);
    record.participationScore = clampScore(participationScore);
    record.attendanceScore = clampScore(attendanceScore);
    record.remarks = String(remarks || '').trim();
    record.source = ['manual', 'online_exam', 'excel_import', 'hybrid'].includes(source) ? source : 'manual';
    record.published = published !== false;
    if (!record.teacher) record.teacher = req.user._id;

    await record.save();

    res.json({
      success: true,
      record,
      message: 'ውጤቱ በተሳካ ሁኔታ ተመዝግቧል!',
    });
  } catch (err) {
    console.error('Save single grade entry error:', err);
    res.status(500).json({ message: err.message });
  }
});

// =========================================================================
// 3. STAFF: BULK SAVE / EXCEL-CSV IMPORT GRADE RECORDS
// =========================================================================
router.post('/bulk', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const {
      courseId,
      grade = '',
      academicYear = '2017 ዓ.ም',
      semester = 'First',
      source = 'manual',
      published = true,
      entries = [],
    } = req.body;

    if (!courseId || !mongoose.Types.ObjectId.isValid(courseId)) {
      return res.status(400).json({ message: 'እባክዎ ኮርስ ይምረጡ (Valid courseId is required)' });
    }
    if (!Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ message: 'ቢያንስ አንድ የተማሪ ውጤት መግባት አለበት' });
    }

    // Build lookup maps for flexible Excel/CSV matching by _id, studentId code, phone, or fullName
    const candidateStudents = await getStudentsForClassOrCourse({ grade: grade || 'all', courseId: '' });
    const byObjectId = new Map();
    const byStudentCode = new Map();
    const byPhone = new Map();
    const byName = new Map();

    for (const s of candidateStudents) {
      byObjectId.set(String(s._id), s);
      if (s.studentId) byStudentCode.set(String(s.studentId).trim().toLowerCase(), s);
      const phones = [s.studentPhone, s.contactPhone].filter(Boolean);
      for (const p of phones) {
        const digits = String(p).replace(/\D/g, '').slice(-9);
        if (digits.length >= 8) byPhone.set(digits, s);
      }
      const fullName = [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim().toLowerCase();
      const shortName = [s.firstName, s.lastName].filter(Boolean).join(' ').trim().toLowerCase();
      if (fullName) byName.set(fullName, s);
      if (shortName && !byName.has(shortName)) byName.set(shortName, s);
    }

    let createdCount = 0;
    let updatedCount = 0;
    const unmatched = [];

    for (let i = 0; i < entries.length; i++) {
      const item = entries[i] || {};
      let matchedStudent = null;

      if (item.student && byObjectId.has(String(item.student))) {
        matchedStudent = byObjectId.get(String(item.student));
      } else if (item.studentCode && byStudentCode.has(String(item.studentCode).trim().toLowerCase())) {
        matchedStudent = byStudentCode.get(String(item.studentCode).trim().toLowerCase());
      } else if (item.phone) {
        const digits = String(item.phone).replace(/\D/g, '').slice(-9);
        if (digits.length >= 8 && byPhone.has(digits)) {
          matchedStudent = byPhone.get(digits);
        }
      }
      if (!matchedStudent && item.studentName) {
        const nameKey = String(item.studentName).trim().toLowerCase().replace(/\s+/g, ' ');
        matchedStudent = byName.get(nameKey) || null;
      }

      if (!matchedStudent) {
        unmatched.push({
          row: i + 1,
          identifier: item.studentCode || item.studentName || item.phone || '(Unknown)',
        });
        continue;
      }

      const gradeLevel = normalizeGradeCanonical(matchedStudent.grade || matchedStudent.batch || grade || '');
      let record = await GradeRecord.findOne({
        student: matchedStudent._id,
        course: courseId,
        academicYear,
        semester,
      });

      const isNew = !record;
      if (!record) {
        record = new GradeRecord({
          student: matchedStudent._id,
          course: courseId,
          teacher: req.user._id,
          academicYear,
          semester,
        });
      }

      // If caller passed only totalScore (e.g. simple Excel sheet with 1 Score column), store it in finalExamScore
      const hasBreakdown =
        item.assignmentScore !== undefined ||
        item.quizScore !== undefined ||
        item.midExamScore !== undefined ||
        item.finalExamScore !== undefined ||
        item.participationScore !== undefined ||
        item.attendanceScore !== undefined;

      if (hasBreakdown) {
        record.assignmentScore = clampScore(item.assignmentScore ?? record.assignmentScore ?? 0);
        record.quizScore = clampScore(item.quizScore ?? record.quizScore ?? 0);
        record.midExamScore = clampScore(item.midExamScore ?? record.midExamScore ?? 0);
        record.finalExamScore = clampScore(item.finalExamScore ?? record.finalExamScore ?? 0);
        record.participationScore = clampScore(item.participationScore ?? record.participationScore ?? 0);
        record.attendanceScore = clampScore(item.attendanceScore ?? record.attendanceScore ?? 0);
      } else if (item.totalScore !== undefined) {
        record.assignmentScore = 0;
        record.quizScore = 0;
        record.midExamScore = 0;
        record.participationScore = 0;
        record.attendanceScore = 0;
        record.finalExamScore = clampScore(item.totalScore);
      }

      record.gradeLevel = gradeLevel;
      if (item.remarks !== undefined) record.remarks = String(item.remarks || '').trim();
      record.source = ['manual', 'online_exam', 'excel_import', 'hybrid'].includes(source) ? source : 'manual';
      record.published = published !== false;
      if (!record.teacher) record.teacher = req.user._id;

      await record.save();
      if (isNew) createdCount += 1;
      else updatedCount += 1;
    }

    res.json({
      success: true,
      savedCount: createdCount + updatedCount,
      createdCount,
      updatedCount,
      unmatched,
      message: `${createdCount + updatedCount} የተማሪ ውጤቶች በተሳካ ሁኔታ ተመዝግበዋል!${
        unmatched.length > 0 ? ` (${unmatched.length} ተማሪዎች አልተገኙም)` : ''
      }`,
    });
  } catch (err) {
    console.error('Bulk gradebook save error:', err);
    res.status(500).json({ message: err.message });
  }
});

// =========================================================================
// 4. STAFF: 1-CLICK SYNC FROM ONLINE EXAM RESULTS INTO COURSE GRADEBOOK
// =========================================================================
router.post('/sync-online-exams', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const {
      quizId,
      courseId,
      targetField = 'quizScore', // 'quizScore' | 'midExamScore' | 'finalExamScore' | 'assignmentScore'
      maxWeight = 20, // scale quiz percentage to out of maxWeight (e.g. 20, 30, 50, 100)
      academicYear = '2017 ዓ.ም',
      semester = 'First',
    } = req.body;

    if (!quizId || !courseId) {
      return res.status(400).json({ message: 'ፈተና እና ኮርስ መመረጥ አለባቸው (quizId and courseId are required)' });
    }

    const allowedFields = ['assignmentScore', 'quizScore', 'midExamScore', 'finalExamScore'];
    const field = allowedFields.includes(targetField) ? targetField : 'quizScore';
    const weight = Math.min(100, Math.max(1, Number(maxWeight) || 20));

    const results = await ExamResult.find({ quiz: quizId })
      .populate('student', 'grade batch')
      .sort({ percentage: -1, submittedAt: -1 })
      .lean();

    if (results.length === 0) {
      return res.status(400).json({ message: 'ለዚህ ፈተና እስካሁን የተመዘገበ የተማሪ ውጤት የለም' });
    }

    // Use each student's best attempt percentage
    const bestByStudent = new Map();
    for (const r of results) {
      if (!r.student?._id) continue;
      const sid = String(r.student._id);
      if (!bestByStudent.has(sid) || (r.percentage || 0) > (bestByStudent.get(sid).percentage || 0)) {
        bestByStudent.set(sid, r);
      }
    }

    let syncedCount = 0;
    for (const [sid, r] of bestByStudent.entries()) {
      const scaledScore = clampScore(((Number(r.percentage) || 0) / 100) * weight);
      const gradeLevel = normalizeGradeCanonical(r.student?.grade || r.student?.batch || '');

      let record = await GradeRecord.findOne({
        student: sid,
        course: courseId,
        academicYear,
        semester,
      });

      if (!record) {
        record = new GradeRecord({
          student: sid,
          course: courseId,
          teacher: req.user._id,
          academicYear,
          semester,
          source: 'online_exam',
        });
      } else if (record.source === 'manual' || record.source === 'excel_import') {
        record.source = 'hybrid';
      }

      record.gradeLevel = gradeLevel;
      record[field] = scaledScore;
      if (!record.teacher) record.teacher = req.user._id;
      await record.save();
      syncedCount += 1;
    }

    res.json({
      success: true,
      syncedCount,
      message: `✨ የ${syncedCount} ተማሪዎች ውጤት ከኦንላይን ፈተና ወደ ኮርስ ውጤት መመዝገቢያ ተገልብጧል!`,
    });
  } catch (err) {
    console.error('Sync online exams error:', err);
    res.status(500).json({ message: err.message });
  }
});

// =========================================================================
// 5. STAFF: FULL CLASS STANDINGS, AVERAGES & OVERALL RANKS ACROSS ALL COURSES
// =========================================================================
router.get('/class-standings', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const {
      grade = 'Grade 1',
      academicYear = '2017 ዓ.ም',
      semester = 'First',
    } = req.query;

    const canonicalGrade = normalizeGradeCanonical(grade);
    const students = await getStudentsForClassOrCourse({ grade: canonicalGrade });
    const studentIds = students.map((s) => s._id);

    const [courses, records] = await Promise.all([
      EducationCourse.find({
        $or: [{ grade: canonicalGrade }, { grades: canonicalGrade }],
        studentType: { $ne: 'distance' },
      })
        .select('name code grade grades')
        .sort({ order: 1, name: 1 })
        .lean(),
      GradeRecord.find({
        student: { $in: studentIds },
        academicYear,
        semester,
      })
        .populate('course', 'name code')
        .lean(),
    ]);

    // Also include any courses that have records for these students even if not tagged with the grade
    const courseMap = new Map(courses.map((c) => [String(c._id), c]));
    for (const r of records) {
      if (r.course?._id && !courseMap.has(String(r.course._id))) {
        courseMap.set(String(r.course._id), r.course);
      }
    }
    const allCourses = Array.from(courseMap.values());

    // Group records by student
    const byStudent = new Map();
    for (const r of records) {
      const sid = String(r.student);
      if (!byStudent.has(sid)) byStudent.set(sid, {});
      byStudent.get(sid)[String(r.course?._id || r.course)] = {
        totalScore: r.totalScore || 0,
        letterGrade: r.letterGrade || computeLetterGrade(r.totalScore || 0),
        passFail: r.passFail || ((r.totalScore || 0) >= 50 ? 'Pass' : 'Fail'),
      };
    }

    const rawStandings = students.map((s) => {
      const sid = String(s._id);
      const courseScores = byStudent.get(sid) || {};
      const scoresList = Object.values(courseScores).map((x) => Number(x.totalScore) || 0);
      const coursesTaken = scoresList.length;
      const totalSum = Number(scoresList.reduce((acc, v) => acc + v, 0).toFixed(2));
      const average = coursesTaken > 0 ? Number((totalSum / coursesTaken).toFixed(2)) : 0;
      const overallGrade = coursesTaken > 0 ? computeLetterGrade(average) : '—';
      const passedAll = coursesTaken > 0 && Object.values(courseScores).every((x) => x.passFail === 'Pass');
      const status = coursesTaken === 0 ? 'Pending' : average >= 50 ? 'Pass' : 'Fail';

      return {
        student: {
          _id: s._id,
          fullName: [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim() || 'ተማሪ',
          studentId: s.studentId || '',
          grade: s.grade || s.batch || canonicalGrade,
          shift: s.shift || '',
        },
        courseScores,
        coursesTaken,
        totalSum,
        average,
        overallGrade,
        passedAll,
        status,
      };
    });

    // Rank only students with at least 1 graded course
    const rankedCandidates = rawStandings.filter((s) => s.coursesTaken > 0);
    const rankMap = assignRanks(
      rankedCandidates.map((s) => ({ _id: String(s.student._id), avg: s.average })),
      (x) => x.avg
    );

    const standings = rawStandings
      .map((item) => ({
        ...item,
        rank: item.coursesTaken > 0 ? rankMap.get(String(item.student._id)) || null : null,
        outOf: rankedCandidates.length,
      }))
      .sort((a, b) => {
        if (a.rank && b.rank) return a.rank - b.rank;
        if (a.rank) return -1;
        if (b.rank) return 1;
        return a.student.fullName.localeCompare(b.student.fullName);
      });

    const classAverage =
      rankedCandidates.length > 0
        ? Number((rankedCandidates.reduce((s, r) => s + r.average, 0) / rankedCandidates.length).toFixed(1))
        : 0;
    const passedStudents = rankedCandidates.filter((s) => s.status === 'Pass').length;

    res.json({
      grade: canonicalGrade,
      academicYear,
      semester,
      courses: allCourses,
      summary: {
        totalStudents: students.length,
        gradedStudents: rankedCandidates.length,
        classAverage,
        passedStudents,
        passRate: rankedCandidates.length > 0 ? Math.round((passedStudents / rankedCandidates.length) * 100) : 0,
        highestAverage: rankedCandidates.length > 0 ? Math.max(...rankedCandidates.map((s) => s.average)) : 0,
      },
      standings,
    });
  } catch (err) {
    console.error('Class standings error:', err);
    res.status(500).json({ message: err.message });
  }
});

// =========================================================================
// 6. STUDENT: MY OFFICIAL REPORT CARD (COURSE GRADES + COURSE RANK + CLASS RANK)
// =========================================================================
router.get('/my-report-card', async (req, res) => {
  try {
    const student = await resolveStudentForUser(req.user);
    if (!student) {
      return res.json({
        student: null,
        terms: [],
        activeTerm: null,
        courses: [],
        summary: null,
      });
    }

    const allMyRecords = await GradeRecord.find({
      student: student._id,
      published: { $ne: false },
    })
      .populate('course', 'name code grade grades teacher')
      .sort({ academicYear: -1, semester: 1, updatedAt: -1 })
      .lean();

    // Discover available (academicYear, semester) pairs
    const termSet = new Map();
    for (const r of allMyRecords) {
      const yr = r.academicYear || '2017 ዓ.ም';
      const sem = r.semester || 'First';
      const key = `${yr}::${sem}`;
      if (!termSet.has(key)) termSet.set(key, { academicYear: yr, semester: sem });
    }
    const terms = Array.from(termSet.values());

    if (terms.length === 0) {
      return res.json({
        student: {
          _id: student._id,
          fullName: [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ').trim(),
          studentId: student.studentId || '',
          grade: student.grade || student.batch || '',
        },
        terms: [],
        activeTerm: null,
        courses: [],
        summary: null,
      });
    }

    const requestedYear = req.query.academicYear ? String(req.query.academicYear).trim() : terms[0].academicYear;
    const requestedSemester = req.query.semester ? String(req.query.semester).trim() : terms[0].semester;

    const termRecords = allMyRecords.filter(
      (r) => (r.academicYear || '2017 ዓ.ም') === requestedYear && (r.semester || 'First') === requestedSemester
    );

    // Compute per-course rank & overall class rank among classmates in the same grade
    const myGradeCanonical = normalizeGradeCanonical(student.grade || student.batch || '');
    const classmates = myGradeCanonical
      ? await getStudentsForClassOrCourse({ grade: myGradeCanonical })
      : [student];
    const classmateIds = classmates.map((c) => c._id);

    const classRecords = await GradeRecord.find({
      student: { $in: classmateIds },
      academicYear: requestedYear,
      semester: requestedSemester,
      published: { $ne: false },
    }).lean();

    // Per-course rank
    const byCourse = new Map();
    for (const r of classRecords) {
      const cid = String(r.course);
      if (!byCourse.has(cid)) byCourse.set(cid, []);
      byCourse.get(cid).push(r);
    }

    const courseRankLookup = new Map();
    for (const [cid, list] of byCourse.entries()) {
      const rMap = assignRanks(
        list.map((x) => ({ _id: String(x.student), score: x.totalScore || 0 })),
        (x) => x.score
      );
      courseRankLookup.set(cid, {
        rank: rMap.get(String(student._id)) || null,
        outOf: list.length,
      });
    }

    // Overall class rank by student average
    const avgByStudent = new Map();
    for (const r of classRecords) {
      const sid = String(r.student);
      if (!avgByStudent.has(sid)) avgByStudent.set(sid, { sum: 0, count: 0 });
      const entry = avgByStudent.get(sid);
      entry.sum += Number(r.totalScore) || 0;
      entry.count += 1;
    }

    const avgArray = Array.from(avgByStudent.entries()).map(([sid, v]) => ({
      _id: sid,
      avg: v.count > 0 ? Number((v.sum / v.count).toFixed(2)) : 0,
    }));
    const overallRankMap = assignRanks(avgArray, (x) => x.avg);

    const enrichedCourses = termRecords.map((r) => {
      const cid = String(r.course?._id || r.course);
      const rk = courseRankLookup.get(cid) || { rank: null, outOf: 0 };
      return {
        _id: r._id,
        course: r.course,
        assignmentScore: r.assignmentScore || 0,
        quizScore: r.quizScore || 0,
        midExamScore: r.midExamScore || 0,
        finalExamScore: r.finalExamScore || 0,
        participationScore: r.participationScore || 0,
        attendanceScore: r.attendanceScore || 0,
        totalScore: r.totalScore || 0,
        letterGrade: r.letterGrade || computeLetterGrade(r.totalScore || 0),
        passFail: r.passFail || ((r.totalScore || 0) >= 50 ? 'Pass' : 'Fail'),
        remarks: r.remarks || '',
        source: r.source || 'manual',
        courseRank: rk.rank,
        courseOutOf: rk.outOf,
        updatedAt: r.updatedAt,
      };
    });

    const totalSum = Number(enrichedCourses.reduce((s, c) => s + (Number(c.totalScore) || 0), 0).toFixed(2));
    const average = enrichedCourses.length > 0 ? Number((totalSum / enrichedCourses.length).toFixed(2)) : 0;
    const passedCount = enrichedCourses.filter((c) => c.passFail === 'Pass').length;

    res.json({
      student: {
        _id: student._id,
        fullName: [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ').trim(),
        studentId: student.studentId || '',
        grade: student.grade || student.batch || '',
      },
      terms,
      activeTerm: { academicYear: requestedYear, semester: requestedSemester },
      courses: enrichedCourses,
      summary: {
        coursesCount: enrichedCourses.length,
        passedCount,
        totalSum,
        average,
        letterGrade: enrichedCourses.length > 0 ? computeLetterGrade(average) : '—',
        status: average >= 50 ? 'Pass' : 'Fail',
        classRank: overallRankMap.get(String(student._id)) || null,
        classOutOf: avgArray.length,
      },
    });
  } catch (err) {
    console.error('Student report card error:', err);
    res.status(500).json({ message: err.message });
  }
});

// =========================================================================
// 7. STAFF: DELETE A GRADE RECORD
// =========================================================================
router.delete('/:recordId', authorize(...STAFF_ROLES), async (req, res) => {
  try {
    const deleted = await GradeRecord.findByIdAndDelete(req.params.recordId);
    if (!deleted) return res.status(404).json({ message: 'Record not found' });
    res.json({ success: true, message: 'ውጤቱ ተሰርዟል' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
