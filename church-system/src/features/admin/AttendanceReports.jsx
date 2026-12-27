'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  Download,
  Filter,
  Calendar,
  BookOpen,
  GraduationCap,
  Clock,
  Search,
  Users,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  XCircle,
  RefreshCw,
  Printer,
  Sparkles,
  ArrowUpDown,
  RotateCcw,
  QrCode,
  ArrowRight,
  TrendingUp,
  Building,
  Globe,
  Sun,
  Moon,
  Edit2,
  Trash2,
  X,
  Send,
  BarChart3,
  Grid3X3,
  UserCheck,
  CheckSquare,
  Layers,
  FileSpreadsheet,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import {
  PageHeader,
  Card,
  Button,
  Badge,
  DataTable,
  DataTableColumnHeader,
} from '../../components/ui';
import {
  useAttendanceReport,
  useAttendanceSessions,
  useUpdateAttendance,
  useBulkUpdateAttendance,
  useDeleteAttendance,
} from '../../hooks/queries/useAttendance';
import { useCourses } from '../../hooks/queries/useCourses';
import { useTeachers } from '../../hooks/queries/useTeachers';
import { formatEthiopianDate, getEthiopianLocalDateString } from '../../utils/ethiopianDate';
import { formatGradeAmharic, GRADE_FILTER_OPTIONS } from '../../constants/registrationOptions';
import { FadeIn, StaggerContainer, StaggerItem, MotionCard } from '../../components/motion';
import { toast } from '../../utils/toast';

const GRADE_OPTIONS = GRADE_FILTER_OPTIONS.filter(g => g.value !== '');

const getStatusBadge = (status) => {
  switch (status) {
    case 'Present':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          <span>ተገኝቷል</span>
        </span>
      );
    case 'Late':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
          <Clock className="w-3.5 h-3.5 text-amber-500" />
          <span>ዘግይቷል</span>
        </span>
      );
    case 'Excused':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
          <AlertCircle className="w-3.5 h-3.5 text-blue-500" />
          <span>በፈቃድ</span>
        </span>
      );
    case 'Absent':
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
          <XCircle className="w-3.5 h-3.5 text-rose-500" />
          <span>አልተገኘም</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
          <span>{status || '—'}</span>
        </span>
      );
  }
};

const getModeBadge = (studentType, shift) => {
  const isDistance = studentType === 'distance';
  if (isDistance) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
        <Globe className="w-3 h-3 text-indigo-500" />
        <span>የርቀት</span>
      </span>
    );
  }

  const isNight = isNightShiftValue(shift);
  return (
    <div className="inline-flex items-center gap-1.5">
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 dark:bg-blue-950/50 text-[#1657b8] dark:text-blue-300 border border-blue-200 dark:border-blue-800">
        <Building className="w-3 h-3 text-[#1657b8]" />
        <span>መደበኛ</span>
      </span>
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
        {isNight ? <Moon className="w-2.5 h-2.5 text-indigo-400" /> : <Sun className="w-2.5 h-2.5 text-amber-500" />}
        <span>{isNight ? 'ማታ' : 'ቀን'}</span>
      </span>
    </div>
  );
};

const STATUS_BILINGUAL = {
  Present: 'ተገኝቷል (Present)',
  Late: 'አርፍዷል (Late)',
  Excused: 'በፈቃድ (Excused)',
  Absent: 'አልተገኘም (Absent)',
};

const isNightShiftValue = (val) => {
  const s = String(val || '').toLowerCase().trim();
  return s === 'night' || s === 'የማታ' || s === 'ማታ';
};

const toEatDateKey = (dateVal) => {
  if (!dateVal) return '';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + 3 * 60 * 60 * 1000).toISOString().split('T')[0];
};

const downloadCSV = (rows, filename = 'attendance-report.csv') => {
  if (!rows.length) return;
  const headers = [
    'የተማሪ መለያ',
    'ተማሪ',
    'የምዝገባ ዓይነት',
    'ፈረቃ',
    'ክፍል',
    'ክፍለ-ጊዜ / ኮርስ',
    'መምህር',
    'ቀን',
    'የመግቢያ ሰዓት',
    'ሁኔታ',
    'ምክንያት / ማስታወሻ',
    'የትምህርት ዘመን',
    'ሴሚስተር',
  ];
  const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const csvRows = [headers.map(csvCell).join(',')];
  rows.forEach((r) => {
    const studentType = r.studentType || r.student?.studentType || 'regular';
    const shift = r.shift || r.student?.shift || (studentType === 'distance' ? '-' : 'weekend');
    const noteText = r.excuseReason || r.note || '';
    const studentCustomId = r.student?.studentId || r.studentId || '—';

    csvRows.push(
      [
        studentCustomId,
        r.studentName || r.student?.fullName || [r.student?.firstName, r.student?.middleName, r.student?.lastName].filter(Boolean).join(' ') || '',
        studentType === 'distance' ? 'የርቀት' : 'መደበኛ',
        isNightShiftValue(shift) ? 'የማታ' : studentType === 'distance' ? '-' : 'የቀን / ቅዳሜና እሁድ',
        formatGradeAmharic(r.grade || r.student?.grade || r.student?.batch),
        r.sessionId?.title || r.session || r.courseName || r.course?.name || 'አጠቃላይ',
        r.teacherName || r.teacher?.fullName || '—',
        formatEthiopianDate(r.date),
        r.checkInTime ? new Date(r.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-',
        STATUS_BILINGUAL[r.status] || r.status || '',
        noteText,
        r.academicYear || '',
        r.semester || '',
      ].map(csvCell).join(',')
    );
  });
  // Add UTF-8 BOM so Excel opens Amharic characters properly
  const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const EXCUSE_PRESETS = ['ህመም', 'ጉዞ', 'የቤተሰብ ጉዳይ', 'ፈተና', 'የሥራ ጫና'];

const downloadStudentSummaryCSV = (rows, filename = 'student-attendance-summary.csv') => {
  if (!rows.length) return;
  const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const headers = [
    'የተማሪ መለያ',
    'ተማሪ',
    'ክፍል',
    'ጠቅላላ ክፍለ-ጊዜ',
    'በሰዓቱ (Present)',
    'ዘግይቷል (Late)',
    'በፈቃድ (Excused)',
    'አልተገኘም (Absent)',
    'ተከታታይ ቀሪ',
    'የመገኘት ምጣኔ (%)',
    'ደረጃ',
  ];
  const csvRows = [headers.map(csvCell).join(',')];
  rows.forEach((s) => {
    const risk = s.rate >= 85 ? 'ጥሩ' : s.rate >= 75 ? 'መካከለኛ' : 'አሳሳቢ (<75%)';
    csvRows.push(
      [
        csvCell(s.studentCustomId || '—'),
        csvCell(s.name),
        csvCell(formatGradeAmharic(s.grade)),
        s.total,
        s.present,
        s.late,
        s.excused,
        s.absent,
        s.consecutiveAbsent,
        `${s.rate}%`,
        csvCell(risk),
      ].join(',')
    );
  });
  const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const downloadMatrixCSV = (dates, rows, filename = 'attendance-matrix-sheet.csv') => {
  if (!rows.length || !dates.length) return;
  const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const statusCode = { Present: 'P', Late: 'L', Excused: 'E', Absent: 'A' };
  const headers = [
    csvCell('የተማሪ መለያ'),
    csvCell('ተማሪ'),
    csvCell('ክፍል'),
    ...dates.map((d) => csvCell(`${formatEthiopianDate(d)} (${d})`)),
    csvCell('የመገኘት ምጣኔ (%)'),
  ];
  const csvRows = [headers.join(',')];
  rows.forEach((r) => {
    csvRows.push(
      [
        csvCell(r.studentCustomId || '—'),
        csvCell(r.name),
        csvCell(formatGradeAmharic(r.grade)),
        ...dates.map((d) => csvCell(statusCode[r.byDate[d]] || '-')),
        `${r.rate}%`,
      ].join(',')
    );
  });
  const blob = new Blob(['\uFEFF' + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

const AttendanceReports = () => {
  const navigate = useNavigate();
  const [activeViewTab, setActiveViewTab] = useState('table'); // 'table' | 'students' | 'matrix' | 'classes' | 'insights'
  const [filters, setFilters] = useState({
    startDate: '',
    endDate: '',
    courseId: '',
    sessionId: '',
    grade: '',
    status: '',
    teacher: '',
    studentType: '', // '' | 'regular' | 'distance'
    shift: '',       // '' | 'weekend' | 'night'
    search: '',
  });

  const { data: courses = [] } = useCourses();
  const { data: teachers = [] } = useTeachers();
  const { data: sessionsList = [] } = useAttendanceSessions({
    startDate: filters.startDate,
    endDate: filters.endDate,
    grade: filters.grade,
  });
  const { data: records = [], isLoading, isFetching, isError, error, refetch } = useAttendanceReport(filters);
  const updateAttendanceMutation = useUpdateAttendance();
  const bulkUpdateMutation = useBulkUpdateAttendance();
  const deleteAttendanceMutation = useDeleteAttendance();

  // Inline Edit & Bulk Edit Modal State
  const [editingRecord, setEditingRecord] = useState(null);
  const [editStatus, setEditStatus] = useState('Present');
  const [editNote, setEditNote] = useState('');
  const [selectedRecordIds, setSelectedRecordIds] = useState([]);
  const [showBulkEditModal, setShowBulkEditModal] = useState(false);
  const [bulkStatus, setBulkStatus] = useState('Present');
  const [bulkNote, setBulkNote] = useState('');

  // Telegram Summary Modal & Bulk Reminder State
  const [showTelegramModal, setShowTelegramModal] = useState(false);
  const [tgSendToSelf, setTgSendToSelf] = useState(true);
  const [tgSendToGroups, setTgSendToGroups] = useState(false);
  const [sendingTelegram, setSendingTelegram] = useState(false);
  const [sendingDmId, setSendingDmId] = useState(null);
  const [sendingBulkReminders, setSendingBulkReminders] = useState(false);

  // Per-student summary filter
  const [studentSummaryFilter, setStudentSummaryFilter] = useState('all'); // 'all' | 'at_risk' | 'perfect'

  const handleSendAtRiskDm = async (studentItem, e) => {
    e?.stopPropagation?.();
    if (!studentItem?.id) return;
    setSendingDmId(studentItem.id);
    try {
      const dmText =
        `🔔 *የተገኝነት ማሳሰቢያ (Attendance Reminder)*\n\n` +
        `ሰላም *${studentItem.name}*፣\n` +
        `በተክለ ሳዊሮስ ሰንበት ትምህርት ቤት የቅርብ ጊዜ የመገኘት ምጣኔዎ *${studentItem.rate}%* (❌ ${studentItem.absent} ቀሪ) ሆኗል።\n\n` +
        `እባክዎ በመደበኛነት በክፍል እንዲገኙ ወይም አስቸኳይ ችግር ካለ ለክፍል መምህርዎ እንዲያሳውቁ በፍቅር እናሳስባለን። 🕊️`;

      const res = await apiFetch('/api/telegram/send-student-dm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentId: studentItem.id, message: dmText }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        toast.success(json.message || `ለ ${studentItem.name} የቴሌግራም ማሳሰቢያ ተልኳል!`);
      } else {
        toast.warning(json.message || 'ተማሪው የቴሌግራም ቦት አላገናኘም።');
      }
    } catch {
      toast.error('ማሳሰቢያውን መላክ አልተቻለም።');
    } finally {
      setSendingDmId(null);
    }
  };

  const handleSendBulkAtRiskReminders = async (targetList = atRiskStudentsInFilter) => {
    if (!targetList || targetList.length === 0) return;
    if (
      !window.confirm(
        `ለ ${targetList.length} ዝቅተኛ ተገኝነት ላላቸው ተማሪዎች (<75%) የቴሌግራም ማሳሰቢያ መላክ እርግጠኛ ነዎት?`
      )
    ) {
      return;
    }
    setSendingBulkReminders(true);
    try {
      const res = await apiFetch('/api/telegram/send-bulk-reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          students: targetList.map((s) => ({
            id: s.id,
            name: s.name,
            rate: s.rate,
            absent: s.absent,
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        toast.success(json.message || `ለ ${json.sent || 0} ተማሪዎች ማሳሰቢያ ተልኳል!`);
      } else {
        toast.error(json.message || 'የቡድን ማሳሰቢያ መላክ አልተቻለም');
      }
    } catch {
      toast.error('የቴሌግራም ግንኙነት ስህተት ተፈጥሯል');
    } finally {
      setSendingBulkReminders(false);
    }
  };

  const handleSendSummaryToTelegram = async () => {
    if (totalCount === 0) return;
    if (!tgSendToSelf && !tgSendToGroups) {
      toast.warning('ቢያንስ አንድ መድረሻ (የግል ቴሌግራም ወይም የክፍል ግሩፕ) ይምረጡ');
      return;
    }
    setSendingTelegram(true);
    try {
      const dateSpan = filters.startDate || filters.endDate
        ? `${filters.startDate || '...'} እስከ ${filters.endDate || '...'}`
        : formatEthiopianDate(new Date());
      let msg = `📊 *የተገኝነት ሪፖርት ማጠቃለያ*\n`;
      msg += `📅 ጊዜ፦ ${dateSpan}\n`;
      if (filters.grade) msg += `🏫 ክፍል፦ ${formatGradeAmharic(filters.grade)}\n`;
      msg += `━━━━━━━━━━━━━━━━━━━━\n`;
      msg += `📋 ጠቅላላ መዝገቦች፦ *${totalCount}*\n`;
      msg += `🟢 በሰዓቱ፦ ${presentCount} | 🟡 የዘገዩ፦ ${lateCount}\n`;
      msg += `🔵 በፈቃድ፦ ${excusedCount} | 🔴 ያልተገኙ፦ ${absentCount}\n`;
      msg += `📈 *የተገኝነት ምጣኔ፦* *${attendanceRate}%* (በሰዓቱ፦ ${onTimeRate}%)\n`;
      if (atRiskStudentsInFilter.length > 0) {
        msg += `\n⚠️ *ዝቅተኛ ተገኝነት (<75%) — ${atRiskStudentsInFilter.length} ተማሪዎች፦*\n`;
        atRiskStudentsInFilter.slice(0, 8).forEach((s) => {
          msg += `• *${s.name}* (${formatGradeAmharic(s.grade)}) — ${s.rate}% (❌ ${s.absent})\n`;
        });
      }

      const res = await apiFetch('/api/admin/reports/send-telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageText: msg,
          targetGrade: filters.grade || null,
          targetShift: filters.shift || null,
          sendToSelf: tgSendToSelf,
          sendToGroups: tgSendToGroups,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(json.message || 'ማጠቃለያው ወደ ቴሌግራም ተልኳል!');
        setShowTelegramModal(false);
      } else {
        toast.error(json.message || 'ወደ ቴሌግራም መላክ አልተቻለም');
      }
    } catch {
      toast.error('የቴሌግራም ግንኙነት ስህተት ተፈጥሯል');
    } finally {
      setSendingTelegram(false);
    }
  };

  const handleBulkSaveEdit = async () => {
    if (selectedRecordIds.length === 0) return;
    try {
      const res = await bulkUpdateMutation.mutateAsync({
        recordIds: selectedRecordIds,
        status: bulkStatus,
        note: bulkNote,
        excuseReason: bulkNote,
      });
      toast.success(res.message || `${selectedRecordIds.length} መዝገቦች ተስተካክለዋል`);
      setSelectedRecordIds([]);
      setBulkNote('');
      setShowBulkEditModal(false);
    } catch (err) {
      toast.error(err.message || 'የቡድን ማስተካከያ አልተሳካም');
    }
  };

  const handleOpenEdit = useCallback((record) => {
    setEditingRecord(record);
    setEditStatus(record.status || 'Present');
    setEditNote(record.excuseReason || record.note || '');
  }, []);

  const handleSaveEdit = async () => {
    if (!editingRecord) return;
    try {
      await updateAttendanceMutation.mutateAsync({
        id: editingRecord._id,
        status: editStatus,
        note: editNote,
        excuseReason: editNote,
      });
      toast.success('የመገኘት መዝገቡ በተሳካ ሁኔታ ተስተካክሏል');
      setEditingRecord(null);
    } catch (err) {
      toast.error(err.message || 'ማስተካከል አልተቻለም');
    }
  };

  const handleDeleteRecord = useCallback(async (record) => {
    const name = record.studentName || record.student?.fullName || 'ተማሪ';
    if (!window.confirm(`የ${name} የመገኘት መዝገብን መሰረዝ እርግጠኛ ነዎት?`)) return;
    try {
      await deleteAttendanceMutation.mutateAsync(record._id);
      toast.success('የመገኘት መዝገቡ ተሰርዟል');
    } catch (err) {
      toast.error(err.message || 'መሰረዝ አልተቻለም');
    }
  }, [deleteAttendanceMutation]);

  // Available courses cascaded by selected grade/studentType
  const availableCoursesForFilter = useMemo(() => {
    return courses.filter((c) => {
      if (filters.studentType && c.studentType && c.studentType !== filters.studentType) return false;
      if (filters.grade && c.grade) {
        const norm = (str) => {
          const m = str.match(/\d+/);
          if (m) return (str.toLowerCase().includes('batch') || str.includes('ዙር')) ? `batch_${m[0]}` : `grade_${m[0]}`;
          return str.toLowerCase().replace(/\s+/g, '');
        };
        if (norm(c.grade) !== norm(filters.grade)) return false;
      }
      return true;
    });
  }, [courses, filters.studentType, filters.grade]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => {
      const next = { ...prev, [name]: value };
      // If studentType changed to distance, clear shift
      if (name === 'studentType' && value === 'distance') {
        next.shift = '';
      }
      // If grade changed and courseId is no longer valid for that grade, clear courseId & sessionId
      if (name === 'grade') {
        next.courseId = '';
        next.sessionId = '';
      }
      return next;
    });
  };

  const handleResetFilters = () => {
    setSelectedRecordIds([]);
    setFilters({
      startDate: '',
      endDate: '',
      courseId: '',
      sessionId: '',
      grade: '',
      status: '',
      teacher: '',
      studentType: '',
      shift: '',
      search: '',
    });
  };

  // Quick Date Preset helper (Ethiopian local date)
  const applyDatePreset = (preset) => {
    const today = new Date();
    const formatDate = (d) => getEthiopianLocalDateString(d);

    if (preset === 'today') {
      const todayStr = formatDate(today);
      setFilters((prev) => ({ ...prev, startDate: todayStr, endDate: todayStr }));
    } else if (preset === 'week') {
      const startOfWeek = new Date(today);
      startOfWeek.setDate(today.getDate() - today.getDay());
      setFilters((prev) => ({
        ...prev,
        startDate: formatDate(startOfWeek),
        endDate: formatDate(today),
      }));
    } else if (preset === 'month') {
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      setFilters((prev) => ({
        ...prev,
        startDate: formatDate(startOfMonth),
        endDate: formatDate(today),
      }));
    } else if (preset === 'all') {
      setFilters((prev) => ({ ...prev, startDate: '', endDate: '' }));
    }
  };

  // Filter in memory by search query, studentType & shift (consistent with backend)
  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      const studentType = (r.studentType || r.student?.studentType || 'regular').toLowerCase();
      const shiftRaw = r.shift || r.student?.shift || '';
      const isNight = isNightShiftValue(shiftRaw);

      // Check studentType filter in memory as safeguard
      if (filters.studentType && studentType !== filters.studentType.toLowerCase()) {
        return false;
      }
      // Check shift filter even when studentType is '' (All)
      if (filters.shift && studentType !== 'distance') {
        const wantNight = isNightShiftValue(filters.shift);
        if (wantNight && !isNight) return false;
        if (!wantNight && isNight) return false;
      } else if (filters.shift && studentType === 'distance') {
        return false;
      }

      // Check text search
      if (!filters.search.trim()) return true;
      const term = filters.search.toLowerCase();
      const studentName = (r.studentName || r.student?.fullName || [r.student?.firstName, r.student?.middleName, r.student?.lastName].filter(Boolean).join(' ') || '').toLowerCase();
      const studentId = (r.student?.studentId || r.studentId || '').toLowerCase();
      const courseName = (r.sessionId?.title || r.session || r.courseName || r.course?.name || '').toLowerCase();
      return studentName.includes(term) || studentId.includes(term) || courseName.includes(term);
    });
  }, [records, filters.studentType, filters.shift, filters.search]);

  // Statistical calculations
  const totalCount = filteredRecords.length;
  const presentCount = filteredRecords.filter((r) => r.status === 'Present').length;
  const lateCount = filteredRecords.filter((r) => r.status === 'Late').length;
  const excusedCount = filteredRecords.filter((r) => r.status === 'Excused').length;
  const absentCount = filteredRecords.filter((r) => r.status === 'Absent').length;
  const regularCount = filteredRecords.filter((r) => (r.studentType || r.student?.studentType || 'regular').toLowerCase() !== 'distance').length;
  const distanceCount = totalCount - regularCount;
  // Approved Excused leave does not penalize attendance rate
  const countableTotal = presentCount + lateCount + absentCount;
  const attendanceRate = countableTotal > 0 ? Math.round(((presentCount + lateCount) / countableTotal) * 100) : (totalCount > 0 ? 100 : 0);
  const onTimeRate = countableTotal > 0 ? Math.round((presentCount / countableTotal) * 100) : (totalCount > 0 ? 100 : 0);

  // Accurate Shift & Program Comparison (Attended vs Total & Rate %)
  const shiftStats = useMemo(() => {
    const calc = (list) => {
      const total = list.length;
      const attended = list.filter((r) => r.status === 'Present' || r.status === 'Late').length;
      const absent = list.filter((r) => r.status === 'Absent').length;
      const countable = attended + absent;
      return { total, attended, absent, rate: countable > 0 ? Math.round((attended / countable) * 100) : (total > 0 ? 100 : 0) };
    };
    const regularRecs = filteredRecords.filter((r) => (r.studentType || r.student?.studentType || 'regular').toLowerCase() !== 'distance');
    const dayRecs = regularRecs.filter((r) => !isNightShiftValue(r.shift || r.student?.shift));
    const nightRecs = regularRecs.filter((r) => isNightShiftValue(r.shift || r.student?.shift));
    const distRecs = filteredRecords.filter((r) => (r.studentType || r.student?.studentType || '').toLowerCase() === 'distance');
    return { day: calc(dayRecs), night: calc(nightRecs), distance: calc(distRecs) };
  }, [filteredRecords]);

  // Class-by-Class Comparative Analytics (includes any extra grades/batches dynamically)
  const gradeAnalytics = useMemo(() => {
    const norm = (str) => {
      const clean = String(str || '').trim();
      const m = clean.match(/\d+/);
      if (m) return (clean.toLowerCase().includes('batch') || clean.includes('ዙር')) ? `batch_${m[0]}` : `grade_${m[0]}`;
      return clean.toLowerCase().replace(/\s+/g, '');
    };
    const baseGrades = ['Grade 7', 'Grade 8', 'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12', 'Batch 1', 'Batch 2'];
    const seenNorms = new Set(baseGrades.map(norm));
    const gradesList = [...baseGrades];
    filteredRecords.forEach((r) => {
      const raw = r.grade || r.student?.grade || r.student?.batch || '';
      if (raw && !seenNorms.has(norm(raw))) {
        seenNorms.add(norm(raw));
        gradesList.push(raw);
      }
    });

    return gradesList.map((g) => {
      const targetNorm = norm(g);
      const classRecords = filteredRecords.filter((r) => {
        const rGrade = r.grade || r.student?.grade || r.student?.batch || '';
        return norm(rGrade) === targetNorm;
      });
      const total = classRecords.length;
      const present = classRecords.filter((r) => r.status === 'Present').length;
      const late = classRecords.filter((r) => r.status === 'Late').length;
      const excused = classRecords.filter((r) => r.status === 'Excused').length;
      const absent = classRecords.filter((r) => r.status === 'Absent').length;
      const countable = present + late + absent;
      const rate = countable > 0 ? Math.round(((present + late) / countable) * 100) : (total > 0 ? 100 : 0);
      return {
        grade: g,
        label: formatGradeAmharic(g),
        total,
        present,
        late,
        excused,
        absent,
        rate,
      };
    });
  }, [filteredRecords]);

  // Daily Trend Analytics (Last 14 active dates in Ethiopian UTC+3 timezone)
  const dailyTrendInFilter = useMemo(() => {
    const map = new Map();
    for (const r of filteredRecords) {
      if (!r.date) continue;
      const dKey = toEatDateKey(r.date);
      if (!dKey) continue;
      if (!map.has(dKey)) {
        map.set(dKey, { date: dKey, total: 0, present: 0, late: 0, excused: 0, absent: 0 });
      }
      const e = map.get(dKey);
      e.total++;
      if (r.status === 'Present') e.present++;
      else if (r.status === 'Late') e.late++;
      else if (r.status === 'Excused') e.excused++;
      else if (r.status === 'Absent') e.absent++;
    }
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14)
      .map((d) => ({
        ...d,
        attended: d.present + d.late,
        rate: d.total > 0 ? Math.round(((d.present + d.late) / d.total) * 100) : 0,
      }));
  }, [filteredRecords]);

  // Comprehensive Per-Student Summary (with consecutive absence streak & risk tier)
  const studentSummaries = useMemo(() => {
    const map = new Map();
    for (const r of filteredRecords) {
      const sObj = r.student;
      const key = sObj?._id || r.student || r.studentName;
      if (!key) continue;
      const idStr = String(key);
      if (!map.has(idStr)) {
        const name = sObj
          ? [sObj.firstName, sObj.middleName, sObj.lastName].filter(Boolean).join(' ').trim() || sObj.fullName || r.studentName
          : r.studentName || 'ተማሪ';
        map.set(idStr, {
          id: idStr,
          studentCustomId: sObj?.studentId || '—',
          name,
          grade: r.grade || sObj?.grade || sObj?.batch || '—',
          studentType: r.studentType || sObj?.studentType || 'regular',
          shift: r.shift || sObj?.shift || 'weekend',
          hasTelegram: Boolean(sObj?.telegramChatId),
          present: 0,
          late: 0,
          excused: 0,
          absent: 0,
          attended: 0,
          total: 0,
          history: [],
        });
      }
      const e = map.get(idStr);
      e.total++;
      if (r.status === 'Present') {
        e.present++;
        e.attended++;
      } else if (r.status === 'Late') {
        e.late++;
        e.attended++;
      } else if (r.status === 'Excused') {
        e.excused++;
      } else if (r.status === 'Absent') {
        e.absent++;
      }
      e.history.push({ dateKey: toEatDateKey(r.date), status: r.status });
    }

    return Array.from(map.values())
      .map((s) => {
        // Compute current consecutive absent streak from most recent dates backwards
        const sortedDesc = [...s.history].sort((a, b) => b.dateKey.localeCompare(a.dateKey));
        let consecutiveAbsent = 0;
        for (const h of sortedDesc) {
          if (h.status === 'Absent') consecutiveAbsent++;
          else break;
        }
        const countable = s.attended + s.absent;
        const rate = countable > 0 ? Math.round((s.attended / countable) * 100) : (s.total > 0 ? 100 : 0);
        return { ...s, rate, consecutiveAbsent };
      })
      .sort((a, b) => a.rate - b.rate || b.absent - a.absent || a.name.localeCompare(b.name));
  }, [filteredRecords]);

  // At-Risk Students (<75% attendance) from filtered logs
  const atRiskStudentsInFilter = useMemo(
    () => studentSummaries.filter((s) => s.absent > 0 && s.rate < 75),
    [studentSummaries]
  );

  // Filtered per-student summary rows
  const displayedStudentSummaries = useMemo(() => {
    if (studentSummaryFilter === 'at_risk') return atRiskStudentsInFilter;
    if (studentSummaryFilter === 'perfect') return studentSummaries.filter((s) => s.rate === 100 && s.total > 0);
    return studentSummaries;
  }, [studentSummaries, atRiskStudentsInFilter, studentSummaryFilter]);

  // Attendance Matrix (Students x Dates Register Grid)
  const matrixData = useMemo(() => {
    const dateSet = new Set();
    const rowMap = new Map();

    for (const r of filteredRecords) {
      const dKey = toEatDateKey(r.date);
      if (!dKey) continue;
      dateSet.add(dKey);

      const sObj = r.student;
      const key = sObj?._id || r.student || r.studentName;
      if (!key) continue;
      const idStr = String(key);
      if (!rowMap.has(idStr)) {
        const name = sObj
          ? [sObj.firstName, sObj.middleName, sObj.lastName].filter(Boolean).join(' ').trim() || sObj.fullName || r.studentName
          : r.studentName || 'ተማሪ';
        rowMap.set(idStr, {
          id: idStr,
          studentCustomId: sObj?.studentId || '—',
          name,
          grade: r.grade || sObj?.grade || sObj?.batch || '—',
          byDate: {},
          attended: 0,
          total: 0,
        });
      }
      const entry = rowMap.get(idStr);
      // Prefer Present/Late/Excused over Absent if multiple records exist on same day
      const existing = entry.byDate[dKey];
      if (!existing || existing === 'Absent') {
        entry.byDate[dKey] = r.status;
      }
    }

    const dates = Array.from(dateSet).sort((a, b) => a.localeCompare(b)).slice(-20);
    const rows = Array.from(rowMap.values())
      .map((row) => {
        let attended = 0;
        let total = 0;
        dates.forEach((d) => {
          const st = row.byDate[d];
          if (st) {
            total++;
            if (st === 'Present' || st === 'Late') attended++;
          }
        });
        return { ...row, attended, total, rate: total > 0 ? Math.round((attended / total) * 100) : 0 };
      })
      .sort((a, b) => a.grade.localeCompare(b.grade) || a.name.localeCompare(b.name));

    return { dates, rows };
  }, [filteredRecords]);

  const toggleSelectRecord = useCallback((id) => {
    setSelectedRecordIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const toggleSelectAllFiltered = useCallback(() => {
    const allIds = filteredRecords.map((r) => r._id).filter(Boolean);
    setSelectedRecordIds((prev) => (prev.length === allIds.length && allIds.length > 0 ? [] : allIds));
  }, [filteredRecords]);

  const columns = useMemo(
    () => [
      {
        id: 'select',
        header: () => (
          <input
            type="checkbox"
            checked={filteredRecords.length > 0 && selectedRecordIds.length === filteredRecords.length}
            onChange={toggleSelectAllFiltered}
            title="ሁሉንም ምረጥ"
            className="w-4 h-4 rounded border-slate-300 text-[#1657b8] focus:ring-[#1657b8] cursor-pointer"
          />
        ),
        cell: ({ row }) => {
          const id = row.original._id;
          return (
            <input
              type="checkbox"
              checked={selectedRecordIds.includes(id)}
              onChange={() => toggleSelectRecord(id)}
              className="w-4 h-4 rounded border-slate-300 text-[#1657b8] focus:ring-[#1657b8] cursor-pointer"
            />
          );
        },
      },
      {
        accessorKey: 'studentName',
        header: ({ column }) => <DataTableColumnHeader column={column} title="ተማሪ" />,
        cell: ({ row }) => {
          const r = row.original;
          const name = r.studentName || r.student?.fullName || [r.student?.firstName, r.student?.middleName, r.student?.lastName].filter(Boolean).join(' ') || '—';
          const id = r.student?.studentId || r.studentId;
          return (
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#1657b8]/10 dark:bg-blue-900/30 text-[#1657b8] dark:text-amber-400 font-black text-xs flex items-center justify-center shrink-0">
                {name[0] || 'T'}
              </div>
              <div>
                <span className="font-bold text-slate-900 dark:text-white block leading-tight">{name}</span>
                {id && <span className="text-[10px] text-slate-400 font-mono">{id}</span>}
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'studentType',
        header: ({ column }) => <DataTableColumnHeader column={column} title="ዓይነትና ፈረቃ" />,
        cell: ({ row }) => {
          const studentType = row.original.studentType || row.original.student?.studentType || 'regular';
          const shift = row.original.shift || row.original.student?.shift || 'weekend';
          return getModeBadge(studentType, shift);
        },
      },
      {
        accessorKey: 'grade',
        header: ({ column }) => <DataTableColumnHeader column={column} title="ክፍል" />,
        cell: ({ row }) => {
          const val = row.original.grade || row.original.student?.grade;
          return <Badge variant="neutral" size="sm" className="font-semibold">{formatGradeAmharic(val)}</Badge>;
        },
      },
      {
        accessorKey: 'courseName',
        header: ({ column }) => <DataTableColumnHeader column={column} title="ክፍለ-ጊዜ / ኮርስ" />,
        cell: ({ row }) => {
          const course = row.original.sessionId?.title || row.original.session || row.original.courseName || row.original.course?.name;
          return (
            <span className="font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#1657b8] dark:text-amber-400 shrink-0" />
              <span>{course || 'አጠቃላይ'}</span>
            </span>
          );
        },
      },
      {
        accessorKey: 'teacherName',
        header: 'መምህር',
        cell: ({ row }) => {
          const teacher = row.original.teacherName || row.original.teacher?.fullName;
          return <span className="text-slate-600 dark:text-slate-300 text-xs font-medium">{teacher || '—'}</span>;
        },
      },
      {
        accessorKey: 'date',
        header: ({ column }) => <DataTableColumnHeader column={column} title="ቀን" />,
        cell: ({ getValue }) => (
          <span className="font-semibold text-slate-900 dark:text-white text-xs">
            {formatEthiopianDate(getValue())}
          </span>
        ),
      },
      {
        accessorKey: 'checkInTime',
        header: 'የመግቢያ ሰዓት',
        cell: ({ getValue }) => (
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
            {getValue() ? new Date(getValue()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
          </span>
        ),
      },
      {
        accessorKey: 'status',
        header: ({ column }) => <DataTableColumnHeader column={column} title="ሁኔታ" />,
        cell: ({ row }) => {
          const r = row.original;
          const reason = r.excuseReason || r.note;
          return (
            <div className="space-y-0.5">
              {getStatusBadge(r.status)}
              {reason && (
                <p className="text-[10px] text-slate-500 dark:text-slate-400 max-w-[160px] truncate" title={reason}>
                  📝 {reason}
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: 'ድርጊት',
        cell: ({ row }) => {
          const r = row.original;
          return (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleOpenEdit(r)}
                title="ሁኔታ አስተካክል"
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-950/60 text-slate-600 dark:text-slate-300 hover:text-[#1657b8] dark:hover:text-blue-300 transition-colors cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDeleteRecord(r)}
                title="መዝገብ ሰርዝ"
                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        },
      },
    ],
    [handleOpenEdit, handleDeleteRecord, filteredRecords.length, selectedRecordIds, toggleSelectAllFiltered, toggleSelectRecord]
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12 font-sans">
      {/* 🖨️ Print-Only Official Church Report Header */}
      <div className="hidden print:block border-b-2 border-slate-800 pb-4 mb-4">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-xl font-black text-slate-900">
              ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት — የመገኘት ሪፖርት
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              የማህደረ ስብሐት ቅድስት ልደታ ለማርያም ደብረ መድኃኒት መድኃኒዓለም ቤተክርስቲያን
            </p>
          </div>
          <div className="text-right text-xs text-slate-700">
            <p className="font-bold">የታተመበት ቀን፦ {formatEthiopianDate(new Date())}</p>
            <p>
              {filters.grade ? `ክፍል፦ ${formatGradeAmharic(filters.grade)} • ` : 'ሁሉም ክፍሎች • '}
              {filters.startDate || filters.endDate
                ? `${filters.startDate || '...'} - ${filters.endDate || '...'}`
                : 'ሁሉም ጊዜ'}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-5 gap-2 mt-3 text-center text-xs border border-slate-300 rounded-lg p-2">
          <div><strong>ጠቅላላ፦</strong> {totalCount}</div>
          <div><strong>በሰዓቱ፦</strong> {presentCount}</div>
          <div><strong>ዘግይተዋል፦</strong> {lateCount}</div>
          <div><strong>በፈቃድ፦</strong> {excusedCount}</div>
          <div><strong>ቀሪ፦</strong> {absentCount} ({attendanceRate}%)</div>
        </div>
      </div>

      {/* 🌟 1. Header Banner */}
      <FadeIn direction="down" duration={0.35} className="print:hidden">
        <PageHeader
          title="የመገኘት ሪፖርቶች"
          subtitle="የማህደረ ስብሐት ቅድስት ልደታ ለማርያም ደብረ መድኃኒት መድኃኒዓለም ቤተክርስቲያን • ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት"
          icon={ClipboardCheck}
          badge={
            <div className="flex items-center gap-2">
              <Badge variant="gold" size="sm" className="font-bold gap-1">
                <Sparkles className="w-3 h-3 text-amber-500" />
                <span>{totalCount} መዝገቦች</span>
              </Badge>
              {totalCount > 0 && (
                <Badge variant="approved" size="sm" className="font-bold">
                  {attendanceRate}% የመገኘት ምጣኔ
                </Badge>
              )}
            </div>
          }
          actions={
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isLoading || isFetching}
                className="gap-1.5 bg-white dark:bg-slate-900"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
                <span>አድስ</span>
              </Button>

              {totalCount > 0 && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowTelegramModal(true)}
                    disabled={sendingTelegram}
                    className="gap-1.5 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingTelegram ? 'በመላክ ላይ...' : 'ወደ ቴሌግራም'}</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => downloadCSV(filteredRecords)}
                    className="gap-1.5 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                  >
                    <Download className="w-3.5 h-3.5 text-amber-600" />
                    <span>CSV</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => window.print()}
                    className="gap-1.5 bg-white dark:bg-slate-900 hidden sm:inline-flex"
                  >
                    <Printer className="w-3.5 h-3.5 text-blue-600" />
                    <span>አትም</span>
                  </Button>
                </>
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/admin/attendance')}
                className="gap-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black border-none shadow-xs cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>ሳምንታዊ ፕሮግራሞችና ክፍለ-ጊዜዎች</span>
              </Button>

              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate('/admin/qr-scanner')}
                className="gap-1.5 bg-gradient-to-r from-[#1657b8] to-[#0f4699] text-white shadow-md cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR ስካነር ክፈት</span>
              </Button>
            </div>
          }
        />
      </FadeIn>

      {/* 🌟 2. Interactive KPI Summary Cards Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        {/* Total Records */}
        <MotionCard hoverY={-2}>
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between h-full">
            <div className="flex items-center justify-between mb-2">
              <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-400 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                ጠቅላላ
              </span>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
                {totalCount}
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                አጠቃላይ መዝገቦች
              </p>
            </div>
          </div>
        </MotionCard>

        {/* Regular vs Distance Breakdown */}
        <MotionCard hoverY={-2}>
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between h-full">
            <div className="flex items-center justify-between mb-2">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Globe className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded-full">
                ተማሪዎች
              </span>
            </div>
            <div>
              <div className="flex items-baseline gap-2">
                <p className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                  {regularCount} <span className="text-xs text-slate-400 font-normal">መደበኛ</span>
                </p>
              </div>
              <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400 mt-0.5 truncate">
                {distanceCount} የርቀት ተማሪዎች
              </p>
            </div>
          </div>
        </MotionCard>

        {/* Present */}
        <MotionCard hoverY={-2}>
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800/60 shadow-sm flex flex-col justify-between h-full">
            <div className="flex items-center justify-between mb-2">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-700">
                {totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0}%
              </span>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight">
                {presentCount}
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                በሰዓቱ የተገኙ
              </p>
            </div>
          </div>
        </MotionCard>

        {/* Late */}
        <MotionCard hoverY={-2}>
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800/60 shadow-sm flex flex-col justify-between h-full">
            <div className="flex items-center justify-between mb-2">
              <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Clock className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-full border border-amber-300 dark:border-amber-700">
                {totalCount > 0 ? Math.round((lateCount / totalCount) * 100) : 0}%
              </span>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 tracking-tight">
                {lateCount}
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                አርፍደው የተገኙ
              </p>
            </div>
          </div>
        </MotionCard>

        {/* Excused */}
        <MotionCard hoverY={-2}>
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-800/60 shadow-sm flex flex-col justify-between h-full">
            <div className="flex items-center justify-between mb-2">
              <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <AlertCircle className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 rounded-full border border-blue-300 dark:border-blue-700">
                {totalCount > 0 ? Math.round((excusedCount / totalCount) * 100) : 0}%
              </span>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-black text-blue-600 dark:text-blue-400 tracking-tight">
                {excusedCount}
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                በፈቃድ የቀሩ
              </p>
            </div>
          </div>
        </MotionCard>

        {/* Absent */}
        <MotionCard hoverY={-2}>
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm flex flex-col justify-between h-full">
            <div className="flex items-center justify-between mb-2">
              <div className="w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <XCircle className="w-4 h-4" />
              </div>
              <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded-full border border-rose-300 dark:border-rose-700">
                {totalCount > 0 ? Math.round((absentCount / totalCount) * 100) : 0}%
              </span>
            </div>
            <div>
              <p className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400 tracking-tight">
                {absentCount}
              </p>
              <p className="text-xs font-bold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                ያልተገኙ
              </p>
            </div>
          </div>
        </MotionCard>
      </div>

      {/* 🌟 3. Smart Filter & Search Card with Mode & Shift Options */}
      <Card variant="default" padding="md" className="space-y-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm print:hidden">
        {/* Quick Date Presets Bar & Instant Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs font-bold text-slate-600 dark:text-slate-400 mr-1 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-amber-500" />
              <span>ፈጣን ጊዜ፦</span>
            </span>
            <button
              type="button"
              onClick={() => applyDatePreset('today')}
              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-950 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              ዛሬ
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('week')}
              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-950 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              ይህ ሳምንት
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('month')}
              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 dark:hover:bg-amber-950 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              ይህ ወር
            </button>
            <button
              type="button"
              onClick={() => applyDatePreset('all')}
              className="px-2.5 py-1 text-xs font-bold rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-950 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              ሁሉም ጊዜ
            </button>
          </div>

          {/* Search by Student Name, ID, or Course */}
          <div className="relative min-w-[220px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              name="search"
              value={filters.search}
              onChange={handleChange}
              placeholder="ተማሪ በስም ወይም በመታወቂያ ፈልግ..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 outline-none focus:border-[#1657b8] transition-all"
            />
          </div>
        </div>

        {/* Detailed Filter Dropdowns (8 filters) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
          {/* 1. Student Type (Mode) */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block">
              የምዝገባ ዓይነት
            </label>
            <select
              name="studentType"
              value={filters.studentType}
              onChange={handleChange}
              className="w-full p-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:border-[#1657b8] cursor-pointer"
            >
              <option value="">ሁሉም ዘርፎች</option>
              <option value="regular">🏛️ መደበኛ</option>
              <option value="distance">🌐 የርቀት</option>
            </select>
          </div>

          {/* 2. Grade */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block">
              ክፍል / ባች
            </label>
            <select
              name="grade"
              value={filters.grade}
              onChange={handleChange}
              className="w-full p-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:border-[#1657b8] cursor-pointer"
            >
              <option value="">ሁሉም ክፍሎች</option>
              {GRADE_OPTIONS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          {/* 3. Shift */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block">
              ፈረቃ
            </label>
            <select
              name="shift"
              value={filters.shift}
              onChange={handleChange}
              disabled={filters.studentType === 'distance'}
              className="w-full p-2 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:border-[#1657b8] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <option value="">ሁሉም ፈረቃዎች</option>
              <option value="weekend">☀️ የቀን / ቅዳሜና እሁድ</option>
              <option value="night">🌙 የማታ ፈረቃ</option>
            </select>
          </div>

          {/* 4. Course */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block truncate">
              ኮርስ {availableCoursesForFilter.length > 0 ? `(${availableCoursesForFilter.length})` : ''}
            </label>
            <select
              name="courseId"
              value={filters.courseId}
              onChange={handleChange}
              className="w-full p-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:border-[#1657b8] cursor-pointer"
            >
              <option value="">ሁሉም ኮርሶች</option>
              {availableCoursesForFilter.map((c) => (
                <option key={c._id} value={c._id}>
                  📖 {c.name} {!filters.grade && c.grade ? `— ${formatGradeAmharic(c.grade)}` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 5. Status */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block">
              ሁኔታ
            </label>
            <select
              name="status"
              value={filters.status}
              onChange={handleChange}
              className="w-full p-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:border-[#1657b8] cursor-pointer"
            >
              <option value="">ሁሉም ሁኔታዎች</option>
              <option value="Present">✅ ተገኝቷል</option>
              <option value="Late">🕒 ዘግይቷል</option>
              <option value="Excused">📋 በፈቃድ</option>
              <option value="Absent">❌ አልተገኘም</option>
            </select>
          </div>

          {/* 6. Teacher */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block">
              መምህር
            </label>
            <select
              name="teacher"
              value={filters.teacher}
              onChange={handleChange}
              className="w-full p-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:border-[#1657b8] cursor-pointer"
            >
              <option value="">ሁሉም መምህራን</option>
              {teachers.map((t) => (
                <option key={t._id} value={t._id}>
                  {t.fullName || t.name}
                </option>
              ))}
            </select>
          </div>

          {/* 7. Start Date */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block">
              የመጀመሪያ ቀን
            </label>
            <input
              type="date"
              name="startDate"
              value={filters.startDate}
              onChange={handleChange}
              className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:border-[#1657b8]"
            />
          </div>

          {/* 8. End Date */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 block">
              የማጠቃለያ ቀን
            </label>
            <input
              type="date"
              name="endDate"
              value={filters.endDate}
              onChange={handleChange}
              className="w-full p-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:border-[#1657b8]"
            />
          </div>
        </div>

        {/* 9. Session Filter Row */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
          <div className="flex-1 sm:max-w-md space-y-1">
            <label className="text-[11px] font-bold text-slate-600 dark:text-slate-400 flex items-center gap-1">
              <Layers className="w-3 h-3 text-[#1657b8]" />
              <span>ክፍለ-ጊዜ (Session) {sessionsList.length > 0 ? `(${sessionsList.length})` : ''}</span>
            </label>
            <select
              name="sessionId"
              value={filters.sessionId}
              onChange={handleChange}
              className="w-full p-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white outline-none focus:border-[#1657b8] cursor-pointer"
            >
              <option value="">ሁሉም ክፍለ-ጊዜዎች (All Sessions)</option>
              {sessionsList.map((sess) => (
                <option key={sess._id} value={sess._id}>
                  📅 {sess.sessionDate} ({sess.startTime}-{sess.endTime}) — {sess.title || formatGradeAmharic(sess.grade)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Filter Action Buttons */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={handleResetFilters}
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>ማጣሪያዎችን አጽዳ</span>
          </button>

          <Button
            variant="primary"
            size="sm"
            onClick={() => refetch()}
            disabled={isLoading || isFetching}
            className="bg-[#1657b8] hover:bg-[#124796] text-white font-bold gap-1.5 shadow-sm"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>{isFetching ? 'በመፈለግ ላይ...' : 'አጣራና ፈልግ'}</span>
          </Button>
        </div>
      </Card>

      {/* 🌟 4. Interactive View Tabs (Table vs Per-Student Summary vs Matrix Sheet vs Class Breakdown vs Shift Insights) */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto print:hidden">
        <div className="flex items-center gap-2 min-w-max">
          <button
            type="button"
            onClick={() => setActiveViewTab('table')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeViewTab === 'table'
                ? 'bg-[#1657b8] text-white shadow-md'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>📋 ዝርዝር መዝገብ</span>
            <Badge variant={activeViewTab === 'table' ? 'approved' : 'neutral'} size="sm" className="ml-1">
              {totalCount}
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setActiveViewTab('students')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeViewTab === 'students'
                ? 'bg-[#1657b8] text-white shadow-md'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>👤 የተማሪዎች ማጠቃለያ</span>
            <Badge variant={activeViewTab === 'students' ? 'approved' : 'neutral'} size="sm" className="ml-1">
              {studentSummaries.length}
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setActiveViewTab('matrix')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeViewTab === 'matrix'
                ? 'bg-[#1657b8] text-white shadow-md'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>📅 የመገኘት ሠንጠረዥ</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveViewTab('classes')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeViewTab === 'classes'
                ? 'bg-[#1657b8] text-white shadow-md'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>🏫 የክፍል ንጽጽር</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveViewTab('insights')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeViewTab === 'insights'
                ? 'bg-[#1657b8] text-white shadow-md'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>📊 ትንታኔ</span>
          </button>
        </div>
      </div>

      {/* Error Alert Banner if Report Fetch Failed */}
      {isError && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-rose-700 dark:text-rose-300 text-xs font-bold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>የመገኘት መረጃውን ከሰርቨር ማምጣት አልተቻለም ({error?.message || 'Network error'})</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-1.5 text-xs shrink-0">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>እንደገና ሞክር</span>
          </Button>
        </div>
      )}

      {/* 🌟 5. Tab Content 1: Detailed Table View */}
      {activeViewTab === 'table' && (
        <Card variant="default" padding="none" className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden rounded-3xl">
          {filteredRecords.length === 0 && !isLoading ? (
            <div className="py-16 px-4 text-center space-y-4 max-w-md mx-auto">
              <div className="w-16 h-16 rounded-3xl bg-blue-50 dark:bg-blue-950/50 text-[#1657b8] dark:text-amber-400 mx-auto flex items-center justify-center text-2xl shadow-inner">
                <ClipboardCheck className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">ምንም የመገኘት መረጃ አልተገኘም</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  በተመረጡት ማጣሪያዎች ውስጥ ምንም የተመዘገበ ተማሪ የለም። ማጣሪያዎችን አስተካክለው ይሞክሩ ወይም በቀጥታ በQR ስካነር መገኘትን ይመዝግቡ።
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="gap-1.5 text-xs font-bold"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>ማጣሪያዎችን አጽዳ</span>
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => navigate('/admin/qr-scanner')}
                  className="gap-1.5 bg-[#1657b8] text-white text-xs font-bold shadow-sm"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>QR ስካነር ክፈት ➔</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="p-4 space-y-3">
              {selectedRecordIds.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 print:hidden">
                  <div className="flex items-center gap-2 text-xs font-black text-[#1657b8] dark:text-blue-300">
                    <CheckSquare className="w-4 h-4" />
                    <span>{selectedRecordIds.length} መዝገቦች ተመርጠዋል</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setShowBulkEditModal(true)}
                      className="bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>የተመረጡትን በአንድ ጊዜ አስተካክል</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedRecordIds([])}
                      className="text-xs font-bold cursor-pointer"
                    >
                      ምርጫ አጽዳ
                    </Button>
                  </div>
                </div>
              )}
              <DataTable
                columns={columns}
                data={filteredRecords}
                isLoading={isLoading}
                emptyMessage="ምንም የመገኘት መረጃ አልተገኘም።"
                emptyIcon={ClipboardCheck}
              />
            </div>
          )}
        </Card>
      )}

      {/* 🌟 5b. Tab Content: Per-Student Summary */}
      {activeViewTab === 'students' && (
        <Card variant="default" padding="none" className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden rounded-3xl">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'all', label: `ሁሉም (${studentSummaries.length})` },
                { id: 'at_risk', label: `⚠️ አሳሳቢ <75% (${atRiskStudentsInFilter.length})` },
                { id: 'perfect', label: `🌟 100% (${studentSummaries.filter((s) => s.rate === 100 && s.total > 0).length})` },
              ].map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStudentSummaryFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    studentSummaryFilter === pill.id
                      ? 'bg-[#1657b8] text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {atRiskStudentsInFilter.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={sendingBulkReminders}
                  onClick={() => handleSendBulkAtRiskReminders(atRiskStudentsInFilter)}
                  className="gap-1.5 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 text-xs font-bold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {sendingBulkReminders
                      ? 'በመላክ ላይ...'
                      : `ለ ${atRiskStudentsInFilter.length} አሳሳቢ ተማሪዎች ማሳሰቢያ ላክ`}
                  </span>
                </Button>
              )}
              {displayedStudentSummaries.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => downloadStudentSummaryCSV(displayedStudentSummaries)}
                  className="gap-1.5 text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-600" />
                  <span>ማጠቃለያ CSV</span>
                </Button>
              )}
            </div>
          </div>

          {displayedStudentSummaries.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              በዚህ ማጣሪያ ውስጥ የተማሪ መረጃ አልተገኘም።
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-4 font-black">#</th>
                    <th className="py-3 px-4 font-black">ተማሪ</th>
                    <th className="py-3 px-3 font-black">ክፍል</th>
                    <th className="py-3 px-3 font-black text-center">ጠቅላላ</th>
                    <th className="py-3 px-3 font-black text-center text-emerald-600">በሰዓቱ</th>
                    <th className="py-3 px-3 font-black text-center text-amber-600">ዘግይቷል</th>
                    <th className="py-3 px-3 font-black text-center text-blue-600">በፈቃድ</th>
                    <th className="py-3 px-3 font-black text-center text-rose-600">ቀሪ</th>
                    <th className="py-3 px-3 font-black text-center">ተከታታይ ቀሪ</th>
                    <th className="py-3 px-3 font-black text-center">ምጣኔ (%)</th>
                    <th className="py-3 px-4 font-black text-right print:hidden">ድርጊት</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {displayedStudentSummaries.map((s, idx) => (
                    <tr
                      key={s.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            setFilters((prev) => ({ ...prev, search: s.name }));
                            setActiveViewTab('table');
                          }}
                          className="text-left group cursor-pointer"
                        >
                          <p className="font-bold text-slate-900 dark:text-white group-hover:text-[#1657b8] transition-colors">
                            {s.name}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono">{s.studentCustomId}</p>
                        </button>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-600 dark:text-slate-300">
                        {formatGradeAmharic(s.grade)}
                      </td>
                      <td className="py-3 px-3 text-center font-bold">{s.total}</td>
                      <td className="py-3 px-3 text-center font-bold text-emerald-600">{s.present}</td>
                      <td className="py-3 px-3 text-center font-bold text-amber-600">{s.late}</td>
                      <td className="py-3 px-3 text-center font-bold text-blue-600">{s.excused}</td>
                      <td className="py-3 px-3 text-center font-bold text-rose-600">{s.absent}</td>
                      <td className="py-3 px-3 text-center">
                        {s.consecutiveAbsent >= 2 ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300">
                            🔥 {s.consecutiveAbsent} ቀን
                          </span>
                        ) : (
                          <span className="text-slate-400">{s.consecutiveAbsent}</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-black ${
                            s.rate >= 85
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : s.rate >= 75
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          }`}
                        >
                          {s.rate}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right print:hidden">
                        <button
                          type="button"
                          disabled={sendingDmId === s.id}
                          onClick={(e) => handleSendAtRiskDm(s, e)}
                          title="በቴሌግራም ማሳሰቢያ ላክ"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-100 text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>ማሳሰቢያ</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* 🌟 5c. Tab Content: Attendance Sheet Matrix (Students x Dates Grid) */}
      {activeViewTab === 'matrix' && (
        <Card variant="default" padding="none" className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden rounded-3xl">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Grid3X3 className="w-4 h-4 text-[#1657b8]" />
                <span>የመገኘት መመዝገቢያ ሠንጠረዥ (Students × Dates)</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                <span className="font-bold text-emerald-600">✓</span> በሰዓቱ •{' '}
                <span className="font-bold text-amber-600">L</span> ዘግይቷል •{' '}
                <span className="font-bold text-blue-600">E</span> በፈቃድ •{' '}
                <span className="font-bold text-rose-600">✗</span> ቀሪ (የቅርብ ጊዜ እስከ 20 ቀናት)
              </p>
            </div>
            <div className="flex items-center gap-2 print:hidden">
              {matrixData.rows.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => downloadMatrixCSV(matrixData.dates, matrixData.rows)}
                  className="gap-1.5 text-xs font-bold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  <span>ሠንጠረዥ CSV</span>
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="gap-1.5 text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-blue-600" />
                <span>ሠንጠረዥ አትም</span>
              </Button>
            </div>
          </div>

          {matrixData.rows.length === 0 || matrixData.dates.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              ለመመዝገቢያ ሠንጠረዥ በቂ መረጃ አልተገኘም።
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2.5 px-3 font-black sticky left-0 bg-slate-50 dark:bg-slate-800 z-10 min-w-[180px] border-r border-slate-200 dark:border-slate-700">
                      ተማሪ / ክፍል
                    </th>
                    {matrixData.dates.map((d) => (
                      <th key={d} className="py-2 px-1.5 text-center font-bold whitespace-nowrap min-w-[56px]">
                        <div className="text-[10px] text-slate-800 dark:text-slate-200 leading-tight">
                          {formatEthiopianDate(d).split(',')[0]}
                        </div>
                        <div className="text-[9px] text-slate-400 font-mono">{d.slice(5)}</div>
                      </th>
                    ))}
                    <th className="py-2.5 px-3 text-center font-black border-l border-slate-200 dark:border-slate-700">
                      ምጣኔ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {matrixData.rows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2 px-3 sticky left-0 bg-white dark:bg-slate-900 z-10 border-r border-slate-200 dark:border-slate-700">
                        <p className="font-bold text-slate-900 dark:text-white truncate max-w-[175px]">{row.name}</p>
                        <p className="text-[10px] text-slate-400 truncate">
                          {formatGradeAmharic(row.grade)} • {row.studentCustomId}
                        </p>
                      </td>
                      {matrixData.dates.map((d) => {
                        const st = row.byDate[d];
                        const cellStyle =
                          st === 'Present'
                            ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                            : st === 'Late'
                            ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                            : st === 'Excused'
                            ? 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                            : st === 'Absent'
                            ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                            : 'text-slate-300 dark:text-slate-700';
                        const symbol =
                          st === 'Present' ? '✓' : st === 'Late' ? 'L' : st === 'Excused' ? 'E' : st === 'Absent' ? '✗' : '·';
                        return (
                          <td key={d} className="py-1.5 px-1 text-center">
                            <span
                              title={st ? `${formatEthiopianDate(d)}: ${st}` : 'መዝገብ የለም'}
                              className={`inline-flex items-center justify-center w-6 h-6 rounded-lg font-black text-[11px] ${cellStyle}`}
                            >
                              {symbol}
                            </span>
                          </td>
                        );
                      })}
                      <td className="py-2 px-3 text-center font-black border-l border-slate-200 dark:border-slate-700">
                        <span
                          className={
                            row.rate >= 80
                              ? 'text-emerald-600'
                              : row.rate >= 65
                              ? 'text-amber-600'
                              : 'text-rose-600'
                          }
                        >
                          {row.rate}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* 🌟 5. Tab Content 2: Class-by-Class Comparative Analytics */}
      {activeViewTab === 'classes' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {gradeAnalytics.map((item) => (
            <MotionCard key={item.grade} hoverY={-3}>
              <div className="p-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3.5 flex flex-col justify-between h-full">
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                      <GraduationCap className="w-4 h-4 text-[#1657b8] dark:text-amber-400" />
                      <span>{item.label}</span>
                    </h4>
                    <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
                      ጠቅላላ መዝገቦች፦ <strong>{item.total}</strong>
                    </p>
                  </div>
                  <span
                    className={`text-xs font-black px-2.5 py-1 rounded-xl border ${
                      item.rate >= 80
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                        : item.rate >= 50
                        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                        : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                    }`}
                  >
                    {item.rate}%
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1">
                  <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 rounded-full ${
                        item.rate >= 80 ? 'bg-emerald-500' : item.rate >= 50 ? 'bg-amber-500' : 'bg-rose-500'
                      }`}
                      style={{ width: `${Math.min(item.rate, 100)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between flex-wrap gap-1 text-[10px] font-bold text-slate-500">
                    <span className="text-emerald-600">✓ {item.present} በሰዓቱ</span>
                    <span className="text-amber-600">🕒 {item.late} ያረፈዱ</span>
                    <span className="text-blue-600">📋 {item.excused} ፈቃድ</span>
                    <span className="text-rose-600">✗ {item.absent} የቀሩ</span>
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setFilters((prev) => ({ ...prev, grade: item.grade }));
                    setActiveViewTab('table');
                  }}
                  className="w-full text-xs font-bold gap-1 rounded-xl bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/60 text-[#1657b8] dark:text-blue-300 border-slate-200 dark:border-slate-700"
                >
                  <span>ዝርዝሩን አጣራ</span>
                  <ArrowRight className="w-3 h-3" />
                </Button>
              </div>
            </MotionCard>
          ))}
        </div>
      )}

      {/* 🌟 5. Tab Content 3: Shift & Punctuality Insights */}
      {activeViewTab === 'insights' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Shift Comparison */}
          <Card variant="default" padding="lg" className="space-y-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm rounded-3xl">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <Sun className="w-4 h-4 text-amber-500" />
              <span>የመማሪያ ፈረቃ ንጽጽር (Day vs Night Shift)</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-4 rounded-2xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 space-y-1">
                <span className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                  <span>የቀን / ቅዳሜና እሁድ</span>
                </span>
                <p className="text-2xl font-black text-amber-900 dark:text-amber-100">
                  {shiftStats.day.rate}%
                </p>
                <p className="text-[11px] text-slate-500">
                  ✅ {shiftStats.day.attended} / {shiftStats.day.total} ተገኝተዋል (❌ {shiftStats.day.absent})
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/50 space-y-1">
                <span className="text-xs font-bold text-indigo-800 dark:text-indigo-300 flex items-center gap-1">
                  <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  <span>የማታ ፈረቃ</span>
                </span>
                <p className="text-2xl font-black text-indigo-900 dark:text-indigo-100">
                  {shiftStats.night.rate}%
                </p>
                <p className="text-[11px] text-slate-500">
                  ✅ {shiftStats.night.attended} / {shiftStats.night.total} ተገኝተዋል (❌ {shiftStats.night.absent})
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-800/50 space-y-1">
                <span className="text-xs font-bold text-sky-800 dark:text-sky-300 flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-sky-500" />
                  <span>የርቀት ትምህርት</span>
                </span>
                <p className="text-2xl font-black text-sky-900 dark:text-sky-100">
                  {shiftStats.distance.rate}%
                </p>
                <p className="text-[11px] text-slate-500">
                  ✅ {shiftStats.distance.attended} / {shiftStats.distance.total} ተገኝተዋል (❌ {shiftStats.distance.absent})
                </p>
              </div>
            </div>
          </Card>

          {/* Punctuality & Time Analysis */}
          <Card variant="default" padding="lg" className="space-y-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm rounded-3xl">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <Clock className="w-4 h-4 text-[#1657b8] dark:text-blue-400" />
              <span>የሰዓት አከባበር ምጣኔ (Punctuality Rate)</span>
            </h3>

            <div className="space-y-3 pt-1">
              <div>
                <div className="flex items-center justify-between text-xs font-bold mb-1">
                  <span className="text-emerald-700 dark:text-emerald-400">በሰዓቱ የመድረስ ምጣኔ (On-Time)</span>
                  <span className="text-emerald-700 dark:text-emerald-400">{onTimeRate}%</span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden">
                  <div className="bg-emerald-500 h-full rounded-full transition-all duration-500" style={{ width: `${onTimeRate}%` }} />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-bold mb-1">
                  <span className="text-amber-700 dark:text-amber-400">የማርፈድ ምጣኔ (Late Arrivals)</span>
                  <span className="text-amber-700 dark:text-amber-400">
                    {totalCount > 0 ? Math.round((lateCount / totalCount) * 100) : 0}%
                  </span>
                </div>
                <div className="w-full bg-slate-100 dark:bg-slate-800 h-2.5 rounded-full overflow-hidden">
                  <div
                    className="bg-amber-500 h-full rounded-full transition-all duration-500"
                    style={{ width: `${totalCount > 0 ? Math.round((lateCount / totalCount) * 100) : 0}%` }}
                  />
                </div>
              </div>
            </div>
          </Card>

          {/* Daily Attendance Trend */}
          <Card variant="default" padding="lg" className="space-y-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm rounded-3xl">
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
              <BarChart3 className="w-4 h-4 text-emerald-500" />
              <span>የዕለታዊ ተገኝነት ሂደት (Daily Trend)</span>
            </h3>
            {dailyTrendInFilter.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">በተመረጠው ማጣሪያ መረጃ የለም።</p>
            ) : (
              <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                {dailyTrendInFilter.map((d) => (
                  <div key={d.date} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        {formatEthiopianDate(d.date)} <span className="text-[10px] font-normal text-slate-400">({d.date})</span>
                      </span>
                      <span className="font-bold text-slate-700 dark:text-slate-200">
                        {d.rate}% <span className="text-[10px] font-normal text-slate-400">(✅{d.attended} • ❌{d.absent})</span>
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${d.rate >= 75 ? 'bg-emerald-500' : d.rate >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`}
                        style={{ width: `${Math.min(100, d.rate)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* At-Risk Students (<75%) Follow-Up */}
          <Card variant="default" padding="lg" className="space-y-4 bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 shadow-sm rounded-3xl">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-black text-rose-600 dark:text-rose-400 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4" />
                <span>ዝቅተኛ ተገኝነት ያላቸው (&lt;75%)</span>
              </h3>
              <div className="flex items-center gap-2">
                {atRiskStudentsInFilter.length > 0 && (
                  <button
                    type="button"
                    disabled={sendingBulkReminders}
                    onClick={() => handleSendBulkAtRiskReminders(atRiskStudentsInFilter)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    <span>{sendingBulkReminders ? 'በመላክ ላይ...' : 'ለሁሉም ላክ'}</span>
                  </button>
                )}
                <span className="text-xs font-black px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300">
                  {atRiskStudentsInFilter.length} ተማሪዎች
                </span>
              </div>
            </div>
            {atRiskStudentsInFilter.length === 0 ? (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 py-4 text-center font-semibold">
                🎉 በተመረጠው ማጣሪያ ከ75% በታች ዝቅተኛ ተገኝነት ያለው ተማሪ የለም!
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {atRiskStudentsInFilter.slice(0, 15).map((s) => (
                  <div
                    key={s.id}
                    onClick={() => {
                      setFilters((prev) => ({ ...prev, search: s.name }));
                      setActiveViewTab('table');
                    }}
                    className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors text-left cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{s.name}</p>
                      <p className="text-[10px] text-slate-500">
                        {formatGradeAmharic(s.grade)} • መለያ: {s.studentCustomId} • ❌ {s.absent} ቀሪ
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-xs font-black text-rose-600 dark:text-rose-400 bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 rounded-full">
                        {s.rate}%
                      </span>
                      <button
                        type="button"
                        disabled={sendingDmId === s.id}
                        onClick={(e) => handleSendAtRiskDm(s, e)}
                        title="በቴሌግራም ማሳሰቢያ ላክ"
                        className="p-1.5 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 hover:bg-sky-200 dark:hover:bg-sky-900 transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* 🌟 Inline Edit Attendance Modal */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  የመገኘት ሁኔታ አስተካክል
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingRecord.studentName || editingRecord.student?.fullName} • {formatEthiopianDate(editingRecord.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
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
                      onClick={() => setEditStatus(opt.value)}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        editStatus === opt.value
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
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {EXCUSE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setEditNote(preset)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        editNote === preset
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-blue-50'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="ለምሳሌ፡ በህመም ምክንያት ፈቃድ ጠይቋል..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:border-[#1657b8]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingRecord(null)}
                  className="rounded-xl text-xs font-bold cursor-pointer"
                >
                  ተመለስ
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveEdit}
                  disabled={updateAttendanceMutation.isPending}
                  className="bg-[#1657b8] hover:bg-[#124796] text-white rounded-xl text-xs font-black shadow-md cursor-pointer"
                >
                  {updateAttendanceMutation.isPending ? 'በማስቀመጥ ላይ...' : 'ለውጡን አስቀምጥ'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 Bulk Status Update Modal */}
      {showBulkEditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  የቡድን መገኘት ማስተካከያ
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedRecordIds.length} የተመረጡ መዝገቦችን በአንድ ጊዜ አስተካክል
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkEditModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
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
                    onClick={() => setBulkStatus(opt.value)}
                    className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      bulkStatus === opt.value
                        ? `${opt.active} shadow-sm`
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
                  ምክንያት / ማስታወሻ (አማራጭ)
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {EXCUSE_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setBulkNote(preset)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        bulkNote === preset
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={bulkNote}
                  onChange={(e) => setBulkNote(e.target.value)}
                  placeholder="ማስታወሻ ያስገቡ..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:border-[#1657b8]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                <Button variant="outline" size="sm" onClick={() => setShowBulkEditModal(false)} className="cursor-pointer">
                  ተመለስ
                </Button>
                <Button
                  size="sm"
                  onClick={handleBulkSaveEdit}
                  disabled={bulkUpdateMutation.isPending}
                  className="bg-[#1657b8] hover:bg-[#124796] text-white font-black cursor-pointer"
                >
                  {bulkUpdateMutation.isPending ? 'በማስቀመጥ ላይ...' : `${selectedRecordIds.length} መዝገቦችን አስቀምጥ`}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 Send Report Summary to Telegram Modal */}
      {showTelegramModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs print:hidden">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Send className="w-4 h-4 text-sky-600" />
                  <span>ሪፖርቱን ወደ ቴሌግራም ላክ</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {totalCount} መዝገቦች • {attendanceRate}% የመገኘት ምጣኔ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTelegramModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <label className="flex items-center gap-3 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tgSendToSelf}
                  onChange={(e) => setTgSendToSelf(e.target.checked)}
                  className="w-4 h-4 rounded text-[#1657b8]"
                />
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">ወደ የግል ቴሌግራም አካውንቴ</p>
                  <p className="text-[11px] text-slate-500">ማጠቃለያው ለአስተዳዳሪው በግል ይላካል</p>
                </div>
              </label>

              <label className="flex items-center gap-3 p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tgSendToGroups}
                  onChange={(e) => setTgSendToGroups(e.target.checked)}
                  className="w-4 h-4 rounded text-[#1657b8]"
                />
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">
                    ወደ የክፍል ቴሌግራም ግሩፖች {filters.grade ? `(${formatGradeAmharic(filters.grade)})` : '(ሁሉም)'}
                  </p>
                  <p className="text-[11px] text-slate-500">በተመረጠው ክፍልና ፈረቃ ላሉ ግሩፖች ይላካል</p>
                </div>
              </label>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
              <Button variant="outline" size="sm" onClick={() => setShowTelegramModal(false)} className="cursor-pointer">
                ተመለስ
              </Button>
              <Button
                size="sm"
                onClick={handleSendSummaryToTelegram}
                disabled={sendingTelegram || (!tgSendToSelf && !tgSendToGroups)}
                className="bg-sky-600 hover:bg-sky-700 text-white font-black gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{sendingTelegram ? 'በመላክ ላይ...' : 'አሁን ላክ'}</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AttendanceReports;