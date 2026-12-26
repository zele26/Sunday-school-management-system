const mongoose = require('mongoose');
const ClassSchedule = require('../../models/education/ClassSchedule');
const ClassSession = require('../../models/education/ClassSession');
const Attendance = require('../../models/education/Attendance');
const Student = require('../../models/Student');
const User = require('../../models/User');
const Certificate = require('../../models/education/Certificate');
const AcademicEnrollment = require('../../models/education/AcademicEnrollment');
const {
  getEthiopianTimeInfo,
  getUtcDayRange,
  parseTimeToMinutes,
  formatMinutesToHHMM,
  getSessionTimeWindowStatus,
  normalizeShift,
  formatShiftLabel,
  isShiftAllowed,
  getExpectedStudentsQuery,
  getStudentFullName,
  autoCloseSingleSession,
  autoCloseExpiredSessions,
} = require('../../services/sessionAutoCloseService');

const escapeRegex = (s) => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Helper: Format grade in Amharic for clear and simple feedback
const formatGradeLabel = (g) => {
  if (!g) return 'ያልታወቀ ክፍል';
  const num = g.match(/\d+/);
  if (g.toLowerCase().includes('batch') || g.includes('ዙር')) {
    return num ? `ዙር ${num[0]}` : g;
  }
  if (num) return `${num[0]}ኛ ክፍል`;
  return g;
};

// Helper: Normalize grade for comparison
const normalizeGrade = (g) => {
  if (!g) return '';
  const str = g.toString().toLowerCase().trim();
  const match = str.match(/\d+/);
  if (match) {
    if (str.includes('batch') || str.includes('ዙር')) {
      return `batch_${match[0]}`;
    }
    return `grade_${match[0]}`;
  }
  return str.replace(/\s+/g, '');
};

// Helper: Check if student grade matches session grade
const isGradeMatch = (studentGrade, sessionGrade) => {
  if (!studentGrade || !sessionGrade) return false;
  if (sessionGrade.toLowerCase() === 'all' || sessionGrade.toLowerCase() === 'ጥምር' || sessionGrade.toLowerCase() === 'combined' || sessionGrade === 'ጠቅላላ ጉባኤ') {
    return true;
  }
  return normalizeGrade(studentGrade) === normalizeGrade(sessionGrade);
};


// Helper: Check if user is authorized to take attendance for a session
const isTakerAuthorized = (user, session) => {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'superadmin' || user.isAdmin) return true;
  if ((user.permissions || []).includes('*') || (user.permissions || []).includes('attendance:*')) return true;

  const userIdStr = (user._id || user.id).toString();

  // If specific takers are assigned to this session, check if user is in assigned list
  if (session && Array.isArray(session.assignedTakers) && session.assignedTakers.length > 0) {
    const isAssigned = session.assignedTakers.some(t => {
      const id = t._id ? t._id.toString() : t.toString();
      return id === userIdStr;
    });
    if (isAssigned) return true;
  }

  // If no specific takers assigned, allow any user with scan permission or teacher role
  if (!session || !session.assignedTakers || session.assignedTakers.length === 0) {
    if ((user.permissions || []).includes('attendance:scan')) return true;
    if (user.role === 'teacher' || (Array.isArray(user.roles) && user.roles.includes('teacher'))) return true;
  }

  return false;
};

// Helper: Get Ethiopian-timezone-safe dayOfWeek (0=Sun..6=Sat) from YYYY-MM-DD
const getDayOfWeekFromDateString = (dateStr) => {
  if (!dateStr) return null;
  const clean = String(dateStr).trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(clean)
    ? new Date(`${clean}T12:00:00+03:00`)
    : new Date(clean);
  return Number.isNaN(d.getTime()) ? null : d.getDay();
};

const DAY_NAMES_AM = ['እሑድ (Sunday)', 'ሰኞ (Monday)', 'ማክሰኞ (Tuesday)', 'ረቡዕ (Wednesday)', 'ሐሙስ (Thursday)', 'ዓርብ (Friday)', 'ቅዳሜ (Saturday)'];

// Helper: Enforce Shift-Day schedule policy:
//  - Day / Weekend shift ('weekend' / 'day') -> ONLY Saturday (6) & Sunday (0)
//  - Night shift ('night')                   -> ONLY Monday (1) to Friday (5)
//  - Exempt: Distance track, All-School Assembly, Spiritual Holiday, or shift === 'all'
const validateShiftDayRule = ({ studentType, shift, sessionType, dayOfWeek, startTime, endTime }) => {
  if (startTime && endTime) {
    const startMin = parseTimeToMinutes(startTime);
    const endMin = parseTimeToMinutes(endTime);
    if (startMin !== null && endMin !== null && startMin >= endMin) {
      return {
        valid: false,
        message: `⚠️ የመጀመሪያ ሰዓት (${startTime}) ከማለቂያ ሰዓት (${endTime}) በፊት መሆን አለበት።`,
      };
    }
  }

  const sType = String(studentType || 'regular').toLowerCase().trim();
  const sTypeMode = String(sessionType || 'standard').toLowerCase().trim();
  if (sType === 'distance' || sType === 'all' || sTypeMode === 'assembly' || sTypeMode === 'holiday') {
    return { valid: true };
  }

  const day = Number(dayOfWeek);
  if (Number.isNaN(day) || day < 0 || day > 6) {
    return { valid: false, message: '⚠️ ትክክለኛ የሳምንቱን ቀን ይምረጡ።' };
  }

  const normShift = normalizeShift(shift);
  if (!normShift || normShift === 'all') {
    return { valid: true };
  }

  const dayLabel = DAY_NAMES_AM[day] || `Day ${day}`;

  // Weekend / Day classes -> ONLY Saturday (6) & Sunday (0)
  if (normShift === 'weekend') {
    if (day !== 0 && day !== 6) {
      return {
        valid: false,
        message: `⚠️ የቀን / ቅዳሜና እሁድ (Weekend) ክፍል የሚኖረው ቅዳሜ እና እሁድ ብቻ ነው! ${dayLabel} ላይ መመደብ አይቻልም።`,
      };
    }
  }

  // Night classes -> ONLY Monday (1) to Friday (5)
  if (normShift === 'night') {
    if (day === 0 || day === 6) {
      return {
        valid: false,
        message: `⚠️ የማታ ፈረቃ (Night) ክፍል የሚኖረው ከሰኞ እስከ ዓርብ ብቻ ነው! ${dayLabel} ላይ መመደብ አይቻልም።`,
      };
    }
  }

  return { valid: true };
};

// Helper: Extract normalized set of target grades for a session or schedule
const getNormalizedTargetGradeSet = (item) => {
  const sTypeMode = String(item?.sessionType || 'standard').toLowerCase();
  if (sTypeMode === 'assembly' || sTypeMode === 'holiday') {
    return { allGrades: true, grades: new Set() };
  }

  const rawList = [];
  if (item?.isCombinedSession && Array.isArray(item.targetGrades) && item.targetGrades.length > 0) {
    rawList.push(...item.targetGrades);
  } else if (item?.grade) {
    rawList.push(item.grade);
  }

  const grades = new Set();
  for (const g of rawList) {
    const lower = String(g || '').toLowerCase().trim();
    if (lower === 'all' || lower === 'ጥምር' || lower === 'combined' || g === 'ጠቅላላ ጉባኤ') {
      return { allGrades: true, grades: new Set() };
    }
    const norm = normalizeGrade(g);
    if (norm) grades.add(norm);
  }
  return { allGrades: false, grades };
};

// Helper: Check if two schedules/sessions target any overlapping class + shift
const doClassTargetsOverlap = (a, b) => {
  const aTrack = String(a?.studentType || 'regular').toLowerCase();
  const bTrack = String(b?.studentType || 'regular').toLowerCase();
  if (aTrack !== 'all' && bTrack !== 'all' && aTrack !== bTrack) {
    return false;
  }

  // Compare shifts for regular track
  if (aTrack !== 'distance' && bTrack !== 'distance') {
    const aShift = normalizeShift(a?.shift || 'weekend');
    const bShift = normalizeShift(b?.shift || 'weekend');
    if (aShift && bShift && aShift !== 'all' && bShift !== 'all' && aShift !== bShift) {
      return false;
    }
  }

  const gA = getNormalizedTargetGradeSet(a);
  const gB = getNormalizedTargetGradeSet(b);
  if (gA.allGrades || gB.allGrades) return true;
  for (const g of gA.grades) {
    if (gB.grades.has(g)) return true;
  }
  return false;
};

// Helper: Check if two HH:MM time windows overlap (startA < endB && endA > startB)
// Also safely catches legacy inverted time ranges (e.g., 18:00-14:00) so they cannot slip past conflict checks.
const doTimeRangesOverlap = (startA, endA, startB, endB) => {
  const sA = parseTimeToMinutes(startA);
  const eA = parseTimeToMinutes(endA);
  const sB = parseTimeToMinutes(startB);
  const eB = parseTimeToMinutes(endB);
  if (sA === null || eA === null || sB === null || eB === null) {
    return String(startA) === String(startB) && String(endA) === String(endB);
  }
  const effEA = eA <= sA ? sA + 120 : eA;
  const effEB = eB <= sB ? sB + 120 : eB;
  return sA < effEB && effEA > sB;
};

// Helper: Find conflicting active ClassSessions on the same date + overlapping time + same class/shift
const findConflictingSessions = async (candidate, excludeId = null) => {
  const query = {
    sessionDate: candidate.sessionDate,
    status: { $ne: 'cancelled' },
  };
  if (excludeId && mongoose.Types.ObjectId.isValid(excludeId)) {
    query._id = { $ne: excludeId };
  }
  const sameDaySessions = await ClassSession.find(query);
  return sameDaySessions.filter(
    (existing) =>
      doClassTargetsOverlap(candidate, existing) &&
      doTimeRangesOverlap(candidate.startTime, candidate.endTime, existing.startTime, existing.endTime)
  );
};

// Helper: Find conflicting active ClassSchedules on the same dayOfWeek + overlapping time + same class/shift
const findConflictingSchedules = async (candidate, excludeId = null) => {
  const query = {
    dayOfWeek: Number(candidate.dayOfWeek),
    isActive: true,
  };
  if (excludeId && mongoose.Types.ObjectId.isValid(excludeId)) {
    query._id = { $ne: excludeId };
  }
  const sameDaySchedules = await ClassSchedule.find(query);
  return sameDaySchedules.filter(
    (existing) =>
      doClassTargetsOverlap(candidate, existing) &&
      doTimeRangesOverlap(candidate.startTime, candidate.endTime, existing.startTime, existing.endTime)
  );
};

// Helper: Get local date string YYYY-MM-DD
const getLocalDateString = (d = new Date()) => {
  const date = new Date(d);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// ============================================================================
// 1. ATTENDANCE TAKER: GET TODAY'S AUTHORIZED SESSIONS
// ============================================================================
exports.getTodayAuthorizedSessions = async (req, res) => {
  try {
    // 0. Auto-close any expired sessions first so status is fresh
    await autoCloseExpiredSessions();

    const ethTime = getEthiopianTimeInfo();
    const queryDate = req.query.date || ethTime.dateString;
    const dayOfWeek = getDayOfWeekFromDateString(queryDate); // 0 = Sun, 1 = Mon, ..., 6 = Sat

    // 1. Auto-generate sessions from recurring schedules if not already generated for queryDate
    const recurringSchedules = await ClassSchedule.find({
      dayOfWeek: dayOfWeek,
      isActive: true,
    });

    for (const schedule of recurringSchedules) {
      // Guard: Never auto-generate a session if a legacy schedule violates the shift-day rule
      // (e.g. Weekend/Day class scheduled on Wed, or Night class scheduled on Sat/Sun)
      const shiftCheck = validateShiftDayRule({
        studentType: schedule.studentType,
        shift: schedule.shift,
        sessionType: schedule.sessionType,
        dayOfWeek,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
      });
      if (!shiftCheck.valid) {
        continue;
      }

      const existingSession = await ClassSession.findOne({
        sessionDate: queryDate,
        scheduleId: schedule._id,
      });

      if (existingSession) continue;

      // Guard: Prevent redundant/overlapping session for the same class/shift/date/time
      const conflicts = await findConflictingSessions({
        sessionDate: queryDate,
        startTime: schedule.startTime,
        endTime: schedule.endTime,
        grade: schedule.grade,
        targetGrades: schedule.targetGrades,
        studentType: schedule.studentType,
        shift: schedule.shift,
        isCombinedSession: schedule.isCombinedSession,
        sessionType: schedule.sessionType,
      });
      if (conflicts.length > 0) continue;

      {
        // Calculate expected active student count for this grade/shift/combined targets
        const expectedCount = await Student.countDocuments(getExpectedStudentsQuery(schedule));

        const shiftLabel = schedule.studentType === 'distance'
          ? 'የርቀት'
          : schedule.shift === 'night'
          ? 'የማታ ፈረቃ'
          : 'የቀን ፈረቃ';

        const isComb = schedule.isCombinedSession ||
          schedule.sessionType === 'assembly' ||
          schedule.sessionType === 'combined' ||
          schedule.sessionType === 'holiday';

        let defaultTitle = schedule.name;
        if (!defaultTitle) {
          if (schedule.sessionType === 'assembly') defaultTitle = 'ጠቅላላ ጉባኤ (All-School Assembly) - Session';
          else if (schedule.sessionType === 'holiday') defaultTitle = 'የበዓል መርሃ-ግብር (Spiritual Holiday) - Session';
          else if (isComb && schedule.targetGrades?.length > 0) defaultTitle = `ጥምር ክፍሎች (${schedule.targetGrades.join(', ')}) - Session`;
          else defaultTitle = `${schedule.grade} (${shiftLabel}) - Session`;
        }

        await ClassSession.create({
          title: defaultTitle,
          scheduleId: schedule._id,
          grade: schedule.grade,
          gradeId: schedule.gradeId,
          studentType: schedule.studentType || 'regular',
          shift: schedule.shift || 'weekend',
          isCombinedSession: isComb,
          sessionType: schedule.sessionType || 'standard',
          targetGrades: schedule.targetGrades || [],
          targetStudentTypes: schedule.targetStudentTypes || [],
          targetShifts: schedule.targetShifts || [],
          course: schedule.course,
          academicYear: schedule.academicYear,
          sessionDate: queryDate,
          startTime: schedule.startTime,
          endTime: schedule.endTime,
          lateThresholdMinutes: schedule.lateThresholdMinutes || 15,
          earlyCheckInWindowMinutes: schedule.earlyCheckInWindowMinutes || 20,
          assignedTakers: schedule.assignedTakers || [],
          createdBy: schedule.createdBy || null,
          location: schedule.location || '',
          status: 'scheduled',
          stats: {
            expectedCount: expectedCount,
            presentCount: 0,
            lateCount: 0,
            absentCount: 0,
            excusedCount: 0,
          },
        });
      }
    }

    // 2. Query sessions for the date
    let sessionFilter = { sessionDate: queryDate };
    
    // Non-admin users see sessions they are assigned to, or open sessions if no specific takers are assigned
    const isAdmin = req.user.role === 'admin' || req.user.role === 'superadmin' || req.user.isAdmin;
    const hasUniversalScan = (req.user.permissions || []).includes('attendance:*') || (req.user.permissions || []).includes('*');

    if (!isAdmin && !hasUniversalScan) {
      sessionFilter.$or = [
        { assignedTakers: req.user._id },
        { assignedTakers: { $size: 0 } },
        { assignedTakers: { $exists: false } },
      ];
    }

    const sessions = await ClassSession.find(sessionFilter)
      .populate('assignedTakers', 'fullName email phone role')
      .populate('course', 'name code')
      .populate('createdBy', 'fullName email role')
      .populate('openedBy', 'fullName')
      .populate('closedBy', 'fullName')
      .populate({
        path: 'scheduleId',
        select: 'name createdBy',
        populate: { path: 'createdBy', select: 'fullName email role' },
      })
      .sort({ startTime: 1 });

    // Refresh live stats and time window status for each session
    const enrichedSessions = await Promise.all(
      sessions.map(async (sess) => {
        const sessObj = sess.toObject();
        
        // Count active enrolled students for this class & shift
        const expected = await Student.countDocuments(getExpectedStudentsQuery(sess));

        // Count attendance records by status
        const present = await Attendance.countDocuments({ sessionId: sess._id, status: 'Present' });
        const late = await Attendance.countDocuments({ sessionId: sess._id, status: 'Late' });
        const absent = await Attendance.countDocuments({ sessionId: sess._id, status: 'Absent' });
        const excused = await Attendance.countDocuments({ sessionId: sess._id, status: 'Excused' });

        sessObj.stats = {
          expectedCount: expected,
          presentCount: present,
          lateCount: late,
          absentCount: absent,
          excusedCount: excused,
        };

        // Attach dynamic time window state (too_early, on_time, late_window, expired, closed)
        sessObj.timeWindow = getSessionTimeWindowStatus(sess, ethTime);

        return sessObj;
      })
    );

    res.json({
      success: true,
      date: queryDate,
      isAdmin,
      count: enrichedSessions.length,
      sessions: enrichedSessions,
    });
  } catch (err) {
    console.error('getTodayAuthorizedSessions error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ============================================================================
// 2. START ATTENDANCE SESSION
// ============================================================================
exports.startSession = async (req, res) => {
  try {
    const { id } = req.params;
    const session = await ClassSession.findById(id).populate('assignedTakers', 'fullName');
    
    if (!session) {
      return res.status(404).json({ success: false, message: 'Class session not found.' });
    }

    // Authorization check
    if (!isTakerAuthorized(req.user, session)) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to take attendance for this session.',
      });
    }

    if (session.status === 'cancelled') {
      return res.status(400).json({
        success: false,
        message: 'This session has been cancelled and cannot be opened.',
      });
    }

    const ethTime = getEthiopianTimeInfo();
    const isAdmin = req.user.role === 'admin' || req.user.role === 'superadmin' || req.user.isAdmin;
    const timeWindow = getSessionTimeWindowStatus(session, ethTime);

    if (timeWindow.state === 'expired' || timeWindow.state === 'closed') {
      await autoCloseSingleSession(session);
      return res.status(400).json({
        success: false,
        status: 'session_closed',
        message: `⚠️ ይህ ክፍለ-ጊዜ የተመደበው ሰዓት (${session.startTime} - ${session.endTime}) ስላለቀ መክፈት አይቻልም።`,
      });
    }

    if (timeWindow.state === 'too_early' && !isAdmin && !req.body.adminOverride) {
      return res.status(400).json({
        success: false,
        status: 'too_early',
        message: `⚠️ ክፍለ-ጊዜው ገና አልተከፈተም። መቃኘት የሚቻለው በ${timeWindow.opensAtStr} (ከክፍለ-ጊዜው 20 ደቂቃ በፊት) ጀምሮ ነው።`,
        opensAt: timeWindow.opensAtStr,
        minutesUntilOpen: timeWindow.minutesUntilOpen,
      });
    }

    // Calculate current expected students count
    const expectedCount = await Student.countDocuments(getExpectedStudentsQuery(session));

    session.status = 'open';
    session.openedAt = session.openedAt || new Date();
    session.openedBy = req.user._id;
    session.stats.expectedCount = expectedCount;
    await session.save();

    res.json({
      success: true,
      message: `✅ ለ${session.title || session.grade} የተዘጋጀው ክፍለ-ጊዜ ተከፍቷል፤ መቃኘት ይችላሉ።`,
      session,
    });
  } catch (err) {
    console.error('startSession error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ============================================================================
// 3. SCAN STUDENT IN SESSION (Backend decides class, enrollment & status)
// ============================================================================
exports.scanStudentInSession = async (req, res) => {
  try {
    const { id } = req.params;
    const { qrCode, studentId, studentIdentifier, searchQuery, studentName, isManual: manualFlag, status: manualStatus, excuseReason } = req.body;
    const isManual = Boolean(manualFlag || req.body.manual);
    const rawSearch = (qrCode || studentId || studentIdentifier || searchQuery || studentName || '').toString().trim();

    if (!rawSearch) {
      return res.status(400).json({ success: false, message: 'የተማሪ መለያ፣ ስም ወይም የQR ኮድ አልቀረበም።' });
    }

    // 1. Verify Session & Status
    const session = await ClassSession.findById(id);
    if (!session) {
      return res.status(404).json({ success: false, message: 'ክፍለ-ጊዜው አልተገኘም።' });
    }

    const ethTime = getEthiopianTimeInfo();
    const isAdmin = req.user.role === 'admin' || req.user.role === 'superadmin' || req.user.isAdmin;
    const isOfflineSync = Boolean(req.body.offlineQueued && req.body.scannedAt);
    const parsedClientScanDate = req.body.scannedAt ? new Date(req.body.scannedAt) : null;
    const validClientScanDate =
      parsedClientScanDate && !Number.isNaN(parsedClientScanDate.getTime()) ? parsedClientScanDate : null;
    // For offline-queued scans, evaluate the time window using when the student was ACTUALLY scanned
    const effectiveWindowTime = isOfflineSync && validClientScanDate ? getEthiopianTimeInfo(validClientScanDate) : ethTime;
    const timeWindow = getSessionTimeWindowStatus(session, effectiveWindowTime);

    // 1a. Check if session has expired past its scheduled endTime (allow override if admin, manual, or valid offline-queued scan)
    if ((timeWindow.state === 'expired' || timeWindow.state === 'closed') && !isAdmin && !isManual && !isOfflineSync) {
      await autoCloseSingleSession(session);
      return res.status(400).json({
        success: false,
        status: 'session_closed',
        message: `⚠️ ይህ ክፍለ-ጊዜ ተዘግቷል። የተመደበው ሰዓት (${session.startTime || ''} - ${session.endTime || ''}) አልቋል።`,
      });
    }

    // 1b. Check if taker is scanning too early (> 20 min before start time)
    if (timeWindow.state === 'too_early' && !isAdmin && !isManual && !req.body.adminOverride) {
      return res.status(400).json({
        success: false,
        status: 'too_early',
        message: `⚠️ ተገኝነት ገና አልተከፈተም። መቃኘት የሚቻለው በ${timeWindow.opensAtStr} (ከክፍለ-ጊዜው 20 ደቂቃ በፊት) ጀምሮ ነው።`,
        opensAt: timeWindow.opensAtStr,
        minutesUntilOpen: timeWindow.minutesUntilOpen,
      });
    }

    if (session.status === 'scheduled' || session.status === 'rescheduled') {
      session.status = 'open';
      if (!session.openedAt) {
        session.openedAt = new Date();
      }
      await session.save();
    } else if (session.status !== 'open' && !(isAdmin && isManual) && !isOfflineSync) {
      return res.status(400).json({
        success: false,
        message: `⚠️ ይህ ክፍለ-ጊዜ ክፍት አይደለም።`,
      });
    }

    // 2. Verify Taker Authorization
    if (!isTakerAuthorized(req.user, session)) {
      return res.status(403).json({
        success: false,
        message: 'ተገኝነት የመመዝገብ ፈቃድ የለዎትም።',
      });
    }

    // 3. Decode QR Token & Find Student
    const trimmedQr = rawSearch;
    let searchId = trimmedQr;

    try {
      const parsed = JSON.parse(trimmedQr);
      if (parsed.studentId) searchId = parsed.studentId;
      else if (parsed.qrCode) searchId = parsed.qrCode;
      else if (parsed.id) searchId = parsed.id;
      else if (parsed.userId) searchId = parsed.userId;
      else if (parsed.phone) searchId = parsed.phone;
      else if (parsed.studentPhone) searchId = parsed.studentPhone;
      else if (parsed.certificateNumber) searchId = parsed.certificateNumber;
    } catch (e) {}

    // Parse URL parameter if URL QR code was scanned
    if (trimmedQr.includes('http://') || trimmedQr.includes('https://') || trimmedQr.includes('verify') || trimmedQr.includes('certificates')) {
      try {
        const urlStr = trimmedQr.startsWith('http') ? trimmedQr : `http://localhost/${trimmedQr.replace(/^\/+/, '')}`;
        const urlObj = new URL(urlStr);
        const queryId = urlObj.searchParams.get('id') ||
          urlObj.searchParams.get('studentId') ||
          urlObj.searchParams.get('certificateNumber') ||
          urlObj.searchParams.get('certNumber') ||
          urlObj.searchParams.get('code') ||
          urlObj.searchParams.get('token') ||
          urlObj.searchParams.get('phone');
        if (queryId) {
          searchId = queryId.trim();
        } else {
          const pathParts = urlObj.pathname.split('/').filter(Boolean);
          if (pathParts.length > 0) {
            searchId = pathParts[pathParts.length - 1].trim();
          }
        }
      } catch (urlErr) {}
    }

    // Build comprehensive search queries
    const searchTerms = Array.from(new Set([
      searchId,
      searchId.toUpperCase(),
      searchId.toLowerCase(),
      trimmedQr,
      trimmedQr.toUpperCase(),
    ].filter(Boolean)));

    // Generate phone variations if numeric or phone-like
    const digitsOnly = searchId.replace(/\D/g, '');
    const phoneCandidates = new Set();
    if (digitsOnly.length >= 6) {
      phoneCandidates.add(digitsOnly);
      phoneCandidates.add(searchId);
      if (!digitsOnly.startsWith('0') && (digitsOnly.startsWith('9') || digitsOnly.startsWith('7'))) {
        phoneCandidates.add(`0${digitsOnly}`);
        phoneCandidates.add(`+251${digitsOnly}`);
        phoneCandidates.add(`251${digitsOnly}`);
      }
      if (digitsOnly.startsWith('0')) {
        phoneCandidates.add(digitsOnly.slice(1));
        phoneCandidates.add(`+251${digitsOnly.slice(1)}`);
        phoneCandidates.add(`251${digitsOnly.slice(1)}`);
      }
      if (digitsOnly.startsWith('251')) {
        phoneCandidates.add(`0${digitsOnly.slice(3)}`);
        phoneCandidates.add(`+${digitsOnly}`);
        phoneCandidates.add(digitsOnly.slice(3));
      }
    }

    // Helper to check if a candidate student fits this session's class/shift (used only to disambiguate shared phones or common names)
    const doesStudentFitSession = (stu) => {
      if (!stu) return false;
      const sGrade = stu.grade || stu.batch || '';
      const isCombSess =
        session.isCombinedSession ||
        session.sessionType === 'assembly' ||
        session.sessionType === 'holiday' ||
        session.sessionType === 'combined' ||
        session.grade?.toLowerCase() === 'all' ||
        session.grade === 'ጠቅላላ ጉባኤ' ||
        (Array.isArray(session.targetGrades) && session.targetGrades.length > 0);
      const tGrades = Array.isArray(session.targetGrades) ? session.targetGrades : [];
      const tShifts = Array.isArray(session.targetShifts) ? session.targetShifts : [];
      const gradeOk = isCombSess
        ? tGrades.length === 0 || tGrades.some((g) => g.toLowerCase() === 'all' || isGradeMatch(sGrade, g))
        : isGradeMatch(sGrade, session.grade);
      if (!gradeOk) return false;
      const sType = (stu.studentType || 'regular').toLowerCase();
      if (sType === 'regular' && !isShiftAllowed(stu.shift, session.shift, tShifts)) return false;
      return true;
    };

    // Helper: fast single-query session stats aggregation (replaces 4 separate countDocuments calls)
    const recomputeAndSaveSessionStats = async (sess) => {
      const agg = await Attendance.aggregate([
        { $match: { sessionId: sess._id } },
        { $group: { _id: '$status', n: { $sum: 1 } } },
      ]);
      const counts = { Present: 0, Late: 0, Absent: 0, Excused: 0 };
      for (const row of agg) {
        if (counts[row._id] !== undefined) counts[row._id] = row.n;
      }
      const nextStats = {
        expectedCount: sess.stats?.expectedCount || 0,
        presentCount: counts.Present,
        lateCount: counts.Late,
        absentCount: counts.Absent,
        excusedCount: counts.Excused,
      };
      sess.stats = nextStats;
      await ClassSession.updateOne({ _id: sess._id }, { $set: { stats: nextStats } });
      return nextStats;
    };

    // STRICT TIERED LOOKUP (prevents shared sibling phones or common names from matching the WRONG student!)
    // Tier 1: Unique exact identifiers (QR code, Student ID, Registration #, ObjectId) — hits indexed fields directly!
    const tier1Conditions = [
      { qrCode: { $in: searchTerms } },
      { studentId: { $in: searchTerms } },
      { registrationNumber: { $in: searchTerms } },
    ];
    if (mongoose.Types.ObjectId.isValid(searchId)) tier1Conditions.push({ _id: searchId }, { userId: searchId });
    if (mongoose.Types.ObjectId.isValid(trimmedQr)) tier1Conditions.push({ _id: trimmedQr }, { userId: trimmedQr });

    let student = await Student.findOne({ $or: tier1Conditions });

    // Tier 1b: Certificate fallback ONLY if direct student lookup missed (saves 1 DB query on 99.9% of QR scans!)
    if (!student && searchTerms.length > 0) {
      try {
        const matchedCert = await Certificate.findOne({
          $or: [
            { certificateNumber: { $in: searchTerms } },
            { certNumber: { $in: searchTerms } },
          ],
        }).select('student studentId').lean();
        const certStuId = matchedCert?.student || matchedCert?.studentId;
        if (certStuId) {
          student = await Student.findById(certStuId);
        }
      } catch (certErr) {}
    }

    // Tier 2: Student's OWN phone (studentPhone)
    if (!student && phoneCandidates.size > 0) {
      const phoneArr = Array.from(phoneCandidates);
      const ownPhoneMatches = await Student.find({ studentPhone: { $in: phoneArr } }).limit(10);
      if (ownPhoneMatches.length === 1) {
        student = ownPhoneMatches[0];
      } else if (ownPhoneMatches.length > 1) {
        const fitting = ownPhoneMatches.filter(doesStudentFitSession);
        student = fitting.length === 1 ? fitting[0] : ownPhoneMatches[0];
      }
    }

    // Tier 3: Check User account by phone/id
    if (!student && (phoneCandidates.size > 0 || mongoose.Types.ObjectId.isValid(searchId))) {
      try {
        const userConditions = [];
        if (mongoose.Types.ObjectId.isValid(searchId)) userConditions.push({ _id: searchId });
        if (phoneCandidates.size > 0) userConditions.push({ phone: { $in: Array.from(phoneCandidates) } });

        const matchedUser = await User.findOne({ $or: userConditions });
        if (matchedUser) {
          student =
            (await Student.findOne({ userId: matchedUser._id })) ||
            (matchedUser.phone ? await Student.findOne({ studentPhone: matchedUser.phone }) : null);
        }
      } catch (userErr) {}
    }

    // Tier 4: Shared/family phones (contactPhone / parentPhone / emergencyPhone) or Name search
    // -> Prefer candidate in THIS session's class/shift; if 2+ in this class match, ask taker to clarify!
    if (!student) {
      const tier4Conditions = [];
      if (phoneCandidates.size > 0) {
        const phoneArr = Array.from(phoneCandidates);
        tier4Conditions.push(
          { contactPhone: { $in: phoneArr } },
          { parentPhone: { $in: phoneArr } },
          { emergencyPhone: { $in: phoneArr } }
        );
      }
      if (searchId.length >= 2 && !/^\d+$/.test(searchId)) {
        const parts = searchId.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
          tier4Conditions.push({
            firstName: { $regex: new RegExp(`^${escapeRegex(parts[0])}`, 'i') },
            lastName: { $regex: new RegExp(`^${escapeRegex(parts[parts.length - 1])}`, 'i') },
          });
          if (parts.length >= 3) {
            tier4Conditions.push({
              firstName: { $regex: new RegExp(`^${escapeRegex(parts[0])}`, 'i') },
              middleName: { $regex: new RegExp(`^${escapeRegex(parts[1])}`, 'i') },
              lastName: { $regex: new RegExp(`^${escapeRegex(parts[2])}`, 'i') },
            });
          }
        }
        tier4Conditions.push(
          { firstName: { $regex: new RegExp(`^${escapeRegex(searchId)}$`, 'i') } },
          { lastName: { $regex: new RegExp(`^${escapeRegex(searchId)}$`, 'i') } },
          { christianName: { $regex: new RegExp(`^${escapeRegex(searchId)}$`, 'i') } }
        );
      }

      if (tier4Conditions.length > 0) {
        const candidates = await Student.find({ $or: tier4Conditions }).limit(10);
        if (candidates.length === 1) {
          student = candidates[0];
        } else if (candidates.length > 1) {
          const fitting = candidates.filter(doesStudentFitSession);
          if (fitting.length === 1) {
            student = fitting[0];
          } else if (fitting.length > 1) {
            const namesPreview = fitting
              .slice(0, 4)
              .map((c) => `${getStudentFullName(c)} (${c.studentId || c.studentPhone || ''})`)
              .join('፣ ');
            return res.status(400).json({
              success: false,
              status: 'ambiguous',
              message: `⚠️ በዚህ ስም/ስልክ በዚህ ክፍል ውስጥ ${fitting.length} ተማሪዎች ተገኝተዋል (${namesPreview})። እባክዎ ሙሉ ስም፣ መታወቂያ ቁጥር ወይም QR ኮድ ይጠቀሙ።`,
            });
          } else {
            student = candidates[0];
          }
        }
      }
    }

    // Tier 5: Partial / regex match on studentId or studentPhone as fallback
    if (!student && digitsOnly.length >= 6) {
      try {
        const regex = new RegExp(digitsOnly + '$', 'i');
        const fallbackMatches = await Student.find({
          $or: [
            { studentId: regex },
            { studentPhone: regex },
          ],
        }).limit(5);
        if (fallbackMatches.length > 0) {
          student = fallbackMatches.find(doesStudentFitSession) || fallbackMatches[0];
        }
      } catch (regErr) {}
    }

    if (!student) {
      return res.status(404).json({
        success: false,
        status: 'not_found',
        message: `⚠️ የተማሪው መረጃ አልተገኘም (${searchId})። እባክዎ መታወቂያውን ያረጋግጡ።`,
      });
    }

    const studentFullName = getStudentFullName(student);
    const studentGrade = student.grade || student.batch || '';

    // 4. IMPORTANT BUSINESS RULE: Verify Enrolled Class (Single vs Combined Session)
    const isCombined = session.isCombinedSession ||
      session.sessionType === 'assembly' ||
      session.sessionType === 'holiday' ||
      session.sessionType === 'combined' ||
      session.grade?.toLowerCase() === 'all' ||
      session.grade === 'ጠቅላላ ጉባኤ' ||
      (Array.isArray(session.targetGrades) && session.targetGrades.length > 0);

    const targetGrades = Array.isArray(session.targetGrades) ? session.targetGrades : [];
    const targetTypes = Array.isArray(session.targetStudentTypes) ? session.targetStudentTypes : [];
    const targetShifts = Array.isArray(session.targetShifts) ? session.targetShifts : [];

    if (isCombined) {
      if (targetGrades.length > 0 && !targetGrades.some(g => g.toLowerCase() === 'all')) {
        const matchesAny = targetGrades.some(g => isGradeMatch(studentGrade, g));
        if (!matchesAny) {
          const allowedLabels = targetGrades.map(formatGradeLabel).join('፣ ');
          return res.status(400).json({
            success: false,
            status: 'class_mismatch',
            rejected: true,
            message: `⚠️ ተገኝነት ውድቅ ተደርጓል፦ ${studentFullName} የ${formatGradeLabel(studentGrade)} ተማሪ ሲሆን ክፍለ-ጊዜው ለ${allowedLabels} የተዘጋጀ ነው።`,
            student: {
              id: student._id,
              studentId: student.studentId,
              name: studentFullName,
              enrolledGrade: studentGrade,
              sessionGrade: session.grade,
              photoUrl: student.photoUrl,
            },
          });
        }
      }
    } else if (!isGradeMatch(studentGrade, session.grade)) {
      return res.status(400).json({
        success: false,
        status: 'class_mismatch',
        rejected: true,
        message: `⚠️ ተገኝነት ውድቅ ተደርጓል፦ ${studentFullName} የ${formatGradeLabel(studentGrade)} ተማሪ ነው (ክፍለ-ጊዜው ለ${formatGradeLabel(session.grade)} ነው)።`,
        student: {
          id: student._id,
          studentId: student.studentId,
          name: studentFullName,
          enrolledGrade: studentGrade,
          sessionGrade: session.grade,
          photoUrl: student.photoUrl,
        },
      });
    }

    // 4b. Verify Track / StudentType (Regular vs Distance)
    const studentType = (student.studentType || 'regular').toLowerCase();
    if (targetTypes.length > 0) {
      const allowsAll = targetTypes.some(t => t.toLowerCase() === 'all');
      const allowsType = allowsAll || targetTypes.some(t => t.toLowerCase() === studentType);
      if (!allowsType) {
        return res.status(400).json({
          success: false,
          status: 'track_mismatch',
          rejected: true,
          message: `⚠️ ተገኝነት ውድቅ ተደርጓል፦ ${studentFullName} የ${studentType === 'distance' ? 'የርቀት' : 'መደበኛ'} ትምህርት ተማሪ ነው።`,
          student: {
            id: student._id,
            studentId: student.studentId,
            name: studentFullName,
            enrolledGrade: studentGrade,
            photoUrl: student.photoUrl,
          },
        });
      }
    } else if (!isCombined) {
      const sessionType = (session.studentType || 'regular').toLowerCase();
      if (sessionType !== 'all' && sessionType !== studentType) {
        return res.status(400).json({
          success: false,
          status: 'track_mismatch',
          rejected: true,
          message: `⚠️ ተገኝነት ውድቅ ተደርጓል፦ ${studentFullName} የ${studentType === 'distance' ? 'የርቀት' : 'መደበኛ'} ትምህርት ተማሪ ነው።`,
          student: {
            id: student._id,
            studentId: student.studentId,
            name: studentFullName,
            enrolledGrade: studentGrade,
            photoUrl: student.photoUrl,
          },
        });
      }
    }

    // 4c. Verify Shift Match (Day/Weekend vs Night) for Regular students
    if (studentType === 'regular') {
      const isEligible = isShiftAllowed(student.shift, session.shift, targetShifts);

      if (!isEligible) {
        const studentShiftLabel = formatShiftLabel(student.shift);
        const sessionShiftLabel = targetShifts.length > 0
          ? targetShifts.map(formatShiftLabel).join('፣ ')
          : formatShiftLabel(session.shift);

        return res.status(400).json({
          success: false,
          status: 'shift_mismatch',
          rejected: true,
          message: `⚠️ ተገኝነት ውድቅ ተደርጓል፦ ${studentFullName} የ${studentShiftLabel} ተማሪ ነው (ክፍለ-ጊዜው ለ${sessionShiftLabel} ነው)።`,
          student: {
            id: student._id,
            studentId: student.studentId,
            name: studentFullName,
            enrolledGrade: studentGrade,
            enrolledShift: student.shift || 'weekend',
            sessionGrade: session.grade,
            sessionShift: session.shift || 'weekend',
            photoUrl: student.photoUrl,
          },
        });
      }
    }

    // 5. Check for Duplicate Attendance in this session or on this session date (UTC-safe — immune to Europe/Berlin TZ)
    const { start: sessionDateStart, end: sessionDateEnd, canonicalDate } = getUtcDayRange(session.sessionDate);

    const existingAttendance = await Attendance.findOne({
      $or: [
        { sessionId: session._id, student: student._id },
        {
          student: student._id,
          date: { $gte: sessionDateStart, $lt: sessionDateEnd },
          ...(session.course ? { course: session.course } : {}),
        }
      ]
    }).sort({ updatedAt: -1, createdAt: -1 });

    const effectiveScanDate = req.body.scannedAt ? new Date(req.body.scannedAt) : new Date();
    const now = Number.isNaN(effectiveScanDate.getTime()) ? new Date() : effectiveScanDate;
    const scanEthTime = getEthiopianTimeInfo(now);
    const startMinutes = parseTimeToMinutes(session.startTime);
    const lateThresholdMinutes = Number(session.lateThresholdMinutes) >= 0 ? Number(session.lateThresholdMinutes) : 15;

    let calculatedStatus = 'Present';
    if (manualStatus && ['Present', 'Late', 'Excused', 'Absent'].includes(manualStatus)) {
      calculatedStatus = manualStatus;
    } else if (session.sessionDate === scanEthTime.dateString && startMinutes !== null) {
      const lateCutoffMinutes = startMinutes + lateThresholdMinutes;
      if (scanEthTime.totalMinutes > lateCutoffMinutes) {
        calculatedStatus = 'Late';
      }
    } else if (session.sessionDate < scanEthTime.dateString) {
      calculatedStatus = 'Late';
    }

    if (existingAttendance) {
      // 5a. If student was previously marked 'Absent' (e.g. on session auto-close or manual absent),
      // and they are now scanning in or manually updated, OVERRIDE 'Absent' with their actual arrival status!
      const isAbsentOverride = existingAttendance.status === 'Absent' && (!manualStatus || manualStatus !== 'Absent');
      const isManualStatusChange = (isManual || manualStatus) && manualStatus && existingAttendance.status !== manualStatus;

      if (isAbsentOverride || isManualStatusChange) {
        const targetStatus = isManualStatusChange ? manualStatus : calculatedStatus;
        existingAttendance.status = targetStatus;
        existingAttendance.sessionId = session._id;
        existingAttendance.session = session.title || session.grade || 'Session';
        existingAttendance.checkInTime = now;
        existingAttendance.scannedAt = now;
        existingAttendance.scanMethod = isManual ? 'manual_override' : 'qr_scan';
        if (excuseReason) {
          existingAttendance.excuseReason = excuseReason;
          existingAttendance.note = excuseReason;
        }
        existingAttendance.updatedBy = req.user._id;
        await existingAttendance.save();

        // STRICT GUARANTEE: Delete any other duplicate records for this student and session/date
        await Attendance.deleteMany({
          _id: { $ne: existingAttendance._id },
          $or: [
            { sessionId: session._id, student: student._id },
            {
              student: student._id,
              date: { $gte: sessionDateStart, $lt: sessionDateEnd },
              ...(session.course ? { course: session.course } : {}),
            }
          ]
        });

        // Recalculate stats cleanly via single aggregation query
        await recomputeAndSaveSessionStats(session);

        const messageText = isAbsentOverride
          ? `✅ ${studentFullName} ቀደም ሲል ቀሪ የነበረው አሁን [${targetStatus}] ተብሎ ተስተካክሏል።`
          : `✅ የ${studentFullName} ተገኝነት ወደ [${targetStatus}] ተቀይሯል።`;

        return res.status(200).json({
          success: true,
          status: targetStatus.toLowerCase(),
          attendanceStatus: targetStatus,
          message: messageText,
          student: {
            id: student._id,
            studentId: student.studentId,
            name: studentFullName,
            grade: studentGrade,
            photoUrl: student.photoUrl,
            phone: student.studentPhone,
          },
          sessionStats: session.stats,
        });
      }

      // Purge any accidental duplicates for this student in this session
      await Attendance.deleteMany({
        _id: { $ne: existingAttendance._id },
        sessionId: session._id,
        student: student._id,
      });

      const statusLabel = existingAttendance.status === 'Late' ? 'ዘግይቷል' : existingAttendance.status === 'Excused' ? 'ፈቃድ' : 'ተገኝቷል';
      return res.status(200).json({
        success: true,
        status: 'duplicate',
        alreadyMarked: true,
        attendanceStatus: existingAttendance.status,
        scannedAt: existingAttendance.scannedAt || existingAttendance.createdAt,
        message: `ℹ️ ${studentFullName} ቀደም ሲል ተመዝግቧል (${statusLabel})።`,
        student: {
          id: student._id,
          studentId: student.studentId,
          name: studentFullName,
          grade: studentGrade,
          photoUrl: student.photoUrl,
          phone: student.studentPhone,
        },
      });
    }

    // 6. Save Attendance Record (Gracefully handles duplicate / concurrency)
    let attendanceRecord;
    try {
      attendanceRecord = await Attendance.create({
        sessionId: session._id,
        session: session.title || session.grade || 'Session',
        student: student._id,
        studentProfileId: student.studentProfileId || null,
        course: session.course || null,
        studentName: studentFullName,
        grade: studentGrade,
        studentType: student.studentType || 'regular',
        shift: student.shift || '',
        teacher: req.user._id,
        teacherName: req.user.fullName || '',
        date: req.body.date ? getUtcDayRange(req.body.date).canonicalDate : canonicalDate,
        checkInTime: now,
        scannedAt: now,
        scanMethod: isManual ? 'manual_override' : 'qr_scan',
        status: calculatedStatus,
        excuseReason: excuseReason || '',
        note: excuseReason || '',
        recordedBy: req.user._id,
      });

      // STRICT GUARANTEE: Delete any other duplicate records for this student and session/date
      await Attendance.deleteMany({
        _id: { $ne: attendanceRecord._id },
        $or: [
          { sessionId: session._id, student: student._id },
          {
            student: student._id,
            date: { $gte: sessionDateStart, $lt: sessionDateEnd },
            ...(session.course ? { course: session.course } : {}),
          }
        ]
      });
    } catch (createErr) {
      if (createErr.code === 11000) {
        // Find existing attendance if duplicate
        const existing = await Attendance.findOne({ sessionId: session._id, student: student._id });
        if (existing) {
          // If the duplicate was an Absent record and we are scanning, update it
          if (existing.status === 'Absent' && calculatedStatus !== 'Absent') {
            existing.status = calculatedStatus;
            existing.checkInTime = now;
            existing.scannedAt = now;
            existing.scanMethod = isManual ? 'manual_override' : 'qr_scan';
            await existing.save();
          }

          const statusLabel = existing.status === 'Late' ? 'ዘግይቷል' : existing.status === 'Excused' ? 'ፈቃድ' : 'ተገኝቷል';
          return res.status(200).json({
            success: true,
            status: 'duplicate',
            alreadyMarked: true,
            attendanceStatus: existing.status,
            scannedAt: existing.scannedAt || existing.createdAt,
            message: `ℹ️ ${studentFullName} ቀደም ሲል ተመዝግቧል (${statusLabel})።`,
            student: {
              id: student._id,
              studentId: student.studentId,
              name: studentFullName,
              grade: studentGrade,
              photoUrl: student.photoUrl,
              phone: student.studentPhone,
            },
            sessionStats: session.stats,
          });
        }
      }
      throw createErr;
    }

    // 8. Update Live Session Stats via single aggregation query (4x faster than 4 countDocuments + session.save)
    await recomputeAndSaveSessionStats(session);

    const finalStatusText =
      calculatedStatus === 'Late'
        ? 'ዘግይቶ ተመዝግቧል'
        : calculatedStatus === 'Excused'
        ? 'በፈቃድ ተመዝግቧል'
        : calculatedStatus === 'Absent'
        ? 'ቀሪ ተብሎ ተመዝግቧል'
        : 'ተመዝግቧል';
    res.status(201).json({
      success: true,
      status: calculatedStatus.toLowerCase(),
      attendanceStatus: calculatedStatus,
      scannedAt: now,
      message: `✅ ${studentFullName} (${formatGradeLabel(studentGrade)}) ${finalStatusText}`,
      student: {
        id: student._id,
        studentId: student.studentId,
        name: studentFullName,
        grade: studentGrade,
        photoUrl: student.photoUrl,
        phone: student.studentPhone,
      },
      sessionStats: session.stats,
    });
  } catch (err) {
    console.error('scanStudentInSession error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ============================================================================
// 4. CLOSE SESSION & AUTO-GENERATE ABSENTEES
// ============================================================================
exports.closeSession = async (req, res) => {
  try {
    const { id } = req.params;
    const session = await ClassSession.findById(id);

    if (!session) {
      return res.status(404).json({ success: false, message: 'ክፍለ-ጊዜው አልተገኘም።' });
    }

    // Authorization check
    if (!isTakerAuthorized(req.user, session)) {
      return res.status(403).json({
        success: false,
        message: 'ይህን ክፍለ-ጊዜ የመዝጋት ፈቃድ የለዎትም።',
      });
    }

    if (session.status === 'closed') {
      return res.status(400).json({ success: false, message: 'ይህ ክፍለ-ጊዜ ቀደም ሲል ተዘግቷል።' });
    }

    // 1. Find all expected active students in this class and shift
    const expectedStudents = await Student.find(getExpectedStudentsQuery(session));

    // 2. Find all existing attendance records for this session or on this session date (UTC-safe)
    const { start: sessionDateStart, end: sessionDateEnd, canonicalDate } = getUtcDayRange(session.sessionDate);

    const existingRecords = await Attendance.find({
      $or: [
        { sessionId: session._id },
        {
          student: { $in: expectedStudents.map(s => s._id) },
          date: { $gte: sessionDateStart, $lt: sessionDateEnd },
          ...(session.course ? { course: session.course } : {}),
        }
      ]
    });

    const attendedStudentIdMap = new Set();
    for (const r of existingRecords) {
      if (r.student) {
        attendedStudentIdMap.add(r.student.toString());
        // If recorded for this class/date without sessionId, link it to this session
        if (!r.sessionId) {
          r.sessionId = session._id;
          r.session = session.title || session.grade;
          await r.save().catch(() => {});
        }
      }
    }

    // SAFEGUARD: Prevent accidentally marking an entire class Absent when 0 students checked in
    const hasRealCheckIn = existingRecords.some(
      (r) => r.status === 'Present' || r.status === 'Late' || r.status === 'Excused'
    );
    if (!hasRealCheckIn && req.body?.forceCloseEmpty !== true) {
      return res.status(400).json({
        success: false,
        emptySession: true,
        message:
          '⚠️ በዚህ ክፍለ-ጊዜ ምንም ተማሪ (Present/Late/Excused) አልተመዘገበም! ሁሉንም ተማሪ ቀሪ ላለማድረግ ክፍሉ ካልተካሄደ «ሰርዝ (Cancel)» ይጠቀሙ።',
      });
    }

    // 3. For any expected student without a record, auto-create Absent record
    const absentRecordsToInsert = [];
    const now = new Date();

    for (const student of expectedStudents) {
      if (!attendedStudentIdMap.has(student._id.toString())) {
        absentRecordsToInsert.push({
          sessionId: session._id,
          session: session.title || session.grade || 'Session',
          student: student._id,
          studentProfileId: student.studentProfileId || null,
          course: session.course || null,
          studentName: getStudentFullName(student),
          grade: student.grade || student.batch || session.grade,
          studentType: student.studentType || 'regular',
          shift: student.shift || '',
          teacher: req.user._id,
          teacherName: req.user.fullName || '',
          date: canonicalDate,
          checkInTime: now,
          scannedAt: now,
          scanMethod: 'auto_absent_on_close',
          status: 'Absent',
          recordedBy: req.user._id,
        });
      }
    }

    if (absentRecordsToInsert.length > 0) {
      await Attendance.insertMany(absentRecordsToInsert, { ordered: false }).catch(() => {});
    }

    // 4. STRICT DEDUPLICATION: Purge any conflicting duplicate records for any student in this session.
    // If a student has both an Absent record and a Present/Late/Excused record, delete the Absent record!
    const allSessionRecords = await Attendance.find({ sessionId: session._id }).sort({ updatedAt: -1, createdAt: -1 });
    const seenStudentRecords = new Map();
    const idsToDelete = [];

    for (const rec of allSessionRecords) {
      const sId = rec.student.toString();
      if (!seenStudentRecords.has(sId)) {
        seenStudentRecords.set(sId, rec);
      } else {
        const prev = seenStudentRecords.get(sId);
        // If one is Absent and the other is Present/Late/Excused, delete the Absent record
        if (rec.status === 'Absent' && prev.status !== 'Absent') {
          idsToDelete.push(rec._id);
        } else if (prev.status === 'Absent' && rec.status !== 'Absent') {
          idsToDelete.push(prev._id);
          seenStudentRecords.set(sId, rec);
        } else {
          // If both have identical status, delete the older duplicate
          idsToDelete.push(rec._id);
        }
      }
    }

    if (idsToDelete.length > 0) {
      await Attendance.deleteMany({ _id: { $in: idsToDelete } });
    }

    // 5. Update session status and recalculate final stats cleanly
    const presentCount = await Attendance.countDocuments({ sessionId: session._id, status: 'Present' });
    const lateCount = await Attendance.countDocuments({ sessionId: session._id, status: 'Late' });
    const absentCount = await Attendance.countDocuments({ sessionId: session._id, status: 'Absent' });
    const excusedCount = await Attendance.countDocuments({ sessionId: session._id, status: 'Excused' });

    session.status = 'closed';
    session.closedAt = now;
    session.closedBy = req.user._id;
    session.stats = {
      expectedCount: expectedStudents.length,
      presentCount,
      lateCount,
      absentCount,
      excusedCount,
    };
    await session.save();

    res.json({
      success: true,
      message: `✅ ክፍለ-ጊዜው ተዘግቷል። ${absentRecordsToInsert.length} ያልተገኙ ተማሪዎች ቀሪ ተደርገዋል።`,
      session,
      summary: {
        totalExpected: expectedStudents.length,
        present: presentCount,
        late: lateCount,
        markedAbsent: absentCount,
      },
    });
  } catch (err) {
    console.error('closeSession error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ============================================================================
// 5. GET LIVE SESSION ROSTER & STATUS
// ============================================================================
exports.getSessionLiveRoster = async (req, res) => {
  try {
    const { id } = req.params;
    const session = await ClassSession.findById(id)
      .populate('assignedTakers', 'fullName email phone')
      .populate('createdBy', 'fullName email role')
      .populate('openedBy', 'fullName')
      .populate('closedBy', 'fullName')
      .populate({
        path: 'scheduleId',
        select: 'name createdBy',
        populate: { path: 'createdBy', select: 'fullName email role' },
      });

    if (!session) {
      return res.status(404).json({ success: false, message: 'Session not found.' });
    }

    // Find all expected students matching class, track and shift
    const expectedStudents = await Student.find(getExpectedStudentsQuery(session)).sort({ firstName: 1 });

    // Find all attendance records, sorting newest first
    const attendanceRecords = await Attendance.find({ sessionId: session._id }).sort({ updatedAt: -1, createdAt: -1 });
    const attendanceMap = new Map();
    const duplicateIdsToRemove = [];

    // Prioritize non-Absent status if duplicate records exist
    attendanceRecords.forEach(att => {
      const sId = att.student.toString();
      if (!attendanceMap.has(sId)) {
        attendanceMap.set(sId, att);
      } else {
        const existing = attendanceMap.get(sId);
        if (existing.status === 'Absent' && att.status !== 'Absent') {
          duplicateIdsToRemove.push(existing._id);
          attendanceMap.set(sId, att);
        } else if (att.status === 'Absent' && existing.status !== 'Absent') {
          duplicateIdsToRemove.push(att._id);
        } else {
          duplicateIdsToRemove.push(att._id);
        }
      }
    });

    // Clean up duplicate records in background
    if (duplicateIdsToRemove.length > 0) {
      Attendance.deleteMany({ _id: { $in: duplicateIdsToRemove } }).catch(() => {});
    }

    const roster = expectedStudents.map(student => {
      const att = attendanceMap.get(student._id.toString());
      return {
        studentId: student._id,
        code: student.studentId,
        qrCode: student.qrCode || '',
        registrationNumber: student.registrationNumber || '',
        name: getStudentFullName(student),
        grade: student.grade || student.batch,
        shift: student.shift,
        photoUrl: student.photoUrl,
        phone: student.studentPhone,
        attendanceId: att ? att._id : null,
        status: att ? att.status : (session.status === 'closed' ? 'Absent' : 'Not Scanned Yet'),
        excuseReason: att ? (att.excuseReason || att.note || '') : '',
        scannedAt: att ? att.scannedAt || att.checkInTime : null,
        scanMethod: att ? att.scanMethod : null,
      };
    });

    res.json({
      success: true,
      session,
      roster,
      stats: session.stats,
    });
  } catch (err) {
    console.error('getSessionLiveRoster error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ============================================================================
// 6. ADMIN: RECURRING SCHEDULE MANAGEMENT (CRUD)
// ============================================================================
exports.getSchedules = async (req, res) => {
  try {
    const schedules = await ClassSchedule.find()
      .populate('assignedTakers', 'fullName email phone role')
      .populate('course', 'name code')
      .populate('createdBy', 'fullName email role')
      .sort({ grade: 1, shift: 1, dayOfWeek: 1, startTime: 1 });

    res.json({ success: true, count: schedules.length, schedules });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createSchedule = async (req, res) => {
  try {
    const {
      name,
      grade,
      studentType,
      shift,
      isCombinedSession,
      sessionType,
      targetGrades,
      targetStudentTypes,
      targetShifts,
      course,
      academicYear,
      dayOfWeek,
      startTime,
      endTime,
      lateThresholdMinutes,
      earlyCheckInWindowMinutes,
      assignedTakers,
      location,
      notes,
    } = req.body;

    if (!grade || dayOfWeek === undefined || !startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: 'Grade, Day of Week, Start Time, and End Time are required.',
      });
    }

    const sType = studentType || (grade.toLowerCase().includes('batch') || grade.includes('ዙር') ? 'distance' : 'regular');
    const sShift = sType === 'distance' ? '' : (shift || 'weekend');
    const isComb = isCombinedSession || sessionType === 'assembly' || sessionType === 'holiday' || sessionType === 'combined';

    // Enforce Shift-Day rule (Day/Weekend -> Sat/Sun only, Night -> Mon-Fri only)
    const shiftRuleCheck = validateShiftDayRule({
      studentType: sType,
      shift: sShift,
      sessionType: sessionType || 'standard',
      dayOfWeek: Number(dayOfWeek),
      startTime,
      endTime,
    });
    if (!shiftRuleCheck.valid) {
      return res.status(400).json({ success: false, message: shiftRuleCheck.message });
    }

    // Prevent redundant/overlapping recurring schedule for same class + shift + dayOfWeek + time
    const conflictingSchedules = await findConflictingSchedules({
      dayOfWeek: Number(dayOfWeek),
      startTime,
      endTime,
      grade,
      targetGrades: Array.isArray(targetGrades) ? targetGrades : [],
      studentType: sType,
      shift: sShift,
      isCombinedSession: isComb,
      sessionType: sessionType || 'standard',
    });

    if (conflictingSchedules.length > 0) {
      if (req.body.replaceExisting === true) {
        const idsToDelete = conflictingSchedules.map((c) => c._id);
        await ClassSchedule.deleteMany({ _id: { $in: idsToDelete } });
      } else {
        const existing = conflictingSchedules[0];
        return res.status(409).json({
          success: false,
          conflict: true,
          conflictingSchedule: {
            _id: existing._id,
            name: existing.name,
            grade: existing.grade,
            shift: existing.shift,
            dayOfWeek: existing.dayOfWeek,
            startTime: existing.startTime,
            endTime: existing.endTime,
          },
          message: `⚠️ በዚህ ቀንና ሰዓት (${existing.startTime}-${existing.endTime}) ለዚህ ክፍል ቀድሞ የተመዘገበ መርሃ-ግብር አለ («${existing.name || existing.grade}»)። ነባሩን መሰረዝ ወይም መተካት ያስፈልጋል።`,
        });
      }
    }

    const shiftLabel = sType === 'distance' ? 'የርቀት' : sShift === 'night' ? 'የማታ ፈረቃ' : 'የቀን ፈረቃ';

    let defaultName = name;
    if (!defaultName) {
      if (sessionType === 'assembly') defaultName = `ጠቅላላ ጉባኤ (All-School Assembly) - ${getDayName(dayOfWeek)} Timetable`;
      else if (sessionType === 'holiday') defaultName = `የበዓል መርሃ-ግብር (Spiritual Holiday) - ${getDayName(dayOfWeek)} Timetable`;
      else if (isComb && Array.isArray(targetGrades) && targetGrades.length > 0) defaultName = `ጥምር ክፍሎች (${targetGrades.join(', ')}) - ${getDayName(dayOfWeek)} Timetable`;
      else defaultName = `${grade} (${shiftLabel}) - ${getDayName(dayOfWeek)} Timetable`;
    }

    const schedule = await ClassSchedule.create({
      name: defaultName,
      grade,
      studentType: sType,
      shift: sShift,
      isCombinedSession: isComb,
      sessionType: sessionType || 'standard',
      targetGrades: Array.isArray(targetGrades) ? targetGrades : [],
      targetStudentTypes: Array.isArray(targetStudentTypes) ? targetStudentTypes : [],
      targetShifts: Array.isArray(targetShifts) ? targetShifts : [],
      course: course || null,
      academicYear: academicYear || '',
      dayOfWeek: Number(dayOfWeek),
      startTime,
      endTime,
      lateThresholdMinutes: lateThresholdMinutes || 15,
      earlyCheckInWindowMinutes: earlyCheckInWindowMinutes || 20,
      assignedTakers: assignedTakers || [],
      location: location || '',
      notes: notes || '',
      createdBy: req.user._id,
    });

    if (Array.isArray(assignedTakers) && assignedTakers.length > 0) {
      const User = require('../../models/User');
      await User.updateMany(
        { _id: { $in: assignedTakers } },
        { $addToSet: { permissions: 'attendance:scan' } }
      ).catch(() => {});
    }

    const populated = await ClassSchedule.findById(schedule._id)
      .populate('assignedTakers', 'fullName email phone role')
      .populate('createdBy', 'fullName email role');

    res.status(201).json({ success: true, schedule: populated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.updateSchedule = async (req, res) => {
  try {
    const { id } = req.params;
    const existingSchedule = await ClassSchedule.findById(id);
    if (!existingSchedule) {
      return res.status(404).json({ success: false, message: 'Schedule not found.' });
    }

    const merged = {
      grade: req.body.grade ?? existingSchedule.grade,
      studentType: req.body.studentType ?? existingSchedule.studentType,
      shift: req.body.shift ?? existingSchedule.shift,
      sessionType: req.body.sessionType ?? existingSchedule.sessionType,
      targetGrades: req.body.targetGrades ?? existingSchedule.targetGrades,
      dayOfWeek: req.body.dayOfWeek !== undefined ? Number(req.body.dayOfWeek) : existingSchedule.dayOfWeek,
      startTime: req.body.startTime ?? existingSchedule.startTime,
      endTime: req.body.endTime ?? existingSchedule.endTime,
    };
    const isComb =
      req.body.isCombinedSession ??
      (merged.sessionType === 'assembly' || merged.sessionType === 'holiday' || merged.sessionType === 'combined' || existingSchedule.isCombinedSession);
    merged.isCombinedSession = isComb;

    // Enforce Shift-Day rule on schedule edits
    const shiftRuleCheck = validateShiftDayRule(merged);
    if (!shiftRuleCheck.valid) {
      return res.status(400).json({ success: false, message: shiftRuleCheck.message });
    }

    // Prevent redundant/overlapping schedule when editing
    const conflictingSchedules = await findConflictingSchedules(merged, id);
    if (conflictingSchedules.length > 0) {
      if (req.body.replaceExisting === true) {
        await ClassSchedule.deleteMany({ _id: { $in: conflictingSchedules.map((c) => c._id) } });
      } else {
        const existing = conflictingSchedules[0];
        return res.status(409).json({
          success: false,
          conflict: true,
          conflictingSchedule: {
            _id: existing._id,
            name: existing.name,
            grade: existing.grade,
            shift: existing.shift,
            dayOfWeek: existing.dayOfWeek,
            startTime: existing.startTime,
            endTime: existing.endTime,
          },
          message: `⚠️ በዚህ ቀንና ሰዓት (${existing.startTime}-${existing.endTime}) ሌላ ተመሳሳይ መርሃ-ግብር («${existing.name || existing.grade}») አለ።`,
        });
      }
    }

    const { replaceExisting: _ignore, ...cleanBody } = req.body;
    const payload = {
      ...cleanBody,
      isCombinedSession: isComb,
    };

    if (Array.isArray(req.body.assignedTakers) && req.body.assignedTakers.length > 0) {
      const User = require('../../models/User');
      await User.updateMany(
        { _id: { $in: req.body.assignedTakers } },
        { $addToSet: { permissions: 'attendance:scan' } }
      ).catch(() => {});
    }

    const updated = await ClassSchedule.findByIdAndUpdate(
      id,
      payload,
      { new: true, runValidators: true }
    )
      .populate('assignedTakers', 'fullName email phone role')
      .populate('createdBy', 'fullName email role');

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Schedule not found.' });
    }

    res.json({ success: true, schedule: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.deleteSchedule = async (req, res) => {
  try {
    const { id } = req.params;
    await ClassSchedule.findByIdAndDelete(id);
    res.json({ success: true, message: 'Schedule deleted successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ============================================================================
// 7. ADMIN: SESSION MANAGEMENT (Reschedule, Cancel, Make-Up, Manual Override)
// ============================================================================
exports.getAllSessions = async (req, res) => {
  try {
    await autoCloseExpiredSessions();

    const { startDate, endDate, grade, status } = req.query;
    const filter = {};

    if (startDate && endDate) {
      filter.sessionDate = { $gte: startDate, $lte: endDate };
    } else if (startDate) {
      filter.sessionDate = { $gte: startDate };
    } else if (endDate) {
      filter.sessionDate = { $lte: endDate };
    }

    if (grade && grade !== 'all') {
      filter.grade = grade;
    }

    if (status && status !== 'all') {
      filter.status = status;
    }

    const sessions = await ClassSession.find(filter)
      .populate('assignedTakers', 'fullName email phone role roles')
      .populate('course', 'name')
      .populate('createdBy', 'fullName email role')
      .populate('openedBy', 'fullName')
      .populate('closedBy', 'fullName')
      .populate('cancelledBy', 'fullName')
      .populate({
        path: 'scheduleId',
        select: 'name createdBy',
        populate: { path: 'createdBy', select: 'fullName email role' },
      })
      .sort({ sessionDate: -1, startTime: 1 });

    res.json({ success: true, count: sessions.length, sessions });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createMakeUpSession = async (req, res) => {
  try {
    const {
      title,
      grade,
      studentType,
      shift,
      isCombinedSession,
      sessionType,
      targetGrades,
      targetStudentTypes,
      targetShifts,
      course,
      sessionDate,
      startTime,
      endTime,
      lateThresholdMinutes,
      earlyCheckInWindowMinutes,
      assignedTakers,
      location,
      notes,
    } = req.body;

    if (!grade || !sessionDate || !startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: 'Grade, Session Date, Start Time, and End Time are required.',
      });
    }

    const sType = studentType || (grade.toLowerCase().includes('batch') || grade.includes('ዙር') ? 'distance' : 'regular');
    const sShift = sType === 'distance' ? '' : (shift || 'weekend');
    const shiftLabel = sType === 'distance' ? 'የርቀት' : sShift === 'night' ? 'የማታ ፈረቃ' : 'የቀን ፈረቃ';
    const isComb = isCombinedSession || sessionType === 'assembly' || sessionType === 'holiday' || sessionType === 'combined';

    // 1. Enforce Shift-Day rule (Day/Weekend -> Sat/Sun only, Night -> Mon-Fri only)
    const dayOfWeek = getDayOfWeekFromDateString(sessionDate);
    const shiftRuleCheck = validateShiftDayRule({
      studentType: sType,
      shift: sShift,
      sessionType: sessionType || 'standard',
      dayOfWeek,
      startTime,
      endTime,
    });
    if (!shiftRuleCheck.valid) {
      return res.status(400).json({ success: false, message: shiftRuleCheck.message });
    }

    // 2. Prevent redundant / overlapping session on same date + overlapping time + same class/shift
    const conflictingSessions = await findConflictingSessions({
      sessionDate,
      startTime,
      endTime,
      grade,
      targetGrades: Array.isArray(targetGrades) ? targetGrades : [],
      studentType: sType,
      shift: sShift,
      isCombinedSession: isComb,
      sessionType: sessionType || 'standard',
    });

    if (conflictingSessions.length > 0) {
      if (req.body.replaceExisting === true) {
        const conflictIds = conflictingSessions.map((c) => c._id);
        await ClassSession.deleteMany({ _id: { $in: conflictIds } });
        await Attendance.deleteMany({ sessionId: { $in: conflictIds } });
      } else {
        const existing = conflictingSessions[0];
        return res.status(409).json({
          success: false,
          conflict: true,
          conflictingSession: {
            _id: existing._id,
            title: existing.title,
            grade: existing.grade,
            shift: existing.shift,
            sessionDate: existing.sessionDate,
            startTime: existing.startTime,
            endTime: existing.endTime,
            status: existing.status,
          },
          message: `⚠️ በ${existing.sessionDate} (${existing.startTime}-${existing.endTime}) ለዚህ ክፍል ቀድሞ የተፈጠረ ክፍለ-ጊዜ አለ («${existing.title || existing.grade}»)። ነባሩን መሰረዝ ወይም መተካት ያስፈልጋል።`,
        });
      }
    }

    const sessionPayload = {
      grade,
      studentType: sType,
      shift: sShift,
      isCombinedSession: isComb,
      sessionType: sessionType || 'standard',
      targetGrades: Array.isArray(targetGrades) ? targetGrades : [],
      targetStudentTypes: Array.isArray(targetStudentTypes) ? targetStudentTypes : [],
      targetShifts: Array.isArray(targetShifts) ? targetShifts : [],
    };
    const expectedCount = await Student.countDocuments(getExpectedStudentsQuery(sessionPayload));

    let defaultTitle = title;
    if (!defaultTitle) {
      if (sessionType === 'assembly') defaultTitle = 'ጠቅላላ ጉባኤ (All-School Assembly) - Session';
      else if (sessionType === 'holiday') defaultTitle = 'የበዓል መርሃ-ግብር (Spiritual Holiday) - Session';
      else if (isComb && Array.isArray(targetGrades) && targetGrades.length > 0) defaultTitle = `ጥምር ክፍሎች (${targetGrades.join(', ')}) - Session`;
      else defaultTitle = `${grade} (${shiftLabel}) - Make-Up Session`;
    }

    const session = await ClassSession.create({
      title: defaultTitle,
      scheduleId: null,
      grade,
      studentType: sType,
      shift: sShift,
      isCombinedSession: isComb,
      sessionType: sessionType || 'standard',
      targetGrades: Array.isArray(targetGrades) ? targetGrades : [],
      targetStudentTypes: Array.isArray(targetStudentTypes) ? targetStudentTypes : [],
      targetShifts: Array.isArray(targetShifts) ? targetShifts : [],
      course: course || null,
      sessionDate,
      startTime,
      endTime,
      lateThresholdMinutes: lateThresholdMinutes || 15,
      earlyCheckInWindowMinutes: earlyCheckInWindowMinutes || 20,
      status: 'scheduled',
      isMakeUp: true,
      assignedTakers: assignedTakers || [],
      createdBy: req.user._id,
      location: location || '',
      notes: notes || 'Ad-hoc make-up / special session',
      stats: { expectedCount, presentCount: 0, lateCount: 0, absentCount: 0, excusedCount: 0 },
    });

    if (Array.isArray(assignedTakers) && assignedTakers.length > 0) {
      const User = require('../../models/User');
      await User.updateMany(
        { _id: { $in: assignedTakers } },
        { $addToSet: { permissions: 'attendance:scan' } }
      ).catch(() => {});
    }

    const populatedSession = await ClassSession.findById(session._id)
      .populate('assignedTakers', 'fullName email phone role')
      .populate('createdBy', 'fullName email role');

    res.status(201).json({ success: true, session: populatedSession || session });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.rescheduleSession = async (req, res) => {
  try {
    const { id } = req.params;
    const { newDate, newStartTime, newEndTime, reason, replaceExisting } = req.body;

    const session = await ClassSession.findById(id);
    if (!session) {
      return res.status(404).json({ success: false, message: 'Session not found.' });
    }

    const targetDate = newDate || session.sessionDate;
    const targetStart = newStartTime || session.startTime;
    const targetEnd = newEndTime || session.endTime;

    // 1. Validate Shift-Day rule for targetDate
    const dayOfWeek = getDayOfWeekFromDateString(targetDate);
    const shiftRuleCheck = validateShiftDayRule({
      studentType: session.studentType,
      shift: session.shift,
      sessionType: session.sessionType,
      dayOfWeek,
      startTime: targetStart,
      endTime: targetEnd,
    });
    if (!shiftRuleCheck.valid) {
      return res.status(400).json({ success: false, message: shiftRuleCheck.message });
    }

    // 2. Prevent overlapping session on targetDate + target time
    const conflictingSessions = await findConflictingSessions(
      {
        sessionDate: targetDate,
        startTime: targetStart,
        endTime: targetEnd,
        grade: session.grade,
        targetGrades: session.targetGrades,
        studentType: session.studentType,
        shift: session.shift,
        isCombinedSession: session.isCombinedSession,
        sessionType: session.sessionType,
      },
      session._id
    );

    if (conflictingSessions.length > 0) {
      if (replaceExisting === true) {
        const conflictIds = conflictingSessions.map((c) => c._id);
        await ClassSession.deleteMany({ _id: { $in: conflictIds } });
        await Attendance.deleteMany({ sessionId: { $in: conflictIds } });
      } else {
        const existing = conflictingSessions[0];
        return res.status(409).json({
          success: false,
          conflict: true,
          conflictingSession: {
            _id: existing._id,
            title: existing.title,
            grade: existing.grade,
            sessionDate: existing.sessionDate,
            startTime: existing.startTime,
            endTime: existing.endTime,
          },
          message: `⚠️ በ${existing.sessionDate} (${existing.startTime}-${existing.endTime}) ቀድሞ የተፈጠረ ክፍለ-ጊዜ አለ («${existing.title || existing.grade}»)። ነባሩን መሰረዝ ወይም መተካት ያስፈልጋል።`,
        });
      }
    }

    const oldDate = session.sessionDate;
    const oldTime = `${session.startTime}-${session.endTime}`;
    if (newDate) {
      session.rescheduledToDate = newDate;
      session.sessionDate = newDate;
    }
    if (newStartTime) {
      session.startTime = newStartTime;
      session.rescheduledToTime = newStartTime;
    }
    if (newEndTime) session.endTime = newEndTime;
    session.notes = `${session.notes ? session.notes + ' | ' : ''}Rescheduled from ${oldDate} (${oldTime}). Reason: ${reason || 'N/A'}`;
    session.status = 'rescheduled';
    await session.save();

    res.json({ success: true, message: 'Session rescheduled successfully.', session });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.reopenSession = async (req, res) => {
  try {
    const { id } = req.params;
    const { removeAutoAbsents = true } = req.body || {};

    const session = await ClassSession.findById(id);
    if (!session) {
      return res.status(404).json({ success: false, message: 'ክፍለ-ጊዜው አልተገኘም።' });
    }

    if (session.status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'የተሰረዘ ክፍለ-ጊዜን እንደገና መክፈት አይቻልም።' });
    }

    let removedAutoAbsentsCount = 0;
    if (removeAutoAbsents) {
      const delRes = await Attendance.deleteMany({
        sessionId: session._id,
        status: 'Absent',
        scanMethod: 'auto_absent_on_close',
      });
      removedAutoAbsentsCount = delRes.deletedCount || 0;
    }

    const [expectedCount, presentCount, lateCount, absentCount, excusedCount] = await Promise.all([
      Student.countDocuments(getExpectedStudentsQuery(session)),
      Attendance.countDocuments({ sessionId: session._id, status: 'Present' }),
      Attendance.countDocuments({ sessionId: session._id, status: 'Late' }),
      Attendance.countDocuments({ sessionId: session._id, status: 'Absent' }),
      Attendance.countDocuments({ sessionId: session._id, status: 'Excused' }),
    ]);

    session.status = 'open';
    session.closedAt = null;
    session.closedBy = null;
    session.openedBy = req.user._id;
    session.stats = {
      expectedCount,
      presentCount,
      lateCount,
      absentCount,
      excusedCount,
    };
    await session.save();

    res.json({
      success: true,
      message: `✅ ክፍለ-ጊዜው እንደገና ተከፍቷል።${removedAutoAbsentsCount > 0 ? ` ${removedAutoAbsentsCount} በራስ-ሰር የተመዘገቡ ቀሪዎች ተነስተዋል።` : ''}`,
      session,
      removedAutoAbsentsCount,
    });
  } catch (err) {
    console.error('reopenSession error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.cancelSession = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const session = await ClassSession.findById(id);
    if (!session) {
      return res.status(404).json({ success: false, message: 'Session not found.' });
    }

    session.status = 'cancelled';
    session.cancelledAt = new Date();
    session.cancelledBy = req.user._id;
    session.cancellationReason = reason || 'Cancelled by administrator';
    session.stats = {
      expectedCount: session.stats?.expectedCount || 0,
      presentCount: 0,
      lateCount: 0,
      absentCount: 0,
      excusedCount: 0,
    };
    await session.save();

    // Purge any attendance/absent records already linked to this cancelled session so students are truly NOT penalized
    await Attendance.deleteMany({ sessionId: session._id });

    res.json({
      success: true,
      message: 'Session cancelled. Students will NOT be penalized with absences.',
      session,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.deleteSession = async (req, res) => {
  try {
    const { id } = req.params;
    const session = await ClassSession.findById(id);
    if (!session) {
      return res.status(404).json({ success: false, message: 'ክፍለ-ጊዜው አልተገኘም' });
    }

    await ClassSession.findByIdAndDelete(id);
    // Also remove associated attendance records so they don't count towards held sessions
    await Attendance.deleteMany({ sessionId: id });

    res.json({
      success: true,
      message: 'ክፍለ-ጊዜው እና የተያያዙ መረጃዎች በቋሚነት ተሰርዘዋል',
    });
  } catch (err) {
    console.error('deleteSession error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// ============================================================================
// 8. GET AVAILABLE ATTENDANCE TAKERS (Teachers + Multi-Role Students + Ushers)
// ============================================================================
exports.getAvailableTakers = async (req, res) => {
  try {
    const Teacher = require('../../models/Teacher');
    const Student = require('../../models/Student');
    const User = require('../../models/User');

    // 1. Fetch Teachers
    const teachers = await Teacher.find({ isActive: { $ne: false } })
      .populate('userId', 'fullName email phone role roles permissions')
      .lean();

    // 2. Fetch users who are:
    // a) Users with role/roles 'teacher'
    // b) Users with attendance scan permission
    // c) Students with multiple roles (roles.length > 1 or have other roles)
    // d) Staff members
    const eligibleUsers = await User.find({
      status: { $in: ['approved', 'active', 'created'] },
      $or: [
        { role: 'teacher' },
        { roles: 'teacher' },
        { permissions: 'attendance:scan' },
        { permissions: '*' },
        { permissions: 'attendance:*' },
        { 'roles.1': { $exists: true } }, // Has at least 2 roles in array
      ],
    })
      .select('fullName email phone role roles permissions studentProfileId')
      .lean();

    // Student profile details (to get grade, studentId for students)
    const eligibleUserIds = eligibleUsers.map((u) => u._id);
    const studentRecords = await Student.find({
      userId: { $in: eligibleUserIds },
    })
      .select('studentId firstName lastName grade shift userId')
      .lean();

    const studentMap = new Map();
    studentRecords.forEach((s) => {
      if (s.userId) studentMap.set(s.userId.toString(), s);
    });

    const takerMap = new Map();

    // Add Teachers first
    for (const t of teachers) {
      const u = t.userId || {};
      const userIdStr = (u._id || t._id).toString();
      const name = t.fullName || u.fullName || 'መምህር';
      takerMap.set(userIdStr, {
        userId: u._id || t._id,
        _id: u._id || t._id,
        teacherDocId: t._id,
        fullName: name,
        phone: t.phone || u.phone || '',
        email: t.email || u.email || '',
        role: 'teacher',
        roles: u.roles || ['teacher'],
        type: 'teacher',
        label: `${name} (መምህር)`,
      });
    }

    // Add Eligible Users (Multi-role students, Staff, Ushers)
    for (const u of eligibleUsers) {
      const userIdStr = u._id.toString();
      const studentRec = studentMap.get(userIdStr);
      const isStudent = u.role === 'student' || (Array.isArray(u.roles) && u.roles.includes('student')) || !!studentRec;
      const isMultiRole = Array.isArray(u.roles) && u.roles.length > 1;
      const hasScanPerm = (u.permissions || []).includes('attendance:scan') || (u.permissions || []).includes('*');

      // Skip if already in map as teacher
      if (takerMap.has(userIdStr)) {
        continue;
      }

      if (isStudent && (isMultiRole || hasScanPerm)) {
        const gradeStr = studentRec?.grade ? ` | ${studentRec.grade}` : '';
        const codeStr = studentRec?.studentId ? ` [${studentRec.studentId}]` : '';
        takerMap.set(userIdStr, {
          userId: u._id,
          _id: u._id,
          fullName: u.fullName,
          phone: u.phone || '',
          email: u.email || '',
          role: u.role,
          roles: u.roles || [u.role],
          grade: studentRec?.grade || '',
          studentId: studentRec?.studentId || '',
          type: 'student_multi',
          hasScanPermission: hasScanPerm,
          label: `${u.fullName} (ተማሪ - ባለብዙ ሚና${gradeStr}${codeStr})`,
        });
      } else if (u.role === 'staff' || (Array.isArray(u.roles) && u.roles.includes('staff')) || hasScanPerm) {
        takerMap.set(userIdStr, {
          userId: u._id,
          _id: u._id,
          fullName: u.fullName,
          phone: u.phone || '',
          email: u.email || '',
          role: u.role,
          roles: u.roles || [u.role],
          type: 'staff',
          hasScanPermission: hasScanPerm,
          label: `${u.fullName} (${u.role === 'staff' ? 'አስተባባሪ / ሰራተኛ' : u.role})`,
        });
      }
    }

    const takers = Array.from(takerMap.values());
    res.json({
      success: true,
      count: takers.length,
      takers,
    });
  } catch (err) {
    console.error('getAvailableTakers error:', err);
    res.status(500).json({ success: false, message: err.message, takers: [] });
  }
};

// ============================================================================
// BULK MARK SESSION ATTENDANCE (Unmarked or Selected Students)
// ============================================================================
exports.bulkMarkSessionAttendance = async (req, res) => {
  try {
    const { id } = req.params;
    const { studentIds, status = 'Present', excuseReason = '', onlyUnmarked = false } = req.body;

    const allowedStatuses = ['Present', 'Late', 'Excused', 'Absent'];
    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({ success: false, message: 'ትክክለኛ የመገኘት ሁኔታ ይምረጡ (Invalid status)' });
    }

    const session = await ClassSession.findById(id);
    if (!session) {
      return res.status(404).json({ success: false, message: 'ክፍለ-ጊዜው አልተገኘም (Session not found)' });
    }

    if (!isTakerAuthorized(req.user, session)) {
      return res.status(403).json({ success: false, message: 'ለዚህ ክፍለ-ጊዜ ተገኝነት የመመዝገብ ፈቃድ የለዎትም' });
    }

    if (session.status === 'cancelled') {
      return res.status(400).json({ success: false, message: 'የተሰረዘ ክፍለ-ጊዜ ላይ ተገኝነት መመዝገብ አይቻልም' });
    }

    // Resolve target students: either explicitly provided IDs or all expected students for this session
    let targetStudents = [];
    if (Array.isArray(studentIds) && studentIds.length > 0) {
      const validIds = studentIds.filter((sid) => mongoose.Types.ObjectId.isValid(sid));
      targetStudents = await Student.find({ _id: { $in: validIds } }).lean();
    } else {
      targetStudents = await Student.find(getExpectedStudentsQuery(session)).lean();
    }

    if (targetStudents.length === 0) {
      return res.status(200).json({
        success: true,
        updatedCount: 0,
        createdCount: 0,
        sessionStats: session.stats,
        message: 'ምንም የሚመዘገብ ተማሪ አልተገኘም',
      });
    }

    const existingRecords = await Attendance.find({
      sessionId: session._id,
      student: { $in: targetStudents.map((s) => s._id) },
    });
    const existingByStudent = new Map(existingRecords.map((r) => [r.student.toString(), r]));

    const now = new Date();
    const sessionDateObj = new Date(`${session.sessionDate}T12:00:00.000+03:00`);
    const month = now.getMonth();
    const year = now.getFullYear();
    const academicYear = month >= 5 && month <= 11 ? `${year}/${year + 1}` : `${year - 1}/${year}`;
    const semester = month >= 5 && month <= 11 ? 'First' : 'Second';

    let createdCount = 0;
    let updatedCount = 0;

    for (const stu of targetStudents) {
      const existing = existingByStudent.get(stu._id.toString());
      if (existing) {
        if (onlyUnmarked) continue;
        existing.status = status;
        if (excuseReason) {
          existing.excuseReason = excuseReason;
          existing.note = excuseReason;
        }
        existing.scanMethod = 'manual_override';
        existing.recordedBy = req.user._id;
        await existing.save();
        updatedCount++;
      } else {
        await Attendance.create({
          sessionId: session._id,
          session: session.title || session.grade || 'Session',
          student: stu._id,
          studentProfileId: stu.studentProfileId || null,
          course: session.course || null,
          studentName: getStudentFullName(stu),
          grade: stu.grade || stu.batch || session.grade || '',
          studentType: stu.studentType || 'regular',
          shift: stu.shift || session.shift || '',
          teacher: req.user._id,
          teacherName: req.user.fullName || '',
          date: Number.isNaN(sessionDateObj.getTime()) ? now : sessionDateObj,
          checkInTime: now,
          scannedAt: now,
          scanMethod: 'manual_override',
          status,
          excuseReason: excuseReason || '',
          note: excuseReason || '',
          recordedBy: req.user._id,
          academicYear,
          semester,
        });
        createdCount++;
      }
    }

    // Recalculate accurate session stats
    const [expectedCount, presentCount, lateCount, absentCount, excusedCount] = await Promise.all([
      Student.countDocuments(getExpectedStudentsQuery(session)),
      Attendance.countDocuments({ sessionId: session._id, status: 'Present' }),
      Attendance.countDocuments({ sessionId: session._id, status: 'Late' }),
      Attendance.countDocuments({ sessionId: session._id, status: 'Absent' }),
      Attendance.countDocuments({ sessionId: session._id, status: 'Excused' }),
    ]);

    session.stats = { expectedCount, presentCount, lateCount, absentCount, excusedCount };
    await session.save();

    const totalAffected = createdCount + updatedCount;
    const statusAm =
      status === 'Present'
        ? 'ተገኝቷል'
        : status === 'Late'
        ? 'ዘግይቷል'
        : status === 'Excused'
        ? 'በፈቃድ'
        : 'አልተገኘም';

    res.json({
      success: true,
      createdCount,
      updatedCount,
      totalAffected,
      sessionStats: session.stats,
      message: `✅ ${totalAffected} ተማሪዎች «${statusAm}» ተብለው በተሳካ ሁኔታ ተመዝግበዋል!`,
    });
  } catch (err) {
    console.error('bulkMarkSessionAttendance error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
};

// Helper: Day names
function getDayName(dayIndex) {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[dayIndex] || 'Weekly';
}
