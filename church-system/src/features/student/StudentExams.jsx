'use client';

// src/features/student/StudentExams.jsx
import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  FileQuestion,
  Clock,
  CheckCircle2,
  Play,
  Eye,
  Award,
  Search,
  Sparkles,
  X,
  Loader2,
  HelpCircle,
  RotateCcw,
  Timer,
  Trophy,
  BookOpen,
  CalendarClock,
  Lock,
  Printer,
  Save,
  ArrowRight,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { formatEthiopianDate } from '../../utils/ethiopianDate';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { Card, Badge } from '../../components/ui';
import {
  QUIZ_TYPE_META,
  getQuizTypeLabel,
  formatDurationAm,
  getPerformanceTier,
  getSavedExamDraft,
  ScoreRing,
  AnswerReviewList,
} from './examUiHelpers';

const StudentExams = () => {
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all'); // 'all' | 'todo' | 'done'
  const [typeFilter, setTypeFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [draftMap, setDraftMap] = useState({});

  // In-page result & attempt review modal
  const [reviewModal, setReviewModal] = useState(null);
  const [loadingReview, setLoadingReview] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiFetch('/api/quizzes');
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : [];
          setQuizzes(list);
          // Check for any locally saved in-progress exam drafts
          const drafts = {};
          for (const q of list) {
            const d = getSavedExamDraft(q._id);
            if (d && d.started) {
              const answeredCount = Object.values(d.answers || {}).filter(
                (v) => String(v || '').trim().length > 0
              ).length;
              drafts[q._id] = { answeredCount, savedAt: d.savedAt };
            }
          }
          setDraftMap(drafts);
        }
      } catch (err) {
        console.error('Failed to load student exams:', err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const openReviewModal = async (quiz, attemptId = '') => {
    setLoadingReview(true);
    setReviewModal((prev) => ({
      ...(prev && prev.quiz?._id === quiz._id ? prev : { quiz, review: [] }),
      quiz: prev && prev.quiz?._id === quiz._id ? prev.quiz : quiz,
    }));
    try {
      const qs = attemptId ? `?attemptId=${encodeURIComponent(attemptId)}` : '';
      const res = await apiFetch(`/api/quizzes/${quiz._id}/my-result${qs}`);
      if (res.ok) {
        const data = await res.json();
        setReviewModal(data);
      }
    } catch (err) {
      console.error('Failed to load review:', err);
    } finally {
      setLoadingReview(false);
    }
  };

  // Close review modal on Escape
  useEffect(() => {
    if (!reviewModal) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setReviewModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reviewModal]);

  const stats = useMemo(() => {
    const total = quizzes.length;
    const completed = quizzes.filter((q) => (q.myAttempts || 0) > 0);
    const passed = completed.filter((q) => q.bestResult?.passed);
    const pending = quizzes.filter((q) => q.canTake && (q.myAttempts || 0) === 0);
    const retakeable = quizzes.filter((q) => q.canTake && (q.myAttempts || 0) > 0);
    const avgScore =
      completed.length > 0
        ? Math.round(
            completed.reduce((s, q) => s + (Number(q.bestResult?.percentage) || 0), 0) /
              completed.length
          )
        : null;
    return {
      total,
      completedCount: completed.length,
      passedCount: passed.length,
      pendingCount: pending.length,
      todoCount: pending.length + retakeable.length,
      avgScore,
    };
  }, [quizzes]);

  // Smart Spotlight: prioritize an in-progress draft exam, else the newest open unattempted exam
  const spotlightQuiz = useMemo(() => {
    const draftQuiz = quizzes.find((q) => q.canTake && draftMap[q._id]);
    if (draftQuiz) return { quiz: draftQuiz, isResume: true };
    const nextUnattempted = quizzes.find((q) => q.canTake && (q.myAttempts || 0) === 0);
    if (nextUnattempted) return { quiz: nextUnattempted, isResume: false };
    return null;
  }, [quizzes, draftMap]);

  const availableTypes = useMemo(() => {
    return Array.from(new Set(quizzes.map((q) => q.quizType).filter(Boolean)));
  }, [quizzes]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return quizzes.filter((item) => {
      const done = (item.myAttempts || 0) > 0;
      if (tab === 'todo' && !item.canTake) return false;
      if (tab === 'done' && !done) return false;
      if (typeFilter !== 'all' && item.quizType !== typeFilter) return false;
      if (q) {
        const hay = `${item.title || ''} ${item.description || ''} ${item.quizType || ''} ${item.course?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [quizzes, tab, typeFilter, searchTerm]);

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-36 rounded-3xl bg-slate-200/80 dark:bg-slate-800/80" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="h-52 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
          <div className="h-52 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 font-sans">
      {/* ==================== HERO HEADER + PERFORMANCE STRIP ==================== */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0c2756] via-[#13428c] to-[#1657b8] text-white p-5 sm:p-7 shadow-lg">
        <div className="pointer-events-none absolute -right-12 -top-12 w-52 h-52 rounded-full bg-amber-400/15 blur-2xl" />
        <div className="pointer-events-none absolute -left-10 -bottom-16 w-44 h-44 rounded-full bg-sky-300/15 blur-2xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-xs text-[11px] font-bold text-amber-200 border border-white/15">
              <Sparkles className="w-3.5 h-3.5" />
              የመማሪያ እና የፈተና ማዕከል
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              የእኔ ፈተናዎች (My Exams)
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/90 max-w-xl leading-relaxed">
              ለክፍልዎ የተመደቡ ፈተናዎችን በተረጋጋ ሁኔታ ይውሰዱ፤ መልሶችዎ በራስ-ሰር ይቀመጣሉ፣ ውጤትዎንና ማብራሪያውን ወዲያውኑ ያገኛሉ።
            </p>
          </div>

          {/* 4 Interactive KPI Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setTab('todo')}
              className="text-left px-3.5 py-2.5 rounded-2xl bg-white/12 hover:bg-white/20 border border-white/15 backdrop-blur-xs transition-colors cursor-pointer"
            >
              <p className="text-[11px] font-bold text-blue-100">✍️ የሚወሰዱ</p>
              <p className="text-2xl font-black text-white mt-0.5">{stats.pendingCount}</p>
            </button>
            <button
              type="button"
              onClick={() => setTab('done')}
              className="text-left px-3.5 py-2.5 rounded-2xl bg-white/12 hover:bg-white/20 border border-white/15 backdrop-blur-xs transition-colors cursor-pointer"
            >
              <p className="text-[11px] font-bold text-blue-100">✅ የተጠናቀቁ</p>
              <p className="text-2xl font-black text-emerald-300 mt-0.5">{stats.completedCount}</p>
            </button>
            <div className="px-3.5 py-2.5 rounded-2xl bg-white/12 border border-white/15 backdrop-blur-xs">
              <p className="text-[11px] font-bold text-blue-100">🏆 ያለፉት</p>
              <p className="text-2xl font-black text-amber-300 mt-0.5">
                {stats.completedCount > 0 ? `${stats.passedCount}/${stats.completedCount}` : '—'}
              </p>
            </div>
            <div className="px-3.5 py-2.5 rounded-2xl bg-white/12 border border-white/15 backdrop-blur-xs">
              <p className="text-[11px] font-bold text-blue-100">📊 አማካይ</p>
              <p className="text-2xl font-black text-white mt-0.5">
                {stats.avgScore !== null ? `${stats.avgScore}%` : '—'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ==================== SMART "UP NEXT / RESUME" SPOTLIGHT ==================== */}
      {spotlightQuiz && (
        <div
          className={`rounded-2xl border-2 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm ${
            spotlightQuiz.isResume
              ? 'bg-amber-50/80 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800'
              : 'bg-blue-50/70 dark:bg-blue-950/25 border-[#1657b8]/35 dark:border-blue-800'
          }`}
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 text-xl shadow-xs ${
                spotlightQuiz.isResume
                  ? 'bg-amber-500 text-white'
                  : 'bg-[#1657b8] text-white'
              }`}
            >
              {spotlightQuiz.isResume ? <Save className="w-6 h-6" /> : <Play className="w-6 h-6 fill-current" />}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`text-[11px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                    spotlightQuiz.isResume
                      ? 'bg-amber-200/80 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200'
                      : 'bg-blue-200/70 dark:bg-blue-900/60 text-[#0f3470] dark:text-blue-200'
                  }`}
                >
                  {spotlightQuiz.isResume
                    ? `💾 ያልተጠናቀቀ ፈተና (${draftMap[spotlightQuiz.quiz._id]?.answeredCount || 0}/${spotlightQuiz.quiz.questionCount} ተመልሷል)`
                    : '✨ ቀጣይ የሚወሰድ ፈተና'}
                </span>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {getQuizTypeLabel(spotlightQuiz.quiz.quizType)}
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                {spotlightQuiz.quiz.title}
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>❓ {spotlightQuiz.quiz.questionCount} ጥያቄ</span>
                <span>⏱️ {spotlightQuiz.quiz.duration > 0 ? `${spotlightQuiz.quiz.duration} ደቂቃ` : 'ያለ ገደብ'}</span>
                <span>🎯 ማለፊያ {spotlightQuiz.quiz.passingMark ?? 50}%</span>
              </div>
            </div>
          </div>

          <Link
            to={`/dashboard/exams/${spotlightQuiz.quiz._id}`}
            className={`inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-black text-sm text-white shadow-md transition-all shrink-0 ${
              spotlightQuiz.isResume
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-[#1657b8] hover:bg-[#124796]'
            }`}
          >
            <span>{spotlightQuiz.isResume ? 'ፈተናውን ቀጥል' : 'አሁን ጀምር'}</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* ==================== CLEAN FILTER BAR ==================== */}
      {quizzes.length > 0 && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Segmented Status Tabs */}
          <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 w-fit">
            {[
              { id: 'all', label: 'ሁሉም', count: stats.total },
              { id: 'todo', label: '✍️ የሚወሰዱ', count: stats.todoCount },
              { id: 'done', label: '✅ የተጠናቀቁ', count: stats.completedCount },
            ].map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#1657b8] text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Type Select + Search */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            {availableTypes.length > 1 && (
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30 cursor-pointer"
              >
                <option value="all">ሁሉም ዓይነቶች</option>
                {availableTypes.map((type) => (
                  <option key={type} value={type}>
                    {QUIZ_TYPE_META[type]?.icon || '📝'} {getQuizTypeLabel(type)}
                  </option>
                ))}
              </select>
            )}

            <div className="relative flex-1 sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="በፈተና ስም ወይም ኮርስ ፈልግ..."
                className="w-full pl-8 pr-3 py-2 text-xs font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== EXAM CARDS GRID ==================== */}
      {filtered.length === 0 ? (
        <Card variant="default" padding="lg" className="text-center py-16 space-y-3">
          <div className="w-16 h-16 rounded-3xl bg-blue-50 dark:bg-blue-950/50 text-[#1657b8] dark:text-blue-400 flex items-center justify-center mx-auto">
            <FileQuestion className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <p className="text-base font-extrabold text-slate-800 dark:text-white">
              {quizzes.length === 0
                ? 'እስካሁን የተመደበ ፈተና የለም'
                : 'በመረጡት ማጣሪያ ውስጥ ፈተና አልተገኘም'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              {quizzes.length === 0
                ? 'መምህራን ለክፍልዎ አዲስ ፈተና ሲለቁ ወዲያውኑ እዚህ ይታያል፤ በቴሌግራምም ማሳወቂያ ይደርስዎታል።'
                : 'ሁሉንም ፈተናዎች ለማየት ማጣሪያውን ያጽዱ።'}
            </p>
          </div>
          {quizzes.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTab('all');
                setTypeFilter('all');
                setSearchTerm('');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              ሁሉንም ፈተናዎች አሳይ
            </button>
          )}
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((q) => {
            const latest = q.latestResult;
            const best = q.bestResult || latest;
            const hasTaken = (q.myAttempts || 0) > 0;
            const hasDraft = Boolean(draftMap[q._id] && q.canTake);
            const maxAttempts = Math.max(1, Number(q.maxAttempts) || 1);
            const gradesList = Array.isArray(q.targetGrades) ? q.targetGrades : [];
            const scheduleStatus = q.scheduleStatus || 'open';

            // Top color bar indicating visual status at a glance
            const topBarColor =
              scheduleStatus === 'upcoming' || scheduleStatus === 'closed'
                ? 'bg-slate-400'
                : hasDraft
                ? 'bg-amber-500'
                : hasTaken && best?.passed
                ? 'bg-emerald-500'
                : hasTaken
                ? 'bg-amber-500'
                : 'bg-[#1657b8]';

            const scorePct = Math.min(100, Math.max(0, Number(best?.percentage) || 0));
            const passingMark = Number(q.passingMark ?? 50);

            return (
              <Card
                key={q._id}
                variant="default"
                padding="none"
                className="overflow-hidden flex flex-col justify-between hover:shadow-lg hover:border-[#1657b8]/40 transition-all group"
              >
                {/* Thin Status Accent Bar */}
                <div className={`h-1.5 w-full ${topBarColor}`} />

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    {/* Badges Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="gold" size="xs">
                          {QUIZ_TYPE_META[q.quizType]?.icon || '📝'} {getQuizTypeLabel(q.quizType)}
                        </Badge>
                        {q.audience === 'All' ? (
                          <Badge variant="info" size="xs">🌍 ሁሉም ክፍሎች</Badge>
                        ) : q.course?.name ? (
                          <Badge variant="primary" size="xs">📘 {q.course.name}</Badge>
                        ) : gradesList.length > 0 ? (
                          <Badge variant="primary" size="xs">
                            🏫 {formatGradeAmharic(gradesList[0])}
                            {gradesList.length > 1 ? ` +${gradesList.length - 1}` : ''}
                          </Badge>
                        ) : null}
                      </div>

                      {/* Right Status Pill */}
                      {scheduleStatus === 'upcoming' ? (
                        <Badge variant="neutral" size="xs">
                          <CalendarClock className="w-3 h-3 mr-1" /> ገና አልተከፈተም
                        </Badge>
                      ) : scheduleStatus === 'closed' ? (
                        <Badge variant="neutral" size="xs">
                          <Lock className="w-3 h-3 mr-1" /> ተዘግቷል
                        </Badge>
                      ) : hasDraft ? (
                        <Badge variant="warning" size="xs">
                          💾 በሂደት ላይ ({draftMap[q._id]?.answeredCount || 0}/{q.questionCount})
                        </Badge>
                      ) : hasTaken && best ? (
                        <Badge variant={best.passed ? 'success' : 'warning'} size="xs">
                          {best.passed ? '🏆 አልፏል' : '💪 ዳግም ይሞክሩ'} • {best.percentage}%
                        </Badge>
                      ) : (
                        <Badge variant="info" size="xs">✨ አዲስ</Badge>
                      )}
                    </div>

                    {/* Title & Description */}
                    <div>
                      <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white group-hover:text-[#1657b8] dark:group-hover:text-blue-400 transition-colors leading-snug">
                        {q.title}
                      </h3>
                      {q.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed line-clamp-2">
                          {q.description}
                        </p>
                      )}
                    </div>

                    {/* Crisp 3-Metric Strip */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                          <HelpCircle className="w-3 h-3 text-[#1657b8]" /> ጥያቄ
                        </p>
                        <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 mt-0.5">
                          {q.questionCount} ({q.totalPoints} ነጥብ)
                        </p>
                      </div>
                      <div className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-amber-500" /> ሰዓት
                        </p>
                        <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 mt-0.5">
                          {q.duration > 0 ? `${q.duration} ደቂቃ` : 'ያለ ገደብ'}
                        </p>
                      </div>
                      <div className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
                        <p className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                          <Award className="w-3 h-3 text-emerald-500" /> ማለፊያ
                        </p>
                        <p className="text-xs font-extrabold text-slate-800 dark:text-slate-100 mt-0.5">
                          {passingMark}% {maxAttempts > 1 ? `• ${q.myAttempts}/${maxAttempts}` : ''}
                        </p>
                      </div>
                    </div>

                    {/* Optional Schedule Window Banner */}
                    {(q.startDate || q.endDate) && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600 dark:text-slate-300 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/50 px-3 py-1.5 rounded-xl">
                        <CalendarClock className="w-3.5 h-3.5 text-[#1657b8] shrink-0" />
                        {q.startDate && <span>መክፈቻ፦ {formatEthiopianDate(q.startDate)}</span>}
                        {q.startDate && q.endDate && <span>•</span>}
                        {q.endDate && <span>መዝጊያ፦ {formatEthiopianDate(q.endDate)}</span>}
                      </div>
                    )}

                    {/* Completed Score Visual Bar */}
                    {hasTaken && best && (
                      <div className="p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-white">
                            <Trophy className={`w-3.5 h-3.5 ${best.passed ? 'text-emerald-500' : 'text-amber-500'}`} />
                            <span>
                              {q.myAttempts > 1 ? 'ከፍተኛ ውጤትዎ' : 'ውጤትዎ'}፦ {best.totalScore}/{best.maxPossibleScore} ({best.percentage}%)
                            </span>
                          </div>
                          {latest?.timeSpentSeconds > 0 && (
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                              <Timer className="w-3 h-3" /> {formatDurationAm(latest.timeSpentSeconds)}
                            </span>
                          )}
                        </div>

                        {/* Progress Bar with Passing Mark Line */}
                        <div className="relative h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              best.passed ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                            style={{ width: `${scorePct}%` }}
                          />
                          <div
                            className="absolute top-0 bottom-0 w-0.5 bg-slate-900/50 dark:bg-white/60"
                            style={{ left: `${Math.min(98, Math.max(2, passingMark))}%` }}
                            title={`ማለፊያ ነጥብ: ${passingMark}%`}
                          />
                        </div>

                        {latest?.needsManualGrading && (
                          <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            ⏳ የአጭር መልስ ጥያቄዎች በመምህር እርማት ላይ ናቸው
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card Actions Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex flex-wrap items-center gap-2">
                      {q.canTake && (
                        <Link
                          to={`/dashboard/exams/${q._id}`}
                          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-black shadow-xs transition-colors ${
                            hasDraft
                              ? 'bg-amber-600 hover:bg-amber-700'
                              : 'bg-[#1657b8] hover:bg-[#124796]'
                          }`}
                        >
                          {hasDraft ? (
                            <>
                              <Play className="w-3.5 h-3.5 fill-current" /> ቀጥል
                            </>
                          ) : hasTaken ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" /> እንደገና ውሰድ
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 fill-current" /> ፈተና ጀምር
                            </>
                          )}
                        </Link>
                      )}

                      {hasTaken && (
                        <button
                          type="button"
                          onClick={() => openReviewModal(q)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#1657b8] dark:text-blue-400" />
                          ውጤትና መልስ
                        </button>
                      )}
                    </div>

                    <span className="text-[11px] font-medium text-slate-400">
                      📅 {formatEthiopianDate(latest?.submittedAt || q.createdAt)}
                    </span>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* ==================== UPGRADED RESULT & ANSWER REVIEW MODAL ==================== */}
      {reviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReviewModal(null);
          }}
        >
          <div className="w-full max-w-3xl max-h-[92vh] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-3xl shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#0c2756] to-[#1657b8] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="font-black text-base sm:text-lg truncate">
                  📊 {reviewModal.quiz?.title}
                </h3>
                <p className="text-[11px] text-blue-100">
                  {getQuizTypeLabel(reviewModal.quiz?.quizType)}
                  {reviewModal.quiz?.course?.name ? ` • 📘 ${reviewModal.quiz.course.name}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  title="ውጤቱን አትም"
                  className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="p-2 rounded-xl bg-white/15 hover:bg-rose-500 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {loadingReview ? (
                <div className="py-16 text-center text-slate-400">
                  <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2.5 text-[#1657b8]" />
                  <p className="text-xs font-bold">ውጤትዎ በመጫን ላይ ነው...</p>
                </div>
              ) : (
                <>
                  {/* Attempt Switcher (when student has >1 attempt) */}
                  {Array.isArray(reviewModal.attempts) && reviewModal.attempts.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-500 mr-1">ሙከራዎች፦</span>
                      {reviewModal.attempts.map((att) => {
                        const active = String(att._id) === String(reviewModal.resultId);
                        return (
                          <button
                            key={att._id}
                            type="button"
                            onClick={() => openReviewModal(reviewModal.quiz, att._id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1657b8] text-white border-[#1657b8]'
                                : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]'
                            }`}
                          >
                            ሙከራ #{att.attemptNumber} ({att.percentage}%)
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Score Ring + Performance Summary */}
                  {(() => {
                    const tier = getPerformanceTier(reviewModal.percentage, reviewModal.passed);
                    return (
                      <div className={`p-5 rounded-2xl border flex flex-col sm:flex-row items-center gap-5 ${tier.bg}`}>
                        <ScoreRing
                          percentage={reviewModal.percentage}
                          passed={Boolean(reviewModal.passed)}
                          size={108}
                        />
                        <div className="flex-1 text-center sm:text-left space-y-1.5">
                          <p className={`text-lg font-black ${tier.color}`}>
                            {tier.medal} {tier.label}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                            {tier.sub}
                          </p>
                          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1.5">
                            <span className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 text-xs font-bold text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700">
                              🎯 ነጥብ፦ {reviewModal.totalScore} / {reviewModal.maxPossibleScore}
                            </span>
                            <span className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 text-xs font-bold text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700">
                              ✅ ማለፊያ፦ {reviewModal.quiz?.passingMark ?? 50}%
                            </span>
                            {reviewModal.timeSpentSeconds > 0 && (
                              <span className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 text-xs font-bold text-slate-800 dark:text-slate-100 border border-slate-200/70 dark:border-slate-700">
                                ⏱️ ጊዜ፦ {formatDurationAm(reviewModal.timeSpentSeconds)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {reviewModal.needsManualGrading && (
                    <div className="px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-200">
                      ℹ️ የአጭር መልስ ጥያቄዎች በመምህር እርማት ላይ ናቸው — ከታረሙ በኋላ ነጥብዎ በራስ-ሰር ይታደሳል።
                    </div>
                  )}

                  {/* Option-Aware Filterable Review */}
                  <AnswerReviewList
                    review={reviewModal.review || []}
                    showAnswersAfterSubmit={reviewModal.quiz?.showAnswersAfterSubmit !== false}
                  />
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span className="text-[11px] font-semibold text-slate-500">
                {reviewModal.submittedAt ? `📅 የተላከበት ቀን፦ ${formatEthiopianDate(reviewModal.submittedAt)}` : ''}
              </span>
              <div className="flex items-center gap-2">
                {reviewModal.canRetake && reviewModal.quiz?._id && (
                  <Link
                    to={`/dashboard/exams/${reviewModal.quiz._id}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-black"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> እንደገና ውሰድ
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setReviewModal(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  ዝጋ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentExams;
