'use client';

// src/features/admin/GradebookManagement.jsx
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Award,
  Save,
  Upload,
  Download,
  RefreshCw,
  Search,
  Trophy,
  UserCheck,
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  Printer,
  X,
  AlertTriangle,
  Sparkles,
  Table2,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { Card, Badge } from '../../components/ui';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { toast } from '../../utils/toast';
import {
  ACADEMIC_YEARS,
  SEMESTERS,
  computeLetterGrade,
  getGradeBadgeVariant,
  formatRankBadge,
  downloadGradeTemplateCsv,
  exportClassStandingsCsv,
  parseGradeSpreadsheetText,
} from './gradebookHelpers';

const ALL_GRADES = Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`);

const extractGradeNum = (g) => {
  const m = String(g || '').match(/\d+/);
  return m ? m[0] : '';
};

const GradebookManagement = ({ portalRole = 'admin' }) => {
  const [searchParams] = useSearchParams();
  const initialGrade = searchParams.get('grade') || 'Grade 1';
  const initialCourseId = searchParams.get('courseId') || '';

  const [activeTab, setActiveTab] = useState('gradebook'); // 'gradebook' | 'single' | 'import' | 'standings'
  const [selectedGrade, setSelectedGrade] = useState(initialGrade);
  const [selectedCourseId, setSelectedCourseId] = useState(initialCourseId);
  const [academicYear, setAcademicYear] = useState(ACADEMIC_YEARS[0]);
  const [semester, setSemester] = useState('First');

  // Courses
  const [courses, setCourses] = useState([]);
  const [loadingCourses, setLoadingCourses] = useState(true);

  // Roster & inline editable drafts
  const [rosterData, setRosterData] = useState(null);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [draftScores, setDraftScores] = useState({}); // { [studentId]: { assignmentScore, quizScore, ... } }
  const [dirtyIds, setDirtyIds] = useState(new Set());
  const [savingBulk, setSavingBulk] = useState(false);
  const [rosterSearch, setRosterSearch] = useState('');

  // Single student flexible entry state
  const [singleStudentId, setSingleStudentId] = useState('');
  const [singleEntry, setSingleEntry] = useState({
    assignmentScore: 0,
    quizScore: 0,
    midExamScore: 0,
    finalExamScore: 0,
    participationScore: 0,
    attendanceScore: 0,
    remarks: '',
  });
  const [savingSingle, setSavingSingle] = useState(false);

  // Excel / CSV Bulk Import state
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState([]);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState(null);

  // Online Exam Sync Modal
  const [showSyncModal, setShowSyncModal] = useState(false);
  const [syncForm, setSyncForm] = useState({
    quizId: '',
    targetField: 'quizScore',
    maxWeight: 20,
  });
  const [syncingExam, setSyncingExam] = useState(false);

  // Class Standings (Multi-course Ranking)
  const [standingsData, setStandingsData] = useState(null);
  const [loadingStandings, setLoadingStandings] = useState(false);
  const [standingsSearch, setStandingsSearch] = useState('');

  // Load courses
  useEffect(() => {
    const loadCourses = async () => {
      setLoadingCourses(true);
      try {
        const endpoint = portalRole === 'teacher' ? '/api/teacher/my-courses' : '/api/education/courses';
        const res = await apiFetch(endpoint);
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data?.courses || data?.data || [];
          setCourses(list);
        }
      } catch (err) {
        console.error('Load courses error:', err);
      } finally {
        setLoadingCourses(false);
      }
    };
    loadCourses();
  }, [portalRole]);

  // Courses matching the selected class
  const classCourses = useMemo(() => {
    const targetNum = extractGradeNum(selectedGrade);
    const matched = courses.filter((c) => {
      const cGrades = Array.isArray(c.grades) && c.grades.length > 0 ? c.grades : c.grade ? [c.grade] : [];
      if (cGrades.length === 0) return true;
      return cGrades.some((g) => extractGradeNum(g) === targetNum);
    });
    return matched.length > 0 ? matched : courses;
  }, [courses, selectedGrade]);

  // Auto-select first course for the class if current selection isn't valid
  useEffect(() => {
    if (classCourses.length === 0) return;
    if (!selectedCourseId || !classCourses.some((c) => String(c._id) === String(selectedCourseId))) {
      setSelectedCourseId(String(classCourses[0]._id));
    }
  }, [classCourses, selectedCourseId]);

  const fetchRoster = useCallback(async () => {
    if (!selectedCourseId) return;
    setLoadingRoster(true);
    try {
      const qs = new URLSearchParams({
        grade: selectedGrade,
        courseId: selectedCourseId,
        academicYear,
        semester,
      });
      const res = await apiFetch(`/api/gradebook/roster?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setRosterData(data);
        const initialDrafts = {};
        for (const row of data.roster || []) {
          const sid = String(row.student._id);
          initialDrafts[sid] = {
            assignmentScore: row.record?.assignmentScore ?? 0,
            quizScore: row.record?.quizScore ?? 0,
            midExamScore: row.record?.midExamScore ?? 0,
            finalExamScore: row.record?.finalExamScore ?? 0,
            participationScore: row.record?.participationScore ?? 0,
            attendanceScore: row.record?.attendanceScore ?? 0,
            remarks: row.record?.remarks || '',
          };
        }
        setDraftScores(initialDrafts);
        setDirtyIds(new Set());
      }
    } catch (err) {
      console.error('Fetch roster error:', err);
      toast.error('የክፍሉን የተማሪዎች ዝርዝር መጫን አልተሳካም');
    } finally {
      setLoadingRoster(false);
    }
  }, [selectedGrade, selectedCourseId, academicYear, semester]);

  const fetchStandings = useCallback(async () => {
    setLoadingStandings(true);
    try {
      const qs = new URLSearchParams({
        grade: selectedGrade,
        academicYear,
        semester,
      });
      const res = await apiFetch(`/api/gradebook/class-standings?${qs.toString()}`);
      if (res.ok) {
        setStandingsData(await res.json());
      }
    } catch (err) {
      console.error('Fetch standings error:', err);
      toast.error('የክፍል ደረጃዎችን መጫን አልተሳካም');
    } finally {
      setLoadingStandings(false);
    }
  }, [selectedGrade, academicYear, semester]);

  useEffect(() => {
    if (activeTab === 'standings') {
      fetchStandings();
    } else if (selectedCourseId) {
      fetchRoster();
    }
  }, [activeTab, selectedCourseId, selectedGrade, academicYear, semester, fetchRoster, fetchStandings]);

  // Sync single-student form when picking a student in Tab 2
  useEffect(() => {
    if (!singleStudentId) return;
    const existing = draftScores[singleStudentId];
    if (existing) {
      setSingleEntry({ ...existing });
    } else {
      setSingleEntry({
        assignmentScore: 0,
        quizScore: 0,
        midExamScore: 0,
        finalExamScore: 0,
        participationScore: 0,
        attendanceScore: 0,
        remarks: '',
      });
    }
  }, [singleStudentId, draftScores]);

  const handleCellChange = (studentId, field, rawVal) => {
    const val = field === 'remarks' ? rawVal : Math.min(100, Math.max(0, Number(rawVal) || 0));
    setDraftScores((prev) => ({
      ...prev,
      [studentId]: {
        ...(prev[studentId] || {}),
        [field]: val,
      },
    }));
    setDirtyIds((prev) => {
      const next = new Set(prev);
      next.add(studentId);
      return next;
    });
  };

  const computeRowTotal = (scores = {}) => {
    const sum =
      (Number(scores.assignmentScore) || 0) +
      (Number(scores.quizScore) || 0) +
      (Number(scores.midExamScore) || 0) +
      (Number(scores.finalExamScore) || 0) +
      (Number(scores.participationScore) || 0) +
      (Number(scores.attendanceScore) || 0);
    return Math.min(100, Number(sum.toFixed(2)));
  };

  const handleSaveDirtyRows = async () => {
    const targetIds = dirtyIds.size > 0 ? Array.from(dirtyIds) : Object.keys(draftScores);
    if (targetIds.length === 0) return;

    setSavingBulk(true);
    try {
      const entries = targetIds.map((sid) => ({
        student: sid,
        ...(draftScores[sid] || {}),
      }));
      const res = await apiFetch('/api/gradebook/bulk', {
        method: 'POST',
        body: JSON.stringify({
          courseId: selectedCourseId,
          grade: selectedGrade,
          academicYear,
          semester,
          source: 'manual',
          entries,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'ማስቀመጥ አልተሳካም');
      toast.success(data.message || 'ውጤቶች በተሳካ ሁኔታ ተቀምጠዋል!');
      await fetchRoster();
    } catch (err) {
      toast.error(err.message || 'ውጤቶችን ማስቀመጥ አልተሳካም');
    } finally {
      setSavingBulk(false);
    }
  };

  const handleSaveSingleStudent = async (e) => {
    e.preventDefault();
    if (!singleStudentId || !selectedCourseId) {
      toast.error('እባክዎ ተማሪ እና ኮርስ ይምረጡ');
      return;
    }
    setSavingSingle(true);
    try {
      const res = await apiFetch('/api/gradebook/entry', {
        method: 'POST',
        body: JSON.stringify({
          studentId: singleStudentId,
          courseId: selectedCourseId,
          academicYear,
          semester,
          source: 'manual',
          ...singleEntry,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'ማስቀመጥ አልተሳካም');
      toast.success(data.message || 'የተማሪው ውጤት ተመዝግቧል!');
      await fetchRoster();
    } catch (err) {
      toast.error(err.message || 'ስህተት ተከስቷል');
    } finally {
      setSavingSingle(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const text = String(ev.target?.result || '');
      setImportText(text);
      const parsed = parseGradeSpreadsheetText(text);
      setImportPreview(parsed);
      setImportReport(null);
      if (parsed.length === 0) {
        toast.error('ፋይሉ ውስጥ ትክክለኛ የተማሪ ውጤት አልተገኘም');
      } else {
        toast.success(`✅ ${parsed.length} ረድፎች ተነበዋል — ከታች አረጋግጠው ያስገቡ!`);
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleParsePastedImport = () => {
    const parsed = parseGradeSpreadsheetText(importText);
    setImportPreview(parsed);
    setImportReport(null);
    if (parsed.length === 0) {
      toast.error('ምንም ትክክለኛ ረድፍ አልተገኘም — ቅርጸቱን ያረጋግጡ');
    } else {
      toast.success(`✅ ${parsed.length} የተማሪ ውጤቶች ለማስገባት ዝግጁ ናቸው`);
    }
  };

  const handleCommitBulkImport = async () => {
    if (importPreview.length === 0 || !selectedCourseId) return;
    setImporting(true);
    try {
      const res = await apiFetch('/api/gradebook/bulk', {
        method: 'POST',
        body: JSON.stringify({
          courseId: selectedCourseId,
          grade: selectedGrade,
          academicYear,
          semester,
          source: 'excel_import',
          entries: importPreview,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'ማስገባት አልተሳካም');
      setImportReport(data);
      toast.success(data.message || 'ውጤቶች በተሳካ ሁኔታ ገብተዋል!');
      await fetchRoster();
    } catch (err) {
      toast.error(err.message || 'ማስገባት አልተሳካም');
    } finally {
      setImporting(false);
    }
  };

  const handleSyncOnlineExam = async (e) => {
    e.preventDefault();
    if (!syncForm.quizId || !selectedCourseId) {
      toast.error('እባክዎ ፈተና ይምረጡ');
      return;
    }
    setSyncingExam(true);
    try {
      const res = await apiFetch('/api/gradebook/sync-online-exams', {
        method: 'POST',
        body: JSON.stringify({
          quizId: syncForm.quizId,
          courseId: selectedCourseId,
          targetField: syncForm.targetField,
          maxWeight: Number(syncForm.maxWeight) || 20,
          academicYear,
          semester,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'ማገናኘት አልተሳካም');
      toast.success(data.message || 'ውጤቶች ከኦንላይን ፈተና ተገልብጠዋል!');
      setShowSyncModal(false);
      await fetchRoster();
    } catch (err) {
      toast.error(err.message || 'ስህተት ተከስቷል');
    } finally {
      setSyncingExam(false);
    }
  };

  const filteredRoster = useMemo(() => {
    const list = rosterData?.roster || [];
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((row) => {
      const hay = `${row.student?.fullName || ''} ${row.student?.studentId || ''} ${row.student?.shift || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rosterData, rosterSearch]);

  const filteredStandings = useMemo(() => {
    const list = standingsData?.standings || [];
    const q = standingsSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((s) => {
      const hay = `${s.student?.fullName || ''} ${s.student?.studentId || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [standingsData, standingsSearch]);

  const selectedCourseObj = useMemo(
    () => courses.find((c) => String(c._id) === String(selectedCourseId)) || rosterData?.course || null,
    [courses, selectedCourseId, rosterData]
  );

  const singleTotal = computeRowTotal(singleEntry);
  const singleLetter = computeLetterGrade(singleTotal);

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <Award className="w-6 h-6 text-[#1657b8]" />
            የኮርስ ውጤቶችና ደረጃ (Grades & Rankings)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            ከኦንላይን ፈተና፣ በእጅ (በክፍል ወይም በተማሪ) ወይም ከExcel/CSV ውጤቶችን ያስገቡ — ሲስተሙ በራስ-ሰር ጠቅላላ ውጤት፣ ፊደል (A+–F) እና ደረጃ (Rank) ያሰላል።
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          {[
            { id: 'gradebook', label: 'የክፍል ውጤት', icon: Table2 },
            { id: 'single', label: 'በተማሪ መመዝገብ', icon: UserCheck },
            { id: 'import', label: 'Excel / CSV', icon: FileSpreadsheet },
            { id: 'standings', label: 'ደረጃ (Rankings)', icon: Trophy },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-[#1657b8] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Persistent Class + Course + Term Selector Bar */}
      <Card variant="default" padding="md" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
            1. ክፍል ይምረጡ (Class)
          </label>
          <select
            value={selectedGrade}
            onChange={(e) => {
              setSelectedGrade(e.target.value);
              setSingleStudentId('');
            }}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
          >
            {ALL_GRADES.map((g) => (
              <option key={g} value={g}>
                🏫 {formatGradeAmharic(g)} ({g})
              </option>
            ))}
          </select>
        </div>

        {activeTab !== 'standings' && (
          <div>
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
              2. ኮርስ ይምረጡ (Course)
            </label>
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              disabled={loadingCourses}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
            >
              {classCourses.length === 0 ? (
                <option value="">ኮርስ አልተገኘም</option>
              ) : (
                classCourses.map((c) => (
                  <option key={c._id} value={c._id}>
                    📘 {c.name}
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
            ዓመተ ምሕረት (Academic Year)
          </label>
          <select
            value={academicYear}
            onChange={(e) => setAcademicYear(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
          >
            {ACADEMIC_YEARS.map((yr) => (
              <option key={yr} value={yr}>
                📅 {yr}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
            መንፈቀ ዓመት (Semester)
          </label>
          <select
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
          >
            {SEMESTERS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {/* ==================== TAB 1: CLASS GRADEBOOK SPREADSHEET ==================== */}
      {activeTab === 'gradebook' && (
        <div className="space-y-4">
          {rosterData?.summary && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Card variant="default" padding="md" className="text-center">
                <p className="text-[11px] font-bold text-slate-500">የክፍሉ ተማሪዎች</p>
                <p className="text-2xl font-black text-slate-900 dark:text-white mt-0.5">
                  {rosterData.summary.totalStudents}
                </p>
              </Card>
              <Card variant="default" padding="md" className="text-center">
                <p className="text-[11px] font-bold text-slate-500">ውጤት የተመዘገበላቸው</p>
                <p className="text-2xl font-black text-[#1657b8] dark:text-blue-400 mt-0.5">
                  {rosterData.summary.gradedCount} / {rosterData.summary.totalStudents}
                </p>
              </Card>
              <Card variant="default" padding="md" className="text-center">
                <p className="text-[11px] font-bold text-slate-500">አማካይ ውጤት</p>
                <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {rosterData.summary.avgScore}%
                </p>
              </Card>
              <Card variant="default" padding="md" className="text-center">
                <p className="text-[11px] font-bold text-slate-500">ያለፉ (Pass Rate)</p>
                <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-0.5">
                  {rosterData.summary.passRate}%
                </p>
              </Card>
            </div>
          )}

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="ተማሪ በስም ወይም መለያ ፈልግ..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSyncForm({
                    quizId: rosterData?.availableQuizzes?.[0]?._id || '',
                    targetField: 'quizScore',
                    maxWeight: 20,
                  });
                  setShowSyncModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 text-xs font-bold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> 🔄 ከኦንላይን ፈተና አስገባ
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadGradeTemplateCsv({
                    grade: selectedGrade,
                    courseName: selectedCourseObj?.name,
                    roster: rosterData?.roster || [],
                  })
                }
                disabled={!rosterData?.roster?.length}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" /> CSV Template
              </button>

              <button
                type="button"
                disabled={savingBulk || !rosterData?.roster?.length}
                onClick={handleSaveDirtyRows}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-black shadow-sm cursor-pointer disabled:opacity-50"
              >
                {savingBulk ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                {dirtyIds.size > 0 ? `ለውጦችን አስቀምጥ (${dirtyIds.size})` : 'ሁሉንም አስቀምጥ'}
              </button>
            </div>
          </div>

          {/* Interactive Spreadsheet Table */}
          <Card variant="default" padding="none" className="overflow-hidden">
            {loadingRoster ? (
              <div className="py-16 text-center text-slate-400">
                <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-[#1657b8]" />
                <p className="text-xs font-bold">የተማሪዎች ዝርዝር በመጫን ላይ ነው...</p>
              </div>
            ) : filteredRoster.length === 0 ? (
              <div className="py-14 text-center text-slate-400 text-sm">
                በ{formatGradeAmharic(selectedGrade)} ውስጥ የተመዘገበ ተማሪ አልተገኘም።
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-[11px] font-extrabold text-slate-500 uppercase">
                      <th className="py-3 px-3 sticky left-0 bg-slate-50 dark:bg-slate-800/90 z-10 min-w-[180px]">ተማሪ</th>
                      <th className="py-3 px-2 text-center">አሳይመንት</th>
                      <th className="py-3 px-2 text-center">ኩዊዝ</th>
                      <th className="py-3 px-2 text-center">ግማሽ ዓመት</th>
                      <th className="py-3 px-2 text-center">ማጠቃለያ</th>
                      <th className="py-3 px-2 text-center">ተሳትፎ</th>
                      <th className="py-3 px-2 text-center">መገኘት</th>
                      <th className="py-3 px-3 text-center">ጠቅላላ</th>
                      <th className="py-3 px-2 text-center">ፊደል</th>
                      <th className="py-3 px-2 text-center">ደረጃ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredRoster.map((row) => {
                      const sid = String(row.student._id);
                      const scores = draftScores[sid] || {};
                      const total = computeRowTotal(scores);
                      const letter = total > 0 || row.record ? computeLetterGrade(total) : '—';
                      const isDirty = dirtyIds.has(sid);

                      return (
                        <tr
                          key={sid}
                          className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                            isDirty ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 sticky left-0 bg-white dark:bg-slate-900 border-r border-slate-100 dark:border-slate-800">
                            <p className="font-bold text-slate-900 dark:text-white leading-tight">
                              {row.student.fullName}
                            </p>
                            <p className="text-[10px] font-mono text-slate-400">
                              {row.student.studentId || '—'}
                              {isDirty && <span className="ml-1.5 text-[#1657b8] font-sans font-bold">• ተቀይሯል</span>}
                            </p>
                          </td>
                          {[
                            'assignmentScore',
                            'quizScore',
                            'midExamScore',
                            'finalExamScore',
                            'participationScore',
                            'attendanceScore',
                          ].map((field) => (
                            <td key={field} className="py-2 px-1.5 text-center">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="0.5"
                                value={scores[field] ?? 0}
                                onChange={(e) => handleCellChange(sid, field, e.target.value)}
                                className="w-16 px-1.5 py-1.5 text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-bold text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/40"
                              />
                            </td>
                          ))}
                          <td className="py-2 px-3 text-center">
                            <span
                              className={`text-sm font-black ${
                                total >= 50
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : total > 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {total}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-center">
                            <Badge variant={getGradeBadgeVariant(letter)} size="xs">
                              {letter}
                            </Badge>
                          </td>
                          <td className="py-2 px-2 text-center font-black text-slate-700 dark:text-slate-200">
                            {row.record?.rank ? formatRankBadge(row.record.rank) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ==================== TAB 2: FLEXIBLE SINGLE STUDENT ENTRY ==================== */}
      {activeTab === 'single' && (
        <Card variant="default" padding="lg" className="max-w-3xl mx-auto space-y-5">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-3">
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              👤 በተማሪ ውጤት መመዝገቢያ (Offline / Manual Single Student Entry)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ከላይ ክፍሉንና ኮርሱን ከመረጡ በኋላ ተማሪውን ይምረጡ እና ውጤቱን ያስገቡ (ለወረቀት ፈተና፣ የቃል ፈተና ወይም ለማስተካከያ እጅግ ቀላል)።
            </p>
          </div>

          <form onSubmit={handleSaveSingleStudent} className="space-y-5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                ከ{formatGradeAmharic(selectedGrade)} ተማሪ ይምረጡ *
              </label>
              <select
                value={singleStudentId}
                required
                onChange={(e) => setSingleStudentId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold"
              >
                <option value="">-- ተማሪ ይምረጡ ({rosterData?.roster?.length || 0} ተማሪዎች) --</option>
                {(rosterData?.roster || []).map((row) => (
                  <option key={row.student._id} value={row.student._id}>
                    {row.student.fullName} {row.student.studentId ? `(${row.student.studentId})` : ''}
                    {row.record ? ` — አሁን: ${row.record.totalScore}% (${row.record.letterGrade})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { key: 'assignmentScore', label: 'የቤት ሥራ (Assignment)' },
                { key: 'quizScore', label: 'ሳምንታዊ ፈተና (Quiz)' },
                { key: 'midExamScore', label: 'የግማሽ ዓመት (Mid Exam)' },
                { key: 'finalExamScore', label: 'ማጠቃለያ (Final Exam)' },
                { key: 'participationScore', label: 'ተሳትፎ (Participation)' },
                { key: 'attendanceScore', label: 'መገኘት (Attendance)' },
              ].map((item) => (
                <div key={item.key}>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {item.label}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={singleEntry[item.key]}
                    onChange={(e) =>
                      setSingleEntry((prev) => ({
                        ...prev,
                        [item.key]: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-bold"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                የመምህር አስተያየት (Remarks - አማራጭ)
              </label>
              <input
                type="text"
                value={singleEntry.remarks}
                onChange={(e) => setSingleEntry((prev) => ({ ...prev, remarks: e.target.value }))}
                placeholder="ለምሳሌ፡ በጣም ጥሩ ጥረት አድርጓል..."
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
              />
            </div>

            {/* Live Auto-Calculated Preview Bar */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <p className="text-[10px] font-bold text-slate-400">ጠቅላላ ውጤት</p>
                  <p className="text-2xl font-black text-slate-900 dark:text-white">{singleTotal} / 100</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400">ፊደል (Grade)</p>
                  <Badge variant={getGradeBadgeVariant(singleLetter)} size="md">
                    {singleLetter}
                  </Badge>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400">ሁኔታ</p>
                  <Badge variant={singleTotal >= 50 ? 'success' : 'danger'} size="md">
                    {singleTotal >= 50 ? '✅ አልፏል (Pass)' : '❌ አላለፈም (Fail)'}
                  </Badge>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSingle || !singleStudentId}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-black shadow-sm cursor-pointer disabled:opacity-50"
              >
                {savingSingle ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                ውጤቱን አስቀምጥ
              </button>
            </div>
          </form>
        </Card>
      )}

      {/* ==================== TAB 3: EXCEL / CSV BULK IMPORT ==================== */}
      {activeTab === 'import' && (
        <Card variant="default" padding="lg" className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-black text-slate-900 dark:text-white">
                📤 ከExcel / CSV በብዛት ውጤት መጫኛ (Bulk Import)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                የክፍሉን ዝግጁ Excel/CSV ቅጽ አውርደው ውጤት ይሙሉና ይጫኑ — ወይም በቀጥታ ከExcel ኮፒ (Copy & Paste) ያድርጉ!
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadGradeTemplateCsv({
                  grade: selectedGrade,
                  courseName: selectedCourseObj?.name,
                  roster: rosterData?.roster || [],
                })
              }
              disabled={!rosterData?.roster?.length}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs cursor-pointer disabled:opacity-40"
            >
              <Download className="w-4 h-4" /> የ{formatGradeAmharic(selectedGrade)} ዝግጁ Template አውርድ (CSV/Excel)
            </button>
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <div className="space-y-3">
              <label className="flex flex-col items-center justify-center p-6 rounded-2xl border-2 border-dashed border-[#1657b8]/40 bg-blue-50/40 dark:bg-blue-950/20 hover:bg-blue-50/70 transition-colors cursor-pointer text-center">
                <Upload className="w-7 h-7 text-[#1657b8] mb-2" />
                <span className="text-xs font-black text-slate-800 dark:text-white">
                  CSV / TSV ፋይል ከኮምፒውተር ይምረጡ
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5">
                  Excel ፋይልን «Save As CSV UTF-8» አድርገው መጫን ይችላሉ
                </span>
                <input type="file" accept=".csv,.tsv,.txt" onChange={handleFileUpload} className="hidden" />
              </label>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  ወይም በቀጥታ ከExcel / Google Sheets ኮፒ አድርገው እዚህ ይለጥፉ (Paste)፦
                </label>
                <textarea
                  rows={6}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder={`StudentID,StudentName,Assignment,Quiz,MidExam,FinalExam\nSTU-001,Abebe Kebede,10,15,25,38\nSTU-002,Sara Tadesse,9,14,22,40`}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={handleParsePastedImport}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                >
                  ዝርዝሩን አረጋግጥ (Preview Rows)
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-slate-800 dark:text-white">
                  ቅድመ-እይታ ({importPreview.length} ረድፎች)
                </h3>
                {importPreview.length > 0 && (
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleCommitBulkImport}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-black shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    ሁሉንም አስገባ ({importPreview.length})
                  </button>
                )}
              </div>

              {importReport && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
                  <p className="font-black text-emerald-800 dark:text-emerald-200">
                    ✅ {importReport.savedCount} ውጤቶች ተመዝግበዋል ({importReport.createdCount} አዲስ፣ {importReport.updatedCount} የተሻሻሉ)
                  </p>
                  {importReport.unmatched?.length > 0 && (
                    <p className="text-amber-700 dark:text-amber-300 font-semibold">
                      ⚠️ ያልተገኙ ተማሪዎች ({importReport.unmatched.length})፦{' '}
                      {importReport.unmatched.map((u) => u.identifier).slice(0, 8).join(', ')}
                    </p>
                  )}
                </div>
              )}

              {importPreview.length === 0 ? (
                <div className="p-10 rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-400">
                  ፋይል ሲጭኑ ወይም ከExcel ሲለጥፉ የውጤቶቹ ቅድመ-እይታ እዚህ ይታያል።
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 px-3">መለያ / ስም</th>
                        <th className="py-2 px-2 text-center">ጠቅላላ</th>
                        <th className="py-2 px-2 text-center">ፊደል</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {importPreview.slice(0, 100).map((row, i) => (
                        <tr key={i}>
                          <td className="py-2 px-3">
                            <span className="font-bold text-slate-900 dark:text-white">{row.studentName || '—'}</span>
                            {row.studentCode && (
                              <span className="ml-1.5 font-mono text-[10px] text-slate-400">{row.studentCode}</span>
                            )}
                          </td>
                          <td className="py-2 px-2 text-center font-black">{row.totalScore}</td>
                          <td className="py-2 px-2 text-center">
                            <Badge variant={getGradeBadgeVariant(row.letterGrade)} size="xs">
                              {row.letterGrade}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* ==================== TAB 4: CLASS STANDINGS & OVERALL RANKS ==================== */}
      {activeTab === 'standings' && (
        <div className="space-y-4">
          {standingsData?.summary && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Card variant="default" padding="md" className="text-center">
                <p className="text-[11px] font-bold text-slate-500">የተመዘኑ ተማሪዎች</p>
                <p className="text-2xl font-black text-slate-900 dark:text-white mt-0.5">
                  {standingsData.summary.gradedStudents} / {standingsData.summary.totalStudents}
                </p>
              </Card>
              <Card variant="default" padding="md" className="text-center">
                <p className="text-[11px] font-bold text-slate-500">የክፍሉ አማካይ</p>
                <p className="text-2xl font-black text-[#1657b8] dark:text-blue-400 mt-0.5">
                  {standingsData.summary.classAverage}%
                </p>
              </Card>
              <Card variant="default" padding="md" className="text-center">
                <p className="text-[11px] font-bold text-slate-500">ከፍተኛ አማካይ</p>
                <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {standingsData.summary.highestAverage}%
                </p>
              </Card>
              <Card variant="default" padding="md" className="text-center">
                <p className="text-[11px] font-bold text-slate-500">ያለፉ (Pass Rate)</p>
                <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-0.5">
                  {standingsData.summary.passRate}%
                </p>
              </Card>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={standingsSearch}
                onChange={(e) => setStandingsSearch(e.target.value)}
                placeholder="ተማሪ ፈልግ..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> አትም (Print)
              </button>
              <button
                type="button"
                disabled={!standingsData?.standings?.length}
                onClick={() =>
                  exportClassStandingsCsv({
                    grade: selectedGrade,
                    academicYear,
                    semester,
                    courses: standingsData?.courses || [],
                    standings: standingsData?.standings || [],
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" /> Excel / CSV አውርድ
              </button>
            </div>
          </div>

          <Card variant="default" padding="none" className="overflow-hidden">
            {loadingStandings ? (
              <div className="py-16 text-center text-slate-400">
                <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-[#1657b8]" />
                <p className="text-xs font-bold">የክፍል ደረጃዎች በመሰላት ላይ ናቸው...</p>
              </div>
            ) : filteredStandings.length === 0 ? (
              <div className="py-14 text-center text-slate-400 text-sm">
                ለ{formatGradeAmharic(selectedGrade)} የተመዘገበ ውጤት አልተገኘም።
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-[11px] font-extrabold text-slate-500 uppercase">
                      <th className="py-3 px-3 text-center">ደረጃ</th>
                      <th className="py-3 px-3 min-w-[170px]">ተማሪ</th>
                      {(standingsData?.courses || []).map((c) => (
                        <th key={c._id} className="py-3 px-2 text-center max-w-[110px] truncate" title={c.name}>
                          {c.name}
                        </th>
                      ))}
                      <th className="py-3 px-2.5 text-center">ጠቅላላ</th>
                      <th className="py-3 px-2.5 text-center">አማካይ</th>
                      <th className="py-3 px-2.5 text-center">ፊደል</th>
                      <th className="py-3 px-2.5 text-center">ሁኔታ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredStandings.map((s) => (
                      <tr key={s.student._id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 text-center font-black text-sm">
                          {formatRankBadge(s.rank)}
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-slate-900 dark:text-white">{s.student.fullName}</p>
                          <p className="text-[10px] font-mono text-slate-400">{s.student.studentId || '—'}</p>
                        </td>
                        {(standingsData?.courses || []).map((c) => {
                          const sc = s.courseScores?.[String(c._id)];
                          return (
                            <td key={c._id} className="py-2.5 px-2 text-center font-bold">
                              {sc ? (
                                <span className={sc.totalScore >= 50 ? 'text-slate-800 dark:text-slate-100' : 'text-rose-600'}>
                                  {sc.totalScore}
                                </span>
                              ) : (
                                <span className="text-slate-300 dark:text-slate-600">—</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="py-2.5 px-2.5 text-center font-extrabold text-slate-700 dark:text-slate-200">
                          {s.coursesTaken > 0 ? s.totalSum : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-center font-black text-[#1657b8] dark:text-blue-400">
                          {s.coursesTaken > 0 ? `${s.average}%` : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-center">
                          <Badge variant={getGradeBadgeVariant(s.overallGrade)} size="xs">
                            {s.overallGrade}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-2.5 text-center">
                          <Badge
                            variant={s.status === 'Pass' ? 'success' : s.status === 'Fail' ? 'danger' : 'neutral'}
                            size="xs"
                          >
                            {s.status === 'Pass' ? 'አልፏል' : s.status === 'Fail' ? 'አላለፈም' : 'ያልተሞላ'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ==================== SYNC FROM ONLINE EXAM MODAL ==================== */}
      {showSyncModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !syncingExam) setShowSyncModal(false);
          }}
        >
          <form
            onSubmit={handleSyncOnlineExam}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 bg-gradient-to-r from-[#0f3470] to-[#1657b8] text-white flex items-center justify-between">
              <h3 className="font-black text-sm">🔄 ከኦንላይን ፈተና ውጤት አስገባ</h3>
              <button
                type="button"
                onClick={() => setShowSyncModal(false)}
                className="p-1 rounded-lg bg-white/15 hover:bg-rose-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  ኦንላይን ፈተና ይምረጡ *
                </label>
                <select
                  value={syncForm.quizId}
                  required
                  onChange={(e) => setSyncForm({ ...syncForm, quizId: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                >
                  <option value="">-- ፈተና ይምረጡ --</option>
                  {(rosterData?.availableQuizzes || []).map((qz) => (
                    <option key={qz._id} value={qz._id}>
                      {qz.title} ({qz.quizType})
                    </option>
                  ))}
                </select>
                {(!rosterData?.availableQuizzes || rosterData.availableQuizzes.length === 0) && (
                  <p className="text-[11px] text-amber-600 mt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> ለዚህ ኮርስ ወይም ክፍል የተዘጋጀ ኦንላይን ፈተና አልተገኘም።
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    የትኛው ዓምድ ይሞላ?
                  </label>
                  <select
                    value={syncForm.targetField}
                    onChange={(e) => setSyncForm({ ...syncForm, targetField: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value="quizScore">ኩዊዝ (Quiz)</option>
                    <option value="midExamScore">ግማሽ ዓመት (Mid)</option>
                    <option value="finalExamScore">ማጠቃለያ (Final)</option>
                    <option value="assignmentScore">አሳይመንት (Assign.)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    ከስንት ይታሰብ? (Weight)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={syncForm.maxWeight}
                    onChange={(e) => setSyncForm({ ...syncForm, maxWeight: Number(e.target.value) || 20 })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed">
                ለምሳሌ፡ አንድ ተማሪ በኦንላይን ፈተና 80% ካመጣና «ከስንት ይታሰብ?» <strong>20</strong> ከሆነ፣ ሲስተሙ በራስ-ሰር <strong>16</strong> አድርጎ ይመዘግባል።
              </p>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSyncModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                >
                  ሰርዝ
                </button>
                <button
                  type="submit"
                  disabled={syncingExam || !syncForm.quizId}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {syncingExam ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  ውጤቶችን አስገባ
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default GradebookManagement;
