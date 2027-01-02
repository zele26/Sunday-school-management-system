// src/features/teacher/TeacherResults.jsx
'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Award,
  Eye,
  X,
  CheckCircle2,
  Download,
  Search,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { formatEthiopianDate } from '../../utils/ethiopianDate';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { Card, CardHeader, CardTitle, CardContent, Badge, Button } from '../../components/ui';
import { toast } from '../../utils/toast';
import { exportExamResultsCsv, formatSecondsShort } from '../admin/examAdminHelpers';

const TeacherResults = () => {
  const [searchParams] = useSearchParams();
  const initialQuizId = searchParams.get('quizId') || '';

  const [quizzes, setQuizzes] = useState([]);
  const [selectedQuiz, setSelectedQuiz] = useState(initialQuizId);
  const [activeQuizObj, setActiveQuizObj] = useState(null);
  const [summary, setSummary] = useState(null);
  const [results, setResults] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [questionStats, setQuestionStats] = useState([]);
  const [activeTab, setActiveTab] = useState('students'); // 'students' | 'analysis'
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Modal state for detailed review + manual grading
  const [selectedResult, setSelectedResult] = useState(null);
  const [manualScores, setManualScores] = useState({});
  const [savingGrade, setSavingGrade] = useState(false);

  const fetchQuizzes = async () => {
    try {
      const res = await apiFetch('/api/quizzes');
      if (res.ok) {
        const list = await res.json();
        setQuizzes(Array.isArray(list) ? list : []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const fetchResults = useCallback(
    async (quizIdOverride) => {
      const quizIdToUse = quizIdOverride || selectedQuiz;
      if (!quizIdToUse) return;
      setLoading(true);
      setError('');
      try {
        const res = await apiFetch(`/api/quizzes/${quizIdToUse}/results`);
        if (!res.ok) throw new Error('ውጤቶችን መጫን አልተሳካም');
        const data = await res.json();
        setActiveQuizObj(data.quiz || null);
        setSummary(data.summary || null);
        setResults(Array.isArray(data.results) ? data.results : []);
        setQuestions(Array.isArray(data.questions) ? data.questions : []);
        setQuestionStats(Array.isArray(data.questionStats) ? data.questionStats : []);
      } catch (err) {
        setError(err.message);
        setResults([]);
        setSummary(null);
        setQuestionStats([]);
      } finally {
        setLoading(false);
      }
    },
    [selectedQuiz]
  );

  useEffect(() => {
    fetchQuizzes();
  }, []);

  useEffect(() => {
    if (initialQuizId) fetchResults(initialQuizId);
  }, [initialQuizId, fetchResults]);

  const filteredResults = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return results.filter((r) => {
      if (statusFilter === 'passed' && !r.passed) return false;
      if (statusFilter === 'failed' && r.passed) return false;
      if (statusFilter === 'pending' && !r.needsManualGrading) return false;
      if (q) {
        const hay = `${r.student?.firstName || ''} ${r.student?.lastName || ''} ${r.student?.studentId || ''} ${r.student?.grade || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [results, searchTerm, statusFilter]);

  const handleSaveManualGrade = async (resultId) => {
    if (!selectedQuiz) return;
    setSavingGrade(true);
    try {
      const res = await apiFetch(`/api/quizzes/${selectedQuiz}/results/${resultId}/grade`, {
        method: 'PATCH',
        body: JSON.stringify({ scores: manualScores[resultId] || {} }),
      });
      if (res.ok) {
        toast.success('እርማቱ በተሳካ ሁኔታ ተመዝግቧል!');
        setSelectedResult(null);
        fetchResults(selectedQuiz);
      } else {
        toast.error('እርማቱን ማስቀመጥ አልተሳካም');
      }
    } catch {
      toast.error('ስህተት ተከስቷል');
    } finally {
      setSavingGrade(false);
    }
  };

  const handleResetAttempt = async (result) => {
    const stuName = result.student
      ? [result.student.firstName, result.student.lastName].filter(Boolean).join(' ')
      : 'ተማሪው';
    if (!window.confirm(`የ${stuName}ን ውጤት ሰርዘው ፈተናውን እንደገና እንዲወስድ መፍቀድ ይፈልጋሉ?`)) return;
    const res = await apiFetch(`/api/quizzes/${selectedQuiz}/results/${result._id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      toast.success('የተማሪው ሙከራ ተሰርዟል');
      setSelectedResult(null);
      fetchResults(selectedQuiz);
    } else {
      toast.error('መሰረዝ አልተሳካም');
    }
  };

  return (
    <Card variant="default" padding="lg" className="space-y-6 font-sans">
      <CardHeader className="pb-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2">
          <Award className="w-5 h-5 text-[#1657b8]" />
          <span>የፈተና ውጤቶችና ትንተና</span>
        </CardTitle>
        {results.length > 0 && (
          <button
            type="button"
            onClick={() => exportExamResultsCsv({ quiz: activeQuizObj, results })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV / Excel አውርድ
          </button>
        )}
      </CardHeader>

      <CardContent className="space-y-5 p-0">
        {/* Quiz Selector */}
        <div className="flex flex-wrap gap-3 items-end bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700">
          <div className="flex-1 min-w-[220px] max-w-md">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block mb-1">
              ፈተና ይምረጡ
            </label>
            <select
              value={selectedQuiz}
              onChange={(e) => {
                setSelectedQuiz(e.target.value);
                if (e.target.value) fetchResults(e.target.value);
              }}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#1657b8]/25"
            >
              <option value="">-- ፈተና ይምረጡ --</option>
              {quizzes.map((q) => (
                <option key={q._id} value={q._id}>
                  {q.title} ({q.submissionCount || 0} ተሳታፊ)
                </option>
              ))}
            </select>
          </div>
          <Button onClick={() => fetchResults()} size="sm" className="font-bold">
            ውጤቶችን አድስ
          </Button>
        </div>

        {/* Summary KPI Strip */}
        {summary && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-center">
              <p className="text-[11px] font-bold text-slate-500">የተፈተኑ</p>
              <p className="text-xl font-black text-slate-900 dark:text-white">{summary.totalSubmissions}</p>
            </div>
            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-center">
              <p className="text-[11px] font-bold text-blue-700 dark:text-blue-300">አማካይ ውጤት</p>
              <p className="text-xl font-black text-[#1657b8] dark:text-blue-400">{summary.avgPercentage}%</p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-center">
              <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">ያለፉ (Pass Rate)</p>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400">{summary.passRate}%</p>
            </div>
            <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-center">
              <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">ከፍተኛ / ዝቅተኛ</p>
              <p className="text-sm font-black text-indigo-700 dark:text-indigo-300 mt-1.5">
                {summary.highestPercentage ?? 0}% / {summary.lowestPercentage ?? 0}%
              </p>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-center col-span-2 sm:col-span-1">
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">እርማት የሚጠብቁ</p>
              <p className="text-xl font-black text-amber-600 dark:text-amber-400">{summary.pendingGrading}</p>
            </div>
          </div>
        )}

        {loading && (
          <div className="py-10 text-center text-slate-400 text-sm">
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#1657b8]" />
            ውጤቶች በመጫን ላይ ናቸው...
          </div>
        )}
        {error && <div className="py-4 text-center text-rose-500 font-semibold text-sm">❌ {error}</div>}

        {!loading && !error && selectedQuiz && results.length === 0 && (
          <p className="text-slate-500 dark:text-slate-400 text-sm py-8 text-center bg-slate-50 dark:bg-slate-800/30 rounded-2xl">
            ማንም ተማሪ ይህን ፈተና እስካሁን አልወሰደም።
          </p>
        )}

        {!loading && !error && results.length > 0 && (
          <>
            {/* Sub-tabs + Search/Filter */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('students')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    activeTab === 'students'
                      ? 'bg-[#1657b8] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  👥 የተማሪዎች ውጤት ({results.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('analysis')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    activeTab === 'analysis'
                      ? 'bg-[#1657b8] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  📈 የጥያቄዎች ትንተና ({questionStats.length})
                </button>
              </div>

              {activeTab === 'students' && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="ተማሪ ፈልግ..."
                      className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-44"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                  >
                    <option value="all">ሁሉም</option>
                    <option value="passed">✅ ያለፉ</option>
                    <option value="failed">❌ ያላለፉ</option>
                    <option value="pending">✍️ እርማት የሚፈልጉ</option>
                  </select>
                </div>
              )}
            </div>

            {activeTab === 'analysis' ? (
              <div className="space-y-2.5">
                {questionStats.map((qs) => {
                  const barColor =
                    qs.accuracyRate >= 75
                      ? 'bg-emerald-500'
                      : qs.accuracyRate >= 45
                      ? 'bg-amber-500'
                      : 'bg-rose-500';
                  return (
                    <div
                      key={qs.questionId}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                          <span className="text-[#1657b8] mr-1.5">#{qs.index}</span>
                          {qs.text}
                        </p>
                        <span className="text-sm font-black text-slate-800 dark:text-white shrink-0">
                          {qs.accuracyRate}%
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${qs.accuracyRate}%` }} />
                      </div>
                      <p className="text-[11px] text-slate-500 font-semibold">
                        ✅ {qs.correctCount}/{qs.totalSubmissions} በትክክል መለሱ • {qs.points} ነጥብ
                      </p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-100 dark:border-slate-800 rounded-2xl">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 text-xs uppercase text-slate-400 bg-slate-50 dark:bg-slate-800/50">
                      <th className="py-3 px-4 font-bold">የተማሪ ስም</th>
                      <th className="py-3 px-4 font-bold">ክፍል / መለያ</th>
                      <th className="py-3 px-4 font-bold">ውጤት</th>
                      <th className="py-3 px-4 font-bold">ታማኝነት / ጊዜ</th>
                      <th className="py-3 px-4 font-bold text-right">ዝርዝር</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredResults.map((r) => {
                      const stuName =
                        r.student?.fullName ||
                        [r.student?.firstName, r.student?.middleName, r.student?.lastName].filter(Boolean).join(' ') ||
                        '-';
                      const switches = Number(r.tabSwitchCount) || 0;
                      return (
                        <tr key={r._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4">
                            <p className="font-bold text-slate-900 dark:text-white">{stuName}</p>
                            <p className="text-[11px] text-slate-400">{formatEthiopianDate(r.submittedAt)}</p>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                            <div>{r.student?.grade ? formatGradeAmharic(r.student.grade) : '—'}</div>
                            <div className="font-mono text-[11px] text-slate-400">{r.student?.studentId || ''}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={r.passed ? 'success' : 'danger'} size="sm">
                                {r.totalScore}/{r.maxPossibleScore} ({r.percentage}%)
                              </Badge>
                              {r.needsManualGrading && (
                                <Badge variant="gold" size="xs">እርማት ይፈልጋል</Badge>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{switches === 0 ? '🟢 ንጹሕ' : switches >= 4 ? `🔴 ${switches}×` : `🟡 ${switches}×`}</span>
                              <span>• {formatSecondsShort(r.timeSpentSeconds)}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <Button
                              size="xs"
                              variant="neutral"
                              onClick={() => setSelectedResult(r)}
                              className="inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>መልሶች / እርማት</span>
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* Modal for detailed answers & manual grading */}
        {selectedResult && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedResult(null);
            }}
          >
            <Card variant="elevated" padding="lg" className="max-w-2xl w-full max-h-[88vh] overflow-y-auto space-y-4">
              <div className="flex justify-between items-start border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-lg font-black text-slate-900 dark:text-white">
                    የ{selectedResult.student?.fullName || [selectedResult.student?.firstName, selectedResult.student?.lastName].filter(Boolean).join(' ') || 'ተማሪ'} መልሶች
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ውጤት: <strong>{selectedResult.totalScore}/{selectedResult.maxPossibleScore} ({selectedResult.percentage}%)</strong> •{' '}
                    ጊዜ: {formatSecondsShort(selectedResult.timeSpentSeconds)} • ከገጽ መውጣት: {Number(selectedResult.tabSwitchCount) || 0}×
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedResult(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3">
                {questions.map((q, idx) => {
                  const ans = (selectedResult.answers || []).find(
                    (a) => String(a.question) === String(q._id)
                  );
                  const isManual = q.type === 'Short Answer' || q.type === 'Essay';
                  const currentAward =
                    manualScores[selectedResult._id]?.[q._id] !== undefined
                      ? manualScores[selectedResult._id][q._id]
                      : ans?.pointsEarned ?? 0;

                  return (
                    <div
                      key={q._id}
                      className={`p-3.5 rounded-xl border space-y-1.5 ${
                        ans?.isCorrect
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
                          : 'bg-rose-50/60 dark:bg-rose-950/25 border-rose-200 dark:border-rose-800/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-sm text-slate-900 dark:text-white">
                          {idx + 1}. {q.text}
                        </p>
                        <span className="text-xs font-bold text-slate-500 shrink-0">
                          {ans?.pointsEarned ?? 0}/{q.points || 1} ነጥብ
                        </span>
                      </div>
                      <p className="text-xs">
                        <span className="text-slate-500">የተማሪው መልስ:</span>{' '}
                        <span className="font-bold text-slate-900 dark:text-white">
                          {ans?.selectedAnswer || '(አልተመለሰም)'}
                        </span>
                      </p>
                      {q.correctAnswer && (
                        <p className="text-xs text-slate-500">
                          ትክክለኛ መልስ:{' '}
                          <strong className="text-emerald-600 dark:text-emerald-400">{q.correctAnswer}</strong>
                        </p>
                      )}
                      {isManual && (
                        <div className="flex items-center gap-2 pt-1">
                          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            ነጥብ ስጥ (0–{q.points || 1}):
                          </span>
                          <input
                            type="number"
                            min="0"
                            max={q.points || 1}
                            step="0.5"
                            value={currentAward}
                            onChange={(e) =>
                              setManualScores((prev) => ({
                                ...prev,
                                [selectedResult._id]: {
                                  ...(prev[selectedResult._id] || {}),
                                  [q._id]: Number(e.target.value),
                                },
                              }))
                            }
                            className="w-20 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => handleResetAttempt(selectedResult)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-bold hover:bg-rose-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> ሙከራ ሰርዝ (Allow Retake)
                </button>
                {questions.some((q) => q.type === 'Short Answer' || q.type === 'Essay') && (
                  <button
                    type="button"
                    disabled={savingGrade}
                    onClick={() => handleSaveManualGrade(selectedResult._id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingGrade ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    እርማቱን አስቀምጥ
                  </button>
                )}
              </div>
            </Card>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default TeacherResults;
