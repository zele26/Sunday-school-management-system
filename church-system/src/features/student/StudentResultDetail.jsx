'use client';

// src/features/student/StudentResultDetail.jsx
import React, { useEffect, useState, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Printer, Timer, Loader2 } from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { formatEthiopianDate } from '../../utils/ethiopianDate';
import { Card } from '../../components/ui';
import {
  getQuizTypeLabel,
  formatDurationAm,
  getPerformanceTier,
  ScoreRing,
  AnswerReviewList,
} from './examUiHelpers';

const StudentResultDetail = () => {
  const { resultId } = useParams();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchResult = async () => {
      try {
        const res = await apiFetch(`/api/student/exam-results/${resultId}`);
        if (res.ok) setResult(await res.json());
      } catch (err) {
        console.error('Failed to load exam result detail', err);
      } finally {
        setLoading(false);
      }
    };
    fetchResult();
  }, [resultId]);

  const reviewItems = useMemo(() => {
    if (!result || !Array.isArray(result.answers)) return [];
    return result.answers
      .filter((a) => a.question)
      .map((a) => ({
        questionId: a.question._id,
        text: a.question.text,
        type: a.question.type,
        options: a.question.options || [],
        points: a.question.points || 1,
        selectedAnswer: a.selectedAnswer,
        isCorrect: a.isCorrect,
        pointsEarned: a.pointsEarned,
        correctAnswer: a.question.correctAnswer,
        explanation: a.question.explanation,
      }));
  }, [result]);

  if (loading) {
    return (
      <div className="py-16 text-center text-slate-400">
        <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-[#1657b8]" />
        <p className="text-xs font-bold">ውጤትዎ በመጫን ላይ ነው...</p>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="max-w-md mx-auto py-14 text-center space-y-3">
        <p className="text-rose-500 font-bold text-sm">ውጤቱ አልተገኘም።</p>
        <Link
          to="/dashboard/results"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] text-white text-xs font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> ወደ ውጤቶች ዝርዝር
        </Link>
      </div>
    );
  }

  const maxPts =
    result.maxPossibleScore ||
    reviewItems.reduce((s, r) => s + (Number(r.points) || 1), 0);
  const pct =
    typeof result.percentage === 'number'
      ? result.percentage
      : maxPts > 0
      ? Math.round((result.totalScore / maxPts) * 100)
      : 0;
  const passed =
    typeof result.passed === 'boolean'
      ? result.passed
      : pct >= (result.quiz?.passingMark ?? 50);
  const tier = getPerformanceTier(pct, passed);
  const showAnswers =
    result.showAnswersAfterSubmit !== false &&
    result.quiz?.showAnswersAfterSubmit !== false;

  return (
    <div className="max-w-3xl mx-auto py-2 space-y-6 font-sans">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/dashboard/results"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#1657b8]"
        >
          <ArrowLeft className="w-4 h-4" /> ወደ ውጤቶች ዝርዝር ተመለስ
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" /> ውጤት አትም
        </button>
      </div>

      <Card variant="default" padding="none" className="overflow-hidden shadow-md">
        <div
          className={`px-6 py-5 text-white ${
            passed
              ? 'bg-gradient-to-r from-[#0c2756] via-[#1657b8] to-emerald-600'
              : 'bg-gradient-to-r from-[#0c2756] via-[#1657b8] to-amber-600'
          }`}
        >
          <p className="text-[11px] font-bold text-white/80">
            {getQuizTypeLabel(result.quiz?.quizType)}
            {result.quiz?.course?.name ? ` • 📘 ${result.quiz.course.name}` : ''}
          </p>
          <h1 className="text-xl sm:text-2xl font-black mt-0.5">{result.quiz?.title || 'ፈተና'}</h1>
          <p className="text-xs text-white/85 mt-1">
            📅 {formatEthiopianDate(result.submittedAt)}
          </p>
        </div>

        <div className="p-6 space-y-5">
          <div className={`p-5 rounded-2xl border flex flex-col sm:flex-row items-center gap-5 ${tier.bg}`}>
            <ScoreRing percentage={pct} passed={passed} size={112} />
            <div className="flex-1 text-center sm:text-left space-y-1.5">
              <p className={`text-lg font-black ${tier.color}`}>
                {tier.medal} {tier.label}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{tier.sub}</p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <span className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 text-xs font-bold border border-slate-200/70 dark:border-slate-700">
                  🎯 ነጥብ፦ {result.totalScore} / {maxPts}
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 text-xs font-bold border border-slate-200/70 dark:border-slate-700">
                  ✅ ማለፊያ፦ {result.quiz?.passingMark ?? 50}%
                </span>
                {result.timeSpentSeconds > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/70 text-xs font-bold border border-slate-200/70 dark:border-slate-700 inline-flex items-center gap-1">
                    <Timer className="w-3 h-3 text-[#1657b8]" /> {formatDurationAm(result.timeSpentSeconds)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {result.needsManualGrading && (
            <div className="px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs font-bold text-amber-800 dark:text-amber-200">
              ℹ️ የአጭር መልስ ጥያቄዎች በመምህር እርማት ላይ ናቸው — ከታረሙ በኋላ ውጤትዎ በራስ-ሰር ይታደሳል።
            </div>
          )}

          <AnswerReviewList review={reviewItems} showAnswersAfterSubmit={showAnswers} />
        </div>
      </Card>
    </div>
  );
};

export default StudentResultDetail;
