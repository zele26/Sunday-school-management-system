// src/features/teacher/TeacherExamDetail.jsx
'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  HelpCircle,
  ArrowLeft,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  BarChart3,
  X,
  Loader2,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { Card, CardHeader, CardTitle, Badge, Button } from '../../components/ui';
import { toast } from '../../utils/toast';

const BLANK_FORM = {
  type: 'Multiple Choice',
  text: '',
  options: ['', '', '', ''],
  correctAnswer: '',
  explanation: '',
  points: 1,
};

const TYPE_LABELS = {
  'Multiple Choice': 'ምርጫ',
  'True/False': 'እውነት / ሐሰት',
  'Short Answer': 'አጭር መልስ',
  'Fill in the Blank': 'ባዶ ቦታ',
  Essay: 'ድርሰት / ማብራሪያ',
};

const TeacherExamDetail = () => {
  const { quizId } = useParams();
  const [quiz, setQuiz] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(BLANK_FORM);
  const [editingId, setEditingId] = useState(null);

  const fetchQuiz = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/quizzes/${quizId}`);
      if (res.ok) {
        const data = await res.json();
        setQuiz(data.quiz);
        setQuestions(Array.isArray(data.questions) ? data.questions : []);
      }
    } catch (err) {
      console.error('Quiz fetch error:', err);
      toast.error('የፈተና ዝርዝር መጫን አልተሳካም');
    } finally {
      setLoading(false);
    }
  }, [quizId]);

  useEffect(() => {
    fetchQuiz();
  }, [fetchQuiz]);

  const handleTypeChange = (newType) => {
    setForm((prev) => {
      if (newType === 'True/False') {
        return { ...prev, type: newType, options: ['True', 'False'], correctAnswer: 'True' };
      }
      if (newType === 'Multiple Choice') {
        return {
          ...prev,
          type: newType,
          options: prev.options?.length >= 2 ? prev.options : ['', '', '', ''],
          correctAnswer: '',
        };
      }
      return { ...prev, type: newType, options: [], correctAnswer: '' };
    });
  };

  const updateOption = (idx, value) => {
    setForm((prev) => {
      const oldVal = prev.options[idx];
      const nextOptions = [...prev.options];
      nextOptions[idx] = value;
      return {
        ...prev,
        options: nextOptions,
        correctAnswer: prev.correctAnswer === oldVal ? value : prev.correctAnswer,
      };
    });
  };

  const handleAddOrUpdate = async (e) => {
    e.preventDefault();
    const cleanText = form.text.trim();
    if (!cleanText) {
      toast.error('እባክዎ የጥያቄውን ጽሑፍ ያስገቡ');
      return;
    }

    const cleanOptions =
      form.type === 'Multiple Choice'
        ? form.options.map((o) => o.trim()).filter(Boolean)
        : form.type === 'True/False'
        ? ['True', 'False']
        : [];

    if (form.type === 'Multiple Choice') {
      if (cleanOptions.length < 2) {
        toast.error('ቢያንስ 2 ምርጫዎችን ያስገቡ');
        return;
      }
      if (!form.correctAnswer || !cleanOptions.includes(form.correctAnswer)) {
        toast.error('እባክዎ ትክክለኛውን መልስ (✓) ይምረጡ');
        return;
      }
    }

    setSaving(true);
    try {
      const url = editingId
        ? `/api/quizzes/${quizId}/questions/${editingId}`
        : `/api/quizzes/${quizId}/questions`;
      const method = editingId ? 'PUT' : 'POST';
      const body = {
        type: form.type,
        text: cleanText,
        options: cleanOptions,
        correctAnswer: String(form.correctAnswer || '').trim(),
        explanation: String(form.explanation || '').trim(),
        points: Math.max(1, Number(form.points) || 1),
      };

      const res = await apiFetch(url, { method, body: JSON.stringify(body) });
      if (res.ok) {
        toast.success(editingId ? 'ጥያቄው ተሻሽሏል!' : 'አዲስ ጥያቄ ታክሏል!');
        setForm(BLANK_FORM);
        setEditingId(null);
        fetchQuiz();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.message || 'ማስቀመጥ አልተሳካም');
      }
    } catch {
      toast.error('ስህተት ተከስቷል');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (q) => {
    setEditingId(q._id);
    setForm({
      type: q.type || 'Multiple Choice',
      text: q.text || '',
      options:
        q.type === 'Multiple Choice'
          ? q.options?.length >= 2
            ? q.options
            : ['', '', '', '']
          : q.options || [],
      correctAnswer: q.correctAnswer || '',
      explanation: q.explanation || '',
      points: Number(q.points) || 1,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (id) => {
    if (!window.confirm('ይህን ጥያቄ መሰረዝ ይፈልጋሉ?')) return;
    const res = await apiFetch(`/api/quizzes/${quizId}/questions/${id}`, { method: 'DELETE' });
    if (res.ok) {
      toast.success('ጥያቄው ተሰርዟል');
      fetchQuiz();
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-slate-400 font-semibold text-sm">
        <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-[#1657b8]" />
        የፈተና ዝርዝር በመጫን ላይ ነው...
      </div>
    );
  }
  if (!quiz) return <div className="py-12 text-center text-rose-500 font-semibold text-sm">ፈተናው አልተገኘም።</div>;

  const totalPoints = questions.reduce((s, q) => s + (Number(q.points) || 1), 0);

  return (
    <div className="space-y-6 font-sans">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">{quiz.title}</h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            {quiz.quizType} {quiz.course?.name ? `• ${quiz.course.name}` : ''} • {questions.length} ጥያቄ ({totalPoints} ነጥብ)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`/teacher/results?quizId=${quizId}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
          >
            <BarChart3 className="w-3.5 h-3.5" /> ውጤቶችን ይመልከቱ
          </Link>
          <Link
            to="/teacher/exams"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> ወደ ፈተናዎች
          </Link>
        </div>
      </div>

      {/* Question Form */}
      <Card variant="default" padding="lg">
        <CardHeader className="pb-4 border-b border-slate-100 dark:border-slate-800 mb-4">
          <CardTitle className="text-base flex items-center gap-2">
            <Plus className="w-4 h-4 text-[#1657b8]" />
            <span>{editingId ? 'ጥያቄ አርትዕ (Edit Question)' : 'አዲስ ጥያቄ ጨምር'}</span>
          </CardTitle>
        </CardHeader>

        <form onSubmit={handleAddOrUpdate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">የጥያቄ ዓይነት</label>
              <select
                value={form.type}
                onChange={(e) => handleTypeChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-semibold"
              >
                <option value="Multiple Choice">ምርጫ (Multiple Choice)</option>
                <option value="True/False">እውነት / ሐሰት (True/False)</option>
                <option value="Short Answer">አጭር መልስ (Short Answer)</option>
                <option value="Fill in the Blank">ባዶ ቦታ (Fill in the Blank)</option>
                <option value="Essay">ድርሰት / ማብራሪያ (Essay)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">ነጥብ (Points)</label>
              <input
                type="number"
                min="1"
                max="50"
                value={form.points}
                onChange={(e) => setForm({ ...form, points: parseInt(e.target.value, 10) || 1 })}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-bold"
              />
            </div>
          </div>

          <textarea
            placeholder="የጥያቄውን ጽሑፍ እዚህ ይጻፉ..."
            value={form.text}
            onChange={(e) => setForm({ ...form, text: e.target.value })}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
            rows={3}
            required
          />

          {form.type === 'Multiple Choice' && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-500">ምርጫዎች (ትክክለኛውን መልስ ለመምረጥ ክቡን ይጫኑ ✓)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {form.options.map((opt, i) => {
                  const letter = String.fromCharCode(65 + i);
                  const isCorrect = Boolean(opt.trim()) && form.correctAnswer === opt;
                  return (
                    <div
                      key={i}
                      className={`flex items-center gap-2 p-2 rounded-xl border transition-colors ${
                        isCorrect
                          ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => opt.trim() && setForm({ ...form, correctAnswer: opt })}
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 cursor-pointer ${
                          isCorrect
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-emerald-100'
                        }`}
                        title="ትክክለኛ መልስ አድርግ"
                      >
                        {isCorrect ? '✓' : letter}
                      </button>
                      <input
                        type="text"
                        placeholder={`ምርጫ ${letter}`}
                        value={opt}
                        onChange={(e) => updateOption(i, e.target.value)}
                        className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
                      />
                      {form.options.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              options: prev.options.filter((_, idx) => idx !== i),
                              correctAnswer: prev.correctAnswer === opt ? '' : prev.correctAnswer,
                            }))
                          }
                          className="text-slate-400 hover:text-rose-500 p-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {form.options.length < 6 && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, options: [...prev.options, ''] }))}
                  className="text-xs font-bold text-[#1657b8] hover:underline cursor-pointer"
                >
                  + ተጨማሪ ምርጫ ጨምር
                </button>
              )}
            </div>
          )}

          {form.type === 'True/False' && (
            <div className="grid grid-cols-2 gap-3">
              {[
                { val: 'True', label: '✅ እውነት (True)' },
                { val: 'False', label: '❌ ሐሰት (False)' },
              ].map((item) => (
                <button
                  key={item.val}
                  type="button"
                  onClick={() => setForm({ ...form, correctAnswer: item.val })}
                  className={`py-2.5 px-4 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                    form.correctAnswer === item.val
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {['Short Answer', 'Fill in the Blank', 'Essay'].includes(form.type) && (
            <input
              type="text"
              placeholder="የሚጠበቅ መልስ (አማራጭ — ባዶ ከተተወ በመምህር ይታረማል)"
              value={form.correctAnswer}
              onChange={(e) => setForm({ ...form, correctAnswer: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          )}

          <input
            type="text"
            placeholder="💡 አጭር ማብራሪያ ለተማሪው (አማራጭ - ከጨረሱ በኋላ ይታያል)"
            value={form.explanation}
            onChange={(e) => setForm({ ...form, explanation: e.target.value })}
            className="w-full px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />

          <div className="flex items-center gap-3 pt-1">
            <Button type="submit" size="sm" disabled={saving} className="font-bold inline-flex items-center gap-1.5">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              {editingId ? 'ጥያቄውን አዘምን' : 'ጥያቄውን ጨምር'}
            </Button>
            {editingId && (
              <Button
                type="button"
                variant="neutral"
                size="sm"
                onClick={() => {
                  setEditingId(null);
                  setForm(BLANK_FORM);
                }}
              >
                ይቅር
              </Button>
            )}
          </div>
        </form>
      </Card>

      {/* Questions list */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-amber-500" />
          <span>የተመዘገቡ ጥያቄዎች ({questions.length})</span>
        </h3>

        {questions.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center bg-slate-50 dark:bg-slate-800/30 rounded-2xl border border-slate-200/80 dark:border-slate-700">
            ምንም የተመዘገበ ጥያቄ የለም።
          </p>
        ) : (
          questions.map((q, idx) => (
            <Card key={q._id} variant="default" padding="md" className="flex flex-col sm:flex-row justify-between items-start gap-3">
              <div className="flex-1 space-y-1.5">
                <p className="font-bold text-slate-900 dark:text-white text-sm">
                  {idx + 1}. {q.text}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="neutral" size="xs">
                    {TYPE_LABELS[q.type] || q.type}
                  </Badge>
                  {q.correctAnswer && (
                    <span className="text-slate-500 dark:text-slate-400">
                      መልስ፡ <strong className="text-emerald-600 dark:text-emerald-400">{q.correctAnswer}</strong>
                    </span>
                  )}
                  <span className="text-slate-400">•</span>
                  <span className="text-slate-500 dark:text-slate-400">{q.points || 1} ነጥብ</span>
                </div>
                {q.options?.length > 0 && q.type === 'Multiple Choice' && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    ምርጫዎች፡ {q.options.join(' • ')}
                  </p>
                )}
                {q.explanation && (
                  <p className="text-[11px] text-blue-700 dark:text-blue-300">💡 {q.explanation}</p>
                )}
              </div>
              <div className="flex gap-2 shrink-0">
                <Button size="xs" variant="neutral" onClick={() => startEdit(q)} className="flex items-center gap-1">
                  <Edit2 className="w-3 h-3" />
                  <span>አርትዕ</span>
                </Button>
                <Button size="xs" variant="destructive" onClick={() => handleDelete(q._id)} className="flex items-center gap-1">
                  <Trash2 className="w-3 h-3" />
                  <span>ሰርዝ</span>
                </Button>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
};

export default TeacherExamDetail;
