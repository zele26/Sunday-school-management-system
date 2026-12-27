'use client';

// src/features/student/StudentExams.jsx
import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  FileQuestion,
  Clock,
  CheckCircle2,
  XCircle,
  Play,
  Eye,
  Award,
  Search,
  Sparkles,
  X,
  Loader2,
  HelpCircle,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { formatEthiopianDate } from '../../utils/ethiopianDate';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { Card, Badge } from '../../components/ui';

const QUIZ_TYPE_LABELS = {
  'Weekly Quiz': 'ሳምንታዊ ፈተና',
  'Mid-Term Exam': 'የግማሽ ዓመት ፈተና',
  'Final Exam': 'የማጠቃለያ ፈተና',
  Practical: 'የተግባር ፈተና',
  Oral: 'የቃል ፈተና',
};

const StudentExams = () => {
  const [quizzes, setQuizzes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('all'); // 'all' | 'todo' | 'done'
  const [searchTerm, setSearchTerm] = useState('');

  // In-page result review modal
  const [reviewModal, setReviewModal] = useState(null);
  const [loadingReview, setLoadingReview] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiFetch('/api/quizzes');
        if (res.ok) {
          const data = await res.json();
          setQuizzes(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error('Failed to load student exams:', err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const openReviewModal = async (quiz) => {
    setLoadingReview(true);
    setReviewModal({ quiz, review: [] });
    try {
      const res = await apiFetch(`/api/quizzes/${quiz._id}/my-result`);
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

  const stats = useMemo(() => {
    const total = quizzes.length;
    const completed = quizzes.filter((q) => (q.myAttempts || 0) > 0);
    const pending = quizzes.filter((q) => q.canTake && (q.myAttempts || 0) === 0);
    const avgScore =
      completed.length > 0
        ? Math.round(
            completed.reduce((s, q) => s + (Number(q.bestResult?.percentage) || 0), 0) /
              completed.length
          )
        : null;
    return { total, completedCount: completed.length, pendingCount: pending.length, avgScore };
  }, [quizzes]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return quizzes.filter((item) => {
      const done = (item.myAttempts || 0) > 0;
      if (tab === 'todo' && !item.canTake) return false;
      if (tab === 'done' && !done) return false;
      if (q) {
        const hay = `${item.title || ''} ${item.description || ''} ${item.quizType || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [quizzes, tab, searchTerm]);

  if (loading) {
    return (
      <div className="py-16 text-center text-slate-400">
        <div className="w-8 h-8 border-4 border-[#1657b8] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm font-medium">ፈተናዎች በመጫን ላይ ናቸው...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 font-sans">
      {/* Clean Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            📝 የእኔ ፈተናዎች (My Exams)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            ለክፍልዎ የተመደቡ ፈተናዎችን በቀላሉ ይውሰዱና ውጤትዎን ወዲያውኑ ይመልከቱ
          </p>
        </div>
        <Badge variant="gold" size="sm">
          {stats.total} ፈተናዎች
        </Badge>
      </div>

      {/* Compact Summary Strip */}
      {quizzes.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <Card variant="default" padding="md" className="text-center">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">የሚወሰዱ</p>
            <p className="text-2xl font-black text-[#1657b8] dark:text-blue-400 mt-0.5">
              {stats.pendingCount}
            </p>
          </Card>
          <Card variant="default" padding="md" className="text-center">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">የተጠናቀቁ</p>
            <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
              {stats.completedCount}
            </p>
          </Card>
          <Card variant="default" padding="md" className="text-center">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">አማካይ ውጤት</p>
            <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-0.5">
              {stats.avgScore !== null ? `${stats.avgScore}%` : '—'}
            </p>
          </Card>
        </div>
      )}

      {/* Filter Tabs + Search */}
      {quizzes.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'ሁሉም' },
              { id: 'todo', label: '✍️ የሚወሰዱ' },
              { id: 'done', label: '✅ የተጠናቀቁ' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  tab === t.id
                    ? 'bg-[#1657b8] text-white border-[#1657b8]'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ፈተና ፈልግ..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
            />
          </div>
        </div>
      )}

      {/* Exam Cards */}
      {filtered.length === 0 ? (
        <Card variant="default" padding="lg" className="text-center py-14 space-y-2 text-slate-400">
          <FileQuestion className="w-10 h-10 mx-auto opacity-40" />
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
            ምንም የተመደቡ ፈተናዎች አልተገኙም።
          </p>
          <p className="text-xs text-slate-400">
            መምህራን ለክፍልዎ አዲስ ፈተና ሲያዘጋጁ እዚህ ወዲያውኑ ይታያል።
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((q) => {
            const latest = q.latestResult;
            const hasTaken = (q.myAttempts || 0) > 0;
            const gradesList = Array.isArray(q.targetGrades) ? q.targetGrades : [];

            return (
              <Card
                key={q._id}
                variant="default"
                padding="lg"
                className="flex flex-col justify-between gap-4 hover:shadow-md hover:border-[#1657b8]/40 transition-all"
              >
                <div className="space-y-3">
                  {/* Top Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="gold" size="xs">
                        {QUIZ_TYPE_LABELS[q.quizType] || q.quizType}
                      </Badge>
                      {q.audience === 'All' ? (
                        <Badge variant="info" size="xs">🌍 ለሁሉም ክፍሎች</Badge>
                      ) : gradesList.length > 0 ? (
                        <Badge variant="primary" size="xs">
                          🏫 {formatGradeAmharic(gradesList[0])}
                          {gradesList.length > 1 ? ` +${gradesList.length - 1}` : ''}
                        </Badge>
                      ) : q.course?.name ? (
                        <Badge variant="primary" size="xs">📘 {q.course.name}</Badge>
                      ) : null}
                    </div>

                    {hasTaken && latest && (
                      <Badge variant={latest.passed ? 'success' : 'danger'} size="xs">
                        {latest.passed ? '✓ አልፏል' : '• ያልተሳካ'} {latest.percentage}%
                      </Badge>
                    )}
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                      {q.title}
                    </h3>
                    {q.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed line-clamp-2">
                        {q.description}
                      </p>
                    )}
                  </div>

                  {/* Meta Pills */}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <HelpCircle className="w-3.5 h-3.5 text-[#1657b8]" />
                      {q.questionCount} ጥያቄ ({q.totalPoints} ነጥብ)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-amber-500" />
                      {q.duration > 0 ? `${q.duration} ደቂቃ` : 'ያለ ሰዓት ገደብ'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Award className="w-3.5 h-3.5 text-emerald-500" />
                      ማለፊያ {q.passingMark ?? 50}%
                    </span>
                  </div>

                  {/* Completed Score Highlight Box */}
                  {hasTaken && latest && (
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-100 dark:border-slate-700 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                          የመጨረሻ ውጤትዎ
                        </p>
                        <p className="text-sm font-black text-slate-900 dark:text-white">
                          {latest.totalScore} / {latest.maxPossibleScore} ነጥብ ({latest.percentage}%)
                        </p>
                      </div>
                      {latest.needsManualGrading && (
                        <Badge variant="gold" size="xs">በመምህር እርማት ላይ</Badge>
                      )}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-2">
                    {q.canTake && (
                      <Link
                        to={`/dashboard/exams/${q._id}`}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-bold shadow-xs transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        {hasTaken ? 'እንደገና ውሰድ' : 'ፈተና ጀምር'}
                      </Link>
                    )}

                    {hasTaken && (
                      <button
                        type="button"
                        onClick={() => openReviewModal(q)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#1657b8] dark:text-blue-400" />
                        ውጤትና መልስ ተመልከት
                      </button>
                    )}
                  </div>

                  <span className="text-[11px] text-slate-400">
                    📅 {formatEthiopianDate(latest?.submittedAt || q.createdAt)}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* ==================== IN-PAGE ANSWER REVIEW MODAL ==================== */}
      {reviewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReviewModal(null);
          }}
        >
          <div className="w-full max-w-3xl max-h-[90vh] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-[#0f3470] to-[#1657b8] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="font-black text-base truncate">
                  📊 {reviewModal.quiz?.title}
                </h3>
                <p className="text-[11px] text-blue-100">የፈተና ውጤት እና የመልሶች ግምገማ</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewModal(null)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-rose-500 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {loadingReview ? (
                <div className="py-12 text-center text-slate-400">
                  <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-[#1657b8]" />
                  <p className="text-xs font-semibold">ውጤትዎ በመጫን ላይ ነው...</p>
                </div>
              ) : (
                <>
                  {/* Score Summary Banner */}
                  <div
                    className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
                      reviewModal.passed
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                        : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        {reviewModal.passed
                          ? '🎉 እንኳን ደስ አለዎት! ፈተናውን አልፈዋል!'
                          : '💪 ጥሩ ጥረት ነው! እንደገና በማንበብ የበለጠ ውጤት ያመጣሉ።'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        ነጥብ፡ {reviewModal.totalScore} / {reviewModal.maxPossibleScore} (ማለፊያ፡{' '}
                        {reviewModal.quiz?.passingMark ?? 50}%)
                      </p>
                    </div>
                    <div
                      className={`text-2xl font-black px-4 py-1.5 rounded-xl ${
                        reviewModal.passed
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-500 text-slate-950'
                      }`}
                    >
                      {reviewModal.percentage}%
                    </div>
                  </div>

                  {/* Per-question Breakdown */}
                  <div className="space-y-3">
                    {(reviewModal.review || []).map((item, idx) => (
                      <div
                        key={item.questionId || idx}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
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
                          የእርስዎ መልስ:{' '}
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
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default StudentExams;
