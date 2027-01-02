// church-server/routes/education/courseRoutes.js
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const EducationCourse = require('../../models/education/Course');
const Teacher = require('../../models/Teacher');
const Resource = require('../../models/education/Resource');
const Quiz = require('../../models/education/Quiz');
const GradeRecord = require('../../models/education/GradeRecord');
const { checkTeacherScheduleConflict } = require('../../utils/scheduleConflictHelper');
const { protect, authorize } = require('../../middleware/auth');

router.use(protect);

const COURSE_ADMIN_ROLES = ['admin', 'superadmin', 'department_admin'];

const normalizeCourseGrade = (val) => {
  if (!val) return undefined;
  const s = String(val).trim();
  if (!s) return undefined;
  if (/^batch\s*\d+/i.test(s)) return s;
  const m = s.match(/\d+/);
  if (m) {
    const n = parseInt(m[0], 10);
    if (n >= 1 && n <= 12) return `Grade ${n}`;
  }
  return s;
};

const normalizeCourseGradesList = (gradesInput, fallbackGrade) => {
  const raw = Array.isArray(gradesInput) && gradesInput.length > 0
    ? gradesInput
    : fallbackGrade
    ? [fallbackGrade]
    : [];
  const unique = Array.from(new Set(raw.map(normalizeCourseGrade).filter(Boolean)));
  return unique.sort((a, b) => {
    const na = parseInt(String(a).match(/\d+/)?.[0] || '999', 10);
    const nb = parseInt(String(b).match(/\d+/)?.[0] || '999', 10);
    return na - nb;
  });
};

// GET /api/education/courses – list courses with filters
router.get('/', async (req, res) => {
  try {
    const { status, ageGroup, search, studentType, grade, programId } = req.query;
    const andConditions = [];

    if (status) andConditions.push({ status: { $regex: new RegExp(`^${status}$`, 'i') } });
    if (ageGroup) andConditions.push({ ageGroup });
    if (studentType) andConditions.push({ studentType });
    if (grade) {
      const normalized = normalizeCourseGrade(grade);
      andConditions.push({ $or: [{ grade: normalized }, { grades: normalized }] });
    }
    if (programId) andConditions.push({ programId });
    if (search) {
      andConditions.push({
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { code: { $regex: search, $options: 'i' } },
          { department: { $regex: search, $options: 'i' } },
          { bibleTheme: { $regex: search, $options: 'i' } },
        ],
      });
    }

    const query = andConditions.length > 0 ? { $and: andConditions } : {};

    const courses = await EducationCourse.find(query)
      .populate('teacher', 'fullName email')
      .populate('teacherProfileId', 'teacherNumber subject')
      .populate('prerequisiteCourse', 'name code')
      .populate('programId', 'name code')
      .sort({ createdAt: -1 })
      .lean();

    const courseIds = courses.map((c) => c._id);
    if (courseIds.length > 0) {
      const [resStats, quizStats, gradeStats] = await Promise.all([
        Resource.aggregate([
          { $match: { course: { $in: courseIds } } },
          { $group: { _id: '$course', count: { $sum: 1 } } },
        ]).catch(() => []),
        Quiz.aggregate([
          { $match: { course: { $in: courseIds } } },
          { $group: { _id: '$course', count: { $sum: 1 } } },
        ]).catch(() => []),
        GradeRecord.aggregate([
          { $match: { course: { $in: courseIds } } },
          { $group: { _id: '$course', count: { $sum: 1 }, avgScore: { $avg: '$totalScore' } } },
        ]).catch(() => []),
      ]);

      const resMap = new Map(resStats.map((s) => [String(s._id), s.count]));
      const quizMap = new Map(quizStats.map((s) => [String(s._id), s.count]));
      const gradeMap = new Map(gradeStats.map((s) => [String(s._id), s]));

      const enriched = courses.map((c) => {
        const gs = gradeMap.get(String(c._id));
        return {
          ...c,
          resourceCount: resMap.get(String(c._id)) || 0,
          examCount: quizMap.get(String(c._id)) || 0,
          gradedCount: gs?.count || 0,
          avgCourseScore: gs?.count ? Math.round(gs.avgScore || 0) : null,
        };
      });
      return res.json(enriched);
    }

    res.json(courses);
  } catch (err) {
    console.error('List education courses error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET /api/education/courses/:id – get course details
router.get('/:id', async (req, res) => {
  try {
    const course = await EducationCourse.findById(req.params.id)
      .populate('teacher', 'fullName email')
      .populate('teacherProfileId', 'teacherNumber subject')
      .populate('prerequisiteCourse', 'name code')
      .populate('programId', 'name code');

    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });
    res.json(course);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/education/courses/bulk – assign 1 or more courses across multiple grades in one click
router.post('/bulk', authorize(...COURSE_ADMIN_ROLES), async (req, res) => {
  try {
    const {
      names = [],
      grades = [],
      studentType = 'regular',
      teacher = '',
      description = '',
      appendGradeToName = false,
      sharedAcrossGrades = false,
    } = req.body;

    const cleanNames = Array.isArray(names)
      ? Array.from(new Set(names.map((n) => String(n || '').trim()).filter(Boolean)))
      : [];
    const cleanGrades = normalizeCourseGradesList(grades);

    if (cleanNames.length === 0) {
      return res.status(400).json({ success: false, message: 'እባክዎ ቢያንስ አንድ የኮርስ ስም ያስገቡ (At least one course name is required)' });
    }
    if (cleanGrades.length === 0) {
      return res.status(400).json({ success: false, message: 'እባክዎ ቢያንስ አንድ ክፍል ይምረጡ (At least one grade is required)' });
    }
    const plannedCount = sharedAcrossGrades ? cleanNames.length : cleanNames.length * cleanGrades.length;
    if (plannedCount > 120) {
      return res.status(400).json({ success: false, message: 'በአንድ ጊዜ እስከ 120 ኮርሶች ብቻ መፍጠር ይቻላል።' });
    }

    // Resolve teacher User ID if provided
    let resolvedTeacher = undefined;
    if (teacher && mongoose.Types.ObjectId.isValid(teacher)) {
      const teacherDoc = await Teacher.findById(teacher);
      resolvedTeacher = teacherDoc?.userId || teacher;
    }

    const created = [];
    let skippedCount = 0;

    if (sharedAcrossGrades) {
      // Create ONE shared course per subject name assigned to ALL selected grades (so resources/exams are shared)
      const existing = await EducationCourse.find({ studentType }).select('name grade grades').lean();
      const targetSig = cleanGrades.join(',');
      const existingSigs = new Set(
        existing.map((c) => {
          const list = normalizeCourseGradesList(c.grades, c.grade);
          return `${String(c.name || '').trim().toLowerCase()}::${list.join(',')}`;
        })
      );

      for (const baseName of cleanNames) {
        const key = `${baseName.toLowerCase()}::${targetSig}`;
        if (existingSigs.has(key)) {
          skippedCount++;
          continue;
        }
        existingSigs.add(key);

        const doc = await EducationCourse.create({
          name: baseName,
          description: String(description || '').trim(),
          studentType,
          grade: cleanGrades[0],
          grades: cleanGrades,
          status: 'active',
          ...(resolvedTeacher ? { teacher: resolvedTeacher } : {}),
        });
        created.push(doc);

        if (resolvedTeacher) {
          await Teacher.updateOne(
            { userId: resolvedTeacher },
            { $addToSet: { coursesTaught: baseName } }
          ).catch(() => {});
        }
      }
    } else {
      // Check existing courses in the selected grades to avoid accidental duplicates
      const existing = await EducationCourse.find({
        $or: [{ grade: { $in: cleanGrades } }, { grades: { $in: cleanGrades } }],
        studentType,
      })
        .select('name grade grades')
        .lean();

      const existingKeys = new Set();
      for (const c of existing) {
        const list = normalizeCourseGradesList(c.grades, c.grade);
        for (const g of list) {
          existingKeys.add(`${String(c.name || '').trim().toLowerCase()}::${g}`);
        }
      }

      for (const grade of cleanGrades) {
        const gradeNum = String(grade).match(/\d+/)?.[0];
        const gradeAm = gradeNum ? `${gradeNum}ኛ ክፍል` : grade;

        for (const baseName of cleanNames) {
          const finalName = appendGradeToName ? `${baseName} (${gradeAm})` : baseName;
          const key = `${finalName.toLowerCase()}::${grade}`;
          if (existingKeys.has(key)) {
            skippedCount++;
            continue;
          }
          existingKeys.add(key);

          const doc = await EducationCourse.create({
            name: finalName,
            description: String(description || '').trim(),
            studentType,
            grade,
            grades: [grade],
            status: 'active',
            ...(resolvedTeacher ? { teacher: resolvedTeacher } : {}),
          });
          created.push(doc);

          if (resolvedTeacher) {
            await Teacher.updateOne(
              { userId: resolvedTeacher },
              { $addToSet: { coursesTaught: finalName } }
            ).catch(() => {});
          }
        }
      }
    }

    res.status(201).json({
      success: true,
      createdCount: created.length,
      skippedCount,
      courses: created,
      message:
        created.length > 0
          ? `${created.length} ኮርስ(ሶች) በተሳካ ሁኔታ ተመድበዋል!${skippedCount > 0 ? ` (${skippedCount} ቀድመው የነበሩ ተዘለዋል)` : ''}`
          : 'ሁሉም የተመረጡት ኮርሶች ቀድመው ተመድበዋል።',
    });
  } catch (err) {
    console.error('Bulk create courses error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// POST /api/education/courses – create course (admin / superadmin / department_admin)
router.post('/', authorize(...COURSE_ADMIN_ROLES), async (req, res) => {
  try {
    const courseData = { ...req.body };

    if (!courseData.name || !String(courseData.name).trim()) {
      return res.status(400).json({ success: false, message: 'Course name is required' });
    }
    courseData.name = String(courseData.name).trim();
    const normalizedGrades = normalizeCourseGradesList(courseData.grades, courseData.grade);
    if (normalizedGrades.length > 0) {
      courseData.grades = normalizedGrades;
      courseData.grade = normalizedGrades[0];
    }
    if (!courseData.status) {
      courseData.status = 'active';
    }

    // Clean and normalize teacher ID
    if (!courseData.teacher || courseData.teacher === '') {
      delete courseData.teacher;
    } else if (mongoose.Types.ObjectId.isValid(courseData.teacher)) {
      // If a Teacher document ID was supplied, resolve to corresponding User ID
      const teacherDoc = await Teacher.findById(courseData.teacher);
      if (teacherDoc && teacherDoc.userId) {
        courseData.teacher = teacherDoc.userId;
      }
    }

    // Validate schedule collision for assigned teacher
    if (courseData.teacher) {
      const conflict = await checkTeacherScheduleConflict(courseData.teacher, courseData);
      if (conflict.hasConflict) {
        return res.status(400).json({
          success: false,
          conflict: true,
          message: conflict.message,
          conflictingCourse: conflict.conflictingCourse,
        });
      }
    }

    if (!courseData.prerequisiteCourse || courseData.prerequisiteCourse === '' || !mongoose.Types.ObjectId.isValid(courseData.prerequisiteCourse)) {
      courseData.prerequisiteCourse = null;
    }

    // Convert comma-separated strings to arrays
    if (typeof courseData.bibleBooks === 'string') {
      courseData.bibleBooks = courseData.bibleBooks.split(',').map(s => s.trim()).filter(Boolean);
    }
    if (typeof courseData.requiredMaterials === 'string') {
      courseData.requiredMaterials = courseData.requiredMaterials.split(',').map(s => s.trim()).filter(Boolean);
    }

    if (courseData.studentType === 'distance') {
      delete courseData.grade;
      courseData.grades = [];
    }

    // Auto-generate human-readable schedule string if not manually provided
    if (!courseData.schedule && courseData.dayOfWeek && courseData.startTime && courseData.endTime) {
      courseData.schedule = `${courseData.dayOfWeek} ${courseData.startTime} - ${courseData.endTime}`;
    }

    const course = await EducationCourse.create(courseData);

    // Sync course name into Teacher's coursesTaught list
    if (course.teacher && course.name) {
      await Teacher.updateOne(
        { userId: course.teacher },
        { $addToSet: { coursesTaught: course.name } }
      );
    }

    const populatedCourse = await EducationCourse.findById(course._id)
      .populate('teacher', 'fullName email')
      .populate('prerequisiteCourse', 'name code')
      .populate('programId', 'name code');

    res.status(201).json(populatedCourse || course);
  } catch (err) {
    console.error('Create education course error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// PUT /api/education/courses/:id – update course (admin / superadmin / department_admin)
router.put('/:id', authorize(...COURSE_ADMIN_ROLES), async (req, res) => {
  try {
    const updates = { ...req.body };
    if (updates.grades !== undefined || updates.grade !== undefined) {
      const normalizedGrades = normalizeCourseGradesList(updates.grades, updates.grade);
      updates.grades = normalizedGrades;
      updates.grade = normalizedGrades[0] || undefined;
    }
    const oldCourse = await EducationCourse.findById(req.params.id);
    if (!oldCourse) return res.status(404).json({ success: false, message: 'Course not found' });

    if (updates.teacher === '') {
      updates.teacher = null;
    } else if (updates.teacher && mongoose.Types.ObjectId.isValid(updates.teacher)) {
      // If a Teacher document ID was supplied, resolve to corresponding User ID
      const teacherDoc = await Teacher.findById(updates.teacher);
      if (teacherDoc && teacherDoc.userId) {
        updates.teacher = teacherDoc.userId;
      }
    }

    const effectiveTeacher = updates.teacher !== undefined ? updates.teacher : oldCourse.teacher;
    const effectiveSchedule = {
      dayOfWeek: updates.dayOfWeek || oldCourse.dayOfWeek,
      startTime: updates.startTime || oldCourse.startTime,
      endTime: updates.endTime || oldCourse.endTime,
      name: updates.name || oldCourse.name,
    };

    // Validate schedule collision for assigned teacher
    if (effectiveTeacher) {
      const conflict = await checkTeacherScheduleConflict(effectiveTeacher, effectiveSchedule, req.params.id);
      if (conflict.hasConflict) {
        return res.status(400).json({
          success: false,
          conflict: true,
          message: conflict.message,
          conflictingCourse: conflict.conflictingCourse,
        });
      }
    }

    if (updates.prerequisiteCourse === '' || !mongoose.Types.ObjectId.isValid(updates.prerequisiteCourse || '')) {
      updates.prerequisiteCourse = null;
    }

    if (typeof updates.bibleBooks === 'string') {
      updates.bibleBooks = updates.bibleBooks.split(',').map(s => s.trim()).filter(Boolean);
    }
    if (typeof updates.requiredMaterials === 'string') {
      updates.requiredMaterials = updates.requiredMaterials.split(',').map(s => s.trim()).filter(Boolean);
    }

    if (updates.studentType === 'distance') {
      updates.grade = undefined;
      updates.grades = [];
    }

    // Auto-update schedule string if day/time updated
    if (updates.dayOfWeek || updates.startTime || updates.endTime) {
      const day = updates.dayOfWeek || oldCourse.dayOfWeek || '';
      const start = updates.startTime || oldCourse.startTime || '';
      const end = updates.endTime || oldCourse.endTime || '';
      if (day && start && end) {
        updates.schedule = `${day} ${start} - ${end}`;
      }
    }

    const course = await EducationCourse.findByIdAndUpdate(req.params.id, updates, { new: true })
      .populate('teacher', 'fullName email')
      .populate('prerequisiteCourse', 'name code')
      .populate('programId', 'name code');

    // Sync Teacher.coursesTaught
    if (course.teacher && course.name) {
      await Teacher.updateOne(
        { userId: course.teacher },
        { $addToSet: { coursesTaught: course.name } }
      );
    }
    // If teacher was unassigned or changed, clean old teacher's coursesTaught
    if (oldCourse?.teacher && String(oldCourse.teacher) !== String(course.teacher)) {
      await Teacher.updateOne(
        { userId: oldCourse.teacher },
        { $pull: { coursesTaught: oldCourse.name } }
      );
    }

    res.json(course);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE /api/education/courses/:id – delete course (admin / superadmin / department_admin)
router.delete('/:id', authorize(...COURSE_ADMIN_ROLES), async (req, res) => {
  try {
    const course = await EducationCourse.findByIdAndDelete(req.params.id);
    if (!course) return res.status(404).json({ success: false, message: 'Course not found' });

    // Remove from teacher's coursesTaught
    if (course.teacher && course.name) {
      await Teacher.updateOne(
        { userId: course.teacher },
        { $pull: { coursesTaught: course.name } }
      );
    }

    res.json({ success: true, message: 'Course deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;