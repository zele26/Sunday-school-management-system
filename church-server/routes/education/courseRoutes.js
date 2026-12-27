// church-server/routes/education/courseRoutes.js
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const EducationCourse = require('../../models/education/Course');
const Teacher = require('../../models/Teacher');
const { checkTeacherScheduleConflict } = require('../../utils/scheduleConflictHelper');
const { protect, authorize } = require('../../middleware/auth');

router.use(protect);

// GET /api/education/courses – list courses with filters
router.get('/', async (req, res) => {
  try {
    const { status, ageGroup, search, studentType, grade, programId } = req.query;
    const query = {};

    if (status) query.status = { $regex: new RegExp(`^${status}$`, 'i') };
    if (ageGroup) query.ageGroup = ageGroup;
    if (studentType) query.studentType = studentType;
    if (grade) query.grade = grade;
    if (programId) query.programId = programId;
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: 'i' } },
        { code: { $regex: search, $options: 'i' } },
        { department: { $regex: search, $options: 'i' } },
        { bibleTheme: { $regex: search, $options: 'i' } },
      ];
    }

    const courses = await EducationCourse.find(query)
      .populate('teacher', 'fullName email')
      .populate('teacherProfileId', 'teacherNumber subject')
      .populate('prerequisiteCourse', 'name code')
      .populate('programId', 'name code')
      .sort({ createdAt: -1 });

    // Return both direct array and wrapped format depending on caller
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

// POST /api/education/courses – create course (admin / superadmin / department_admin)
router.post('/', authorize(...COURSE_ADMIN_ROLES), async (req, res) => {
  try {
    const courseData = { ...req.body };

    if (!courseData.name || !String(courseData.name).trim()) {
      return res.status(400).json({ success: false, message: 'Course name is required' });
    }
    courseData.name = String(courseData.name).trim();
    if (courseData.grade) {
      courseData.grade = normalizeCourseGrade(courseData.grade);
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
    if (updates.grade) {
      updates.grade = normalizeCourseGrade(updates.grade);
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