'use client';

// src/features/student/StudentTakeExam.jsx
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Clock,
  Send,
  AlertTriangle,
  LayoutList,
  Square,
  Loader2,
  Award,
  Flag,
  Play,
  HelpCircle,
  ShieldCheck,
  Sparkles,
  RotateCcw,
  Printer,
  ChevronDown,
  ChevronUp,
  Save,
  Eraser,
  Grid,
  Timer,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '../../api/apiClient';
import { Card, Badge } from '../../components/ui';
import {
  getQuizTypeLabel,
  formatDurationAm,
  getPerformanceTier,
  getSavedExamDraft,
  saveExamDraft,
  clearExamDraft,
  ScoreRing,
  AnswerReviewList,
} from './examUiHelpers';

const QUESTION_TYPE_LABELS = {
  'Multiple Choice': 'ምርጫ',
  'True/False': 'እውነት / ሐሰት',
  Matching: 'አዛምዱ (ሀ ↔ ለ)',
  'Short Answer': 'አጭር መልስ',
  'Fill in the Blank': 'ባዶ ቦታ',
  Essay: 'ድርሰት',
};

const formatCountdown = (seconds) => {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const StudentTakeExam = () => {
  const { quizId } = useParams();
  const navigate = useNavigate();

  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [attemptMeta, setAttemptMeta] = useState({ attemptsUsed: 0, maxAttempts: 1 });

  // Exam runner state
  const [hasStarted, setHasStarted] = useState(false);
  const [starting, setStarting] = useState(false);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [honorPledgeChecked, setHonorPledgeChecked] = useState(false);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [copyAttempts, setCopyAttempts] = useState(0);
  const [answers, setAnswers] = useState({});
  const [flagged, setFlagged] = useState({}); // { [questionId]: true }
  const [currentIndex, setCurrentIndex] = useState(0);
  const [viewMode, setViewMode] = useState('single'); // 'single' | 'all'
  const [navFilter, setNavFilter] = useState('all'); // 'all' | 'unanswered' | 'flagged'
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showNavGrid, setShowNavGrid] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [lastSavedText, setLastSavedText] = useState('');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resultData, setResultData] = useState(null);

  // Timer & integrity refs (timer only ticks after student clicks Start!)
  const [secondsLeft, setSecondsLeft] = useState(null);
  const secondsLeftRef = useRef(null);
  const startedAtRef = useRef(Date.now());
  const autoSubmittedRef = useRef(false);
  const twoMinWarnedRef = useRef(false);
  const lastTabSwitchAtRef = useRef(0);
  const tabSwitchCountRef = useRef(0);
  const copyAttemptsRef = useRef(0);

  useEffect(() => {
    secondsLeftRef.current = secondsLeft;
  }, [secondsLeft]);

  useEffect(() => {
    tabSwitchCountRef.current = tabSwitchCount;
  }, [tabSwitchCount]);

  useEffect(() => {
    copyAttemptsRef.current = copyAttempts;
  }, [copyAttempts]);

  const loadQuiz = useCallback(async () => {
    setLoading(true);
    setError('');
    setResultData(null);
    autoSubmittedRef.current = false;
    twoMinWarnedRef.current = false;

    try {
      const res = await apiFetch(`/api/quizzes/${quizId}/take`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'ፈተናውን መጫን አልተቻለም');
      }
      const qList = Array.isArray(data.questions) ? data.questions : [];
      setQuiz(data.quiz);
      setQuestions(qList);
      setAttemptMeta({
        attemptsUsed: Number(data.attemptsUsed) || 0,
        maxAttempts: Math.max(1, Number(data.maxAttempts) || 1),
      });

      // Check for active server session OR saved local draft so students never lose progress (and can't reset timer)
      const draft = getSavedExamDraft(quizId);
      const validIds = new Set(qList.map((q) => String(q._id)));
      const serverSession = data.activeSession || null;

      if ((draft && draft.started) || serverSession) {
        const restoredAnswers = {};
        for (const [k, v] of Object.entries(draft?.answers || {})) {
          if (validIds.has(String(k))) restoredAnswers[k] = v;
        }
        const restoredFlags = {};
        for (const [k, v] of Object.entries(draft?.flagged || {})) {
          if (validIds.has(String(k)) && v) restoredFlags[k] = true;
        }
        setAnswers(restoredAnswers);
        setFlagged(restoredFlags);
        setTabSwitchCount(Number(draft?.tabSwitchCount) || 0);
        setCopyAttempts(Number(draft?.copyAttempts) || 0);
        setHonorPledgeChecked(true);
        setCurrentIndex(
          Math.min(Math.max(0, Number(draft?.currentIndex) || 0), Math.max(0, qList.length - 1))
        );
        setHasRestoredDraft(Boolean(draft?.started));
        setHasStarted(true);
        startedAtRef.current = serverSession?.startedAt
          ? new Date(serverSession.startedAt).getTime()
          : draft?.startedAt || Date.now();

        if (data.quiz?.duration > 0) {
          const fallbackSec = Math.round(data.quiz.duration * 60);
          if (serverSession && typeof serverSession.remainingSeconds === 'number') {
            setSecondsLeft(Math.max(0, serverSession.remainingSeconds));
          } else if (typeof draft?.secondsLeft === 'number' && draft.secondsLeft > 0) {
            setSecondsLeft(Math.min(fallbackSec, draft.secondsLeft));
          } else {
            setSecondsLeft(fallbackSec);
          }
        } else {
          setSecondsLeft(null);
        }
      } else {
        setAnswers({});
        setFlagged({});
        setTabSwitchCount(0);
        setCopyAttempts(0);
        setHonorPledgeChecked(data.quiz?.requireHonorPledge === false);
        setCurrentIndex(0);
        setHasRestoredDraft(false);
        setHasStarted(false);
        setSecondsLeft(data.quiz?.duration > 0 ? Math.round(data.quiz.duration * 60) : null);
      }
    } catch (err) {
      setError(err.message || 'ፈተናውን መጫን አልተቻለም');
    } finally {
      setLoading(false);
    }
  }, [quizId]);

  useEffect(() => {
    loadQuiz();
  }, [loadQuiz]);

  const handleStartExam = async () => {
    if (quiz?.requireHonorPledge !== false && !honorPledgeChecked) {
      toast.info('✝️ እባክዎ መጀመሪያ የታማኝነት ቃል ኪዳኑን ምልክት ያድርጉ');
      return;
    }
    setStarting(true);
    let serverStartedAt = Date.now();
    let serverRemaining = secondsLeft;
    try {
      const res = await apiFetch(`/api/quizzes/${quizId}/start`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.startedAt) {
        serverStartedAt = new Date(data.startedAt).getTime();
        if (typeof data.remainingSeconds === 'number') {
          serverRemaining = Math.max(0, data.remainingSeconds);
          setSecondsLeft(serverRemaining);
        }
      }
    } catch {
      // Fall back gracefully if offline blip occurs during start
    } finally {
      setStarting(false);
    }

    startedAtRef.current = serverStartedAt;
    setHasStarted(true);
    saveExamDraft(quizId, {
      started: true,
      startedAt: serverStartedAt,
      answers,
      flagged,
      tabSwitchCount: 0,
      copyAttempts: 0,
      currentIndex: 0,
      secondsLeft: serverRemaining,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Auto-save draft whenever answers, flags, integrity counts, or position change
  useEffect(() => {
    if (!hasStarted || resultData || loading || !quiz) return;
    saveExamDraft(quizId, {
      started: true,
      startedAt: startedAtRef.current,
      answers,
      flagged,
      tabSwitchCount,
      copyAttempts,
      currentIndex,
      secondsLeft: secondsLeftRef.current,
    });
    setLastSavedText('ተቀምጧል');
  }, [answers, flagged, tabSwitchCount, copyAttempts, currentIndex, hasStarted, resultData, loading, quiz, quizId]);

  useEffect(() => {
    if (!hasStarted || resultData || loading || !quiz || secondsLeft === null) return undefined;
    if (secondsLeft % 10 === 0) {
      saveExamDraft(quizId, {
        started: true,
        startedAt: startedAtRef.current,
        answers,
        flagged,
        tabSwitchCount: tabSwitchCountRef.current,
        copyAttempts: copyAttemptsRef.current,
        currentIndex,
        secondsLeft,
      });
    }
    return undefined;
  }, [secondsLeft, hasStarted, resultData, loading, quiz, quizId, answers, flagged, currentIndex]);

  // Warn before accidentally closing/refreshing tab while taking exam
  useEffect(() => {
    if (!hasStarted || resultData) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasStarted, resultData]);

  const handleSubmit = useCallback(async (autoSubmittedReason = '') => {
    if (submitting || resultData) return;
    setSubmitting(true);
    setShowConfirm(false);

    const answerArray = questions.map((q) => ({
      questionId: q._id,
      selectedAnswer: answers[q._id] || '',
    }));
    const timeSpentSeconds = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));

    try {
      const res = await apiFetch(`/api/quizzes/${quizId}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answers: answerArray,
          timeSpentSeconds,
          tabSwitchCount: tabSwitchCountRef.current,
          copyAttempts: copyAttemptsRef.current,
          honorPledgeAccepted: Boolean(honorPledgeChecked),
          autoSubmittedReason: typeof autoSubmittedReason === 'string' ? autoSubmittedReason : '',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        clearExamDraft(quizId);
        setResultData(data);
        window.scrollTo({ top: 0, behavior: 'smooth' });

        // Celebrate passing scores with subtle confetti!
        if (data.passed) {
          import('canvas-confetti')
            .then((mod) => {
              const confetti = mod.default || mod;
              confetti({
                particleCount: 70,
                spread: 65,
                origin: { y: 0.6 },
                colors: ['#1657b8', '#10b981', '#f59e0b', '#38bdf8'],
              });
            })
            .catch(() => {});
        }
      } else {
        toast.error(data.message || 'ፈተናውን ማስገባት አልተሳካም');
      }
    } catch {
      toast.error('የግንኙነት ስህተት ተከስቷል — መልሶችዎ ተቀምጠዋል፣ እንደገና ይሞክሩ');
    } finally {
      setSubmitting(false);
    }
  }, [submitting, resultData, questions, answers, quizId, honorPledgeChecked]);

  // Balanced Integrity: gentle tab-switch awareness (logs silently for teacher; auto-submits only if Strict Mode is ON)
  useEffect(() => {
    if (!hasStarted || resultData || loading || !quiz) return undefined;

    const onVisibilityChange = () => {
      if (document.visibilityState !== 'hidden') return;
      const now = Date.now();
      // 2-second debounce so quick OS gestures don't double-count
      if (now - lastTabSwitchAtRef.current < 2000) return;
      lastTabSwitchAtRef.current = now;

      const nextCount = tabSwitchCountRef.current + 1;
      tabSwitchCountRef.current = nextCount;
      setTabSwitchCount(nextCount);

      const strict = Boolean(quiz.strictMode);
      const maxSwitches = Math.max(1, Number(quiz.maxTabSwitches) || 3);

      if (strict) {
        if (nextCount >= maxSwitches && !autoSubmittedRef.current) {
          autoSubmittedRef.current = true;
          toast.error(`🛡️ ከፈተናው ገጽ ${maxSwitches} ጊዜ ስለወጡ ፈተናው በራስ-ሰር ገብቷል።`);
          handleSubmit('tab_switches');
        } else {
          toast.warning(
            `⚠️ ከፈተናው ገጽ ወጥተዋል (${nextCount}/${maxSwitches}) — እባክዎ በፈተናው ገጽ ላይ ይቆዩ!`
          );
        }
      } else if (nextCount <= 2) {
        toast.info('🙏 እባክዎ ከፈተናው ገጽ አይውጡ — ታማኝነት የመንፈሳዊ ትምህርት መሠረት ነው።');
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [hasStarted, resultData, loading, quiz, handleSubmit]);

  // Live countdown timer (only runs after Start!)
  useEffect(() => {
    if (!hasStarted || secondsLeft === null || resultData || loading) return undefined;

    if (secondsLeft <= 120 && secondsLeft > 0 && !twoMinWarnedRef.current) {
      twoMinWarnedRef.current = true;
      toast.warning('⏰ 2 ደቂቃ ብቻ ቀርቷል! መልሶችዎን ይጨርሱ።');
    }

    if (secondsLeft <= 0) {
      if (!autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        toast.info('⏰ ሰዓቱ ስላለቀ ፈተናው በራስ-ሰር እየገባ ነው...');
        handleSubmit('timeout');
      }
      return undefined;
    }

    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => clearInterval(timer);
  }, [hasStarted, secondsLeft, resultData, loading, handleSubmit]);

  const handleAnswerChange = useCallback((questionId, value) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  }, []);

  const toggleFlag = useCallback((questionId) => {
    setFlagged((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  }, []);

  // Fullscreen Focus Mode toggle
  const toggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore browser restrictions
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Desktop keyboard shortcuts (ArrowLeft / ArrowRight, 1-4 / A-D, F to flag)
  useEffect(() => {
    if (!hasStarted || resultData || showConfirm || viewMode !== 'single') return undefined;
    const activeQ = questions[currentIndex];
    if (!activeQ) return undefined;

    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'textarea' || tag === 'input' || tag === 'select') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentIndex((i) => Math.min(questions.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentIndex((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFlag(activeQ._id);
      } else if (activeQ.type === 'Multiple Choice' && Array.isArray(activeQ.options)) {
        const num = parseInt(e.key, 10);
        const letterIdx = ['a', 'b', 'c', 'd', 'e', 'f'].indexOf(e.key.toLowerCase());
        const idx = !Number.isNaN(num) && num >= 1 ? num - 1 : letterIdx;
        if (idx >= 0 && idx < activeQ.options.length) {
          e.preventDefault();
          handleAnswerChange(activeQ._id, activeQ.options[idx]);
        }
      } else if (activeQ.type === 'True/False') {
        if (e.key === '1' || e.key.toLowerCase() === 't') {
          e.preventDefault();
          handleAnswerChange(activeQ._id, 'True');
        } else if (e.key === '2') {
          e.preventDefault();
          handleAnswerChange(activeQ._id, 'False');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasStarted, resultData, showConfirm, viewMode, questions, currentIndex, handleAnswerChange, toggleFlag]);

  const summaryStats = useMemo(() => {
    const totalPoints = questions.reduce((sum, q) => sum + (Number(q.points) > 0 ? Number(q.points) : 1), 0);
    const unansweredIndices = [];
    const flaggedIndices = [];
    questions.forEach((q, idx) => {
      if (String(answers[q._id] || '').trim().length === 0) unansweredIndices.push(idx);
      if (flagged[q._id]) flaggedIndices.push(idx);
    });
    const answeredCount = questions.length - unansweredIndices.length;
    const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;
    return {
      totalPoints,
      answeredCount,
      unansweredCount: unansweredIndices.length,
      flaggedCount: flaggedIndices.length,
      unansweredIndices,
      flaggedIndices,
      progressPct,
    };
  }, [questions, answers, flagged]);

  const jumpToQuestion = (idx) => {
    setViewMode('single');
    setCurrentIndex(idx);
    setShowConfirm(false);
    setShowNavGrid(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /* ==================== LOADING STATE ==================== */
  if (loading) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center space-y-3">
        <div className="w-10 h-10 border-4 border-[#1657b8] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-sm font-bold text-slate-500 dark:text-slate-400">
          ፈተናው በመዘጋጀት ላይ ነው...
        </p>
      </div>
    );
  }

  /* ==================== ERROR STATE ==================== */
  if (error) {
    return (
      <div className="max-w-md mx-auto py-14 px-4">
        <Card variant="default" padding="lg" className="text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-black text-slate-900 dark:text-white">
              ፈተናውን መክፈት አልተቻለም
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/dashboard/exams')}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1657b8] text-white text-xs font-black hover:bg-[#124796] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> ወደ ፈተናዎች ተመለስ
          </button>
        </Card>
      </div>
    );
  }

  /* ==================== PHASE 3: RESULT & REVIEW SCREEN ==================== */
  if (resultData) {
    const passed = Boolean(resultData.passed);
    const tier = getPerformanceTier(resultData.percentage, passed);

    return (
      <div className="max-w-3xl mx-auto py-2 space-y-6 font-sans">
        <Card
          variant="default"
          padding="none"
          className="overflow-hidden border-2 border-slate-200/80 dark:border-slate-700 shadow-lg"
        >
          {/* Top Gradient Banner */}
          <div
            className={`px-6 py-6 text-white text-center space-y-1 ${
              passed
                ? 'bg-gradient-to-r from-[#0c2756] via-[#1657b8] to-emerald-600'
                : 'bg-gradient-to-r from-[#0c2756] via-[#1657b8] to-amber-600'
            }`}
          >
            <p className="text-xs font-bold uppercase tracking-wider text-white/80">
              {resultData.quizTitle || quiz?.title}
            </p>
            <h2 className="text-2xl sm:text-3xl font-black">
              {tier.medal} {tier.label}
            </h2>
            <p className="text-xs sm:text-sm text-white/90 max-w-lg mx-auto">{tier.sub}</p>
          </div>

          {/* Score Ring + Key Metrics */}
          <div className="p-6 space-y-6">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
              <ScoreRing percentage={resultData.percentage} passed={passed} size={124} />

              <div className="grid grid-cols-2 gap-3 w-full sm:w-auto sm:min-w-[280px]">
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-center">
                  <p className="text-[11px] font-bold text-slate-500">ያገኙት ነጥብ</p>
                  <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
                    {resultData.totalScore} / {resultData.maxPossibleScore}
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-center">
                  <p className="text-[11px] font-bold text-slate-500">ማለፊያ ነጥብ</p>
                  <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
                    {resultData.passingMark ?? 50}%
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-center">
                  <p className="text-[11px] font-bold text-slate-500">የፈጀው ጊዜ</p>
                  <p className="text-sm font-black text-slate-900 dark:text-white mt-1 inline-flex items-center gap-1">
                    <Timer className="w-3.5 h-3.5 text-[#1657b8]" />
                    {formatDurationAm(resultData.timeSpentSeconds)}
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-center">
                  <p className="text-[11px] font-bold text-slate-500">ሙከራ</p>
                  <p className="text-sm font-black text-slate-900 dark:text-white mt-1">
                    #{resultData.attemptNumber || 1} ከ {resultData.maxAttempts || attemptMeta.maxAttempts}
                  </p>
                </div>
              </div>
            </div>

            {resultData.needsManualGrading && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-bold text-center">
                ℹ️ የአጭር መልስ ጥያቄዎች በመምህር ከታረሙ በኋላ ጠቅላላ ውጤትዎ በራስ-ሰር ይታደሳል።
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => navigate('/dashboard/exams')}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs sm:text-sm font-black shadow-sm cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" /> ወደ ፈተናዎች ዝርዝር
              </button>

              {resultData.canRetake && (
                <button
                  type="button"
                  onClick={() => loadQuiz()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-sm cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> እንደገና ውሰድ ({resultData.remainingAttempts} ቀርቷል)
                </button>
              )}

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold cursor-pointer"
              >
                <Printer className="w-4 h-4" /> ውጤት አትም
              </button>
            </div>
          </div>
        </Card>

        {/* Option-Aware Filterable Answer Review */}
        <Card variant="default" padding="lg">
          <AnswerReviewList
            review={resultData.review || []}
            showAnswersAfterSubmit={resultData.showAnswersAfterSubmit !== false}
          />
        </Card>
      </div>
    );
  }

  /* ==================== PHASE 1: CALM PRE-START BRIEFING SCREEN ==================== */
  if (!hasStarted && quiz) {
    return (
      <div className="max-w-2xl mx-auto py-2 space-y-5 font-sans">
        <Link
          to="/dashboard/exams"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-[#1657b8] dark:text-slate-400 dark:hover:text-blue-400 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> ወደ ፈተናዎች ዝርዝር ተመለስ
        </Link>

        <Card variant="default" padding="none" className="overflow-hidden shadow-lg border border-slate-200 dark:border-slate-700">
          {/* Header */}
          <div className="p-6 sm:p-7 bg-gradient-to-br from-[#0c2756] via-[#13428c] to-[#1657b8] text-white space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-white/15 text-[11px] font-bold text-amber-200">
                {getQuizTypeLabel(quiz.quizType)}
              </span>
              {quiz.course?.name && (
                <span className="px-3 py-1 rounded-full bg-white/15 text-[11px] font-bold text-blue-100">
                  📘 {quiz.course.name}
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black leading-tight">{quiz.title}</h1>
            {quiz.description && (
              <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                {quiz.description}
              </p>
            )}
          </div>

          <div className="p-6 space-y-6">
            {/* 4 Clean Info Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-center">
                <HelpCircle className="w-5 h-5 text-[#1657b8] mx-auto mb-1" />
                <p className="text-[11px] font-bold text-slate-400">ጥያቄዎች</p>
                <p className="text-lg font-black text-slate-900 dark:text-white">{questions.length}</p>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-center">
                <Sparkles className="w-5 h-5 text-amber-500 mx-auto mb-1" />
                <p className="text-[11px] font-bold text-slate-400">ጠቅላላ ነጥብ</p>
                <p className="text-lg font-black text-slate-900 dark:text-white">{summaryStats.totalPoints}</p>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-center">
                <Clock className="w-5 h-5 text-sky-500 mx-auto mb-1" />
                <p className="text-[11px] font-bold text-slate-400">የተሰጠ ሰዓት</p>
                <p className="text-lg font-black text-slate-900 dark:text-white">
                  {quiz.duration > 0 ? `${quiz.duration} ደቂቃ` : 'ያለ ገደብ'}
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-800 text-center">
                <Award className="w-5 h-5 text-emerald-500 mx-auto mb-1" />
                <p className="text-[11px] font-bold text-slate-400">ማለፊያ</p>
                <p className="text-lg font-black text-slate-900 dark:text-white">{quiz.passingMark ?? 50}%</p>
              </div>
            </div>

            {/* Calm Instructions */}
            <div className="p-4 rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/60 space-y-2">
              <p className="text-xs font-extrabold text-[#0f3470] dark:text-blue-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#1657b8]" />
                ከመጀመርዎ በፊት አጭር መመሪያ
              </p>
              <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <li>• <strong>መልሶችዎ በራስ-ሰር ይቀመጣሉ</strong> — ኢንተርኔት ቢቋረጥ ወይም ገጹ ቢታደስ አይጠፉም።</li>
                <li>• ለመመለስ የከበደዎትን ጥያቄ <strong>🚩 ምልክት</strong> አድርገው በኋላ መመለስ ይችላሉ።</li>
                {quiz.duration > 0 && (
                  <li>• ሰዓቱ የሚጀምረው ከታች <strong>«ፈተናውን ጀምር»</strong> የሚለውን ሲጫኑ ብቻ ነው።</li>
                )}
                {attemptMeta.maxAttempts > 1 && (
                  <li>
                    • ሙከራ፦ <strong>#{attemptMeta.attemptsUsed + 1}</strong> ከ <strong>{attemptMeta.maxAttempts}</strong>።
                  </li>
                )}
                {quiz.strictMode && (
                  <li className="text-amber-800 dark:text-amber-300 font-bold">
                    • 🛡️ ጥብቅ ሁነታ ነቅቷል — ከፈተናው ገጽ ከ{quiz.maxTabSwitches || 3} ጊዜ በላይ ከወጡ ፈተናው በራስ-ሰር ይገባል።
                  </li>
                )}
              </ul>
            </div>

            {/* 1-Tap Spiritual Honor Pledge */}
            {quiz.requireHonorPledge !== false && (
              <label
                className={`flex items-start gap-3 p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                  honorPledgeChecked
                    ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-700'
                    : 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-300 dark:border-amber-800 hover:border-amber-400'
                }`}
              >
                <input
                  type="checkbox"
                  checked={honorPledgeChecked}
                  onChange={(e) => setHonorPledgeChecked(e.target.checked)}
                  className="mt-0.5 w-5 h-5 rounded accent-emerald-600 shrink-0 cursor-pointer"
                />
                <div className="space-y-0.5">
                  <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                    ✝️ የታማኝነት ቃል ኪዳን (Honor Pledge)
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    ይህን ፈተና በታማኝነት፣ ያለ ማጭበርበር እና በራሴ እውቀት ብቻ ለመሥራት ቃል እገባለሁ።
                  </p>
                </div>
              </label>
            )}

            {/* Big Start Button */}
            <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-1">
              <Link
                to="/dashboard/exams"
                className="w-full sm:w-auto text-center px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                በኋላ እወስዳለሁ
              </Link>
              <button
                type="button"
                onClick={handleStartExam}
                disabled={starting || (quiz.requireHonorPledge !== false && !honorPledgeChecked)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-[#1657b8] hover:bg-[#124796] disabled:opacity-50 text-white text-sm font-black shadow-md transition-all cursor-pointer"
              >
                {starting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                {starting ? 'በመጀመር ላይ...' : 'ፈተናውን ጀምር (Start Exam)'}
              </button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  /* ==================== PHASE 2: ACTIVE DISTRACTION-FREE EXAM RUNNER ==================== */
  const isCriticalTime = secondsLeft !== null && secondsLeft <= 120;
  const isWarningTime = secondsLeft !== null && secondsLeft > 120 && secondsLeft <= 300;
  const activeQuestion = questions[currentIndex];
  const compactNavDefault = questions.length > 12;

  const renderQuestionCard = (q, idx) => {
    const isFlagged = Boolean(flagged[q._id]);
    const currentAns = answers[q._id] || '';
    const hasAnswer = String(currentAns).trim().length > 0;

    return (
      <Card key={q._id} variant="default" padding="lg" className="space-y-5 shadow-sm">
        {/* Question Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-300 text-[11px] font-black">
                ጥያቄ {idx + 1} / {questions.length}
              </span>
              <Badge variant="info" size="xs">
                {QUESTION_TYPE_LABELS[q.type] || q.type}
              </Badge>
              <Badge variant="neutral" size="xs">
                {q.points || 1} ነጥብ
              </Badge>
              {isFlagged && (
                <Badge variant="warning" size="xs">
                  🚩 ለድጋሚ እይታ ተመልክቷል
                </Badge>
              )}
            </div>
            <h3
              onCopy={(e) => {
                e.preventDefault();
                setCopyAttempts((c) => c + 1);
                toast.info('🙏 የፈተና ጥያቄዎችን መገልበጥ አይፈቀድም።');
              }}
              onContextMenu={(e) => {
                if (quiz?.strictMode) e.preventDefault();
              }}
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-relaxed select-none"
            >
              {q.text}
            </h3>
          </div>

          <button
            type="button"
            onClick={() => toggleFlag(q._id)}
            title={isFlagged ? 'ምልክቱን አንሳ' : 'ለድጋሚ እይታ ምልክት አድርግ (F)'}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold shrink-0 transition-colors cursor-pointer ${
              isFlagged
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 hover:text-amber-600 hover:border-amber-300'
            }`}
          >
            <Flag className={`w-3.5 h-3.5 ${isFlagged ? 'fill-current' : ''}`} />
            <span className="hidden sm:inline">{isFlagged ? 'ተመልክቷል' : 'ምልክት'}</span>
          </button>
        </div>

        {/* Multiple Choice */}
        {q.type === 'Multiple Choice' && (
          <div className="space-y-2.5">
            {(q.options || []).map((opt, optIdx) => {
              const letter = String.fromCharCode(65 + optIdx);
              const selected = currentAns === opt;
              return (
                <button
                  key={`${q._id}-${optIdx}`}
                  type="button"
                  onClick={() => handleAnswerChange(q._id, opt)}
                  className={`w-full text-left flex items-center gap-3.5 p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                    selected
                      ? 'border-[#1657b8] bg-blue-50/90 dark:bg-blue-950/50 text-slate-900 dark:text-white shadow-xs ring-2 ring-[#1657b8]/15'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[#1657b8]/50 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-black shrink-0 transition-colors ${
                      selected
                        ? 'bg-[#1657b8] text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {selected ? '✓' : letter}
                  </span>
                  <span className="text-sm sm:text-[15px] font-semibold leading-snug flex-1">
                    {opt}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* True / False */}
        {q.type === 'True/False' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              { val: 'True', label: 'እውነት (True)', emoji: '✅' },
              { val: 'False', label: 'ሐሰት (False)', emoji: '❌' },
            ].map((item) => {
              const selected = currentAns === item.val;
              return (
                <button
                  key={item.val}
                  type="button"
                  onClick={() => handleAnswerChange(q._id, item.val)}
                  className={`p-4 sm:p-5 rounded-2xl border-2 text-center font-extrabold text-sm sm:text-base transition-all cursor-pointer flex items-center justify-center gap-2.5 ${
                    selected
                      ? 'border-[#1657b8] bg-blue-50/90 dark:bg-blue-950/50 text-[#1657b8] dark:text-blue-300 shadow-xs ring-2 ring-[#1657b8]/15'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[#1657b8]/50'
                  }`}
                >
                  <span className="text-lg">{item.emoji}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Matching (አዛምዱ ሀ ↔ ለ) */}
        {q.type === 'Matching' && (() => {
          const pairs = Array.isArray(q.matchingPairs) ? q.matchingPairs : [];
          const rightOptions = Array.isArray(q.options) ? q.options : [];
          let selectedMap = {};
          try {
            selectedMap = currentAns ? JSON.parse(currentAns) : {};
          } catch {
            selectedMap = {};
          }
          const handleMatchSelect = (pairIdx, val) => {
            const next = { ...selectedMap, [pairIdx]: val };
            const hasAny = Object.values(next).some((v) => String(v || '').trim());
            handleAnswerChange(q._id, hasAny ? JSON.stringify(next) : '');
          };
          return (
            <div className="space-y-2.5">
              <div className="grid grid-cols-12 text-[11px] font-extrabold text-slate-500 uppercase px-3">
                <span className="col-span-5">ሀ (ጥያቄ)</span>
                <span className="col-span-7">ለ (ተዛማጅ መልስ ይምረጡ)</span>
              </div>
              {pairs.map((pair, pIdx) => (
                <div
                  key={pIdx}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40"
                >
                  <div className="sm:col-span-5 flex items-start gap-2">
                    <span className="w-6 h-6 rounded-lg bg-[#1657b8]/10 text-[#1657b8] dark:text-blue-300 font-black text-xs flex items-center justify-center shrink-0">
                      {pIdx + 1}
                    </span>
                    <span className="text-sm font-bold text-slate-800 dark:text-slate-100 leading-snug">
                      {pair.left}
                    </span>
                  </div>
                  <div className="sm:col-span-7">
                    <select
                      value={selectedMap[pIdx] || ''}
                      onChange={(e) => handleMatchSelect(pIdx, e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-800 dark:text-white focus:outline-none focus:border-[#1657b8]"
                    >
                      <option value="">-- ተዛማጅ መልስ ይምረጡ --</option>
                      {rightOptions.map((opt, oIdx) => (
                        <option key={oIdx} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {/* Short Answer / Essay / Fill in the Blank */}
        {['Short Answer', 'Essay', 'Fill in the Blank'].includes(q.type) && (
          <div className="space-y-1.5">
            <textarea
              rows={q.type === 'Essay' ? 5 : 3}
              value={currentAns}
              onChange={(e) => handleAnswerChange(q._id, e.target.value)}
              placeholder="መልስዎን እዚህ በግልጽ ይጻፉ..."
              className="w-full px-4 py-3 rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#1657b8] leading-relaxed"
            />
            <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
              <span>መልስዎ በራስ-ሰር እየተቀመጠ ነው</span>
              <span>{currentAns.length} ፊደላት</span>
            </div>
          </div>
        )}

        {/* Subtle Clear Answer + Keyboard Hint Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {hasAnswer ? (
            <button
              type="button"
              onClick={() => handleAnswerChange(q._id, '')}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" /> መልስ አጽዳ
            </button>
          ) : (
            <span />
          )}

          {viewMode === 'single' && ['Multiple Choice', 'True/False'].includes(q.type) && (
            <span className="hidden md:inline text-[11px] text-slate-400">
              ⌨️ አቋራጭ፦ 1–4 ምርጫ • ←/→ ቀዳሚ/ቀጣይ • F ምልክት
            </span>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 font-sans pb-8">
      {/* Restored Draft Notice */}
      {hasRestoredDraft && (
        <div className="px-4 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>💾 ቀደም ሲል የጀመሩት ፈተና ከቆሙበት ቀጥሏል።</span>
          <button
            type="button"
            onClick={() => setHasRestoredDraft(false)}
            className="text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
          >
            እሺ
          </button>
        </div>
      )}

      {/* ==================== STICKY EXAM TOP BAR ==================== */}
      <div className="sticky top-14 sm:top-16 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/dashboard/exams"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white shrink-0"
              title="ወደ ፈተናዎች ተመለስ (መልሶችዎ ተቀምጠዋል)"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                {quiz?.title}
              </h1>
              <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                <span>
                  {summaryStats.answeredCount}/{questions.length} ተመልሷል ({summaryStats.progressPct}%)
                </span>
                {summaryStats.flaggedCount > 0 && (
                  <span className="text-amber-600 dark:text-amber-400 font-bold">
                    • 🚩 {summaryStats.flaggedCount}
                  </span>
                )}
                {lastSavedText && (
                  <span className="hidden sm:inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                    • <Save className="w-3 h-3" /> {lastSavedText}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Smart Countdown Timer */}
            {secondsLeft !== null && (
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono text-xs sm:text-sm font-black border ${
                  isCriticalTime
                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 border-rose-300 dark:border-rose-800 animate-pulse'
                    : isWarningTime
                    ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800'
                    : 'bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-300 border-blue-200 dark:border-blue-800'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {formatCountdown(secondsLeft)}
              </div>
            )}

            {/* Toggle Single vs All Mode */}
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'single' ? 'all' : 'single'))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              title={viewMode === 'single' ? 'ሁሉንም ጥያቄዎች በአንድ ገጽ አሳይ' : 'አንድ በአንድ አሳይ'}
            >
              {viewMode === 'single' ? (
                <>
                  <LayoutList className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">ሁሉም</span>
                </>
              ) : (
                <>
                  <Square className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">አንድ በአንድ</span>
                </>
              )}
            </button>

            {/* Fullscreen Focus Mode Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="hidden sm:inline-flex items-center justify-center p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              title={isFullscreen ? 'ከሙሉ ስክሪን ውጣ' : 'ሙሉ ስክሪን (Focus Mode)'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>

            {/* Quick Submit Button (Always reachable once student starts answering) */}
            <button
              type="button"
              onClick={() => setShowConfirm(true)}
              disabled={submitting}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">አስገባ</span>
            </button>
          </div>
        </div>

        {/* Linear Progress Bar */}
        <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#1657b8] via-sky-500 to-emerald-500 transition-all duration-300 rounded-full"
            style={{ width: `${summaryStats.progressPct}%` }}
          />
        </div>

        {/* Question Number Navigator (collapsible when > 12 questions so phones stay clean!) */}
        {viewMode === 'single' && questions.length > 1 && (
          <div>
            {compactNavDefault && (
              <button
                type="button"
                onClick={() => setShowNavGrid((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 py-1 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Grid className="w-3.5 h-3.5 text-[#1657b8]" />
                  የጥያቄዎች ዝርዝር (ጥያቄ {currentIndex + 1} ከ {questions.length})
                </span>
                {showNavGrid ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            )}

            {(!compactNavDefault || showNavGrid) && (
              <div className="space-y-2 pt-1">
                {(summaryStats.unansweredCount > 0 || summaryStats.flaggedCount > 0) && questions.length > 5 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'all', label: `ሁሉም (${questions.length})` },
                      { id: 'unanswered', label: `ያልተመለሱ (${summaryStats.unansweredCount})` },
                      { id: 'flagged', label: `🚩 ምልክት (${summaryStats.flaggedCount})` },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setNavFilter(f.id)}
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors cursor-pointer ${
                          navFilter === f.id
                            ? 'bg-[#1657b8] text-white border-[#1657b8]'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  {questions.map((q, idx) => {
                    const isCurrent = idx === currentIndex;
                    const isAnswered = String(answers[q._id] || '').trim().length > 0;
                    const isFlagged = Boolean(flagged[q._id]);
                    if (navFilter === 'unanswered' && isAnswered) return null;
                    if (navFilter === 'flagged' && !isFlagged) return null;
                    return (
                      <button
                        key={q._id}
                        type="button"
                        onClick={() => jumpToQuestion(idx)}
                        className={`relative w-8 h-8 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                          isCurrent
                            ? 'bg-[#1657b8] text-white shadow-sm scale-105 ring-2 ring-[#1657b8]/30'
                            : isAnswered
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {idx + 1}
                        {isFlagged && (
                          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ==================== QUESTION DISPLAY ==================== */}
      {viewMode === 'single' ? (
        <>
          {activeQuestion && renderQuestionCard(activeQuestion, currentIndex)}

          {/* Clean Bottom Navigation */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 px-4 sm:px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> ቀዳሚ
            </button>

            <span className="text-xs font-extrabold text-slate-400">
              {currentIndex + 1} / {questions.length}
            </span>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 px-5 sm:px-6 py-3 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs sm:text-sm font-black shadow-sm cursor-pointer"
              >
                ቀጣይ <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowConfirm(true)}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-md cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" /> ፈተናውን አስገባ
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="space-y-4">
          {questions.map((q, idx) => renderQuestionCard(q, idx))}
          <button
            type="button"
            onClick={() => setShowConfirm(true)}
            disabled={submitting}
            className="w-full py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" /> ፈተናውን አስገባ ({summaryStats.answeredCount}/{questions.length})
          </button>
        </div>
      )}

      {/* ==================== SMART PRE-SUBMIT REVIEW MODAL ==================== */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setShowConfirm(false);
          }}
        >
          <div className="w-full max-w-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-3xl p-6 shadow-2xl space-y-5">
            <div className="text-center space-y-1.5">
              <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-400 flex items-center justify-center mx-auto">
                <Send className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-black">ፈተናውን ለማስገባት ዝግጁ ነዎት?</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ከማስገባትዎ በፊት የመልሶችዎን ሁኔታ በአጭሩ ያረጋግጡ።
              </p>
            </div>

            {/* 3-Tile Status Breakdown */}
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900">
                <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">✅ ተመልሷል</p>
                <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {summaryStats.answeredCount}
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <p className="text-[11px] font-bold text-slate-500">⬜ ያልተመለሰ</p>
                <p className="text-xl font-black text-slate-800 dark:text-white mt-0.5">
                  {summaryStats.unansweredCount}
                </p>
              </div>
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900">
                <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">🚩 ምልክት</p>
                <p className="text-xl font-black text-amber-700 dark:text-amber-300 mt-0.5">
                  {summaryStats.flaggedCount}
                </p>
              </div>
            </div>

            {/* Quick-Jump Shortcuts to Unanswered / Flagged Questions */}
            {(summaryStats.unansweredCount > 0 || summaryStats.flaggedCount > 0) && (
              <div className="space-y-2.5 p-3.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/60">
                {summaryStats.unansweredCount > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-extrabold text-amber-900 dark:text-amber-200">
                      ⚠️ ያልተመለሱ ጥያቄዎች (ለመሄድ ቁጥሩን ይጫኑ)፦
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {summaryStats.unansweredIndices.slice(0, 10).map((idx) => (
                        <button
                          key={`unans-${idx}`}
                          type="button"
                          onClick={() => jumpToQuestion(idx)}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-xs font-black text-amber-800 dark:text-amber-200 hover:bg-amber-100 cursor-pointer"
                        >
                          #{idx + 1}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {summaryStats.flaggedCount > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-extrabold text-amber-900 dark:text-amber-200">
                      🚩 ምልክት የተደረገባቸው ጥያቄዎች፦
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {summaryStats.flaggedIndices.slice(0, 10).map((idx) => (
                        <button
                          key={`flag-${idx}`}
                          type="button"
                          onClick={() => jumpToQuestion(idx)}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-700 text-xs font-black text-amber-800 dark:text-amber-200 hover:bg-amber-100 cursor-pointer"
                        >
                          🚩 #{idx + 1}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirm(false)}
                className="flex-1 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                ተመልሼ ልይ
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmit('')}
                className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                አዎ፣ አስገባ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentTakeExam;
