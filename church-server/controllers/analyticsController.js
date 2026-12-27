const mongoose = require('mongoose');
const Attendance = require('../models/education/Attendance');
const AttendanceSession = require('../models/education/AttendanceSession');
const GradeRecord = require('../models/education/GradeRecord');
const Student = require('../models/Student');
const Course = require('../models/education/Course');

const getStudentFullName = (s) => {
  if (!s) return 'ተማሪ';
  return [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ').trim() || 'ተማሪ';
};

/**
 * 🎓 GET /api/analytics/student/me
 * Student Analytics - Self-service attendance & performance tracking
 */
exports.getStudentAnalytics = async (req, res) => {
  try {
    let student = await Student.findOne({ userId: req.user._id }).lean();
    if (!student && req.query.studentId && ['admin', 'superadmin', 'teacher'].includes(req.user.role)) {
      student = await Student.findById(req.query.studentId).lean();
    }
    if (!student) {
      return res.status(404).json({ success: false, message: 'ተማሪው አልተገኘም' });
    }

    // Parallel fetch: attendance records & grade records (both lean)
    const [rawAttendances, gradeRecords] = await Promise.all([
      Attendance.find({ student: student._id })
        .populate('course', 'name code')
        .populate('sessionId', 'title grade sessionDate status')
        .sort({ date: -1, updatedAt: -1 })
        .lean(),
      GradeRecord.find({ student: student._id })
        .populate('course', 'name code')
        .sort({ createdAt: -1 })
        .lean()
    ]);

    // Filter out cancelled sessions & deduplicate per session/date (Present/Late/Excused overrides Absent)
    const dedupeMap = new Map();
    for (const a of rawAttendances) {
      if (a.sessionId && a.sessionId.status === 'cancelled') continue;
      const sessKey = a.sessionId?._id
        ? a.sessionId._id.toString()
        : (a.session || a.course?._id?.toString() || (a.date ? new Date(a.date).toISOString().slice(0, 10) : a._id.toString()));
      const dateKey = a.sessionId?.sessionDate || (a.date ? new Date(a.date).toISOString().slice(0, 10) : '');
      const key = `${sessKey}__${dateKey}`;
      if (!dedupeMap.has(key)) {
        dedupeMap.set(key, a);
      } else if (dedupeMap.get(key).status === 'Absent' && a.status !== 'Absent') {
        dedupeMap.set(key, a);
      }
    }
    const attendances = Array.from(dedupeMap.values());

    const totalAttendanceCount = attendances.length;
    let presentCount = 0;
    let lateCount = 0;
    let absentCount = 0;
    let excusedCount = 0;

    // Course-wise attendance breakdown
    const courseMap = {};
    attendances.forEach(a => {
      const cId = a.course?._id?.toString() || 'other';
      const cName = a.courseName || a.course?.name || 'መደበኛ ሰንበት ትምህርት';
      if (!courseMap[cId]) {
        courseMap[cId] = {
          courseId: cId,
          courseName: cName,
          total: 0,
          present: 0,
          late: 0,
          absent: 0,
          excused: 0,
        };
      }
      courseMap[cId].total += 1;
      if (a.status === 'Present') {
        presentCount += 1;
        courseMap[cId].present += 1;
      } else if (a.status === 'Late') {
        lateCount += 1;
        courseMap[cId].late += 1;
      } else if (a.status === 'Absent') {
        absentCount += 1;
        courseMap[cId].absent += 1;
      } else if (a.status === 'Excused') {
        excusedCount += 1;
        courseMap[cId].excused += 1;
      }
    });

    // Approved Excused leave does not penalize attendance rate
    const countableTotal = presentCount + lateCount + absentCount;
    const overallAttendanceRate = countableTotal > 0
      ? Number((((presentCount + lateCount) / countableTotal) * 100).toFixed(1))
      : 100;

    const courseBreakdown = Object.values(courseMap).map(c => {
      const cCountable = c.present + c.late + c.absent;
      const rate = cCountable > 0 ? Number((((c.present + c.late) / cCountable) * 100).toFixed(1)) : 100;
      return { ...c, rate, isAtRisk: cCountable > 0 && rate < 75 };
    });

    const totalScoreSum = gradeRecords.reduce((acc, g) => acc + (g.totalScore || 0), 0);
    const averageScore = gradeRecords.length > 0 ? Number((totalScoreSum / gradeRecords.length).toFixed(1)) : 0;

    // At-risk warnings
    const atRiskAlerts = courseBreakdown.filter(c => c.isAtRisk).map(c => ({
      courseName: c.courseName,
      rate: c.rate,
      message: `በ${c.courseName} የነበረዎት መገኘት ${c.rate}% ነው። ከ 75% በታች በመሆኑ እባክዎ በትምህርቱ በአካል ይገኙ!`,
    }));

    res.json({
      success: true,
      student: {
        id: student._id,
        studentId: student.studentId,
        fullName: getStudentFullName(student),
        grade: student.grade || student.batch,
        shift: student.shift,
      },
      summary: {
        totalAttendanceCount,
        presentCount,
        lateCount,
        absentCount,
        excusedCount,
        overallAttendanceRate,
        averageScore,
        totalCoursesCount: courseBreakdown.length,
      },
      courseBreakdown,
      gradeRecords: gradeRecords.map(g => ({
        courseName: g.course?.name || 'ትምህርት',
        assignmentScore: g.assignmentScore,
        quizScore: g.quizScore,
        midExamScore: g.midExamScore,
        finalExamScore: g.finalExamScore,
        attendanceScore: g.attendanceScore,
        totalScore: g.totalScore,
        passFail: g.passFail,
        letterGrade: g.letterGrade,
      })),
      atRiskAlerts,
      recentAttendanceLog: attendances.slice(0, 10).map(a => ({
        date: a.date,
        courseName: a.courseName || a.course?.name || 'ትምህርት',
        status: a.status,
        checkInTime: a.checkInTime,
      })),
    });
  } catch (err) {
    console.error('Student analytics error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * 👨‍🏫 GET /api/analytics/teacher/courses
 * Teacher Analytics - Course attendance, class performance & at-risk student tracking
 */
exports.getTeacherAnalytics = async (req, res) => {
  try {
    const isTeacher = req.user.role === 'teacher';
    const courseQuery = isTeacher ? { teacher: req.user._id } : {};

    const teacherCourses = await Course.find(courseQuery).select('_id name code grade shift').lean();
    const courseIds = teacherCourses.map(c => c._id);

    const attendanceQuery = isTeacher ? { course: { $in: courseIds } } : {};
    const gradeRecordQuery = isTeacher ? { course: { $in: courseIds } } : {};

    const [rawAttendances, gradeRecords] = await Promise.all([
      Attendance.find(attendanceQuery)
        .populate('student', 'firstName middleName lastName studentId grade shift studentPhone')
        .populate('course', 'name grade shift')
        .populate('sessionId', 'sessionDate status')
        .sort({ date: -1, updatedAt: -1 })
        .lean(),
      GradeRecord.find(gradeRecordQuery)
        .populate('student', 'firstName middleName lastName studentId grade shift studentPhone')
        .populate('course', 'name')
        .lean()
    ]);

    // Filter out cancelled sessions & deduplicate per (student, session/date)
    const dedupeMap = new Map();
    for (const a of rawAttendances) {
      if (a.sessionId && a.sessionId.status === 'cancelled') continue;
      if (!a.student) continue;
      const sId = a.student._id.toString();
      const sessKey = a.sessionId?._id
        ? a.sessionId._id.toString()
        : (a.session || a.course?._id?.toString() || 'general');
      const dateKey = a.sessionId?.sessionDate || (a.date ? new Date(a.date).toISOString().slice(0, 10) : '');
      const key = a.sessionId?._id ? `${sId}__${sessKey}` : `${sId}__${sessKey}__${dateKey}`;
      if (!dedupeMap.has(key)) {
        dedupeMap.set(key, a);
      } else if (dedupeMap.get(key).status === 'Absent' && a.status !== 'Absent') {
        dedupeMap.set(key, a);
      }
    }
    const attendances = Array.from(dedupeMap.values());

    // Aggregate by student
    const studentStatsMap = {};

    attendances.forEach(a => {
      if (!a.student) return;
      const sId = a.student._id.toString();
      if (!studentStatsMap[sId]) {
        studentStatsMap[sId] = {
          studentId: sId,
          customStudentId: a.student.studentId || '',
          fullName: getStudentFullName(a.student),
          grade: a.student.grade || a.grade || '',
          shift: a.student.shift || a.shift || '',
          phone: a.student.studentPhone || '',
          total: 0,
          present: 0,
          late: 0,
          excused: 0,
          absent: 0,
          scores: [],
        };
      }
      studentStatsMap[sId].total += 1;
      if (a.status === 'Present') studentStatsMap[sId].present += 1;
      if (a.status === 'Late') studentStatsMap[sId].late += 1;
      if (a.status === 'Excused') studentStatsMap[sId].excused += 1;
      if (a.status === 'Absent') studentStatsMap[sId].absent += 1;
    });

    gradeRecords.forEach(g => {
      if (!g.student) return;
      const sId = g.student._id.toString();
      if (studentStatsMap[sId]) {
        studentStatsMap[sId].scores.push(g.totalScore || 0);
      }
    });

    const allStudentsList = Object.values(studentStatsMap).map(s => {
      const countable = s.present + s.late + s.absent;
      const attendanceRate = countable > 0 ? Number((((s.present + s.late) / countable) * 100).toFixed(1)) : 100;
      const avgScore = s.scores.length > 0
        ? Number((s.scores.reduce((a, b) => a + b, 0) / s.scores.length).toFixed(1))
        : 0;

      const isAtRisk = (countable > 0 && attendanceRate < 75) || (s.scores.length > 0 && avgScore < 50);
      return {
        ...s,
        attendanceRate,
        avgScore,
        isAtRisk,
      };
    });

    const atRiskStudents = allStudentsList.filter(s => s.isAtRisk);

    // Course summary breakdown
    const courseStats = teacherCourses.map(c => {
      const courseAtt = attendances.filter(a => a.course?._id?.toString() === c._id.toString());
      const totalAtt = courseAtt.length;
      const presentCount = courseAtt.filter(a => a.status === 'Present' || a.status === 'Late').length;
      const absentCount = courseAtt.filter(a => a.status === 'Absent').length;
      const countable = presentCount + absentCount;
      const rate = countable > 0 ? Number(((presentCount / countable) * 100).toFixed(1)) : (totalAtt > 0 ? 100 : 0);

      return {
        courseId: c._id,
        courseName: c.name,
        grade: c.grade,
        shift: c.shift,
        totalRecordings: totalAtt,
        attendanceRate: rate,
      };
    });

    res.json({
      success: true,
      summary: {
        totalCourses: teacherCourses.length,
        totalActiveStudents: allStudentsList.length,
        atRiskCount: atRiskStudents.length,
        overallClassAttendanceRate: allStudentsList.length > 0
          ? Number((allStudentsList.reduce((acc, s) => acc + s.attendanceRate, 0) / allStudentsList.length).toFixed(1))
          : 0,
      },
      courseStats,
      atRiskStudents,
      correlationData: allStudentsList.map(s => ({
        studentName: s.fullName,
        grade: s.grade,
        shift: s.shift,
        attendanceRate: s.attendanceRate,
        avgScore: s.avgScore,
      })),
    });
  } catch (err) {
    console.error('Teacher analytics error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

/**
 * 🛡️ GET /api/analytics/admin/overview
 * Admin Analytics - School-wide attendance, shift breakdown (Weekend vs Night), grade rankings
 */
exports.getAdminAnalytics = async (req, res) => {
  try {
    // Exclude any records linked to cancelled sessions
    const cancelledSessions = await AttendanceSession.find({ status: 'cancelled' }).select('_id').lean();
    const cancelledSessionIds = cancelledSessions.map((s) => s._id);
    const activeMatch = cancelledSessionIds.length > 0
      ? { sessionId: { $nin: cancelledSessionIds } }
      : {};

    // Parallel execute all analytics count and aggregation pipelines
    const [totalStudentsCount, totalAttendancesCount, shiftAggregation, gradeAggregation, lowAttendanceAgg] = await Promise.all([
      Student.countDocuments({}),
      Attendance.countDocuments(activeMatch),
      Attendance.aggregate([
        { $match: activeMatch },
        {
          $group: {
            _id: { $toLower: { $ifNull: ['$shift', 'weekend'] } },
            total: { $sum: 1 },
            present: {
              $sum: {
                $cond: [{ $in: ['$status', ['Present', 'Late']] }, 1, 0]
              }
            },
            absent: {
              $sum: {
                $cond: [{ $eq: ['$status', 'Absent'] }, 1, 0]
              }
            }
          }
        }
      ]),
      Attendance.aggregate([
        { $match: activeMatch },
        {
          $group: {
            _id: '$grade',
            total: { $sum: 1 },
            present: {
              $sum: {
                $cond: [{ $in: ['$status', ['Present', 'Late']] }, 1, 0]
              }
            },
            absent: {
              $sum: {
                $cond: [{ $eq: ['$status', 'Absent'] }, 1, 0]
              }
            }
          }
        },
        { $sort: { _id: 1 } }
      ]),
      Attendance.aggregate([
        { $match: activeMatch },
        {
          $group: {
            _id: '$student',
            present: {
              $sum: {
                $cond: [{ $in: ['$status', ['Present', 'Late']] }, 1, 0]
              }
            },
            absent: {
              $sum: {
                $cond: [{ $eq: ['$status', 'Absent'] }, 1, 0]
              }
            }
          }
        },
        {
          $addFields: {
            countable: { $add: ['$present', '$absent'] }
          }
        },
        { $match: { countable: { $gt: 0 } } },
        {
          $project: {
            rate: { $multiply: [{ $divide: ['$present', '$countable'] }, 100] }
          }
        },
        { $match: { rate: { $lt: 75 } } }
      ])
    ]);

    const shiftBreakdown = {
      weekend: { total: 0, present: 0, absent: 0, rate: 0 },
      night: { total: 0, present: 0, absent: 0, rate: 0 },
    };

    shiftAggregation.forEach(s => {
      const key = /night|ማታ/i.test(String(s._id || '')) ? 'night' : 'weekend';
      shiftBreakdown[key].total += s.total;
      shiftBreakdown[key].present += s.present;
      shiftBreakdown[key].absent += s.absent;
    });

    const weekendCountable = shiftBreakdown.weekend.present + shiftBreakdown.weekend.absent;
    if (weekendCountable > 0) {
      shiftBreakdown.weekend.rate = Number(((shiftBreakdown.weekend.present / weekendCountable) * 100).toFixed(1));
    } else if (shiftBreakdown.weekend.total > 0) {
      shiftBreakdown.weekend.rate = 100;
    }

    const nightCountable = shiftBreakdown.night.present + shiftBreakdown.night.absent;
    if (nightCountable > 0) {
      shiftBreakdown.night.rate = Number(((shiftBreakdown.night.present / nightCountable) * 100).toFixed(1));
    } else if (shiftBreakdown.night.total > 0) {
      shiftBreakdown.night.rate = 100;
    }

    const gradeBreakdown = gradeAggregation.map(g => {
      const gCountable = g.present + g.absent;
      return {
        grade: g._id || 'ያልተገለጸ',
        totalLogs: g.total,
        presentLogs: g.present,
        rate: gCountable > 0 ? Number(((g.present / gCountable) * 100).toFixed(1)) : (g.total > 0 ? 100 : 0),
      };
    });

    const totalPresentLogs = (shiftBreakdown.weekend.present + shiftBreakdown.night.present);
    const totalCountableLogs = weekendCountable + nightCountable;
    const overallSchoolRate = totalCountableLogs > 0
      ? Number(((totalPresentLogs / totalCountableLogs) * 100).toFixed(1))
      : 100;

    const atRiskCount = lowAttendanceAgg.length;

    res.json({
      success: true,
      summary: {
        totalStudentsCount,
        totalAttendancesCount,
        overallSchoolRate,
        atRiskCount,
      },
      shiftBreakdown,
      gradeBreakdown,
    });
  } catch (err) {
    console.error('Admin analytics error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};
