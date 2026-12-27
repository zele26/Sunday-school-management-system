'use client';

// src/features/student/examUiHelpers.jsx
import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  Lock,
  Lightbulb,
  HelpCircle,
} from 'lucide-react';

export const EXAM_DRAFT_PREFIX = 'ssms_exam_draft_';

export const QUIZ_TYPE_META = {
  'Weekly Quiz': { label: 'ሳምንታዊ ፈተና', short: 'ሳምንታዊ', icon: '⚡' },
  'Mid-Term Exam': { label: 'የግማሽ ዓመት ፈተና', short: 'ግማሽ ዓመት', icon: '📘' },
  'Final Exam': { label: 'የማጠቃለያ ፈተና', short: 'ማጠቃለያ', icon: '🏆' },
  Practical: { label: 'የተግባር ፈተና', short: 'ተግባር', icon: '🛠️' },
  Oral: { label: 'የቃል ፈተና', short: 'የቃል', icon: '🎙️' },
};

export const getQuizTypeLabel = (type) => QUIZ_TYPE_META[type]?.label || type || 'ፈተና';

export const formatDurationAm = (seconds) => {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s === 0) return '—';
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const remSecs = s % 60;
  if (hrs > 0) return `${hrs} ሰዓት ${mins} ደቂቃ`;
  if (mins > 0) return remSecs > 0 ? `${mins} ደቂቃ ${remSecs} ሰከንድ` : `${mins} ደቂቃ`;
  return `${remSecs} ሰከንድ`;
};

export const getPerformanceTier = (percentage, passed) => {
  const pct = Number(percentage) || 0;
  if (pct >= 90) {
    return {
      medal: '🥇',
      label: 'እጅግ የላቀ ውጤት!',
      sub: 'እግዚአብሔር ጥበብንና ማስተዋልን ይጨምርልዎ — አስደናቂ ውጤት ነው!',
      color: 'text-emerald-700 dark:text-emerald-300',
      ringStroke: '#10b981',
      bg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800',
    };
  }
  if (pct >= 80) {
    return {
      medal: '🥈',
      label: 'በጣም ጥሩ ውጤት!',
      sub: 'ጠንካራ ዝግጅት አድርገዋል — በዚሁ ይቀጥሉ!',
      color: 'text-emerald-700 dark:text-emerald-300',
      ringStroke: '#10b981',
      bg: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800',
    };
  }
  if (passed) {
    return {
      medal: '🥉',
      label: 'እንኳን ደስ አለዎት! አልፈዋል!',
      sub: 'ጥሩ ውጤት አምጥተዋል — መልሶችዎን በማየት የበለጠ ማሻሻል ይችላሉ።',
      color: 'text-blue-700 dark:text-blue-300',
      ringStroke: '#1657b8',
      bg: 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800',
    };
  }
  return {
    medal: '💪',
    label: 'ጥሩ ጥረት ነው!',
    sub: 'ከዚህ በታች ትክክለኛ መልሶችን በማንበብ ለቀጣዩ ፈተና የበለጠ ይዘጋጁ።',
    color: 'text-amber-700 dark:text-amber-300',
    ringStroke: '#f59e0b',
    bg: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800',
  };
};

// LocalStorage auto-save helpers (safe in SSR and private browsing)
export const getSavedExamDraft = (quizId) => {
  if (typeof window === 'undefined' || !quizId) return null;
  try {
    const raw = window.localStorage.getItem(`${EXAM_DRAFT_PREFIX}${quizId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    // Expire drafts older than 24 hours
    if (parsed.savedAt && Date.now() - parsed.savedAt > 24 * 60 * 60 * 1000) {
      window.localStorage.removeItem(`${EXAM_DRAFT_PREFIX}${quizId}`);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

export const saveExamDraft = (quizId, payload) => {
  if (typeof window === 'undefined' || !quizId) return;
  try {
    window.localStorage.setItem(
      `${EXAM_DRAFT_PREFIX}${quizId}`,
      JSON.stringify({ ...payload, savedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota / private mode errors
  }
};

export const clearExamDraft = (quizId) => {
  if (typeof window === 'undefined' || !quizId) return;
  try {
    window.localStorage.removeItem(`${EXAM_DRAFT_PREFIX}${quizId}`);
  } catch {
    // Ignore
  }
};

// Animated circular SVG score ring
export const ScoreRing = ({ percentage = 0, passed = true, size = 112 }) => {
  const pct = Math.min(100, Math.max(0, Math.round(Number(percentage) || 0)));
  const strokeWidth = 9;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;
  const strokeColor = passed ? (pct >= 80 ? '#10b981' : '#1657b8') : '#f59e0b';

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200 dark:text-slate-800"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.7s ease-out' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-black text-slate-900 dark:text-white leading-none">
          {pct}%
        </span>
        <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 mt-1">
          {passed ? 'አልፏል' : 'ያልተሳካ'}
        </span>
      </div>
    </div>
  );
};

const formatDisplayAnswer = (val) => {
  if (val === 'True') return 'እውነት (True)';
  if (val === 'False') return 'ሐሰት (False)';
  return val;
};

// Filterable, option-aware Answer Review list (used in both StudentExams modal and StudentTakeExam result screen)
export const AnswerReviewList = ({ review = [], showAnswersAfterSubmit = true }) => {
  const [filter, setFilter] = useState('all'); // 'all' | 'correct' | 'wrong'

  const counts = useMemo(() => {
    const correct = review.filter((r) => r.isCorrect).length;
    return { all: review.length, correct, wrong: review.length - correct };
  }, [review]);

  const visibleItems = useMemo(() => {
    return review
      .map((item, idx) => ({ item, originalIndex: idx }))
      .filter(({ item }) => {
        if (filter === 'correct') return item.isCorrect;
        if (filter === 'wrong') return !item.isCorrect;
        return true;
      });
  }, [review, filter]);

  if (!showAnswersAfterSubmit || review.length === 0) {
    return (
      <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-center space-y-2">
        <Lock className="w-7 h-7 mx-auto text-slate-400" />
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
          {showAnswersAfterSubmit
            ? 'የመልስ ዝርዝር አልተገኘም።'
            : 'መምህሩ የዚህን ፈተና ትክክለኛ መልሶች እንዳይታዩ አድርገዋል።'}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          ጠቅላላ ውጤትዎ ከላይ በትክክል ተመዝግቧል።
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
          <HelpCircle className="w-4 h-4 text-[#1657b8]" />
          የመልሶች ዝርዝር ግምገማ
        </h3>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `ሁሉም (${counts.all})` },
            { id: 'correct', label: `✅ ትክክል (${counts.correct})` },
            { id: 'wrong', label: `❌ ስህተት (${counts.wrong})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-[#1657b8] text-white border-[#1657b8]'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <div className="p-6 text-center rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500">
          በዚህ ምድብ ውስጥ ምንም ጥያቄ የለም።
        </div>
      ) : (
        <div className="space-y-3">
          {visibleItems.map(({ item, originalIndex }) => {
            const isChoiceType =
              (item.type === 'Multiple Choice' && Array.isArray(item.options) && item.options.length > 0) ||
              item.type === 'True/False';
            const optionsList =
              item.type === 'True/False' ? ['True', 'False'] : item.options || [];

            return (
              <div
                key={item.questionId || originalIndex}
                className={`p-4 rounded-2xl border space-y-3 transition-colors ${
                  item.isCorrect
                    ? 'border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/15'
                    : 'border-rose-200/80 dark:border-rose-900/60 bg-rose-50/30 dark:bg-rose-950/15'
                }`}
              >
                {/* Question Header */}
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-xs font-black text-slate-700 dark:text-slate-200 mr-2">
                      {originalIndex + 1}
                    </span>
                    {item.text}
                  </p>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-black shrink-0 ${
                      item.isCorrect
                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {item.isCorrect ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" />
                    )}
                    {item.pointsEarned}/{item.points}
                  </span>
                </div>

                {/* Visual Option Comparison for MC / True-False */}
                {isChoiceType ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {optionsList.map((opt, oIdx) => {
                      const isStudentPick =
                        String(item.selectedAnswer || '').trim().toLowerCase() ===
                        String(opt || '').trim().toLowerCase();
                      const isCorrectOpt =
                        item.correctAnswer !== undefined &&
                        String(item.correctAnswer || '').trim().toLowerCase() ===
                          String(opt || '').trim().toLowerCase();

                      let style =
                        'border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 text-slate-600 dark:text-slate-400';
                      if (isCorrectOpt) {
                        style =
                          'border-emerald-400 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 font-bold';
                      } else if (isStudentPick && !isCorrectOpt) {
                        style =
                          'border-rose-400 dark:border-rose-700 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 font-bold';
                      }

                      return (
                        <div
                          key={`${originalIndex}-${oIdx}`}
                          className={`px-3 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 ${style}`}
                        >
                          <span className="leading-snug">
                            {item.type === 'Multiple Choice' && (
                              <span className="font-black mr-1.5 opacity-70">
                                {String.fromCharCode(65 + oIdx)}.
                              </span>
                            )}
                            {formatDisplayAnswer(opt)}
                          </span>
                          <span className="shrink-0 text-[11px] font-black">
                            {isCorrectOpt && isStudentPick
                              ? '✅ መልስዎ'
                              : isCorrectOpt
                              ? '✅ ትክክል'
                              : isStudentPick
                              ? '❌ መልስዎ'
                              : ''}
                          </span>
                        </div>
                      );
                    })}
                    {!item.selectedAnswer && (
                      <p className="sm:col-span-2 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                        ⚠️ ለዚህ ጥያቄ መልስ አልሰጡም።
                      </p>
                    )}
                  </div>
                ) : (
                  /* Written Answer Comparison */
                  <div className="space-y-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <span className="font-bold text-slate-500 dark:text-slate-400 block mb-0.5">
                        የእርስዎ መልስ፦
                      </span>
                      <span
                        className={`font-semibold ${
                          item.isCorrect
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : 'text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {item.selectedAnswer || '(አልተመለሰም)'}
                      </span>
                    </div>
                    {!item.isCorrect && item.correctAnswer && (
                      <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800">
                        <span className="font-bold text-emerald-700 dark:text-emerald-300 block mb-0.5">
                          ትክክለኛ መልስ፦
                        </span>
                        <span className="font-semibold text-emerald-900 dark:text-emerald-100">
                          {item.correctAnswer}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Explanation Callout */}
                {item.explanation && (
                  <div className="flex items-start gap-2 text-xs text-blue-800 dark:text-blue-200 bg-blue-50/90 dark:bg-blue-950/40 border border-blue-100 dark:border-blue-900/60 px-3.5 py-2.5 rounded-xl leading-relaxed">
                    <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-black mr-1">ማብራሪያ፦</span>
                      {item.explanation}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
