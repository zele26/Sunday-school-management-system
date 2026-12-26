'use client';

// src/features/admin/AttendanceManagement.jsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  Calendar,
  Search,
  QrCode,
  Users,
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  FileSpreadsheet,
  Download,
  Filter,
  Check,
  X,
  UserCheck,
  UserX,
  Sparkles,
  ArrowRight,
  BookOpen,
  GraduationCap,
  RefreshCw,
  Edit2,
  Trash2,
  Phone,
  Zap,
  Plus,
  Play,
  Square,
  ShieldAlert,
  CalendarCheck,
  CalendarX,
  Sliders,
  RotateCcw,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { formatEthiopianDate, getEthiopianLocalDateString } from '../../utils/ethiopianDate';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { PageHeader, Card, Button, Badge } from '../../components/ui';
import { FadeIn, MotionCard } from '../../components/motion';
import { toast } from '../../utils/toast';

const GRADE_OPTIONS = [
  { value: 'Grade 7', label: '7ኛ ክፍል' },
  { value: 'Grade 8', label: '8ኛ ክፍል' },
  { value: 'Grade 9', label: '9ኛ ክፍል' },
  { value: 'Grade 10', label: '10ኛ ክፍል' },
  { value: 'Grade 11', label: '11ኛ ክፍል' },
  { value: 'Grade 12', label: '12ኛ ክፍል' },
  { value: 'Batch 1', label: 'ዙር 1 (የርቀት)' },
  { value: 'Batch 2', label: 'ዙር 2 (የርቀት)' },
];

const DAYS_OF_WEEK = [
  { value: 0, labelAm: 'እሑድ (Sunday)', labelEn: 'Sunday' },
  { value: 1, labelAm: 'ሰኞ (Monday)', labelEn: 'Monday' },
  { value: 2, labelAm: 'ማክሰኞ (Tuesday)', labelEn: 'Tuesday' },
  { value: 3, labelAm: 'ረቡዕ (Wednesday)', labelEn: 'Wednesday' },
  { value: 4, labelAm: 'ሐሙስ (Thursday)', labelEn: 'Thursday' },
  { value: 5, labelAm: 'ዓርብ (Friday)', labelEn: 'Friday' },
  { value: 6, labelAm: 'ቅዳሜ (Saturday)', labelEn: 'Saturday' },
];

// Return valid days of week for a shift:
// - Day / Weekend ('weekend') -> Sat (6) & Sun (0)
// - Night ('night')           -> Mon (1) to Fri (5)
// - Distance / Assembly / Holiday / All -> all 7 days
const getAllowedDaysForForm = ({ studentType, shift, sessionType }) => {
  if (
    studentType === 'distance' ||
    studentType === 'all' ||
    sessionType === 'assembly' ||
    sessionType === 'holiday' ||
    !shift ||
    shift === 'all'
  ) {
    return DAYS_OF_WEEK;
  }
  if (shift === 'weekend') {
    return DAYS_OF_WEEK.filter((d) => d.value === 0 || d.value === 6);
  }
  if (shift === 'night') {
    return DAYS_OF_WEEK.filter((d) => d.value >= 1 && d.value <= 5);
  }
  return DAYS_OF_WEEK;
};

// Validate a YYYY-MM-DD date against the shift-day rule
const getShiftDateValidationError = ({ dateStr, studentType, shift, sessionType }) => {
  if (!dateStr) return null;
  if (
    studentType === 'distance' ||
    studentType === 'all' ||
    sessionType === 'assembly' ||
    sessionType === 'holiday' ||
    !shift ||
    shift === 'all'
  ) {
    return null;
  }
  const d = new Date(`${dateStr}T12:00:00+03:00`);
  if (Number.isNaN(d.getTime())) return null;
  const day = d.getDay();
  const dayName = DAYS_OF_WEEK.find((x) => x.value === day)?.labelAm || '';
  if (shift === 'weekend' && day !== 0 && day !== 6) {
    return `⚠️ የቀን / ቅዳሜና እሁድ (Weekend) ክፍል የሚኖረው ቅዳሜ እና እሁድ ብቻ ነው! የተመረጠው ቀን ${dayName} ነው።`;
  }
  if (shift === 'night' && (day === 0 || day === 6)) {
    return `⚠️ የማታ ፈረቃ (Night) ክፍል የሚኖረው ከሰኞ እስከ ዓርብ ብቻ ነው! የተመረጠው ቀን ${dayName} ነው።`;
  }
  return null;
};

// Validate HH:MM time range (endTime must be strictly after startTime)
const getTimeRangeValidationError = (startTime, endTime) => {
  if (!startTime || !endTime) return null;
  const [sh, sm] = String(startTime).split(':').map(Number);
  const [eh, em] = String(endTime).split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return null;
  if (sh * 60 + sm >= eh * 60 + em) {
    return `⚠️ የመጀመሪያ ሰዓት (${startTime}) ከማብቂያ ሰዓት (${endTime}) በፊት መሆን አለበት!`;
  }
  return null;
};

// Convert 24-hour Gregorian HH:MM into Ethiopian local clock label to prevent 12:00 vs 18:00 mistakes
const formatEthiopianClockPreview = (hhmm) => {
  if (!hhmm || !String(hhmm).includes(':')) return '';
  const [h, m] = String(hhmm).split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return '';
  const ethHourRaw = (h + 18) % 12;
  const ethHour = ethHourRaw === 0 ? 12 : ethHourRaw;
  const mm = String(m).padStart(2, '0');
  let period = 'ቀን';
  if (h >= 6 && h < 12) period = 'ጠዋት';
  else if (h >= 12 && h < 18) period = 'ከሰዓት';
  else if (h >= 18 && h < 22) period = 'ማታ';
  else period = 'ሌሊት';
  return `${period} ${ethHour}:${mm} (በኢትዮጵያ ሰዓት)`;
};

// Warn when a Night shift class is entered before 16:00 (commonly caused by typing Ethiopian 12:00 instead of 18:00)
const getNightShiftTimeWarning = (shift, startTime) => {
  if (shift !== 'night' || !startTime || !String(startTime).includes(':')) return null;
  const [h] = String(startTime).split(':').map(Number);
  if (Number.isNaN(h) || h >= 16) return null;
  return `💡 ማሳሰቢያ፡ ${startTime} በፈረንጅ ሰዓት «${formatEthiopianClockPreview(startTime)}» ነው! የማታ 12:00 ለማስገባት 18:00 (11:00 ለማስገባት 17:00) ይምረጡ።`;
};

const AttendanceManagement = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('today'); // 'today' | 'schedules' | 'sessions' | 'rollcall' | 'single'

  // --- TAB 1: TODAY'S LIVE OVERVIEW ---
  const [todayDate, setTodayDate] = useState(() => getEthiopianLocalDateString());
  const [todayRecords, setTodayRecords] = useState([]);
  const [todayLoading, setTodayLoading] = useState(true);
  const [todaySearch, setTodaySearch] = useState('');
  const [todayStatusFilter, setTodayStatusFilter] = useState('all');
  const [editingTodayRecord, setEditingTodayRecord] = useState(null);
  const [editTodayStatus, setEditTodayStatus] = useState('Present');
  const [editTodayNote, setEditTodayNote] = useState('');
  const [isUpdatingRecord, setIsUpdatingRecord] = useState(false);

  // --- TAB 2: RECURRING TIMETABLES (ClassSchedule) ---
  const [schedules, setSchedules] = useState([]);
  const [schedulesLoading, setSchedulesLoading] = useState(false);
  const [teachersList, setTeachersList] = useState([]);
  const [availableTakers, setAvailableTakers] = useState([]);
  const [takersLoading, setTakersLoading] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [scheduleForm, setScheduleForm] = useState({
    name: '',
    grade: 'Grade 8',
    studentType: 'regular',
    shift: 'weekend',
    isCombinedSession: false,
    sessionType: 'standard',
    targetGrades: [],
    targetStudentTypes: ['regular'],
    targetShifts: ['weekend'],
    dayOfWeek: 0,
    startTime: '17:00',
    endTime: '19:00',
    lateThresholdMinutes: 15,
    assignedTakers: [],
    location: '',
    notes: '',
  });

  // --- TAB 3: CLASS SESSIONS & CALENDAR ---
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionFilterGrade, setSessionFilterGrade] = useState('all');
  const [sessionFilterStatus, setSessionFilterStatus] = useState('all');
  const [sessionStartDate, setSessionStartDate] = useState(() => getEthiopianLocalDateString());
  const [sessionEndDate, setSessionEndDate] = useState('');
  const [selectedSessionForRoster, setSelectedSessionForRoster] = useState(null);
  const [sessionRoster, setSessionRoster] = useState([]);
  const [sessionRosterLoading, setSessionRosterLoading] = useState(false);
  const [sessionRosterStatusFilter, setSessionRosterStatusFilter] = useState('all');
  const [isBulkMarkingSession, setIsBulkMarkingSession] = useState(false);

  // Reschedule & Cancel & Makeup Modals
  const [rescheduleModalSession, setRescheduleModalSession] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleStartTime, setRescheduleStartTime] = useState('');
  const [rescheduleEndTime, setRescheduleEndTime] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');

  const [cancelModalSession, setCancelModalSession] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  const [showMakeupModal, setShowMakeupModal] = useState(false);
  const [makeupForm, setMakeupForm] = useState({
    title: '',
    grade: 'Grade 8',
    studentType: 'regular',
    shift: 'weekend',
    isCombinedSession: false,
    sessionType: 'standard',
    targetGrades: [],
    targetStudentTypes: ['regular'],
    targetShifts: ['weekend'],
    sessionDate: getEthiopianLocalDateString(),
    startTime: '17:00',
    endTime: '19:00',
    lateThresholdMinutes: 15,
    assignedTakers: [],
    location: '',
    notes: '',
  });

  // --- TAB 4: CLASS ROLL CALL ---
  const [selectedGrade, setSelectedGrade] = useState('Grade 10');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [rollCallDate, setRollCallDate] = useState(() => getEthiopianLocalDateString());
  const [courses, setCourses] = useState([]);
  const [roster, setRoster] = useState([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterStatuses, setRosterStatuses] = useState({});
  const [rosterReasons, setRosterReasons] = useState({});
  const [isSubmittingRoster, setIsSubmittingRoster] = useState(false);
  const [isAutoFinalizing, setIsAutoFinalizing] = useState(false);
  const [rosterMessage, setRosterMessage] = useState(null);

  // Excuse modal state
  const [excuseModalStudent, setExcuseModalStudent] = useState(null);
  const [excuseReasonInput, setExcuseReasonInput] = useState('');

  // --- TAB 5: QUICK SINGLE CHECK-IN ---
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [singleStatus, setSingleStatus] = useState('Present');
  const [singleExcuseReason, setSingleExcuseReason] = useState('');
  const [singleCourseId, setSingleCourseId] = useState('');
  const [singleDate, setSingleDate] = useState(() => getEthiopianLocalDateString());
  const [singleSessionId, setSingleSessionId] = useState('');
  const [singleSubmitting, setSingleSubmitting] = useState(false);
  const [singleFeedback, setSingleFeedback] = useState(null);
  const [availableSessionsForDate, setAvailableSessionsForDate] = useState([]);
  const [sessionsLoadingForDate, setSessionsLoadingForDate] = useState(false);

  // Session Roster quick student search
  const [rosterStudentSearch, setRosterStudentSearch] = useState('');
  const [rosterSearchResults, setRosterSearchResults] = useState([]);
  const [isSearchingRoster, setIsSearchingRoster] = useState(false);

  // 1. Initial Load
  useEffect(() => {
    fetchCourses();
    fetchTakers();
  }, []);

  const fetchCourses = async () => {
    try {
      const res = await apiFetch('/api/education/courses');
      if (res.ok) {
        const data = await res.json();
        setCourses(Array.isArray(data) ? data : data.courses || []);
      }
    } catch (err) {}
  };

  const fetchTakers = async () => {
    setTakersLoading(true);
    try {
      const res = await apiFetch('/api/education/attendance/available-takers');
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.takers) ? data.takers : [];
        setAvailableTakers(list);
        setTeachersList(list.filter((t) => t.type === 'teacher'));
      } else {
        await fetchTeachersFallback();
      }
    } catch (err) {
      console.warn('fetchTakers error, using fallback:', err);
      await fetchTeachersFallback();
    } finally {
      setTakersLoading(false);
    }
  };

  const fetchTeachersFallback = async () => {
    try {
      const res = await apiFetch('/api/admin/teachers');
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : data.teachers || [];
        setTeachersList(list);
        setAvailableTakers(
          list.map((t) => ({
            userId: t.userId?._id || t.userId || t._id,
            _id: t.userId?._id || t.userId || t._id,
            fullName: t.fullName,
            phone: t.phone,
            role: 'teacher',
            type: 'teacher',
            label: `${t.fullName} (መምህር)`,
          }))
        );
      }
    } catch (err) {}
  };

  const fetchTodayAttendance = useCallback(async (dateOverride) => {
    const targetDate = typeof dateOverride === 'string' && dateOverride ? dateOverride : todayDate;
    setTodayLoading(true);
    try {
      const res = await apiFetch(`/api/admin/attendance/report?startDate=${targetDate}&endDate=${targetDate}`);
      if (res.ok) {
        const data = await res.json();
        setTodayRecords(data.attendances || []);
      }
    } catch (err) {
      console.warn('Error loading today attendance:', err);
    } finally {
      setTodayLoading(false);
    }
  }, [todayDate]);

  useEffect(() => {
    fetchTodayAttendance(todayDate);
  }, [todayDate, fetchTodayAttendance]);

  const handleSaveTodayRecordEdit = async () => {
    if (!editingTodayRecord) return;
    setIsUpdatingRecord(true);
    try {
      const res = await apiFetch(`/api/admin/attendance/${editingTodayRecord._id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: editTodayStatus,
          note: editTodayNote,
          excuseReason: editTodayNote,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success('የተማሪው የተገኝነት ሁኔታ ተስተካክሏል');
        setEditingTodayRecord(null);
        fetchTodayAttendance(todayDate);
      } else {
        toast.error(data.message || 'ማስተካከል አልተቻለም');
      }
    } catch (err) {
      toast.error('የኔትወርክ ስህተት አጋጥሟል');
    } finally {
      setIsUpdatingRecord(false);
    }
  };

  const handleDeleteTodayRecord = async (record) => {
    if (!window.confirm(`የ${record.studentName} የመገኘት መዝገብን መሰረዝ እርግጠኛ ነዎት?`)) return;
    try {
      const res = await apiFetch(`/api/admin/attendance/${record._id}`, { method: 'DELETE' });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success('መዝገቡ ተሰርዟል');
        fetchTodayAttendance(todayDate);
      } else {
        toast.error(data.message || 'መሰረዝ አልተቻለም');
      }
    } catch (err) {
      toast.error('የኔትወርክ ስህተት አጋጥሟል');
    }
  };

  // 2. Fetch Recurring Schedules
  const fetchSchedules = useCallback(async () => {
    setSchedulesLoading(true);
    try {
      const res = await apiFetch('/api/education/attendance/schedules');
      if (res.ok) {
        const data = await res.json();
        setSchedules(data.schedules || []);
      }
    } catch (err) {
      toast.error('Failed to load schedules');
    } finally {
      setSchedulesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'schedules') fetchSchedules();
  }, [activeTab, fetchSchedules]);

  // 3. Fetch Class Sessions
  const fetchSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const params = new URLSearchParams();
      if (sessionStartDate) params.append('startDate', sessionStartDate);
      if (sessionEndDate) params.append('endDate', sessionEndDate);
      if (sessionFilterGrade !== 'all') params.append('grade', sessionFilterGrade);
      if (sessionFilterStatus !== 'all') params.append('status', sessionFilterStatus);

      const res = await apiFetch(`/api/education/attendance/sessions?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions || []);
      }
    } catch (err) {
      toast.error('Failed to load class sessions');
    } finally {
      setSessionsLoading(false);
    }
  }, [sessionStartDate, sessionEndDate, sessionFilterGrade, sessionFilterStatus]);

  useEffect(() => {
    if (activeTab === 'sessions') fetchSessions();
  }, [activeTab, fetchSessions]);

  // Handle Save / Edit Schedule (with duplicate conflict -> replace option)
  const submitSchedulePayload = async (replaceExisting = false) => {
    const endpoint = editingSchedule
      ? `/api/education/attendance/schedules/${editingSchedule._id}`
      : '/api/education/attendance/schedules';
    const method = editingSchedule ? 'PUT' : 'POST';

    const res = await apiFetch(endpoint, {
      method,
      body: JSON.stringify({ ...scheduleForm, replaceExisting }),
    });

    const data = await res.json();
    if (res.ok && data.success) {
      toast.success(
        replaceExisting
          ? 'ነባሩ መርሃ-ግብር ተሰርዞ በአዲሱ ተተክቷል!'
          : editingSchedule
          ? 'መርሃ-ግብሩ ተስተካክሏል'
          : 'አዲስ ሳምንታዊ መርሃ-ግብር ተመዝግቧል'
      );
      setShowScheduleModal(false);
      setEditingSchedule(null);
      fetchSchedules();
      return;
    }

    if (res.status === 409 && data.conflict && !replaceExisting) {
      const existing = data.conflictingSchedule;
      const confirmReplace = window.confirm(
        `${data.message}\n\nነባሩን መርሃ-ግብር («${existing?.name || existing?.grade}» ${existing?.startTime}-${existing?.endTime}) አጥፍተው በአዲሱ መተካት ይፈልጋሉ?`
      );
      if (confirmReplace) {
        await submitSchedulePayload(true);
      }
      return;
    }

    toast.error(data.message || 'ስህተት ተፈጥሯል');
  };

  const handleSaveSchedule = async (e) => {
    e.preventDefault();
    const timeErr = getTimeRangeValidationError(scheduleForm.startTime, scheduleForm.endTime);
    if (timeErr) {
      toast.error(timeErr);
      return;
    }
    try {
      await submitSchedulePayload(false);
    } catch (err) {
      toast.error('የኔትወርክ ስህተት ተፈጥሯል');
    }
  };

  const handleDeleteSchedule = async (id) => {
    if (!window.confirm('ይህን ሳምንታዊ መርሃ-ግብር መሰረዝ እርግጠኛ ነዎት?')) return;
    try {
      const res = await apiFetch(`/api/education/attendance/schedules/${id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('መርሃ-ግብሩ ተሰርዟል');
        fetchSchedules();
      }
    } catch (err) {
      toast.error('ስህተት ተፈጥሯል');
    }
  };

  // Handle Reschedule Session (with shift-day validation + conflict replace prompt)
  const submitReschedule = async (replaceExisting = false) => {
    if (!rescheduleModalSession) return;
    const res = await apiFetch(`/api/education/attendance/sessions/${rescheduleModalSession._id}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify({
        newDate: rescheduleDate,
        newStartTime: rescheduleStartTime,
        newEndTime: rescheduleEndTime,
        reason: rescheduleReason,
        replaceExisting,
      }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      toast.success(replaceExisting ? 'ነባሩ ተሰርዞ ክፍለ-ጊዜው ተቀይሯል' : 'ክፍለ-ጊዜው ወደ ሌላ ቀን/ሰዓት ተቀይሯል');
      setRescheduleModalSession(null);
      fetchSessions();
      return;
    }
    if (res.status === 409 && data.conflict && !replaceExisting) {
      const existing = data.conflictingSession;
      const confirmReplace = window.confirm(
        `${data.message}\n\nነባሩን ክፍለ-ጊዜ («${existing?.title || existing?.grade}» ${existing?.sessionDate} ${existing?.startTime}-${existing?.endTime}) አጥፍተው መተካት ይፈልጋሉ?`
      );
      if (confirmReplace) {
        await submitReschedule(true);
      }
      return;
    }
    toast.error(data.message || 'ስህተት ተፈጥሯል');
  };

  const handleExecuteReschedule = async () => {
    if (!rescheduleModalSession) return;
    const dateErr = getShiftDateValidationError({
      dateStr: rescheduleDate,
      studentType: rescheduleModalSession.studentType,
      shift: rescheduleModalSession.shift,
      sessionType: rescheduleModalSession.sessionType,
    });
    if (dateErr) {
      toast.error(dateErr);
      return;
    }
    const timeErr = getTimeRangeValidationError(rescheduleStartTime, rescheduleEndTime);
    if (timeErr) {
      toast.error(timeErr);
      return;
    }
    try {
      await submitReschedule(false);
    } catch (err) {
      toast.error('የኔትወርክ ስህተት');
    }
  };

  // Handle Reopen Closed Session
  const handleReopenSession = async (sess) => {
    const confirmMsg = `ይህን የተዘጋ ክፍለ-ጊዜ (${sess.title || sess.grade}) እንደገና መክፈት ይፈልጋሉ?\n\nበራስ-ሰር የተመዘገቡ ቀሪዎች (Auto-Absent) ተነስተው እንደገና መቃኘት ይቻላል።`;
    if (!window.confirm(confirmMsg)) return;
    try {
      const res = await apiFetch(`/api/education/attendance/sessions/${sess._id}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ removeAutoAbsents: true }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || 'ክፍለ-ጊዜው እንደገና ተከፍቷል');
        fetchSessions();
        fetchTodayAttendance(todayDate);
      } else {
        toast.error(data.message || 'ክፍለ-ጊዜውን እንደገና መክፈት አልተቻለም');
      }
    } catch (err) {
      toast.error('የኔትወርክ ስህተት አጋጥሟል');
    }
  };

  // Handle Cancel Session
  const handleExecuteCancel = async () => {
    if (!cancelModalSession) return;
    try {
      const res = await apiFetch(`/api/education/attendance/sessions/${cancelModalSession._id}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({ reason: cancelReason }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success('ክፍለ-ጊዜው ተሰርዟል (ተማሪዎች ሳይቀጡ)');
        setCancelModalSession(null);
        fetchSessions();
      } else {
        toast.error(data.message || 'ስህተት ተፈጥሯል');
      }
    } catch (err) {
      toast.error('የኔትወርክ ስህተት');
    }
  };

  // Handle Delete Session Permanently
  const handleDeleteSession = async (sess) => {
    const confirmMsg = `እርግጠኛ ነዎት ይህን ክፍለ-ጊዜ በቋሚነት መሰረዝ ይፈልጋሉ?\n• ክፍል፦ ${sess.grade}\n• ቀን፦ ${sess.sessionDate}\n• ርዕስ፦ ${sess.title || 'መደበኛ'}\n\nማስታወሻ፦ ከዚህ ክፍለ-ጊዜ ጋር የተያያዙ የተገኝነት መረጃዎች በሙሉ ይሰረዛሉ።`;
    if (!window.confirm(confirmMsg)) return;

    try {
      const res = await apiFetch(`/api/education/attendance/sessions/${sess._id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || 'ክፍለ-ጊዜው በቋሚነት ተሰርዟል');
        fetchSessions();
      } else {
        toast.error(data.message || 'ክፍለ-ጊዜውን መሰረዝ አልተቻለም');
      }
    } catch (err) {
      toast.error('የኔትወርክ ስህተት አጋጥሟል');
    }
  };

  // Handle Create Make-up Session (with shift-day validation + duplicate conflict replace prompt)
  const submitMakeupSession = async (replaceExisting = false) => {
    const res = await apiFetch('/api/education/attendance/sessions/makeup', {
      method: 'POST',
      body: JSON.stringify({ ...makeupForm, replaceExisting }),
    });
    const data = await res.json();
    if (res.ok && data.success) {
      toast.success(replaceExisting ? 'ነባሩ ክፍለ-ጊዜ ተሰርዞ በአዲሱ ተተክቷል!' : 'ተጨማሪ/ማካካሻ ክፍለ-ጊዜ ተፈጥሯል');
      setShowMakeupModal(false);
      fetchSessions();
      return;
    }
    if (res.status === 409 && data.conflict && !replaceExisting) {
      const existing = data.conflictingSession;
      const confirmReplace = window.confirm(
        `${data.message}\n\nነባሩን ክፍለ-ጊዜ («${existing?.title || existing?.grade}» ${existing?.sessionDate} ${existing?.startTime}-${existing?.endTime}) አጥፍተው በአዲሱ መተካት ይፈልጋሉ?`
      );
      if (confirmReplace) {
        await submitMakeupSession(true);
      }
      return;
    }
    toast.error(data.message || 'ስህተት ተፈጥሯል');
  };

  const handleCreateMakeup = async (e) => {
    e.preventDefault();
    const dateErr = getShiftDateValidationError({
      dateStr: makeupForm.sessionDate,
      studentType: makeupForm.studentType,
      shift: makeupForm.shift,
      sessionType: makeupForm.sessionType,
    });
    if (dateErr) {
      toast.error(dateErr);
      return;
    }
    const timeErr = getTimeRangeValidationError(makeupForm.startTime, makeupForm.endTime);
    if (timeErr) {
      toast.error(timeErr);
      return;
    }
    try {
      await submitMakeupSession(false);
    } catch (err) {
      toast.error('የኔትወርክ ስህተት');
    }
  };

  // View Session Live Roster
  const handleViewSessionRoster = async (session) => {
    setSelectedSessionForRoster(session);
    setSessionRosterLoading(true);
    try {
      const res = await apiFetch(`/api/education/attendance/sessions/${session._id}/live-roster`);
      if (res.ok) {
        const data = await res.json();
        setSessionRoster(data.roster || []);
      }
    } catch (err) {
      toast.error('ሮስተር መጫን አልተቻለም');
    } finally {
      setSessionRosterLoading(false);
    }
  };

  // Roll Call Helpers
  const fetchClassRoster = async () => {
    setRosterLoading(true);
    setRosterMessage(null);
    try {
      const params = new URLSearchParams({
        grade: selectedGrade,
        date: rollCallDate,
      });
      if (selectedCourseId) params.append('courseId', selectedCourseId);

      const res = await apiFetch(`/api/admin/attendance/roster?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        const list = data.roster || [];
        setRoster(list);
        const initialStatusMap = {};
        const initialReasonMap = {};
        list.forEach((s) => {
          initialStatusMap[s._id] = s.status || 'Unmarked';
          initialReasonMap[s._id] = s.excuseReason || s.note || '';
        });
        setRosterStatuses(initialStatusMap);
        setRosterReasons(initialReasonMap);
      }
    } catch (err) {
    } finally {
      setRosterLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'rollcall') fetchClassRoster();
  }, [selectedGrade, selectedCourseId, rollCallDate, activeTab]);

  const handleSaveRollCall = async () => {
    if (roster.length === 0) return;
    setIsSubmittingRoster(true);
    setRosterMessage(null);

    const records = roster.map((student) => ({
      studentId: student._id,
      status: rosterStatuses[student._id] === 'Unmarked' ? 'Absent' : (rosterStatuses[student._id] || 'Absent'),
      excuseReason: rosterReasons[student._id] || '',
      note: rosterReasons[student._id] || '',
    }));

    try {
      const res = await apiFetch('/api/admin/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          records,
          courseId: selectedCourseId || null,
          date: rollCallDate,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setRosterMessage({ type: 'success', text: data.message || 'የክፍሉ ተገኝነት በተሳካ ሁኔታ ተመዝግቧል!' });
        fetchTodayAttendance();
        fetchClassRoster();
      } else {
        setRosterMessage({ type: 'error', text: data.message || 'ተገኝነት መመዝገብ አልተቻለም።' });
      }
    } catch (err) {
      setRosterMessage({ type: 'error', text: err.message || 'የኔትወርክ ስህተት ተፈጥሯል።' });
    } finally {
      setIsSubmittingRoster(false);
    }
  };

  // Quick Single Student Check-In Search
  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await apiFetch(`/api/admin/students?search=${encodeURIComponent(searchQuery)}`);
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data.students || [];
          setSearchResults(list.slice(0, 6));
        }
      } catch (err) {
      } finally {
        setIsSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load class sessions for singleDate
  useEffect(() => {
    const fetchDateSessions = async () => {
      if (!singleDate) return;
      setSessionsLoadingForDate(true);
      try {
        const res = await apiFetch(`/api/education/attendance/sessions?startDate=${singleDate}&endDate=${singleDate}`);
        if (res.ok) {
          const data = await res.json();
          const list = data.sessions || [];
          setAvailableSessionsForDate(list);
          if (selectedStudent && list.length > 0) {
            const sGrade = (selectedStudent.grade || selectedStudent.batch || '').toLowerCase();
            const matched = list.find((s) => (s.grade || '').toLowerCase() === sGrade || s.isCombinedSession);
            if (matched) setSingleSessionId(matched._id);
          }
        }
      } catch (err) {
        console.warn('Error fetching sessions for date:', err);
      } finally {
        setSessionsLoadingForDate(false);
      }
    };
    fetchDateSessions();
  }, [singleDate]);

  // Auto-match session when selectedStudent changes
  useEffect(() => {
    if (selectedStudent && availableSessionsForDate.length > 0) {
      const sGrade = (selectedStudent.grade || selectedStudent.batch || '').toLowerCase();
      const matched = availableSessionsForDate.find((s) => (s.grade || '').toLowerCase() === sGrade || s.isCombinedSession);
      if (matched && !singleSessionId) {
        setSingleSessionId(matched._id);
      }
    }
  }, [selectedStudent, availableSessionsForDate]);

  // Roster modal student search
  useEffect(() => {
    if (!rosterStudentSearch.trim() || rosterStudentSearch.length < 2) {
      setRosterSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearchingRoster(true);
      try {
        const res = await apiFetch(`/api/admin/students?search=${encodeURIComponent(rosterStudentSearch)}`);
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data.students || [];
          setRosterSearchResults(list.slice(0, 5));
        }
      } catch (err) {
      } finally {
        setIsSearchingRoster(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [rosterStudentSearch]);

  const handleSingleCheckIn = async (e) => {
    e.preventDefault();
    if (!selectedStudent) {
      setSingleFeedback({ type: 'error', text: 'እባክዎ ተማሪ ይምረጡ' });
      return;
    }
    setSingleSubmitting(true);
    setSingleFeedback(null);
    try {
      const selectedSessionObj = availableSessionsForDate.find((s) => s._id === singleSessionId);
      const res = await apiFetch('/api/admin/attendance/manual', {
        method: 'POST',
        body: JSON.stringify({
          studentId: selectedStudent._id,
          courseId: singleCourseId || null,
          sessionId: singleSessionId || null,
          session: selectedSessionObj ? (selectedSessionObj.title || selectedSessionObj.grade) : null,
          status: singleStatus,
          date: singleDate,
          excuseReason: singleExcuseReason || '',
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const sessionNotice = selectedSessionObj
          ? ` [${selectedSessionObj.title || selectedSessionObj.grade}]`
          : '';
        setSingleFeedback({
          type: 'success',
          text: `የ${[selectedStudent.firstName, selectedStudent.middleName, selectedStudent.lastName].filter(Boolean).join(' ') || selectedStudent.fullName} ተገኝነት ለ${singleDate}${sessionNotice} እንደ [${singleStatus}] ተመዝግቧል!`,
        });
        setSelectedStudent(null);
        setSearchQuery('');
        setSearchResults([]);
        setSingleExcuseReason('');
        fetchTodayAttendance();
        if (activeTab === 'sessions') {
          fetchSessions();
        }
      } else {
        setSingleFeedback({ type: 'error', text: data.message || 'ተገኝነት መመዝገብ አልተቻለም' });
      }
    } catch (err) {
      setSingleFeedback({ type: 'error', text: err.message || 'የኔትወርክ ስህተት ተፈጥሯል' });
    } finally {
      setSingleSubmitting(false);
    }
  };

  // Update a student's status directly in the active session roster modal
  const handleUpdateStudentSessionStatus = async (studentId, status, studentObj = null, excuseReason = '') => {
    if (!selectedSessionForRoster) return;
    try {
      const res = await apiFetch('/api/admin/attendance/manual', {
        method: 'POST',
        body: JSON.stringify({
          studentId: studentId || studentObj?._id,
          sessionId: selectedSessionForRoster._id,
          session: selectedSessionForRoster.title || selectedSessionForRoster.grade,
          date: selectedSessionForRoster.sessionDate,
          status,
          excuseReason,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || 'የተማሪው ተገኝነት ተመዝግቧል');
        setRosterStudentSearch('');
        setRosterSearchResults([]);
        handleViewSessionRoster(selectedSessionForRoster);
        fetchSessions();
        fetchTodayAttendance();
      } else {
        toast.error(data.message || 'ተገኝነት ማስተካከል አልተቻለም');
      }
    } catch (err) {
      toast.error('የኔትወርክ ስህተት ተፈጥሯል');
    }
  };

  // Bulk mark all unmarked students in the open session roster modal
  const handleBulkMarkSessionUnmarked = async (status) => {
    if (!selectedSessionForRoster) return;
    const pendingCount = sessionRoster.filter((s) => s.status === 'Not Scanned Yet' || !s.status).length;
    if (pendingCount === 0) {
      toast.info('ሁሉም ተማሪዎች ቀድመው ተመዝግበዋል');
      return;
    }
    const labelAm = status === 'Present' ? 'ተገኝቷል' : status === 'Excused' ? 'በፈቃድ' : 'አልተገኘም';
    if (!window.confirm(`ያልተመዘገቡ ${pendingCount} ተማሪዎችን በአንድ ጊዜ «${labelAm}» ብለው መመዝገብ እርግጠኛ ነዎት?`)) {
      return;
    }
    setIsBulkMarkingSession(true);
    try {
      const res = await apiFetch(`/api/education/attendance/sessions/${selectedSessionForRoster._id}/bulk-mark`, {
        method: 'POST',
        body: JSON.stringify({ status, onlyUnmarked: true }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(data.message || `${pendingCount} ተማሪዎች ተመዝግበዋል`);
        handleViewSessionRoster(selectedSessionForRoster);
        fetchSessions();
        fetchTodayAttendance();
      } else {
        toast.error(data.message || 'የቡድን ምዝገባው አልተሳካም');
      }
    } catch {
      toast.error('የኔትወርክ ስህተት ተፈጥሯል');
    } finally {
      setIsBulkMarkingSession(false);
    }
  };

  const sessionRosterCounts = useMemo(() => {
    const c = { all: sessionRoster.length, unscanned: 0, Present: 0, Late: 0, Excused: 0, Absent: 0 };
    sessionRoster.forEach((s) => {
      if (!s.status || s.status === 'Not Scanned Yet') c.unscanned++;
      else if (c[s.status] !== undefined) c[s.status]++;
    });
    return c;
  }, [sessionRoster]);

  const filteredModalSessionRoster = useMemo(() => {
    return sessionRoster.filter((s) => {
      if (sessionRosterStatusFilter === 'all') return true;
      if (sessionRosterStatusFilter === 'unscanned') return !s.status || s.status === 'Not Scanned Yet';
      return s.status === sessionRosterStatusFilter;
    });
  }, [sessionRoster, sessionRosterStatusFilter]);

  // Deduplicate records by student + session to strictly ensure no student has conflicting statuses (such as Present and Absent)
  const uniqueTodayRecords = useMemo(() => {
    const map = new Map();
    for (const r of todayRecords) {
      const sId = r.student?._id || r.student || r.studentName;
      const sessId = r.sessionId?._id || r.sessionId || r.session || (r.date ? new Date(r.date).toISOString().split('T')[0] : '');
      const key = `${sId}__${sessId}`;

      if (!map.has(key)) {
        map.set(key, r);
      } else {
        const existing = map.get(key);
        // Non-Absent status ('Present', 'Late', 'Excused') ALWAYS takes priority over 'Absent'
        if (existing.status === 'Absent' && r.status !== 'Absent') {
          map.set(key, r);
        } else if (r.status !== 'Absent' && existing.status === 'Absent') {
          // keep r
          map.set(key, r);
        } else {
          // Keep newest checkInTime
          const existingTime = existing.checkInTime ? new Date(existing.checkInTime).getTime() : 0;
          const newTime = r.checkInTime ? new Date(r.checkInTime).getTime() : 0;
          if (newTime >= existingTime) {
            map.set(key, r);
          }
        }
      }
    }
    return Array.from(map.values());
  }, [todayRecords]);

  // Stats computation using deduplicated records
  const todayStats = useMemo(() => {
    return {
      total: uniqueTodayRecords.length,
      present: uniqueTodayRecords.filter((r) => r.status === 'Present').length,
      late: uniqueTodayRecords.filter((r) => r.status === 'Late').length,
      excused: uniqueTodayRecords.filter((r) => r.status === 'Excused').length,
      absent: uniqueTodayRecords.filter((r) => r.status === 'Absent').length,
    };
  }, [uniqueTodayRecords]);

  const filteredTodayRecords = useMemo(() => {
    return uniqueTodayRecords.filter((r) => {
      const matchesSearch =
        !todaySearch ||
        r.studentName?.toLowerCase().includes(todaySearch.toLowerCase()) ||
        r.student?.studentId?.toLowerCase().includes(todaySearch.toLowerCase()) ||
        r.courseName?.toLowerCase().includes(todaySearch.toLowerCase());
      const matchesStatus =
        todayStatusFilter === 'all' || r.status?.toLowerCase() === todayStatusFilter.toLowerCase();
      return matchesSearch && matchesStatus;
    });
  }, [uniqueTodayRecords, todaySearch, todayStatusFilter]);

  return (
    <div className="space-y-6 font-sans">
      {/* 🌟 Header & Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#1e3a8a] text-white flex items-center justify-center shadow-md">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                የተማሪዎች የተገኝነት ቁጥጥር ማዕከል
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ሳምንታዊ መርሃ-ግብር ይመድቡ፣ የክፍለ-ጊዜዎችን ሁኔታ ይቆጣጠሩ ወይም ቀጥታ ስካነር ይክፈቱ
              </p>
            </div>
          </div>
        </div>

        {/* Action Shortcuts */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <Link
            to="/admin/qr-scanner"
            className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 font-black text-xs sm:text-sm shadow-sm transition-all flex items-center gap-2 cursor-pointer"
          >
            <QrCode className="w-4 h-4 text-slate-950" />
            <span>ቀጥታ QR ስካነር</span>
          </Link>

          <Link
            to="/admin/attendance-reports"
            className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs sm:text-sm border border-slate-200 dark:border-slate-700 transition-all flex items-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#1e3a8a] dark:text-blue-400" />
            <span>ሪፖርትና ስታቲስቲክስ</span>
          </Link>
        </div>
      </div>

      {/* 🌟 5 Main Navigation Tabs */}
      <div className="flex items-center gap-2 bg-white dark:bg-slate-900 p-1.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-x-auto">
        <button
          onClick={() => setActiveTab('today')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'today'
              ? 'bg-[#1e3a8a] text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Clock className="w-4 h-4" />
          <span>የዛሬው የተገኝነት ሁኔታ</span>
          {todayStats.total > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
              {todayStats.total}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('schedules')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'schedules'
              ? 'bg-[#1e3a8a] text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Calendar className="w-4 h-4" />
          <span>ሳምንታዊ ፕሮግራሞች (Timetables)</span>
        </button>

        <button
          onClick={() => setActiveTab('sessions')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'sessions'
              ? 'bg-[#1e3a8a] text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <CalendarCheck className="w-4 h-4" />
          <span>የክፍለ-ጊዜዎች ካላንደር (Sessions)</span>
        </button>

        <button
          onClick={() => setActiveTab('rollcall')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'rollcall'
              ? 'bg-[#1e3a8a] text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>የክፍል ጥሪ መዝገብ (Roll Call)</span>
        </button>

        <button
          onClick={() => setActiveTab('single')}
          className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'single'
              ? 'bg-[#1e3a8a] text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          <span>ፈጣን መዝጋቢ</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: TODAY'S LIVE OVERVIEW                                              */}
      {/* ========================================================================= */}
      {activeTab === 'today' && (
        <FadeIn className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">ተገኝተዋል (Present)</span>
                <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 className="w-4 h-4" />
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-emerald-600 dark:text-emerald-400">
                  {todayStats.present}
                </span>
                <span className="text-xs text-slate-400">ተማሪዎች</span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">ዘግይተዋል (Late)</span>
                <span className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center">
                  <Clock className="w-4 h-4" />
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-amber-600 dark:text-amber-400">
                  {todayStats.late}
                </span>
                <span className="text-xs text-slate-400">ተማሪዎች</span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">በፈቃድ የቀሩ (Excused)</span>
                <span className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center">
                  <AlertCircle className="w-4 h-4" />
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-[#1e3a8a] dark:text-blue-400">
                  {todayStats.excused}
                </span>
                <span className="text-xs text-slate-400">ተማሪዎች</span>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-500">ያልተገኙ (Absent)</span>
                <span className="w-8 h-8 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center">
                  <XCircle className="w-4 h-4" />
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-rose-600 dark:text-rose-400">
                  {todayStats.absent}
                </span>
                <span className="text-xs text-slate-400">ተማሪዎች</span>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden space-y-4 p-5 sm:p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <h3 className="font-black text-base text-slate-900 dark:text-white">
                  የዕለቱ የተመዘገቡ ተማሪዎች ዝርዝር ({todayDate})
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={todayDate}
                  onChange={(e) => setTodayDate(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200"
                />
                <button
                  type="button"
                  onClick={() => fetchTodayAttendance(todayDate)}
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${todayLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="በተማሪ ስም፣ መለያ ቁጥር ፈልግ..."
                  value={todaySearch}
                  onChange={(e) => setTodaySearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-800 dark:text-slate-200"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto">
                {['all', 'Present', 'Late', 'Excused', 'Absent'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setTodayStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
                      todayStatusFilter === st
                        ? 'bg-[#1e3a8a] text-white shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    {st === 'all'
                      ? 'ሁሉም'
                      : st === 'Present'
                      ? 'ተገኝቷል'
                      : st === 'Late'
                      ? 'ዘግይቷል'
                      : st === 'Excused'
                      ? 'ፈቃድ'
                      : 'አልተገኘም'}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-bold">
                    <th className="py-3 px-3">ተማሪ</th>
                    <th className="py-3 px-3">ክፍል</th>
                    <th className="py-3 px-3">ክፍለ-ጊዜ (Session)</th>
                    <th className="py-3 px-3">ሰዓት</th>
                    <th className="py-3 px-3">ሁኔታ</th>
                    <th className="py-3 px-3">መዝጋቢ</th>
                    <th className="py-3 px-3 text-right">ድርጊት</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {todayLoading ? (
                    <tr>
                      <td colSpan="7" className="py-8 text-center text-slate-400">
                        በመጫን ላይ...
                      </td>
                    </tr>
                  ) : filteredTodayRecords.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="py-8 text-center text-slate-400">
                        ምንም የተመዘገበ ተማሪ አልተገኘም
                      </td>
                    </tr>
                  ) : (
                    filteredTodayRecords.map((r) => (
                      <tr key={r._id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                          {r.studentName}
                          <span className="block text-[10px] text-slate-400 font-mono font-normal">
                            {r.student?.studentId || '-'}
                          </span>
                        </td>
                        <td className="py-3 px-3">{formatGradeAmharic(r.grade)}</td>
                        <td className="py-3 px-3">
                          {r.sessionId?.title || r.session || r.sessionId?.grade ? (
                            <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-[#1e3a8a] dark:text-blue-300 font-bold text-[10px] border border-blue-200 dark:border-blue-800">
                              {r.sessionId?.title || r.session || formatGradeAmharic(r.sessionId?.grade)}
                            </span>
                          ) : (
                            <span className="text-slate-400 text-[10px]">-</span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono">
                          {r.checkInTime ? new Date(r.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-'}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              r.status === 'Present'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                : r.status === 'Late'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                : r.status === 'Excused'
                                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                            }`}
                          >
                            {r.status === 'Present'
                              ? 'ተገኝቷል'
                              : r.status === 'Late'
                              ? 'ዘግይቷል'
                              : r.status === 'Excused'
                              ? 'ፈቃድ'
                              : 'አልተገኘም'}
                          </span>
                          {(r.excuseReason || r.note) && (
                            <span className="block text-[10px] text-slate-400 mt-0.5 max-w-[140px] truncate" title={r.excuseReason || r.note}>
                              📝 {r.excuseReason || r.note}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-slate-400">{r.recordedBy?.fullName || r.teacherName || 'አስተዳዳሪ'}</td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTodayRecord(r);
                                setEditTodayStatus(r.status || 'Present');
                                setEditTodayNote(r.excuseReason || r.note || '');
                              }}
                              title="ሁኔታ አስተካክል"
                              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-950/60 text-slate-600 dark:text-slate-300 hover:text-[#1e3a8a] dark:hover:text-blue-300 transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteTodayRecord(r)}
                              title="መዝገብ ሰርዝ"
                              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </FadeIn>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: RECURRING TIMETABLES & TAKER ASSIGNMENTS                            */}
      {/* ========================================================================= */}
      {activeTab === 'schedules' && (
        <FadeIn className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                ሳምንታዊ የክፍል መርሃ-ግብሮችና የተመደቡ መዝጋቢዎች
              </h3>
              <p className="text-xs text-slate-500">
                መደበኛ ሳምንታዊ የትምህርት ቀናትንና የተፈቀደላቸውን መምህራን እዚህ ይመድቡ
              </p>
            </div>

            <Button
              onClick={() => {
                setEditingSchedule(null);
                setScheduleForm({
                  name: '',
                  grade: 'Grade 8',
                  studentType: 'regular',
                  shift: 'weekend',
                  dayOfWeek: 0,
                  startTime: '17:00',
                  endTime: '19:00',
                  lateThresholdMinutes: 15,
                  assignedTakers: [],
                  location: '',
                  notes: '',
                });
                setShowScheduleModal(true);
              }}
              className="bg-[#1e3a8a] text-white rounded-xl text-xs font-black shadow-md cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>አዲስ ሳምንታዊ ፕሮግራም መድብ</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {schedulesLoading ? (
              <div className="col-span-full py-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-[#1e3a8a]" />
                <span>መርሃ-ግብሮች እየተጫኑ ነው...</span>
              </div>
            ) : schedules.length === 0 ? (
              <div className="col-span-full py-12 text-center text-xs text-slate-400">
                ምንም የተመደበ ሳምንታዊ መርሃ-ግብር የለም። "አዲስ መድብ" የሚለውን ቁልፍ ይጠቀሙ።
              </div>
            ) : (
              schedules.map((sch) => {
                const dayObj = DAYS_OF_WEEK.find((d) => d.value === sch.dayOfWeek);
                const isComb = sch.isCombinedSession || sch.sessionType === 'assembly' || sch.sessionType === 'holiday' || sch.sessionType === 'combined';

                return (
                  <div
                    key={sch._id}
                    className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-all"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {sch.sessionType === 'assembly' ? (
                              <span className="text-xs font-black text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800">
                                🎯 ጠቅላላ ጉባኤ (Assembly)
                              </span>
                            ) : sch.sessionType === 'holiday' ? (
                              <span className="text-xs font-black text-purple-600 dark:text-purple-400 px-2 py-0.5 rounded-lg bg-purple-50 dark:bg-purple-950/60 border border-purple-300 dark:border-purple-800">
                                ✨ የበዓል መርሃ-ግብር
                              </span>
                            ) : isComb ? (
                              <span className="text-xs font-black text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-300 dark:border-blue-800">
                                👥 ጥምር ክፍሎች
                              </span>
                            ) : (
                              <span className="text-xs font-black text-[#1e3a8a] dark:text-blue-400">
                                {formatGradeAmharic(sch.grade)}
                              </span>
                            )}

                            {sch.studentType === 'distance' ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                                🌐 የርቀት
                              </span>
                            ) : sch.shift === 'night' ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                                🌙 የማታ ፈረቃ
                              </span>
                            ) : sch.shift === 'all' ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                                🔄 ሁሉም ፈረቃዎች
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                ☀️ የቀን / ቅዳሜ-እሁድ
                              </span>
                            )}
                          </div>
                          <h4 className="text-sm font-black text-slate-900 dark:text-white mt-1">
                            {sch.name || (dayObj ? dayObj.labelAm : 'ሳምንታዊ')}
                          </h4>
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 shrink-0">
                          ንቁ ፕሮግራም
                        </span>
                      </div>

                      {/* Multi-grade target chips if combined */}
                      {isComb && sch.targetGrades && sch.targetGrades.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          <span className="text-[10px] text-slate-400 font-bold self-center">የሚሳተፉ ክፍሎች፦</span>
                          {sch.targetGrades.map((g) => (
                            <span
                              key={g}
                              className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                            >
                              {formatGradeAmharic(g)}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                        <div className="flex items-center gap-2">
                          <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                          <span>
                            {sch.startTime} – {sch.endTime} (መዘግየት፦ {sch.lateThresholdMinutes || 15} ደቂቃ)
                          </span>
                        </div>

                        {sch.location && (
                          <div className="flex items-center gap-2">
                            <BookOpen className="w-4 h-4 text-slate-400 shrink-0" />
                            <span>ቦታ፦ {sch.location}</span>
                          </div>
                        )}

                        {sch.createdBy?.fullName && (
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                            <UserCheck className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            <span>
                              የፈጠረው፦ <strong className="text-slate-700 dark:text-slate-200">{sch.createdBy.fullName}</strong>
                            </span>
                          </div>
                        )}

                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                          <span className="text-[11px] font-bold text-slate-500 block mb-1">
                            የተመደቡ መዝጋቢዎች (Assigned Takers)፦
                          </span>
                          {sch.assignedTakers && sch.assignedTakers.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {sch.assignedTakers.map((t) => {
                                const isStudent = t.role === 'student' || (Array.isArray(t.roles) && t.roles.includes('student'));
                                return (
                                  <span
                                    key={t._id || t}
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border flex items-center gap-1 ${
                                      isStudent
                                        ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800'
                                        : 'bg-blue-50 dark:bg-blue-950/60 text-[#1e3a8a] dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                    }`}
                                  >
                                    <span>{isStudent ? '🎓' : '👨‍🏫'}</span>
                                    <span>{t.fullName || (isStudent ? 'ባለብዙ ሚና ተማሪ' : 'መምህር')}</span>
                                    <span className="text-[9px] opacity-75">
                                      ({isStudent ? 'ተማሪ' : 'መምህር'})
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="text-[11px] text-amber-600 dark:text-amber-400 font-bold">
                              ⚠️ አልተመደበም (አስተዳዳሪዎች ብቻ)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSchedule(sch);
                          setScheduleForm({
                            name: sch.name || '',
                            grade: sch.grade,
                            studentType: sch.studentType || (sch.grade?.toLowerCase().includes('batch') || sch.grade?.includes('ዙር') ? 'distance' : 'regular'),
                            shift: sch.shift || 'weekend',
                            isCombinedSession: !!sch.isCombinedSession,
                            sessionType: sch.sessionType || (sch.isCombinedSession ? 'combined' : 'standard'),
                            targetGrades: sch.targetGrades || [],
                            targetStudentTypes: sch.targetStudentTypes || ['regular'],
                            targetShifts: sch.targetShifts || ['weekend'],
                            dayOfWeek: sch.dayOfWeek,
                            startTime: sch.startTime,
                            endTime: sch.endTime,
                            lateThresholdMinutes: sch.lateThresholdMinutes || 15,
                            assignedTakers: sch.assignedTakers ? sch.assignedTakers.map((t) => t._id || t) : [],
                            location: sch.location || '',
                            notes: sch.notes || '',
                          });
                          setShowScheduleModal(true);
                        }}
                        className="p-2 text-slate-500 hover:text-[#1e3a8a] dark:hover:text-white transition-colors cursor-pointer"
                        title="አስተካክል"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSchedule(sch._id)}
                        className="p-2 text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                        title="ሰርዝ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </FadeIn>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: CLASS SESSIONS & CALENDAR                                          */}
      {/* ========================================================================= */}
      {activeTab === 'sessions' && (
        <FadeIn className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                የክፍለ-ጊዜዎች ዝርዝርና የቀን/ሰዓት ማስተካከያ
              </h3>
              <p className="text-xs text-slate-500">
                ማንኛውንም የተለየ ክፍለ-ጊዜ ወደ ሌላ ቀን ያዛውሩ፣ ይሰርዙ ወይም ማካካሻ ክፍለ-ጊዜ ይፍጠሩ
              </p>
            </div>

            <Button
              onClick={() => {
                setMakeupForm({
                  title: '',
                  grade: 'Grade 8',
                  studentType: 'regular',
                  shift: 'weekend',
                  isCombinedSession: false,
                  sessionType: 'standard',
                  targetGrades: [],
                  targetStudentTypes: ['regular'],
                  targetShifts: ['weekend'],
                  sessionDate: getEthiopianLocalDateString(),
                  startTime: '17:00',
                  endTime: '19:00',
                  lateThresholdMinutes: 15,
                  location: '',
                  notes: '',
                });
                setShowMakeupModal(true);
              }}
              className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-md cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>ተጨማሪ/ማካካሻ ክፍለ-ጊዜ ፍጠር</span>
            </Button>
          </div>

          {/* Filters Bar */}
          <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500">ቀን፦</span>
              <input
                type="date"
                value={sessionStartDate}
                onChange={(e) => setSessionStartDate(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500">ክፍል፦</span>
              <select
                value={sessionFilterGrade}
                onChange={(e) => setSessionFilterGrade(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              >
                <option value="all">ሁሉም ክፍሎች</option>
                {GRADE_OPTIONS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-500">ሁኔታ፦</span>
              <select
                value={sessionFilterStatus}
                onChange={(e) => setSessionFilterStatus(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              >
                <option value="all">ሁሉም</option>
                <option value="scheduled">የተያዘ (Scheduled)</option>
                <option value="open">ክፍት (Open)</option>
                <option value="closed">የተዘጋ (Closed)</option>
                <option value="cancelled">የተሰረዘ (Cancelled)</option>
                <option value="rescheduled">የተዛወረ (Rescheduled)</option>
              </select>
            </div>

            <Button
              variant="outline"
              onClick={fetchSessions}
              className="ml-auto rounded-xl text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1 ${sessionsLoading ? 'animate-spin' : ''}`} />
              <span>አድስ</span>
            </Button>
          </div>

          {/* Sessions List */}
          <div className="space-y-3">
            {sessionsLoading ? (
              <div className="py-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-[#1e3a8a]" />
                <span>ክፍለ-ጊዜዎች እየተጫኑ ነው...</span>
              </div>
            ) : sessions.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-6">
                ለተመረጠው ቀን/ማጣሪያ ምንም ክፍለ-ጊዜ አልተገኘም።
              </div>
            ) : (
              sessions.map((sess) => {
                const isOpen = sess.status === 'open';
                const isClosed = sess.status === 'closed';
                const isCancelled = sess.status === 'cancelled';
                const isRescheduled = sess.status === 'rescheduled';
                const isComb = sess.isCombinedSession || sess.sessionType === 'assembly' || sess.sessionType === 'holiday' || sess.sessionType === 'combined';

                return (
                  <div
                    key={sess._id}
                    className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {sess.sessionType === 'assembly' ? (
                          <span className="text-xs font-black text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800">
                            🎯 ጠቅላላ ጉባኤ (Assembly)
                          </span>
                        ) : sess.sessionType === 'holiday' ? (
                          <span className="text-xs font-black text-purple-600 dark:text-purple-400 px-2 py-0.5 rounded-lg bg-purple-50 dark:bg-purple-950/60 border border-purple-300 dark:border-purple-800">
                            ✨ የበዓል መርሃ-ግብር
                          </span>
                        ) : isComb ? (
                          <span className="text-xs font-black text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-300 dark:border-blue-800">
                            👥 ጥምር ክፍሎች
                          </span>
                        ) : (
                          <span className="text-xs font-black text-[#1e3a8a] dark:text-blue-400">
                            {formatGradeAmharic(sess.grade)}
                          </span>
                        )}

                        {sess.studentType === 'distance' ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                            🌐 የርቀት
                          </span>
                        ) : sess.shift === 'night' ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                            🌙 የማታ ፈረቃ
                          </span>
                        ) : sess.shift === 'all' ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                            🔄 ሁሉም ፈረቃዎች
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                            ☀️ የቀን ፈረቃ
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            isOpen
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                              : isClosed
                              ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              : isCancelled
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                              : isRescheduled
                              ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                          }`}
                        >
                          {sess.status}
                        </span>
                        {sess.isMakeUp && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                            ማካካሻ ክፍለ-ጊዜ
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm font-black text-slate-900 dark:text-white">
                        {sess.title || `${sess.grade} Session`}
                      </h4>

                      {/* Multi-grade target chips if combined */}
                      {isComb && sess.targetGrades && sess.targetGrades.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          <span className="text-[10px] text-slate-400 font-bold self-center">የሚሳተፉ ክፍሎች፦</span>
                          {sess.targetGrades.map((g) => (
                            <span
                              key={g}
                              className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700"
                            >
                              {formatGradeAmharic(g)}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="text-xs text-slate-500 flex items-center gap-2">
                        <span>📅 {sess.sessionDate}</span>
                        <span>•</span>
                        <span>🕒 {sess.startTime} – {sess.endTime}</span>
                        {sess.location && (
                          <>
                            <span>•</span>
                            <span>📍 {sess.location}</span>
                          </>
                        )}
                      </p>

                      {sess.notes && (
                        <p className="text-[11px] text-slate-400 italic">
                          ማስታወሻ፦ {sess.notes}
                        </p>
                      )}

                      {/* Creator & Session Audit Info */}
                      {(() => {
                        const creatorName = sess.createdBy?.fullName || sess.scheduleId?.createdBy?.fullName;
                        const isFromSchedule = Boolean(sess.scheduleId);
                        if (!creatorName && !sess.openedBy?.fullName && !sess.closedBy?.fullName && !sess.cancelledBy?.fullName) {
                          return null;
                        }
                        return (
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {creatorName && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70 font-bold">
                                <UserCheck className="w-3 h-3" />
                                <span>
                                  የፈጠረው፦ {creatorName}
                                  {isFromSchedule ? ' (ሳምንታዊ ፕሮግራም)' : ''}
                                </span>
                              </span>
                            )}
                            {sess.openedBy?.fullName && (
                              <span className="inline-flex items-center gap-1 text-[10px]">
                                <Play className="w-3 h-3 text-emerald-500" />
                                <span>የከፈተው፦ <strong>{sess.openedBy.fullName}</strong></span>
                              </span>
                            )}
                            {sess.closedBy?.fullName && (
                              <span className="inline-flex items-center gap-1 text-[10px]">
                                <Square className="w-3 h-3 text-slate-400" />
                                <span>የዘጋው፦ <strong>{sess.closedBy.fullName}</strong></span>
                              </span>
                            )}
                            {sess.cancelledBy?.fullName && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-rose-500">
                                <CalendarX className="w-3 h-3" />
                                <span>የሰረዘው፦ <strong>{sess.cancelledBy.fullName}</strong></span>
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {sess.assignedTakers && sess.assignedTakers.length > 0 && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span className="text-[10px] text-slate-400 font-bold">መዝጋቢዎች፦</span>
                          {sess.assignedTakers.map((t) => {
                            const isStudent = t.role === 'student' || (Array.isArray(t.roles) && t.roles.includes('student'));
                            return (
                              <span
                                key={t._id || t}
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-1 ${
                                  isStudent
                                    ? 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800'
                                    : 'bg-blue-50 dark:bg-blue-950/60 text-[#1e3a8a] dark:text-blue-300 border border-blue-200 dark:border-blue-800'
                                }`}
                              >
                                <span>{isStudent ? '🎓' : '👨‍🏫'}</span>
                                <span>{t.fullName}</span>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap self-end md:self-auto">
                      <Button
                        variant="outline"
                        onClick={() => handleViewSessionRoster(sess)}
                        className="rounded-xl text-xs font-bold cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5 mr-1" />
                        <span>የተማሪዎች ዝርዝር</span>
                      </Button>

                      {isClosed && (
                        <button
                          type="button"
                          onClick={() => handleReopenSession(sess)}
                          className="px-3 py-2 text-xs font-bold rounded-xl border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 transition-all cursor-pointer flex items-center gap-1"
                          title="የተዘጋውን ክፍለ-ጊዜ እንደገና ክፈት"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>እንደገና ክፈት (Reopen)</span>
                        </button>
                      )}

                      {!isCancelled && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleModalSession(sess);
                              setRescheduleDate(sess.sessionDate);
                              setRescheduleStartTime(sess.startTime);
                              setRescheduleEndTime(sess.endTime || '');
                              setRescheduleReason('');
                            }}
                            className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-all cursor-pointer flex items-center gap-1"
                          >
                            <CalendarCheck className="w-3.5 h-3.5 text-purple-600" />
                            <span>ቀይር (Reschedule)</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setCancelModalSession(sess);
                              setCancelReason('');
                            }}
                            className="px-3 py-2 text-xs font-bold rounded-xl border border-amber-200 dark:border-amber-800/60 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-amber-700 dark:text-amber-400 transition-all cursor-pointer flex items-center gap-1"
                          >
                            <CalendarX className="w-3.5 h-3.5" />
                            <span>ሰርዝ (Cancel)</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteSession(sess)}
                        className="px-3 py-2 text-xs font-bold rounded-xl border border-rose-200 dark:border-rose-800/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 transition-all cursor-pointer flex items-center gap-1"
                        title="ይህን ክፍለ-ጊዜ በቋሚነት አጥፋ"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>አጥፋ (Delete)</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </FadeIn>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: CLASS ROLL CALL                                                    */}
      {/* ========================================================================= */}
      {activeTab === 'rollcall' && (
        <FadeIn className="space-y-6">
          <div className="bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">ክፍል፦</label>
                <select
                  value={selectedGrade}
                  onChange={(e) => setSelectedGrade(e.target.value)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  {GRADE_OPTIONS.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-500 block mb-1">ቀን፦</label>
                <input
                  type="date"
                  value={rollCallDate}
                  onChange={(e) => setRollCallDate(e.target.value)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                onClick={handleSaveRollCall}
                disabled={isSubmittingRoster || roster.length === 0}
                className="bg-[#1e3a8a] text-white rounded-xl text-xs font-black shadow-md cursor-pointer disabled:opacity-50"
              >
                {isSubmittingRoster ? 'በማስቀመጥ ላይ...' : 'የተገኝነት መዝገብ አስቀምጥ'}
              </Button>
            </div>
          </div>

          {rosterMessage && (
            <div
              className={`p-4 rounded-2xl border text-xs font-bold ${
                rosterMessage.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-rose-50 text-rose-800 border-rose-300'
              }`}
            >
              {rosterMessage.text}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 font-bold">
                    <th className="py-3 px-3">#</th>
                    <th className="py-3 px-3">ተማሪ</th>
                    <th className="py-3 px-3">መለያ ቁጥር</th>
                    <th className="py-3 px-3">ሁኔታ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
                  {rosterLoading ? (
                    <tr>
                      <td colSpan="4" className="py-8 text-center text-slate-400">
                        የክፍሉ ተማሪዎች እየተጫኑ ነው...
                      </td>
                    </tr>
                  ) : roster.length === 0 ? (
                    <tr>
                      <td colSpan="4" className="py-8 text-center text-slate-400">
                        በዚህ ክፍል የተመዘገበ ተማሪ የለም
                      </td>
                    </tr>
                  ) : (
                    roster.map((s, idx) => (
                      <tr key={s._id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-3 font-mono text-slate-400">{idx + 1}</td>
                        <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                          {s.fullName || [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') || 'ተማሪ'}
                        </td>
                        <td className="py-3 px-3 font-mono text-slate-500">{s.studentId || '-'}</td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-1.5">
                            {['Present', 'Late', 'Excused', 'Absent'].map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => setRosterStatuses((prev) => ({ ...prev, [s._id]: st }))}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                                  rosterStatuses[s._id] === st
                                    ? st === 'Present'
                                      ? 'bg-emerald-600 text-white'
                                      : st === 'Late'
                                      ? 'bg-amber-500 text-white'
                                      : st === 'Excused'
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-rose-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {st === 'Present'
                                  ? 'ተገኝቷል'
                                  : st === 'Late'
                                  ? 'ዘግይቷል'
                                  : st === 'Excused'
                                  ? 'ፈቃድ'
                                  : 'አልተገኘም'}
                              </button>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </FadeIn>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: QUICK SINGLE CHECK-IN                                              */}
      {/* ========================================================================= */}
      {activeTab === 'single' && (
        <FadeIn className="max-w-2xl mx-auto">
          <Card className="p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-5">
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              የነጠላ ተማሪ ፈጣን ተገኝነት መመዝገቢያ
            </h3>

            {singleFeedback && (
              <div
                className={`p-3 rounded-xl text-xs font-bold ${
                  singleFeedback.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                    : 'bg-rose-50 text-rose-800 border border-rose-300'
                }`}
              >
                {singleFeedback.text}
              </div>
            )}

            <form onSubmit={handleSingleCheckIn} className="space-y-4">
              <div className="space-y-1 relative">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  ተማሪ ፈልግ
                </label>
                <input
                  type="text"
                  placeholder="የተማሪ ስም ወይም መለያ ቁጥር ይጻፉ..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />

                {searchResults.length > 0 && (
                  <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-700">
                    {searchResults.map((s) => (
                      <button
                        key={s._id}
                        type="button"
                        onClick={() => {
                          setSelectedStudent(s);
                          setSearchQuery('');
                          setSearchResults([]);
                        }}
                        className="w-full p-3 text-left hover:bg-blue-50 dark:hover:bg-slate-700 flex items-center justify-between text-xs"
                      >
                        <span className="font-bold text-slate-900 dark:text-white">
                          {[s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ')}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">{s.studentId || '-'}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {selectedStudent && (
                <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-xs flex items-center justify-between">
                  <span className="font-bold text-[#1e3a8a] dark:text-blue-300">
                    🎯 {[selectedStudent.firstName, selectedStudent.middleName, selectedStudent.lastName].filter(Boolean).join(' ') || selectedStudent.fullName} ({selectedStudent.grade})
                  </span>
                  <button type="button" onClick={() => setSelectedStudent(null)} className="text-slate-400">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    ቀን
                  </label>
                  <input
                    type="date"
                    value={singleDate}
                    onChange={(e) => setSingleDate(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    ክፍለ-ጊዜ (Session)
                  </label>
                  <select
                    value={singleSessionId}
                    onChange={(e) => setSingleSessionId(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value="">-- አጠቃላይ / ያለ የተለየ ክፍለ-ጊዜ --</option>
                    {availableSessionsForDate.map((sess) => (
                      <option key={sess._id} value={sess._id}>
                        {formatGradeAmharic(sess.grade)} {sess.title ? `(${sess.title})` : ''} [{sess.startTime} - {sess.endTime}]
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    ሁኔታ
                  </label>
                  <select
                    value={singleStatus}
                    onChange={(e) => setSingleStatus(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value="Present">ተገኝቷል (Present)</option>
                    <option value="Late">ዘግይቷል (Late)</option>
                    <option value="Excused">ፈቃድ (Excused)</option>
                    <option value="Absent">አልተገኘም (Absent)</option>
                  </select>
                </div>
              </div>

              {singleStatus === 'Excused' && (
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    የፈቃድ ምክንያት (Excuse Reason)
                  </label>
                  <input
                    type="text"
                    placeholder="የፈቃድ ምክንያት ይጻፉ..."
                    value={singleExcuseReason}
                    onChange={(e) => setSingleExcuseReason(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <Button
                  type="submit"
                  disabled={singleSubmitting || !selectedStudent}
                  className="bg-[#1e3a8a] text-white rounded-xl text-xs font-black shadow-md cursor-pointer disabled:opacity-50"
                >
                  {singleSubmitting ? 'በመመዝገብ ላይ...' : 'ተገኝነት መዝግብ'}
                </Button>
              </div>
            </form>
          </Card>
        </FadeIn>
      )}

      {/* 🌟 MODAL: ADD / EDIT RECURRING SCHEDULE */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-lg w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  {editingSchedule ? 'ሳምንታዊ መርሃ-ግብር አስተካክል' : 'አዲስ ሳምንታዊ መርሃ-ግብር መድብ'}
                </h3>
                <p className="text-xs text-slate-500">
                  የክፍል፣ የፈረቃ (የቀን/የማታ) እና የመዝጋቢዎችን ሳምንታዊ የጊዜ ሠሌዳ ያዘጋጁ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSchedule} className="space-y-3.5">
              {/* Session Type Selector */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  የመርሃ-ግብር አይነት (Session Type)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'standard', label: 'መደበኛ (Single Class)', icon: '🏛️' },
                    { id: 'assembly', label: 'ጠቅላላ ጉባኤ (Assembly)', icon: '🎯' },
                    { id: 'holiday', label: 'የበዓል መርሃ-ግብር', icon: '✨' },
                    { id: 'combined', label: 'ጥምር ክፍሎች', icon: '👥' },
                  ].map((type) => {
                    const isSelected = (scheduleForm.sessionType || 'standard') === type.id;
                    return (
                      <button
                        type="button"
                        key={type.id}
                        onClick={() => {
                          const isComb = type.id !== 'standard';
                          let targets = scheduleForm.targetGrades || [];
                          if (type.id === 'assembly' && targets.length === 0) {
                            targets = GRADE_OPTIONS.map((g) => g.value);
                          }
                          setScheduleForm({
                            ...scheduleForm,
                            sessionType: type.id,
                            isCombinedSession: isComb,
                            targetGrades: targets,
                          });
                        }}
                        className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-[#1e3a8a] text-white border-[#1e3a8a] shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span>{type.icon}</span>
                        <span className="truncate">{type.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Row 1: Conditional Standard Single Class vs Multi-Grade Combined */}
              {scheduleForm.sessionType === 'standard' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      ክፍል (Class)
                    </label>
                    <select
                      value={scheduleForm.grade}
                      onChange={(e) => {
                        const val = e.target.value;
                        const isDist = val.toLowerCase().includes('batch') || val.includes('ዙር');
                        setScheduleForm({
                          ...scheduleForm,
                          grade: val,
                          studentType: isDist ? 'distance' : scheduleForm.studentType,
                          shift: isDist ? '' : (scheduleForm.shift || 'weekend'),
                        });
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                    >
                      {GRADE_OPTIONS.map((g) => (
                        <option key={g.value} value={g.value}>
                          {g.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      የትምህርት ዘርፍ (Track)
                    </label>
                    <select
                      value={scheduleForm.studentType}
                      onChange={(e) => {
                        const sType = e.target.value;
                        setScheduleForm({
                          ...scheduleForm,
                          studentType: sType,
                          shift: sType === 'distance' ? '' : (scheduleForm.shift || 'weekend'),
                        });
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                    >
                      <option value="regular">🏛️ መደበኛ (Regular)</option>
                      <option value="distance">🌐 የርቀት (Distance)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      የመማሪያ ፈረቃ (Shift)
                    </label>
                    <select
                      value={scheduleForm.shift}
                      disabled={scheduleForm.studentType === 'distance'}
                      onChange={(e) => {
                        const newShift = e.target.value;
                        const allowed = getAllowedDaysForForm({
                          studentType: scheduleForm.studentType,
                          shift: newShift,
                          sessionType: scheduleForm.sessionType,
                        });
                        const nextDay = allowed.some((d) => d.value === Number(scheduleForm.dayOfWeek))
                          ? scheduleForm.dayOfWeek
                          : allowed[0].value;
                        setScheduleForm({ ...scheduleForm, shift: newShift, dayOfWeek: nextDay });
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold disabled:opacity-50"
                    >
                      <option value="weekend">☀️ የቀን / ቅዳሜ-እሁድ (Weekend)</option>
                      <option value="night">🌙 የማታ ፈረቃ (Night)</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-800 dark:text-slate-200">
                      የሚሳተፉ ክፍሎች (Target Grades)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setScheduleForm({ ...scheduleForm, targetGrades: GRADE_OPTIONS.map((g) => g.value) })}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#1e3a8a] text-white hover:bg-blue-900 cursor-pointer"
                      >
                        ሁሉንም ምረጥ
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduleForm({ ...scheduleForm, targetGrades: GRADE_OPTIONS.filter((g) => !g.value.includes('Batch')).map((g) => g.value) })}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-300 cursor-pointer"
                      >
                        መደበኛ ብቻ
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduleForm({ ...scheduleForm, targetGrades: [] })}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 cursor-pointer"
                      >
                        አፅዳ
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {GRADE_OPTIONS.map((g) => {
                      const isChecked = (scheduleForm.targetGrades || []).includes(g.value);
                      return (
                        <button
                          type="button"
                          key={g.value}
                          onClick={() => {
                            const current = scheduleForm.targetGrades || [];
                            const updated = isChecked
                              ? current.filter((x) => x !== g.value)
                              : [...current, g.value];
                            setScheduleForm({
                              ...scheduleForm,
                              targetGrades: updated,
                              grade: updated[0] || scheduleForm.grade || 'Grade 8',
                            });
                          }}
                          className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
                            isChecked
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <span>{g.label}</span>
                          {isChecked && <Check className="w-3.5 h-3.5" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                        ተፈጻሚ ፈረቃ (Allowed Shifts)
                      </label>
                      <select
                        value={scheduleForm.shift}
                        onChange={(e) => {
                          const newShift = e.target.value;
                          const allowed = getAllowedDaysForForm({
                            studentType: scheduleForm.studentType,
                            shift: newShift,
                            sessionType: scheduleForm.sessionType,
                          });
                          const nextDay = allowed.some((d) => d.value === Number(scheduleForm.dayOfWeek))
                            ? scheduleForm.dayOfWeek
                            : allowed[0].value;
                          setScheduleForm({ ...scheduleForm, shift: newShift, dayOfWeek: nextDay });
                        }}
                        className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                      >
                        <option value="weekend">☀️ የቀን ፈረቃ ብቻ (Weekend)</option>
                        <option value="night">🌙 የማታ ፈረቃ ብቻ (Night)</option>
                        <option value="all">🔄 ሁሉም ፈረቃዎች (All Shifts)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                        የትምህርት ዘርፍ (Allowed Tracks)
                      </label>
                      <select
                        value={scheduleForm.studentType}
                        onChange={(e) => setScheduleForm({ ...scheduleForm, studentType: e.target.value })}
                        className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                      >
                        <option value="regular">🏛️ መደበኛ ብቻ (Regular)</option>
                        <option value="distance">🌐 የርቀት ብቻ (Distance)</option>
                        <option value="all">🌐 ሁሉም ዘርፎች (All Tracks)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Row 2: Day of Week & Times */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    የሳምንቱ ቀን{' '}
                    {scheduleForm.studentType === 'regular' &&
                      scheduleForm.sessionType !== 'assembly' &&
                      scheduleForm.sessionType !== 'holiday' &&
                      scheduleForm.shift === 'weekend' && (
                        <span className="text-[10px] text-amber-600 font-bold">(ቅዳሜ እና እሁድ ብቻ)</span>
                      )}
                    {scheduleForm.studentType === 'regular' &&
                      scheduleForm.sessionType !== 'assembly' &&
                      scheduleForm.sessionType !== 'holiday' &&
                      scheduleForm.shift === 'night' && (
                        <span className="text-[10px] text-indigo-600 font-bold">(ከሰኞ እስከ ዓርብ ብቻ)</span>
                      )}
                  </label>
                  <select
                    value={scheduleForm.dayOfWeek}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, dayOfWeek: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  >
                    {getAllowedDaysForForm(scheduleForm).map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.labelAm}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    መጀመሪያ ሰዓት
                  </label>
                  <input
                    type="time"
                    value={scheduleForm.startTime}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, startTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                  {scheduleForm.startTime && (
                    <p className="text-[10px] text-slate-500 mt-0.5 font-medium">
                      🕒 {formatEthiopianClockPreview(scheduleForm.startTime)}
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    ማብቂያ ሰዓት
                  </label>
                  <input
                    type="time"
                    value={scheduleForm.endTime}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, endTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                  {scheduleForm.endTime && (
                    <p className="text-[10px] text-slate-500 mt-0.5 font-medium">
                      🕒 {formatEthiopianClockPreview(scheduleForm.endTime)}
                    </p>
                  )}
                </div>
              </div>

              {(() => {
                const timeErr = getTimeRangeValidationError(scheduleForm.startTime, scheduleForm.endTime);
                const nightWarn = getNightShiftTimeWarning(scheduleForm.shift, scheduleForm.startTime);
                return (
                  <>
                    {timeErr && (
                      <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
                        {timeErr}
                      </div>
                    )}
                    {!timeErr && nightWarn && (
                      <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                        {nightWarn}
                      </div>
                    )}
                  </>
                );
              })()}

              {/* Row 3: Late Threshold & Location */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    የመዘግየት ደቂቃ (Late Mins)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="120"
                    value={scheduleForm.lateThresholdMinutes}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, lateThresholdMinutes: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    ቦታ / የመማሪያ ክፍል
                  </label>
                  <input
                    type="text"
                    placeholder="ለምሳሌ፡ አዳራሽ B ወይም ክፍል 102"
                    value={scheduleForm.location}
                    onChange={(e) => setScheduleForm({ ...scheduleForm, location: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                </div>
              </div>

              {/* Row 4: Assigned Takers */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    የተፈቀደላቸው መዝጋቢዎች / መምህራንና ባለብዙ ሚና ተማሪዎች (Assigned Takers)
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold">
                    {scheduleForm.assignedTakers?.length || 0} ተመርጠዋል
                  </span>
                </div>
                <select
                  multiple
                  value={scheduleForm.assignedTakers}
                  onChange={(e) => {
                    const selected = Array.from(e.target.selectedOptions, (option) => option.value);
                    setScheduleForm({ ...scheduleForm, assignedTakers: selected });
                  }}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs h-28 focus:ring-2 focus:ring-blue-500 font-medium"
                >
                  {/* Multi-role Students */}
                  {availableTakers.some((t) => t.type === 'student_multi') && (
                    <optgroup label="🎓 ባለብዙ ሚና ተማሪዎች (Multi-Role Students with Scan Access)">
                      {availableTakers
                        .filter((t) => t.type === 'student_multi')
                        .map((t) => (
                          <option key={t.userId || t._id} value={t.userId || t._id}>
                            🎓 {t.fullName} {t.grade ? `(${t.grade})` : ''} {t.studentId ? `[${t.studentId}]` : ''}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {/* Teachers */}
                  <optgroup label="👨‍🏫 መምህራን (Teachers)">
                    {availableTakers
                      .filter((t) => t.type === 'teacher' || (!t.type && (t.userId || t._id)))
                      .map((t) => (
                        <option key={t.userId || t._id} value={t.userId || t._id}>
                          👨‍🏫 {t.fullName} ({t.phone || 'Teacher'})
                        </option>
                      ))}
                  </optgroup>
                  {/* Staff / Ushers */}
                  {availableTakers.some((t) => t.type === 'staff') && (
                    <optgroup label="🛡️ ሰራተኞችና አስተባባሪዎች (Staff / Ushers)">
                      {availableTakers
                        .filter((t) => t.type === 'staff')
                        .map((t) => (
                          <option key={t.userId || t._id} value={t.userId || t._id}>
                            🛡️ {t.fullName} ({t.phone || 'Staff'})
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
                <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400">
                  <span>Ctrl በመጫን ከአንድ በላይ መዝጋቢዎችን መምረጥ ይችላሉ</span>
                  <span>🎓 ባለብዙ ሚና ተማሪዎችና 👨‍🏫 መምህራን</span>
                </div>
              </div>

              {/* Row 5: Schedule Name / Label (Optional) */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  የመርሃ-ግብር ስም / መለያ (አማራጭ)
                </label>
                <input
                  type="text"
                  placeholder="ለምሳሌ፡ 8ኛ ክፍል - የማታ ፈረቃ ሳምንታዊ መርሐ-ግብር"
                  value={scheduleForm.name}
                  onChange={(e) => setScheduleForm({ ...scheduleForm, name: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowScheduleModal(false)}
                  className="rounded-xl text-xs font-bold cursor-pointer"
                >
                  ተመለስ
                </Button>
                <Button
                  type="submit"
                  className="bg-[#1e3a8a] text-white rounded-xl text-xs font-black shadow-md cursor-pointer"
                >
                  {editingSchedule ? 'አስተካክልና አስቀምጥ' : 'መርሃ-ግብሩን መዝግብ'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🌟 MODAL: RESCHEDULE SPECIFIC SESSION */}
      {rescheduleModalSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              ክፍለ-ጊዜ ወደ ሌላ ቀን/ሰዓት ቀይር (Reschedule)
            </h3>
            <p className="text-xs text-slate-500">
              ክፍል፦ {formatGradeAmharic(rescheduleModalSession.grade)} (የቀድሞ ቀን፦ {rescheduleModalSession.sessionDate})
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  አዲሱ ቀን
                </label>
                <input
                  type="date"
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                />
                {(() => {
                  const err = getShiftDateValidationError({
                    dateStr: rescheduleDate,
                    studentType: rescheduleModalSession.studentType,
                    shift: rescheduleModalSession.shift,
                    sessionType: rescheduleModalSession.sessionType,
                  });
                  return err ? (
                    <p className="mt-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl p-2">
                      {err}
                    </p>
                  ) : null;
                })()}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    አዲሱ መጀመሪያ ሰዓት
                  </label>
                  <input
                    type="time"
                    value={rescheduleStartTime}
                    onChange={(e) => setRescheduleStartTime(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                  {rescheduleStartTime && (
                    <p className="text-[10px] text-slate-500 mt-0.5 font-medium">
                      🕒 {formatEthiopianClockPreview(rescheduleStartTime)}
                    </p>
                  )}
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    አዲሱ ማብቂያ ሰዓት
                  </label>
                  <input
                    type="time"
                    value={rescheduleEndTime}
                    onChange={(e) => setRescheduleEndTime(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                  {rescheduleEndTime && (
                    <p className="text-[10px] text-slate-500 mt-0.5 font-medium">
                      🕒 {formatEthiopianClockPreview(rescheduleEndTime)}
                    </p>
                  )}
                </div>
              </div>
              {(() => {
                const timeErr = getTimeRangeValidationError(rescheduleStartTime, rescheduleEndTime);
                const nightWarn = getNightShiftTimeWarning(rescheduleModalSession.shift, rescheduleStartTime);
                return (
                  <>
                    {timeErr && (
                      <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl p-2">
                        {timeErr}
                      </p>
                    )}
                    {!timeErr && nightWarn && (
                      <p className="text-[11px] font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl p-2">
                        {nightWarn}
                      </p>
                    )}
                  </>
                );
              })()}

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  የመቀየሪያ ምክንያት
                </label>
                <input
                  type="text"
                  placeholder="ለምሳሌ፡ የበዓል ቀን በመሆኑ..."
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRescheduleModalSession(null)}
                  className="rounded-xl text-xs font-bold cursor-pointer"
                >
                  ተመለስ
                </Button>
                <Button
                  onClick={handleExecuteReschedule}
                  className="bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black shadow-md cursor-pointer"
                >
                  ቀይር
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 MODAL: CANCEL SESSION */}
      {cancelModalSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-rose-600">
              ክፍለ-ጊዜውን ሰርዝ (Cancel Session)
            </h3>
            <p className="text-xs text-slate-500">
              ይህን ክፍለ-ጊዜ ሲሰርዙ ተማሪዎች "አልተገኙም" ተብለው አይቀጡም።
            </p>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  የመሰረዣ ምክንያት
                </label>
                <input
                  type="text"
                  placeholder="ለምሳሌ፡ የአዳራሽ ጥገና..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCancelModalSession(null)}
                  className="rounded-xl text-xs font-bold cursor-pointer"
                >
                  ተመለስ
                </Button>
                <Button
                  onClick={handleExecuteCancel}
                  className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-black shadow-md cursor-pointer"
                >
                  ክፍለ-ጊዜውን ሰርዝ
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 MODAL: CREATE MAKE-UP SESSION */}
      {showMakeupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-lg w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  ተጨማሪ / ማካካሻ ክፍለ-ጊዜ ፍጠር (Make-Up Session)
                </h3>
                <p className="text-xs text-slate-500">
                  ለተወሰነ ክፍልና ፈረቃ የተለየ ማካካሻ ክፍለ-ጊዜ ያዘጋጁ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowMakeupModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateMakeup} className="space-y-3">
              {/* Optional Title */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  የክፍለ-ጊዜ ርዕስ (አማራጭ)
                </label>
                <input
                  type="text"
                  placeholder="ለምሳሌ፡ የመስቀል በዓል ጠቅላላ ጉባኤ ወይም የ8ኛ ክፍል ማካካሻ"
                  value={makeupForm.title || ''}
                  onChange={(e) => setMakeupForm({ ...makeupForm, title: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                />
              </div>

              {/* Session Type Selector */}
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  የክፍለ-ጊዜ አይነት (Session Type)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: 'standard', label: 'መደበኛ (Single Class)', icon: '🏛️' },
                    { id: 'assembly', label: 'ጠቅላላ ጉባኤ (Assembly)', icon: '🎯' },
                    { id: 'holiday', label: 'የበዓል መርሃ-ግብር', icon: '✨' },
                    { id: 'combined', label: 'ጥምር ክፍሎች', icon: '👥' },
                  ].map((type) => {
                    const isSelected = (makeupForm.sessionType || 'standard') === type.id;
                    return (
                      <button
                        type="button"
                        key={type.id}
                        onClick={() => {
                          const isComb = type.id !== 'standard';
                          let targets = makeupForm.targetGrades || [];
                          if (type.id === 'assembly' && targets.length === 0) {
                            targets = GRADE_OPTIONS.map((g) => g.value);
                          }
                          setMakeupForm({
                            ...makeupForm,
                            sessionType: type.id,
                            isCombinedSession: isComb,
                            targetGrades: targets,
                          });
                        }}
                        className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span>{type.icon}</span>
                        <span className="truncate">{type.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Conditional Single Class vs Multi-Grade Combined */}
              {makeupForm.sessionType === 'standard' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      ክፍል
                    </label>
                    <select
                      value={makeupForm.grade}
                      onChange={(e) => {
                        const val = e.target.value;
                        const isDist = val.toLowerCase().includes('batch') || val.includes('ዙር');
                        setMakeupForm({
                          ...makeupForm,
                          grade: val,
                          studentType: isDist ? 'distance' : makeupForm.studentType,
                          shift: isDist ? '' : (makeupForm.shift || 'weekend'),
                        });
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                    >
                      {GRADE_OPTIONS.map((g) => (
                        <option key={g.value} value={g.value}>
                          {g.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      የትምህርት ዘርፍ
                    </label>
                    <select
                      value={makeupForm.studentType}
                      onChange={(e) => {
                        const sType = e.target.value;
                        setMakeupForm({
                          ...makeupForm,
                          studentType: sType,
                          shift: sType === 'distance' ? '' : (makeupForm.shift || 'weekend'),
                        });
                      }}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                    >
                      <option value="regular">🏛️ መደበኛ (Regular)</option>
                      <option value="distance">🌐 የርቀት (Distance)</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                      የመማሪያ ፈረቃ
                    </label>
                    <select
                      value={makeupForm.shift}
                      disabled={makeupForm.studentType === 'distance'}
                      onChange={(e) => setMakeupForm({ ...makeupForm, shift: e.target.value })}
                      className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold disabled:opacity-50"
                    >
                      <option value="weekend">☀️ የቀን ፈረቃ (Weekend)</option>
                      <option value="night">🌙 የማታ ፈረቃ (Night)</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-800 dark:text-slate-200">
                      የሚሳተፉ ክፍሎች (Target Grades)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setMakeupForm({ ...makeupForm, targetGrades: GRADE_OPTIONS.map((g) => g.value) })}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer"
                      >
                        ሁሉንም ምረጥ
                      </button>
                      <button
                        type="button"
                        onClick={() => setMakeupForm({ ...makeupForm, targetGrades: GRADE_OPTIONS.filter((g) => !g.value.includes('Batch')).map((g) => g.value) })}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-300 cursor-pointer"
                      >
                        መደበኛ ብቻ
                      </button>
                      <button
                        type="button"
                        onClick={() => setMakeupForm({ ...makeupForm, targetGrades: [] })}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-500 hover:bg-slate-200 cursor-pointer"
                      >
                        አፅዳ
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {GRADE_OPTIONS.map((g) => {
                      const isChecked = (makeupForm.targetGrades || []).includes(g.value);
                      return (
                        <button
                          type="button"
                          key={g.value}
                          onClick={() => {
                            const current = makeupForm.targetGrades || [];
                            const updated = isChecked
                              ? current.filter((x) => x !== g.value)
                              : [...current, g.value];
                            setMakeupForm({
                              ...makeupForm,
                              targetGrades: updated,
                              grade: updated[0] || makeupForm.grade || 'Grade 8',
                            });
                          }}
                          className={`p-2 rounded-xl border text-xs font-bold flex items-center justify-between transition-all cursor-pointer ${
                            isChecked
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <span>{g.label}</span>
                          {isChecked && <Check className="w-3.5 h-3.5" />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                        ተፈጻሚ ፈረቃ (Allowed Shifts)
                      </label>
                      <select
                        value={makeupForm.shift}
                        onChange={(e) => setMakeupForm({ ...makeupForm, shift: e.target.value })}
                        className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                      >
                        <option value="weekend">☀️ የቀን ፈረቃ ብቻ (Weekend)</option>
                        <option value="night">🌙 የማታ ፈረቃ ብቻ (Night)</option>
                        <option value="all">🔄 ሁሉም ፈረቃዎች (All Shifts)</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block mb-1">
                        የትምህርት ዘርፍ (Allowed Tracks)
                      </label>
                      <select
                        value={makeupForm.studentType}
                        onChange={(e) => setMakeupForm({ ...makeupForm, studentType: e.target.value })}
                        className="w-full p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                      >
                        <option value="regular">🏛️ መደበኛ ብቻ (Regular)</option>
                        <option value="distance">🌐 የርቀት ብቻ (Distance)</option>
                        <option value="all">🌐 ሁሉም ዘርፎች (All Tracks)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    ቀን
                  </label>
                  <input
                    type="date"
                    value={makeupForm.sessionDate}
                    onChange={(e) => setMakeupForm({ ...makeupForm, sessionDate: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    መጀመሪያ ሰዓት
                  </label>
                  <input
                    type="time"
                    value={makeupForm.startTime}
                    onChange={(e) => setMakeupForm({ ...makeupForm, startTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                  {makeupForm.startTime && (
                    <p className="text-[10px] text-slate-500 mt-0.5 font-medium">
                      🕒 {formatEthiopianClockPreview(makeupForm.startTime)}
                    </p>
                  )}
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                    ማብቂያ ሰዓት
                  </label>
                  <input
                    type="time"
                    value={makeupForm.endTime}
                    onChange={(e) => setMakeupForm({ ...makeupForm, endTime: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  />
                  {makeupForm.endTime && (
                    <p className="text-[10px] text-slate-500 mt-0.5 font-medium">
                      🕒 {formatEthiopianClockPreview(makeupForm.endTime)}
                    </p>
                  )}
                </div>
              </div>

              {(() => {
                const err = getShiftDateValidationError({
                  dateStr: makeupForm.sessionDate,
                  studentType: makeupForm.studentType,
                  shift: makeupForm.shift,
                  sessionType: makeupForm.sessionType,
                });
                const timeErr = getTimeRangeValidationError(makeupForm.startTime, makeupForm.endTime);
                const nightWarn = getNightShiftTimeWarning(makeupForm.shift, makeupForm.startTime);
                const msg = err || timeErr;
                return (
                  <>
                    {msg && (
                      <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300">
                        {msg}
                      </div>
                    )}
                    {!msg && nightWarn && (
                      <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                        {nightWarn}
                      </div>
                    )}
                  </>
                );
              })()}

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  ቦታ / የመማሪያ ክፍል
                </label>
                <input
                  type="text"
                  placeholder="ለምሳሌ፡ አዳራሽ B"
                  value={makeupForm.location}
                  onChange={(e) => setMakeupForm({ ...makeupForm, location: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                />
              </div>

              {/* Assigned Takers for Make-Up Session */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    የተፈቀደላቸው መዝጋቢዎች / መምህራንና ባለብዙ ሚና ተማሪዎች (Assigned Takers)
                  </label>
                  <span className="text-[10px] text-slate-400 font-bold">
                    {makeupForm.assignedTakers?.length || 0} ተመርጠዋል
                  </span>
                </div>
                <select
                  multiple
                  value={makeupForm.assignedTakers || []}
                  onChange={(e) => {
                    const selected = Array.from(e.target.selectedOptions, (option) => option.value);
                    setMakeupForm({ ...makeupForm, assignedTakers: selected });
                  }}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs h-28 focus:ring-2 focus:ring-emerald-500 font-medium"
                >
                  {/* Multi-role Students */}
                  {availableTakers.some((t) => t.type === 'student_multi') && (
                    <optgroup label="🎓 ባለብዙ ሚና ተማሪዎች (Multi-Role Students with Scan Access)">
                      {availableTakers
                        .filter((t) => t.type === 'student_multi')
                        .map((t) => (
                          <option key={t.userId || t._id} value={t.userId || t._id}>
                            🎓 {t.fullName} {t.grade ? `(${t.grade})` : ''} {t.studentId ? `[${t.studentId}]` : ''}
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {/* Teachers */}
                  <optgroup label="👨‍🏫 መምህራን (Teachers)">
                    {availableTakers
                      .filter((t) => t.type === 'teacher' || (!t.type && (t.userId || t._id)))
                      .map((t) => (
                        <option key={t.userId || t._id} value={t.userId || t._id}>
                          👨‍🏫 {t.fullName} ({t.phone || 'Teacher'})
                        </option>
                      ))}
                  </optgroup>
                  {/* Staff / Ushers */}
                  {availableTakers.some((t) => t.type === 'staff') && (
                    <optgroup label="🛡️ ሰራተኞችና አስተባባሪዎች (Staff / Ushers)">
                      {availableTakers
                        .filter((t) => t.type === 'staff')
                        .map((t) => (
                          <option key={t.userId || t._id} value={t.userId || t._id}>
                            🛡️ {t.fullName} ({t.phone || 'Staff'})
                          </option>
                        ))}
                    </optgroup>
                  )}
                </select>
                <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400">
                  <span>Ctrl በመጫን ከአንድ በላይ መዝጋቢዎችን መምረጥ ይችላሉ</span>
                  <span>🎓 ባለብዙ ሚና ተማሪዎችና 👨‍🏫 መምህራን</span>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowMakeupModal(false)}
                  className="rounded-xl text-xs font-bold cursor-pointer"
                >
                  ተመለስ
                </Button>
                <Button
                  type="submit"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-md cursor-pointer"
                >
                  ማካካሻ ክፍለ-ጊዜ ፍጠር
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🌟 MODAL: SESSION ROSTER VIEWER */}
      {selectedSessionForRoster && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-2xl w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  የክፍለ-ጊዜው ተማሪዎች ዝርዝርና የተገኝነት ሁኔታ
                </h3>
                <p className="text-xs text-slate-500">
                  {formatGradeAmharic(selectedSessionForRoster.grade)} ({selectedSessionForRoster.sessionDate})
                  {(selectedSessionForRoster.createdBy?.fullName || selectedSessionForRoster.scheduleId?.createdBy?.fullName) && (
                    <span className="ml-2 text-indigo-600 dark:text-indigo-400 font-bold">
                      • የፈጠረው፦ {selectedSessionForRoster.createdBy?.fullName || selectedSessionForRoster.scheduleId?.createdBy?.fullName}
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSessionForRoster(null)}
                className="p-2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick search & check-in within this session */}
            <div className="relative">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="በዚህ ክፍለ-ጊዜ ተማሪ በስም ወይም መታወቂያ ፈልገው ይመዝግቡ..."
                  value={rosterStudentSearch}
                  onChange={(e) => setRosterStudentSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs"
                />
              </div>

              {rosterSearchResults.length > 0 && (
                <div className="absolute top-full left-0 right-0 z-30 mt-1 bg-white dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-700">
                  {rosterSearchResults.map((st) => (
                    <div
                      key={st._id}
                      className="p-2.5 flex items-center justify-between text-xs hover:bg-slate-50 dark:hover:bg-slate-700/60"
                    >
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white block">
                          {st.fullName || [st.firstName, st.middleName, st.lastName].filter(Boolean).join(' ')}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {st.studentId || '-'} • {formatGradeAmharic(st.grade)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleUpdateStudentSessionStatus(st._id, 'Present', st)}
                          className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold"
                        >
                          ተገኝቷል
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateStudentSessionStatus(st._id, 'Late', st)}
                          className="px-2 py-1 rounded bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-bold"
                        >
                          ዘግይቷል
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Progress Bar, Filter Tabs & Bulk Unmarked Actions */}
            {sessionRoster.length > 0 && (
              <div className="space-y-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span className="text-slate-600 dark:text-slate-300">
                    የተመዘገቡ፦ <strong>{sessionRosterCounts.all - sessionRosterCounts.unscanned} / {sessionRosterCounts.all}</strong>
                  </span>
                  <span className="text-[#1e3a8a] dark:text-blue-400 font-black">
                    {Math.round(((sessionRosterCounts.all - sessionRosterCounts.unscanned) / sessionRosterCounts.all) * 100)}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-[#1e3a8a] transition-all"
                    style={{
                      width: `${Math.round(((sessionRosterCounts.all - sessionRosterCounts.unscanned) / sessionRosterCounts.all) * 100)}%`,
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 flex-wrap">
                    {[
                      { id: 'all', label: `ሁሉም (${sessionRosterCounts.all})` },
                      { id: 'unscanned', label: `ያልተመዘገቡ (${sessionRosterCounts.unscanned})` },
                      { id: 'Present', label: `ተገኝተዋል (${sessionRosterCounts.Present})` },
                      { id: 'Late', label: `ዘግይተዋል (${sessionRosterCounts.Late})` },
                      { id: 'Excused', label: `ፈቃድ (${sessionRosterCounts.Excused})` },
                      { id: 'Absent', label: `ቀሪ (${sessionRosterCounts.Absent})` },
                    ].map((pill) => (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setSessionRosterStatusFilter(pill.id)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-all ${
                          sessionRosterStatusFilter === pill.id
                            ? 'bg-[#1e3a8a] text-white'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {pill.label}
                      </button>
                    ))}
                  </div>
                  {sessionRosterCounts.unscanned > 0 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBulkMarkingSession}
                        onClick={() => handleBulkMarkSessionUnmarked('Present')}
                        className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold disabled:opacity-50 cursor-pointer"
                      >
                        ያልተመዘገቡ → ተገኝቷል
                      </button>
                      <button
                        type="button"
                        disabled={isBulkMarkingSession}
                        onClick={() => handleBulkMarkSessionUnmarked('Absent')}
                        className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold disabled:opacity-50 cursor-pointer"
                      >
                        ያልተመዘገቡ → ቀሪ
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {sessionRosterLoading ? (
                <div className="py-12 text-center text-xs text-slate-400">እየተጫነ ነው...</div>
              ) : filteredModalSessionRoster.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">በዚህ ማጣሪያ ተማሪዎች አልተገኙም</div>
              ) : (
                filteredModalSessionRoster.map((s, idx) => (
                  <div
                    key={s.studentId}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="w-5 font-mono text-slate-400">{idx + 1}</span>
                      <div>
                        <span className="font-bold text-slate-900 dark:text-white block">
                          {s.name}
                        </span>
                        <span className="text-[10px] text-slate-400">{s.code ? `ID: ${s.code}` : ''}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 self-end sm:self-auto flex-wrap">
                      {['Present', 'Late', 'Excused', 'Absent'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleUpdateStudentSessionStatus(s.studentId, st)}
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                            s.status === st
                              ? st === 'Present'
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : st === 'Late'
                                ? 'bg-amber-500 text-white shadow-xs'
                                : st === 'Excused'
                                ? 'bg-blue-600 text-white shadow-xs'
                                : 'bg-rose-600 text-white shadow-xs'
                              : 'bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600'
                          }`}
                        >
                          {st === 'Present'
                            ? 'ተገኝቷል'
                            : st === 'Late'
                            ? 'ዘግይቷል'
                            : st === 'Excused'
                            ? 'ፈቃድ'
                            : 'አልተገኘም'}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <Button
                onClick={() => setSelectedSessionForRoster(null)}
                className="bg-[#1e3a8a] text-white rounded-xl text-xs font-bold"
              >
                ዝጋ
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 MODAL: INLINE EDIT TODAY'S ATTENDANCE RECORD */}
      {editingTodayRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  የተገኝነት ሁኔታ አስተካክል
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingTodayRecord.studentName} • {formatGradeAmharic(editingTodayRecord.grade)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTodayRecord(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1.5">
                  ሁኔታ (Status)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: 'Present', label: '✅ ተገኝቷል (Present)', active: 'bg-emerald-600 text-white border-emerald-600' },
                    { value: 'Late', label: '🕒 ዘግይቷል (Late)', active: 'bg-amber-500 text-white border-amber-500' },
                    { value: 'Excused', label: '📋 በፈቃድ (Excused)', active: 'bg-blue-600 text-white border-blue-600' },
                    { value: 'Absent', label: '❌ አልተገኘም (Absent)', active: 'bg-rose-600 text-white border-rose-600' },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEditTodayStatus(opt.value)}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        editTodayStatus === opt.value
                          ? `${opt.active} shadow-sm`
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  ምክንያት / ማስታወሻ (Note / Excuse Reason)
                </label>
                <textarea
                  rows={3}
                  value={editTodayNote}
                  onChange={(e) => setEditTodayNote(e.target.value)}
                  placeholder="ለምሳሌ፡ በህመም ምክንያት ፈቃድ ጠይቋል..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:border-[#1e3a8a]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingTodayRecord(null)}
                  className="rounded-xl text-xs font-bold cursor-pointer"
                >
                  ተመለስ
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveTodayRecordEdit}
                  disabled={isUpdatingRecord}
                  className="bg-[#1e3a8a] hover:bg-[#163177] text-white rounded-xl text-xs font-black shadow-md cursor-pointer"
                >
                  {isUpdatingRecord ? 'በማስቀመጥ ላይ...' : 'ለውጡን አስቀምጥ'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AttendanceManagement;