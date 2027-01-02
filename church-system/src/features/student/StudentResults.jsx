'use client';

// src/features/student/StudentResults.jsx
import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  Search,
  Trophy,
  Timer,
  Eye,
  FileQuestion,
  BookOpen,
  Printer,
  ClipboardCheck,
  Loader2,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { formatEthiopianDate } from '../../utils/ethiopianDate';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { Card, Badge } from '../../components/ui';
import { getQuizTypeLabel, formatDurationAm } from './examUiHelpers';
import {
  SEMESTER_OPTIONS,
  getLetterGradeStyle,
  formatRankBadge,
  formatSourceLabel,
} from '../admin/gradebookHelpers';

const StudentResults = () => {
  const [activeTab, setActiveTab] = useState('reportCard'); // 'reportCard' | 'exams'

  // Course Report Card state
  const [reportCard, setReportCard] = useState(null);
  const [loadingReport, setLoadingReport] = useState(true);
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('');

  // Online Exam Results state
  const [results, setResults] = useState([]);
  const [loadingExams, setLoadingExams] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all' | 'passed' | 'failed'
  const [searchTerm, setSearchTerm] = useState('');

  const fetchReportCard = useCallback(async (yr, sem) => {
    setLoadingReport(true);
    try {
      const params = new URLSearchParams();
      if (yr) params.set('academicYear', yr);
      if (sem) params.set('semester', sem);
      const res = await apiFetch(`/api/gradebook/my-report-card${params.toString() ? `?${params.toString()}` : ''}`);
      if (res.ok) {
        const data = await res.json();
        setReportCard(data);
        if (!yr && data.academicYear) setSelectedYear(data.academicYear);
        if (!sem && data.semester) setSelectedSemester(data.semester);
      }
    } catch (err) {
      console.error('Failed to load report card', err);
    } finally {
      setLoadingReport(false);
    }
  }, []);

  useEffect(() => {
    fetchReportCard('', '');
  }, [fetchReportCard]);

  useEffect(() => {
    const fetchResults = async () => {
      try {
        const res = await apiFetch('/api/student/exam-results');
        if (res.ok) {
          const data = await res.json();
          setResults(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('Failed to load results', err);
      } finally {
        setLoadingExams(false);
      }
    };
    fetchResults();
  }, []);

  const handleTermChange = (newYear, newSem) => {
    setSelectedYear(newYear);
    setSelectedSemester(newSem);
    fetchReportCard(newYear, newSem);
  };

  const examKpi = useMemo(() => {
    const total = results.length;
    const passed = results.filter((r) => r.passed).length;
    const avg =
      total > 0
        ? Math.round(results.reduce((s, r) => s + (Number(r.percentage) || 0), 0) / total)
        : 0;
    const highest =
      total > 0 ? Math.max(...results.map((r) => Number(r.percentage) || 0)) : 0;
    return { total, passed, avg, highest };
  }, [results]);

  const filteredExams = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return results.filter((r) => {
      if (filter === 'passed' && !r.passed) return false;
      if (filter === 'failed' && r.passed) return false;
      if (q) {
        const hay = `${r.quiz?.title || ''} ${r.quiz?.course?.name || ''} ${r.quiz?.quizType || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [results, filter, searchTerm]);

  const summary = reportCard?.summary || {};
  const courseGrades = reportCard?.courses || [];
  const availableTerms = reportCard?.availableTerms || [];

  const availableYears = useMemo(() => {
    const set = new Set(availableTerms.map((t) => t.academicYear).filter(Boolean));
    if (selectedYear) set.add(selectedYear);
    if (set.size === 0) set.add('2017 E.C');
    return Array.from(set);
  }, [availableTerms, selectedYear]);

  return (
    <div className="space-y-6 font-sans">
      {/* Top Hero Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0c2756] via-[#13428c] to-[#1657b8] text-white p-5 sm:p-7 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight flex items-center gap-2">
            <Trophy className="w-7 h-7 text-amber-300" />
            የእኔ ውጤቶችና ደረጃ (Grades & Rank)
          </h1>
          <p className="text-xs sm:text-sm text-blue-100/90">
            የኮርስ ሪፖርት ካርድዎን፣ የክፍል ደረጃዎን (Rank) እና የኦንላይን ፈተና ውጤቶችዎን በአንድ ቦታ ይመልከቱ።
          </p>
          {reportCard?.student && (
            <div className="flex flex-wrap items-center gap-2 pt-1.5 text-[11px] font-bold text-blue-100">
              <span className="px-2.5 py-0.5 rounded-lg bg-white/15">
                👤 {reportCard.student.fullName}
              </span>
              {reportCard.student.grade && (
                <span className="px-2.5 py-0.5 rounded-lg bg-white/15">
                  🏫 {formatGradeAmharic(reportCard.student.grade)}
                </span>
              )}
              {reportCard.student.studentId && (
                <span className="px-2.5 py-0.5 rounded-lg bg-white/15 font-mono">
                  #{reportCard.student.studentId}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          <div className="px-3.5 py-2.5 rounded-2xl bg-white/12 border border-white/15">
            <p className="text-[11px] font-bold text-blue-100">🏅 የክፍል ደረጃ</p>
            <p className="text-xl sm:text-2xl font-black text-amber-300 mt-0.5">
              {summary.classRank ? `${formatRankBadge(summary.classRank)}` : '—'}
            </p>
            {summary.classOutOf > 0 && (
              <p className="text-[10px] text-blue-100/80">ከ {summary.classOutOf} ተማሪዎች</p>
            )}
          </div>
          <div className="px-3.5 py-2.5 rounded-2xl bg-white/12 border border-white/15">
            <p className="text-[11px] font-bold text-blue-100">📊 አጠቃላይ አማካይ</p>
            <p className="text-xl sm:text-2xl font-black text-white mt-0.5">
              {summary.courseCount > 0 ? `${summary.average}%` : '—'}
            </p>
            {summary.overallGrade && summary.overallGrade !== '—' && (
              <p className="text-[10px] text-emerald-300 font-bold">ደረጃ: {summary.overallGrade}</p>
            )}
          </div>
          <div className="px-3.5 py-2.5 rounded-2xl bg-white/12 border border-white/15">
            <p className="text-[11px] font-bold text-blue-100">📚 ኮርሶች</p>
            <p className="text-xl sm:text-2xl font-black mt-0.5">{summary.courseCount || 0}</p>
            <p className="text-[10px] text-blue-100/80">ውጤት የወጣላቸው</p>
          </div>
          <div className="px-3.5 py-2.5 rounded-2xl bg-white/12 border border-white/15">
            <p className="text-[11px] font-bold text-blue-100">📝 ኦንላይን ፈተና</p>
            <p className="text-xl sm:text-2xl font-black text-emerald-300 mt-0.5">{examKpi.total}</p>
            <p className="text-[10px] text-blue-100/80">
              {examKpi.total > 0 ? `አማካይ ${examKpi.avg}%` : 'እስካሁን የለም'}
            </p>
          </div>
        </div>
      </div>

      {/* Main View Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setActiveTab('reportCard')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              activeTab === 'reportCard'
                ? 'bg-[#1657b8] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>🏆 የኮርስ ሪፖርት ካርድ ({courseGrades.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('exams')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              activeTab === 'exams'
                ? 'bg-[#1657b8] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>📝 የኦንላይን ፈተና ውጤቶች ({results.length})</span>
          </button>
        </div>

        {/* Term Selector & Print for Report Card */}
        {activeTab === 'reportCard' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => handleTermChange(e.target.value, selectedSemester)}
              className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  📅 {yr}
                </option>
              ))}
            </select>
            <select
              value={selectedSemester}
              onChange={(e) => handleTermChange(selectedYear, e.target.value)}
              className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white"
            >
              {SEMESTER_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
            {courseGrades.length > 0 && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>አትም (Print)</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* TAB 1: COURSE REPORT CARD & CLASS RANK                       */}
      {/* ============================================================ */}
      {activeTab === 'reportCard' && (
        <>
          {loadingReport ? (
            <Card variant="default" padding="lg" className="text-center py-14">
              <Loader2 className="w-7 h-7 animate-spin mx-auto text-[#1657b8] mb-2" />
              <p className="text-xs font-bold text-slate-500">የኮርስ ውጤቶችና ደረጃ በመጫን ላይ...</p>
            </Card>
          ) : courseGrades.length === 0 ? (
            <Card variant="default" padding="lg" className="text-center py-14 space-y-3">
              <Award className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-extrabold text-slate-700 dark:text-slate-200">
                ለዚህ ሴሚስተር ({selectedYear || '—'} · {selectedSemester || '—'}) የተመዘገበ የኮርስ ውጤት እስካሁን የለም
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                መምህራን ወይም አስተዳዳሪዎች የኮርስ ውጤቶችን ሲያስገቡ (በኦንላይን ፈተና፣ በእጅ ወይም በExcel) ውጤትዎ እና የክፍል ደረጃዎ ወዲያውኑ እዚህ ይታያል።
              </p>
              {results.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('exams')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] text-white text-xs font-bold hover:bg-[#124796] cursor-pointer"
                >
                  📝 የኦንላይን ፈተና ውጤቶችን ይመልከቱ ({results.length})
                </button>
              )}
            </Card>
          ) : (
            <Card variant="default" padding="none" className="overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/50">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    🎓 የሴሚስተር ሪፖርት ካርድ (Course Report Card)
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {reportCard?.academicYear} · {reportCard?.semester} ·{' '}
                    {reportCard?.student?.grade ? formatGradeAmharic(reportCard.student.grade) : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {summary.classRank && (
                    <span className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-black">
                      የክፍል ደረጃ: {formatRankBadge(summary.classRank)} ከ {summary.classOutOf}
                    </span>
                  )}
                  <span
                    className={`px-3 py-1.5 rounded-xl text-xs font-black border ${getLetterGradeStyle(
                      summary.overallGrade
                    )}`}
                  >
                    አማካይ: {summary.average}% ({summary.overallGrade})
                  </span>
                  <Badge variant={summary.passFail === 'Pass' ? 'approved' : 'rejected'} size="sm">
                    {summary.passFail === 'Pass' ? '✅ አልፏል (Pass)' : '❌ አላለፈም (Fail)'}
                  </Badge>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-900/80 text-[11px] font-extrabold text-slate-500 uppercase border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-3 px-4">ኮርስ (Course)</th>
                      <th className="py-3 px-2 text-center">Assignment</th>
                      <th className="py-3 px-2 text-center">Quiz</th>
                      <th className="py-3 px-2 text-center">Mid</th>
                      <th className="py-3 px-2 text-center">Final</th>
                      <th className="py-3 px-2 text-center">ተሳትፎ/ተገኝነት</th>
                      <th className="py-3 px-3 text-center">ጠቅላላ (/100)</th>
                      <th className="py-3 px-3 text-center">ደረጃ (Grade)</th>
                      <th className="py-3 px-3 text-center">የኮርስ Rank</th>
                      <th className="py-3 px-3 text-center">ሁኔታ</th>
                      <th className="py-3 px-3">ምንጭ / አስተያየት</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {courseGrades.map((g) => {
                      const otherPts =
                        (Number(g.participationScore) || 0) + (Number(g.attendanceScore) || 0);
                      return (
                        <tr
                          key={g._id}
                          className="hover:bg-blue-50/30 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="font-extrabold text-slate-900 dark:text-white">
                              {g.course?.name || 'ኮርስ'}
                            </div>
                            {g.course?.code && (
                              <div className="text-[10px] font-mono text-slate-400">
                                {g.course.code}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-2 text-center font-semibold text-slate-600 dark:text-slate-300">
                            {g.assignmentScore || 0}
                          </td>
                          <td className="py-3 px-2 text-center font-semibold text-slate-600 dark:text-slate-300">
                            {g.quizScore || 0}
                          </td>
                          <td className="py-3 px-2 text-center font-semibold text-slate-600 dark:text-slate-300">
                            {g.midExamScore || 0}
                          </td>
                          <td className="py-3 px-2 text-center font-semibold text-slate-600 dark:text-slate-300">
                            {g.finalExamScore || 0}
                          </td>
                          <td className="py-3 px-2 text-center font-semibold text-slate-500">
                            {otherPts}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className="font-black text-sm text-slate-900 dark:text-white">
                              {g.totalScore}%
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-lg text-[11px] font-black border ${getLetterGradeStyle(
                                g.letterGrade
                              )}`}
                            >
                              {g.letterGrade}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-center font-extrabold text-slate-800 dark:text-slate-200">
                            {g.courseRank ? (
                              <span>
                                {formatRankBadge(g.courseRank)}
                                {g.courseOutOf ? (
                                  <span className="text-[10px] font-semibold text-slate-400">
                                    {' '}
                                    / {g.courseOutOf}
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <Badge
                              variant={g.passFail === 'Pass' ? 'approved' : 'rejected'}
                              size="xs"
                            >
                              {g.passFail === 'Pass' ? 'አልፏል' : 'አላለፈም'}
                            </Badge>
                          </td>
                          <td className="py-3 px-3 text-[11px] text-slate-500 dark:text-slate-400">
                            <div>{formatSourceLabel(g.source)}</div>
                            {g.remarks && (
                              <div className="text-slate-700 dark:text-slate-300 italic mt-0.5">
                                "{g.remarks}"
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-50/90 dark:bg-slate-900/90 border-t-2 border-slate-200 dark:border-slate-700 font-extrabold text-xs">
                    <tr>
                      <td className="py-3 px-4 text-slate-900 dark:text-white" colSpan={6}>
                        ጠቅላላ ድምር ({summary.courseCount} ኮርሶች):{' '}
                        <span className="text-[#1657b8] dark:text-blue-400">
                          {summary.totalSum} / {summary.courseCount * 100}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center text-sm font-black text-[#1657b8] dark:text-blue-400">
                        {summary.average}%
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-lg text-[11px] font-black border ${getLetterGradeStyle(
                            summary.overallGrade
                          )}`}
                        >
                          {summary.overallGrade}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center text-amber-700 dark:text-amber-300">
                        {summary.classRank ? `${formatRankBadge(summary.classRank)} / ${summary.classOutOf}` : '—'}
                      </td>
                      <td className="py-3 px-3 text-center" colSpan={2}>
                        <Badge variant={summary.passFail === 'Pass' ? 'approved' : 'rejected'} size="xs">
                          {summary.passFail === 'Pass' ? '✅ አልፏል' : '❌ አላለፈም'}
                        </Badge>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {/* ============================================================ */}
      {/* TAB 2: ONLINE EXAM RESULTS                                   */}
      {/* ============================================================ */}
      {activeTab === 'exams' && (
        <>
          {loadingExams ? (
            <div className="space-y-4 animate-pulse">
              <div className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
              <div className="h-24 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
            </div>
          ) : (
            <>
              {/* Filter & Search Bar */}
              {results.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 w-fit">
                    {[
                      { id: 'all', label: `ሁሉም (${results.length})` },
                      { id: 'passed', label: `✅ ያለፉ (${examKpi.passed})` },
                      { id: 'failed', label: `💪 ዳግም የሚታዩ (${results.length - examKpi.passed})` },
                    ].map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setFilter(t.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          filter === t.id
                            ? 'bg-[#1657b8] text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-64">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="በፈተና ስም ፈልግ..."
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
                    />
                  </div>
                </div>
              )}

              {/* Results List */}
              {filteredExams.length === 0 ? (
                <Card variant="default" padding="lg" className="text-center py-14 space-y-3">
                  <FileQuestion className="w-11 h-11 mx-auto text-slate-300 dark:text-slate-600" />
                  <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
                    {results.length === 0
                      ? 'እስካሁን የተመዘገበ የኦንላይን ፈተና ውጤት የለም።'
                      : 'በመረጡት ማጣሪያ ውስጥ ውጤት አልተገኘም።'}
                  </p>
                  {results.length === 0 && (
                    <Link
                      to="/dashboard/exams"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] text-white text-xs font-bold hover:bg-[#124796]"
                    >
                      ወደ ፈተናዎች ሂድ
                    </Link>
                  )}
                </Card>
              ) : (
                <div className="grid gap-3">
                  {filteredExams.map((r) => {
                    const pct = Math.min(100, Math.max(0, Number(r.percentage) || 0));
                    const quizType = getQuizTypeLabel(r.quiz?.quizType);
                    const needsManualReview = r.gradingStatus === 'needs_review';
                    return (
                      <Card
                        key={r._id}
                        variant="default"
                        padding="md"
                        className="hover:border-[#1657b8]/40 transition-all"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                                {quizType.icon} {quizType.am}
                              </span>
                              {r.quiz?.course?.name && (
                                <Badge variant="primary" size="xs">
                                  📚 {r.quiz.course.name}
                                </Badge>
                              )}
                              {needsManualReview ? (
                                <Badge variant="warning" size="xs">
                                  ⏳ የመምህር እርማት በመጠባበቅ ላይ
                                </Badge>
                              ) : r.passed ? (
                                <Badge variant="approved" size="xs">
                                  🏆 አልፈዋል
                                </Badge>
                              ) : (
                                <Badge variant="rejected" size="xs">
                                  ❌ አላለፉም
                                </Badge>
                              )}
                            </div>

                            <h3 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
                              {r.quiz?.title || 'ፈተና'}
                            </h3>

                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                              <span>📅 {formatEthiopianDate(r.submittedAt || r.createdAt)}</span>
                              <span>• ሙከራ #{r.attemptNumber || 1}</span>
                              {r.timeTakenSeconds > 0 && (
                                <span className="inline-flex items-center gap-1">
                                  <Timer className="w-3.5 h-3.5" />
                                  {formatDurationAm(r.timeTakenSeconds)}
                                </span>
                              )}
                              <span>
                                • ማለፊያ: {r.quiz?.passingMark ?? 50}%
                              </span>
                            </div>

                            {/* Score Progress Bar */}
                            <div className="pt-1 max-w-md">
                              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    r.passed
                                      ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                                      : 'bg-gradient-to-r from-amber-500 to-rose-500'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100 dark:border-slate-800">
                            <div className="text-left sm:text-right">
                              <p
                                className={`text-2xl font-black leading-none ${
                                  r.passed
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {pct}%
                              </p>
                              <p className="text-[11px] font-bold text-slate-500 mt-1">
                                {r.score} / {r.totalPoints} ነጥብ
                              </p>
                            </div>
                            <Link
                              to={`/dashboard/results/${r._id}`}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-bold shadow-xs transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>ዝርዝር ይመልከቱ</span>
                            </Link>
                          </div>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};

export default StudentResults;
