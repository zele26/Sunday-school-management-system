'use client';

// src/features/student/StudentTakeExam.jsx
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Send,
  AlertTriangle,
  LayoutList,
  Square,
  Loader2,
  Award,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { Card, Badge } from '../../components/ui';

const formatCountdown = (seconds) => {
  const s = Math.max(0, seconds);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const StudentTakeExam = () => {
  const { quizId } = useParams();
  const navigate = useNavigate();

  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [viewMode, setViewMode] = useState('single'); // 'single' | 'all'
  const [showConfirm, setShowConfirm] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resultData, setResultData] = useState(null);

  // Timer state
  const [secondsLeft, setSecondsLeft] = useState(null);
  const startedAtRef = useRef(Date.now());
  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    const loadQuiz = async () => {
      try {
        const res = await apiFetch(`/api/quizzes/${quizId}/take`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.message || 'ፈተናውን መጫን አልተቻለም');
        }
        setQuiz(data.quiz);
        setQuestions(Array.isArray(data.questions) ? data.questions : []);
        startedAtRef.current = Date.now();
        if (data.quiz?.duration > 0) {
          setSecondsLeft(Math.round(data.quiz.duration * 60));
        }
      } catch (err) {
        setError(err.message || 'ፈተናውን መጫን አልተቻለም');
      } finally {
        setLoading(false);
      }
    };
    loadQuiz();
  }, [quizId]);

  const handleSubmit = useCallback(async () => {
    if (submitting || resultData) return;
    setSubmitting(true);
    setShowConfirm(false);

    const answerArray = questions.map((q) => ({
      questionId: q._id,
      selectedAnswer: answers[q._id] || '',
    }));
    const timeSpentSeconds = Math.round((Date.now() - startedAtRef.current) / 1000);

    try {
      const res = await apiFetch(`/api/quizzes/${quizId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers: answerArray, timeSpentSeconds }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setResultData(data);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setError(data.message || 'ፈተናውን ማስገባት አልተሳካም');
      }
    } catch {
      setError('የግንኙነት ስህተት ተከስቷል — እባክዎ እንደገና ይሞክሩ');
    } finally {
      setSubmitting(false);
    }
  }, [submitting, resultData, questions, answers, quizId]);

  // Live countdown timer (auto-submits gracefully at 0)
  useEffect(() => {
    if (secondsLeft === null || resultData || loading) return undefined;
    if (secondsLeft <= 0) {
      if (!autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        handleSubmit();
      }
      return undefined;
    }
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft, resultData, loading, handleSubmit]);

  const handleAnswerChange = (questionId, value) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
  };

  const answeredCount = questions.filter((q) => String(answers[q._id] || '').trim().length > 0).length;
  const progressPct = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  if (loading) {
    return (
      <div className="py-20 text-center text-slate-400">
        <div className="w-8 h-8 border-4 border-[#1657b8] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm font-semibold">ፈተናው በመዘጋጀት ላይ ነው...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-md mx-auto py-14 px-4">
        <Card variant="default" padding="lg" className="text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-slate-800 dark:text-white">{error}</p>
          <button
            type="button"
            onClick={() => navigate('/dashboard/exams')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] text-white text-xs font-bold hover:bg-[#124796] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> ወደ ፈተናዎች ተመለስ
          </button>
        </Card>
      </div>
    );
  }

  /* ==================== SUBMITTED RESULT & REVIEW SCREEN ==================== */
  if (resultData) {
    const passed = Boolean(resultData.passed);
    return (
      <div className="max-w-3xl mx-auto py-4 space-y-6 font-sans">
        <Card
          variant="default"
          padding="lg"
          className={`text-center space-y-5 border-2 ${
            passed
              ? 'border-emerald-200 dark:border-emerald-800'
              : 'border-amber-200 dark:border-amber-800'
          }`}
        >
          <div
            className={`w-20 h-20 rounded-full flex items-center justify-center mx-auto shadow-inner ${
              passed
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
            }`}
          >
            {passed ? <Award className="w-10 h-10" /> : <CheckCircle2 className="w-10 h-10" />}
          </div>

          <div className="space-y-1">
            <h2 className="text-2xl font-black text-slate-900 dark:text-white">
              {passed
                ? '🎉 እንኳን ደስ አለዎት! ፈተናውን አልፈዋል!'
                : '✅ ፈተናው በተሳካ ሁኔታ ተልኳል!'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {passed
                ? 'እግዚአብሔር ጥበብንና ማስተዋልን ይጨምርልዎ! በርትተው ይቀጥሉ።'
                : 'ጥሩ ጥረት ነው! ከዚህ በታች መልሶችዎን በማየት ለቀጣዩ የበለጠ ይዘጋጁ።'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 max-w-md mx-auto">
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800">
              <p className="text-[11px] font-bold text-slate-500">ውጤት</p>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
                {resultData.totalScore}/{resultData.maxPossibleScore}
              </p>
            </div>
            <div
              className={`p-3 rounded-2xl ${
                passed
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400'
              }`}
            >
              <p className="text-[11px] font-bold opacity-80">መቶኛ</p>
              <p className="text-xl font-black mt-0.5">{resultData.percentage}%</p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800">
              <p className="text-[11px] font-bold text-slate-500">ማለፊያ</p>
              <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
                {resultData.passingMark ?? 50}%
              </p>
            </div>
          </div>

          {resultData.needsManualGrading && (
            <div className="inline-block px-4 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-semibold">
              ℹ️ የአጭር መልስ ጥያቄዎች በመምህር ከታረሙ በኋላ ጠቅላላ ውጤትዎ ይሻሻላል።
            </div>
          )}

          <div className="pt-1">
            <button
              type="button"
              onClick={() => navigate('/dashboard/exams')}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-sm font-bold shadow-sm cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> ወደ ፈተናዎች ዝርዝር ተመለስ
            </button>
          </div>
        </Card>

        {/* Answer Review */}
        {Array.isArray(resultData.review) && resultData.review.length > 0 && (
          <Card variant="default" padding="lg" className="space-y-4">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              📋 የመልሶች ግምገማ (Answer Review)
            </h3>
            <div className="space-y-3">
              {resultData.review.map((item, idx) => (
                <div
                  key={item.questionId || idx}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-sm text-slate-900 dark:text-white">
                      {idx + 1}. {item.text}
                    </p>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold shrink-0 ${
                        item.isCorrect
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {item.isCorrect ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <XCircle className="w-4 h-4" />
                      )}
                      {item.pointsEarned}/{item.points}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    የሰጡት መልስ:{' '}
                    <span
                      className={`font-bold ${
                        item.isCorrect
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {item.selectedAnswer === 'True'
                        ? 'እውነት'
                        : item.selectedAnswer === 'False'
                        ? 'ሐሰት'
                        : item.selectedAnswer || '(አልተመለሰም)'}
                    </span>
                  </p>
                  {!item.isCorrect && item.correctAnswer && (
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      ትክክለኛ መልስ:{' '}
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                        {item.correctAnswer === 'True'
                          ? 'እውነት'
                          : item.correctAnswer === 'False'
                          ? 'ሐሰት'
                          : item.correctAnswer}
                      </span>
                    </p>
                  )}
                  {item.explanation && (
                    <p className="text-[11px] text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/40 px-3 py-2 rounded-lg">
                      💡 {item.explanation}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    );
  }

  /* ==================== ACTIVE EXAM RUNNER ==================== */
  const renderQuestionCard = (q, idx) => (
    <Card key={q._id} variant="default" padding="lg" className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#1657b8] dark:text-blue-400">
            ጥያቄ {idx + 1} ከ {questions.length}
          </span>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug">
            {q.text}
          </h3>
        </div>
        <Badge variant="neutral" size="xs">
          {q.points || 1} ነጥብ
        </Badge>
      </div>

      {/* Multiple Choice */}
      {q.type === 'Multiple Choice' && (
        <div className="space-y-2.5">
          {(q.options || []).map((opt, optIdx) => {
            const letter = String.fromCharCode(65 + optIdx);
            const selected = answers[q._id] === opt;
            return (
              <button
                key={`${q._id}-${optIdx}`}
                type="button"
                onClick={() => handleAnswerChange(q._id, opt)}
                className={`w-full text-left flex items-center gap-3.5 p-3.5 rounded-xl border-2 transition-all cursor-pointer ${
                  selected
                    ? 'border-[#1657b8] bg-blue-50/80 dark:bg-blue-950/50 text-slate-900 dark:text-white shadow-xs'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[#1657b8]/50 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black shrink-0 transition-colors ${
                    selected
                      ? 'bg-[#1657b8] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {selected ? '✓' : letter}
                </span>
                <span className="text-sm font-semibold leading-snug">{opt}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* True / False */}
      {q.type === 'True/False' && (
        <div className="grid grid-cols-2 gap-3">
          {[
            { val: 'True', label: 'እውነት (True)', emoji: '✅' },
            { val: 'False', label: 'ሐሰት (False)', emoji: '❌' },
          ].map((item) => {
            const selected = answers[q._id] === item.val;
            return (
              <button
                key={item.val}
                type="button"
                onClick={() => handleAnswerChange(q._id, item.val)}
                className={`p-4 rounded-xl border-2 text-center font-bold text-sm transition-all cursor-pointer flex items-center justify-center gap-2 ${
                  selected
                    ? 'border-[#1657b8] bg-blue-50/80 dark:bg-blue-950/50 text-[#1657b8] dark:text-blue-300 shadow-xs'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-[#1657b8]/50'
                }`}
              >
                <span>{item.emoji}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Short Answer / Essay / Fill in the Blank */}
      {['Short Answer', 'Essay', 'Fill in the Blank'].includes(q.type) && (
        <textarea
          rows={q.type === 'Essay' ? 5 : 3}
          value={answers[q._id] || ''}
          onChange={(e) => handleAnswerChange(q._id, e.target.value)}
          placeholder="መልስዎን እዚህ ይጻፉ..."
          className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#1657b8]"
        />
      )}
    </Card>
  );

  const isLowTime = secondsLeft !== null && secondsLeft <= 120;
  const activeQuestion = questions[currentIndex];

  return (
    <div className="max-w-3xl mx-auto space-y-5 font-sans">
      {/* Sticky Exam Top Bar */}
      <div className="sticky top-14 sm:top-16 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              to="/dashboard/exams"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
              title="ወደ ፈተናዎች ተመለስ"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                {quiz?.title}
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {answeredCount} ከ {questions.length} ጥያቄ ተመልሷል ({progressPct}%)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {secondsLeft !== null && (
              <div
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono text-xs font-black border ${
                  isLowTime
                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-800 animate-pulse'
                    : 'bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-300 border-blue-200 dark:border-blue-800'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {formatCountdown(secondsLeft)}
              </div>
            )}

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
          </div>
        </div>

        {/* Linear Progress Bar */}
        <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#1657b8] to-emerald-500 transition-all duration-300 rounded-full"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Question Number Pills (in single mode) */}
        {viewMode === 'single' && questions.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isAnswered = String(answers[q._id] || '').trim().length > 0;
              return (
                <button
                  key={q._id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`w-7 h-7 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                    isCurrent
                      ? 'bg-[#1657b8] text-white shadow-xs scale-105'
                      : isAnswered
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Question Display */}
      {viewMode === 'single' ? (
        <>
          {activeQuestion && renderQuestionCard(activeQuestion, currentIndex)}

          {/* Clean Bottom Navigation */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> ቀዳሚ
            </button>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer"
              >
                ቀጣይ <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowConfirm(true)}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-md cursor-pointer disabled:opacity-50"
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
            className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" /> ፈተናውን አስገባ ({answeredCount}/{questions.length})
          </button>
        </div>
      )}

      {/* Clean Pre-Submit Confirmation Modal */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setShowConfirm(false);
          }}
        >
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl p-6 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-400 flex items-center justify-center mx-auto">
              <Send className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-lg font-black">ፈተናውን ለማስገባት ዝግጁ ነዎት?</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                ከ {questions.length} ጥያቄዎች ውስጥ <strong>{answeredCount}</strong> መልሰዋል።
              </p>
              {answeredCount < questions.length && (
                <p className="text-xs font-bold text-amber-600 dark:text-amber-400 mt-2">
                  ⚠️ {questions.length - answeredCount} ያልተመለሱ ጥያቄዎች አሉ!
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowConfirm(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                ተመልሼ ልይ
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmit}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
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
