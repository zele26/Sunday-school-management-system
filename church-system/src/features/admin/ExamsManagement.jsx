'use client';

// src/features/admin/ExamsManagement.jsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  Send,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  Clock,
  HelpCircle,
  Users,
  Award,
  X,
  BarChart3,
  Loader2,
  ChevronDown,
  ChevronUp,
  Sparkles,
  FileQuestion,
  Copy,
  Download,
  ArrowUp,
  ArrowDown,
  Upload,
  CalendarClock,
  RotateCcw,
  BookOpen,
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { formatEthiopianDate } from '../../utils/ethiopianDate';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { Card, Badge } from '../../components/ui';
import { toast } from '../../utils/toast';
import {
  toDateTimeLocalInput,
  exportExamResultsCsv,
  parseBulkQuestionsText,
} from './examAdminHelpers';

const GRADE_OPTIONS = Array.from({ length: 12 }, (_, i) => `${i + 1}ኛ ክፍል`);

const QUIZ_TYPES = [
  { value: 'Weekly Quiz', label: 'ሳምንታዊ ፈተና (Weekly Quiz)' },
  { value: 'Mid-Term Exam', label: 'የግማሽ ዓመት ፈተና (Mid-Term)' },
  { value: 'Final Exam', label: 'የማጠቃለያ ፈተና (Final Exam)' },
  { value: 'Practical', label: 'የተግባር ፈተና (Practical)' },
];

const QUIZ_TYPE_LABELS = {
  'Weekly Quiz': 'ሳምንታዊ ፈተና',
  'Mid-Term Exam': 'የግማሽ ዓመት ፈተና',
  'Final Exam': 'የማጠቃለያ ፈተና',
  Practical: 'የተግባር ፈተና',
  Oral: 'የቃል ፈተና',
};

const SHIFT_LABELS = {
  All: 'ሁሉም ፈረቃዎች',
  Night: 'የማታ ፈረቃ',
  Weekend: 'የቅዳሜና እሁድ',
};

const makeBlankQuestion = () => ({
  _localId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  type: 'Multiple Choice',
  text: '',
  options: ['', '', '', ''],
  correctAnswer: '',
  explanation: '',
  points: 1,
});

const INITIAL_FORM = {
  title: '',
  description: '',
  quizType: 'Weekly Quiz',
  audience: 'Grade',
  course: '',
  targetGrades: [],
  targetShift: 'All',
  duration: 20,
  startDate: '',
  endDate: '',
  passingMark: 50,
  maxAttempts: 1,
  randomQuestions: false,
  shuffleOptions: true,
  requireHonorPledge: true,
  strictMode: false,
  maxTabSwitches: 3,
  showAnswersAfterSubmit: true,
  published: true,
};

const ExamsManagement = ({ portalRole = 'admin' }) => {
  const [quizzes, setQuizzes] = useState([]);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedGrade, setSelectedGrade] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'live' | 'draft' | 'grading'
  const [searchTerm, setSearchTerm] = useState('');

  // Create / Edit Modal
  const [showBuilder, setShowBuilder] = useState(false);
  const [builderTab, setBuilderTab] = useState('info'); // 'info' | 'questions' | 'preview'
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [questions, setQuestions] = useState([makeBlankQuestion()]);
  const [saving, setSaving] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(false);

  // Bulk Question Import inside Questions Tab
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkImportText, setBulkImportText] = useState('');
  const [uploadingExamDoc, setUploadingExamDoc] = useState(false);

  // Results & Grading Modal
  const [resultsModal, setResultsModal] = useState(null); // { quiz, summary, results, questions, questionStats }
  const [resultsTab, setResultsTab] = useState('students'); // 'students' | 'analysis'
  const [resultsSearch, setResultsSearch] = useState('');
  const [resultsStatusFilter, setResultsStatusFilter] = useState('all'); // 'all' | 'passed' | 'failed' | 'pending'
  const [loadingResults, setLoadingResults] = useState(false);
  const [expandedResultId, setExpandedResultId] = useState(null);
  const [selectedAttemptByStudent, setSelectedAttemptByStudent] = useState({});
  const [manualScores, setManualScores] = useState({});
  const [savingGrade, setSavingGrade] = useState(false);
  const [resettingResultId, setResettingResultId] = useState(null);

  // Action spinners
  const [notifyingId, setNotifyingId] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [duplicatingId, setDuplicatingId] = useState(null);

  // AI Exam Generator Modal (Safe Draft-First Workflow)
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiResources, setAiResources] = useState([]);
  const [aiCourses, setAiCourses] = useState([]);
  const [loadingAiSources, setLoadingAiSources] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [showAllAiResources, setShowAllAiResources] = useState(false);
  const [aiForm, setAiForm] = useState({
    audience: 'Grade',
    targetGrades: [],
    targetShift: 'All',
    course: '',
    resourceIds: [],
    customTitle: '',
    customTopic: '',
    quizType: 'Weekly Quiz',
    questionCount: 10,
    questionMix: 'mixed',
    difficulty: 'medium',
    language: 'amharic',
    duration: 20,
    passingMark: 50,
  });

  useEffect(() => {
    fetchQuizzes();
    fetchCourses();
  }, [portalRole]);

  const fetchCourses = async () => {
    try {
      const endpoint = portalRole === 'teacher' ? '/api/teacher/my-courses' : '/api/admin/courses';
      const res = await apiFetch(endpoint);
      if (res.ok) {
        const data = await res.json();
        setCourses(Array.isArray(data) ? data : data?.courses || data?.data || []);
      }
    } catch {
      // Optional course list
    }
  };

  const fetchQuizzes = async () => {
    try {
      setLoading(true);
      const res = await apiFetch('/api/quizzes');
      if (res.ok) {
        const data = await res.json();
        setQuizzes(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Failed to fetch exams:', err);
      toast.error('ፈተናዎችን መጫን አልተሳካም');
    } finally {
      setLoading(false);
    }
  };

  const openCreateModal = () => {
    setEditingId(null);
    setForm({
      ...INITIAL_FORM,
      targetGrades: selectedGrade !== 'all' ? [selectedGrade] : [],
    });
    setQuestions([makeBlankQuestion()]);
    setShowBulkImport(false);
    setBulkImportText('');
    setBuilderTab('info');
    setShowBuilder(true);
  };

  const openEditModal = async (quiz, initialTab = 'info') => {
    setEditingId(quiz._id);
    setBuilderTab(initialTab);
    setShowBulkImport(false);
    setBulkImportText('');
    setShowBuilder(true);
    setLoadingEdit(true);
    try {
      const res = await apiFetch(`/api/quizzes/${quiz._id}`);
      if (res.ok) {
        const data = await res.json();
        const qz = data.quiz || quiz;
        setForm({
          title: qz.title || '',
          description: qz.description || '',
          quizType: qz.quizType || 'Weekly Quiz',
          audience: qz.audience || (qz.course ? 'Course' : qz.targetGrades?.length ? 'Grade' : 'All'),
          course: qz.course?._id || qz.course || '',
          targetGrades: Array.isArray(qz.targetGrades) ? qz.targetGrades : [],
          targetShift: qz.targetShift || 'All',
          duration: Number(qz.duration) || 0,
          startDate: toDateTimeLocalInput(qz.startDate),
          endDate: toDateTimeLocalInput(qz.endDate),
          passingMark: Number(qz.passingMark ?? 50),
          maxAttempts: Number(qz.maxAttempts) || 1,
          randomQuestions: Boolean(qz.randomQuestions),
          shuffleOptions: qz.shuffleOptions !== false,
          requireHonorPledge: qz.requireHonorPledge !== false,
          strictMode: Boolean(qz.strictMode),
          maxTabSwitches: Number(qz.maxTabSwitches) || 3,
          showAnswersAfterSubmit: qz.showAnswersAfterSubmit !== false,
          published: qz.published !== false,
        });
        const loadedQuestions = Array.isArray(data.questions) && data.questions.length > 0
          ? data.questions.map((item) => ({
              _id: item._id,
              _localId: item._id,
              type: item.type || 'Multiple Choice',
              text: item.text || '',
              options:
                item.type === 'Multiple Choice'
                  ? (item.options && item.options.length >= 2 ? item.options : ['', '', '', ''])
                  : item.options || [],
              correctAnswer: item.correctAnswer || '',
              explanation: item.explanation || '',
              points: Number(item.points) || 1,
            }))
          : [makeBlankQuestion()];
        setQuestions(loadedQuestions);
      }
    } catch (err) {
      toast.error('የፈተና መረጃ መጫን አልተሳካም');
    } finally {
      setLoadingEdit(false);
    }
  };

  const toggleGradeChip = (grade) => {
    setForm((prev) => {
      const exists = prev.targetGrades.includes(grade);
      return {
        ...prev,
        targetGrades: exists
          ? prev.targetGrades.filter((g) => g !== grade)
          : [...prev.targetGrades, grade],
      };
    });
  };

  const updateQuestion = (index, patch) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== index) return q;
        const next = { ...q, ...patch };
        if (patch.type && patch.type !== q.type) {
          if (patch.type === 'True/False') {
            next.options = ['True', 'False'];
            next.correctAnswer = 'True';
          } else if (patch.type === 'Multiple Choice') {
            next.options = ['', '', '', ''];
            next.correctAnswer = '';
          } else {
            next.options = [];
            next.correctAnswer = '';
          }
        }
        return next;
      })
    );
  };

  const updateOption = (qIndex, optIndex, value) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIndex) return q;
        const oldVal = q.options[optIndex];
        const nextOptions = [...q.options];
        nextOptions[optIndex] = value;
        const nextCorrect = q.correctAnswer === oldVal ? value : q.correctAnswer;
        return { ...q, options: nextOptions, correctAnswer: nextCorrect };
      })
    );
  };

  const addOption = (qIndex) => {
    setQuestions((prev) =>
      prev.map((q, i) => (i === qIndex ? { ...q, options: [...q.options, ''] } : q))
    );
  };

  const removeOption = (qIndex, optIndex) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIndex || q.options.length <= 2) return q;
        const removed = q.options[optIndex];
        const nextOptions = q.options.filter((_, idx) => idx !== optIndex);
        return {
          ...q,
          options: nextOptions,
          correctAnswer: q.correctAnswer === removed ? '' : q.correctAnswer,
        };
      })
    );
  };

  const addQuestion = () => {
    setQuestions((prev) => [...prev, makeBlankQuestion()]);
  };

  const removeQuestion = (index) => {
    setQuestions((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  };

  const moveQuestion = (index, direction) => {
    setQuestions((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const duplicateQuestion = (index) => {
    setQuestions((prev) => {
      const src = prev[index];
      if (!src) return prev;
      const copy = {
        ...src,
        _id: undefined,
        _localId: `q-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        options: Array.isArray(src.options) ? [...src.options] : [],
      };
      const next = [...prev];
      next.splice(index + 1, 0, copy);
      return next;
    });
  };

  const handleBulkImportQuestions = () => {
    const imported = parseBulkQuestionsText(bulkImportText);
    if (imported.length === 0) {
      toast.error('ምንም ትክክለኛ ጥያቄ አልተገኘም — እባክዎ ቅርጸቱን ያረጋግጡ');
      return;
    }
    setQuestions((prev) => {
      const nonEmpty = prev.filter((q) => q.text.trim().length > 0);
      return [...nonEmpty, ...imported];
    });
    setBulkImportText('');
    setShowBulkImport(false);
    toast.success(`✅ ${imported.length} ጥያቄዎች በተሳካ ሁኔታ ገብተዋል!`);
  };

  const handleUploadExamDocument = async (file) => {
    if (!file) return;
    setUploadingExamDoc(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch('/api/quizzes/parse-document', {
        method: 'POST',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'ፋይሉን ማንበብ አልተቻለም');
      }
      const imported = (data.questions || []).map((q, idx) => ({
        _localId: `doc-${Date.now()}-${idx}`,
        type: q.type || 'Multiple Choice',
        text: q.text || '',
        options: Array.isArray(q.options) ? q.options : [],
        matchingPairs: Array.isArray(q.matchingPairs) ? q.matchingPairs : [],
        correctAnswer: q.correctAnswer || '',
        points: Number(q.points) > 0 ? Number(q.points) : 1,
        explanation: q.explanation || '',
      }));

      if (imported.length === 0) {
        toast.error('ከፋይሉ ውስጥ ጥያቄዎችን መለየት አልተቻለም። ስካን የተደረገ ፎቶ ከሆነ ጽሑፉን ኮፒ አድርገው ይለጥፉ።');
        return;
      }

      setQuestions((prev) => {
        const nonEmpty = prev.filter((q) => q.text && q.text.trim().length > 0);
        return [...nonEmpty, ...imported];
      });

      if (data.detectedTitle && !form.title.trim()) {
        setForm((f) => ({ ...f, title: data.detectedTitle }));
      }
      if (data.detectedGrade && (!form.targetGrades || form.targetGrades.length === 0)) {
        setForm((f) => ({ ...f, audience: 'Grade', targetGrades: [data.detectedGrade] }));
      }

      setShowBulkImport(false);
      toast.success(`📄 ${imported.length} ጥያቄዎች ከፋይሉ በተሳካ ሁኔታ ተነበው ገብተዋል!`);
    } catch (err) {
      toast.error(err.message || 'የፈተና ፋይሉን መጫን አልተቻለም');
    } finally {
      setUploadingExamDoc(false);
    }
  };

  const handleSaveExam = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error('እባክዎ የፈተናውን ርዕስ ያስገቡ');
      setBuilderTab('info');
      return;
    }
    if (form.audience === 'Grade' && form.targetGrades.length === 0) {
      toast.error('እባክዎ ቢያንስ አንድ ክፍል ይምረጡ (ወይም "ለሁሉም ክፍሎች" ይምረጡ)');
      setBuilderTab('info');
      return;
    }
    if (form.audience === 'Course' && !form.course) {
      toast.error('እባክዎ ኮርስ ይምረጡ');
      setBuilderTab('info');
      return;
    }
    if (form.startDate && form.endDate && new Date(form.startDate) >= new Date(form.endDate)) {
      toast.error('የመዝጊያ ሰዓቱ ከመክፈቻ ሰዓቱ በኋላ መሆን አለበት');
      setBuilderTab('info');
      return;
    }

    const validQuestions = questions
      .map((q, idx) => ({
        _id: q._id,
        type: q.type,
        text: q.text.trim(),
        options:
          q.type === 'Multiple Choice'
            ? q.options.map((o) => o.trim()).filter(Boolean)
            : q.type === 'True/False'
            ? ['True', 'False']
            : [],
        correctAnswer: String(q.correctAnswer || '').trim(),
        explanation: String(q.explanation || '').trim(),
        points: Math.max(1, Number(q.points) || 1),
        order: idx,
      }))
      .filter((q) => q.text.length > 0);

    if (validQuestions.length === 0) {
      toast.error('እባክዎ ቢያንስ አንድ ጥያቄ ያክሉ');
      setBuilderTab('questions');
      return;
    }

    // Validate Multiple Choice / True-False have correct answers
    for (let i = 0; i < validQuestions.length; i++) {
      const q = validQuestions[i];
      if (q.type === 'Multiple Choice') {
        if (q.options.length < 2) {
          toast.error(`ጥያቄ #${i + 1} ቢያንስ 2 ምርጫዎች ሊኖሩት ይገባል`);
          setBuilderTab('questions');
          return;
        }
        if (!q.correctAnswer || !q.options.includes(q.correctAnswer)) {
          toast.error(`ለጥያቄ #${i + 1} ትክክለኛውን መልስ ይምረጡ`);
          setBuilderTab('questions');
          return;
        }
      }
      if (q.type === 'True/False' && !['True', 'False'].includes(q.correctAnswer)) {
        toast.error(`ለጥያቄ #${i + 1} እውነት ወይም ሐሰት ይምረጡ`);
        setBuilderTab('questions');
        return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        title: form.title.trim(),
        description: form.description.trim(),
        course: form.audience === 'Course' ? form.course : null,
        startDate: form.startDate ? new Date(form.startDate).toISOString() : null,
        endDate: form.endDate ? new Date(form.endDate).toISOString() : null,
        questions: validQuestions,
      };
      const url = editingId ? `/api/quizzes/${editingId}` : '/api/quizzes';
      const method = editingId ? 'PUT' : 'POST';
      const res = await apiFetch(url, {
        method,
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'ፈተናውን ማስቀመጥ አልተሳካም');
      }
      toast.success(editingId ? 'ፈተናው በተሳካ ሁኔታ ተሻሽሏል!' : 'አዲስ ፈተና በተሳካ ሁኔታ ተፈጥሯል!');
      setShowBuilder(false);
      fetchQuizzes();
    } catch (err) {
      toast.error(err.message || 'ስህተት ተከስቷል');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (quiz) => {
    setTogglingId(quiz._id);
    try {
      const res = await apiFetch(`/api/quizzes/${quiz._id}/toggle-publish`, { method: 'PATCH' });
      if (res.ok) {
        const data = await res.json();
        toast.success(data.published ? 'ፈተናው ለተማሪዎች ታትሟል!' : 'ፈተናው ወደ ረቂቅ (Draft) ተቀይሯል');
        fetchQuizzes();
      }
    } catch {
      toast.error('ሁኔታውን መቀየር አልተሳካም');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteExam = async (quiz) => {
    if (!window.confirm(`"${quiz.title}" ፈተናን እና ሁሉንም ውጤቶቹን ለመሰረዝ እርግጠኛ ነዎት?`)) return;
    try {
      const res = await apiFetch(`/api/quizzes/${quiz._id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('ፈተናው ተሰርዟል');
        fetchQuizzes();
      }
    } catch {
      toast.error('መሰረዝ አልተሳካም');
    }
  };

  const handleDuplicateExam = async (quiz) => {
    setDuplicatingId(quiz._id);
    try {
      const res = await apiFetch(`/api/quizzes/${quiz._id}/duplicate`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        toast.success(data.message || 'ፈተናው እንደ ረቂቅ (Draft) ተባዝቷል!');
        await fetchQuizzes();
        if (data.quiz) {
          openEditModal(data.quiz, 'info');
        }
      } else {
        toast.error(data.message || 'ፈተናውን ማባዛት አልተሳካም');
      }
    } catch {
      toast.error('ፈተናውን ማባዛት አልተሳካም');
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleResetStudentAttempt = async (quizId, result) => {
    const stuName = result.student
      ? `${result.student.firstName || ''} ${result.student.lastName || ''}`.trim()
      : 'ተማሪው';
    if (
      !window.confirm(
        `የ${stuName}ን የፈተና ውጤት መሰረዝ እና ፈተናውን እንደገና እንዲወስድ መፍቀድ ይፈልጋሉ?`
      )
    ) {
      return;
    }
    setResettingResultId(result._id);
    try {
      const res = await apiFetch(`/api/quizzes/${quizId}/results/${result._id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(data.message || 'የተማሪው ሙከራ ተሰርዟል');
        await openResultsModal(resultsModal.quiz);
        fetchQuizzes();
      } else {
        toast.error(data.message || 'ሙከራውን መሰረዝ አልተሳካም');
      }
    } catch {
      toast.error('ስህተት ተከስቷል');
    } finally {
      setResettingResultId(null);
    }
  };

  const handleNotifyTelegram = async (quiz) => {
    setNotifyingId(quiz._id);
    try {
      const res = await apiFetch(`/api/quizzes/${quiz._id}/notify-telegram`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.sentCount > 0) {
          toast.success(data.message || 'ለቴሌግራም ግሩፖች ተልኳል!');
          fetchQuizzes();
        } else {
          toast.info(data.message || 'የተገናኘ የቴሌግራም ግሩፕ አልተገኘም');
        }
      } else {
        toast.error(data.message || 'ማሳወቂያ መላክ አልተሳካም');
      }
    } catch {
      toast.error('የቴሌግራም ማሳወቂያ ስህተት');
    } finally {
      setNotifyingId(null);
    }
  };

  const openResultsModal = async (quiz) => {
    setLoadingResults(true);
    setResultsTab('students');
    setResultsSearch('');
    setResultsStatusFilter('all');
    setResultsModal({ quiz, summary: null, results: [], questions: [], questionStats: [] });
    setExpandedResultId(null);
    try {
      const res = await apiFetch(`/api/quizzes/${quiz._id}/results`);
      if (res.ok) {
        const data = await res.json();
        setResultsModal(data);
      } else {
        toast.error('ውጤቶችን መጫን አልተሳካም');
      }
    } catch {
      toast.error('ውጤቶችን መጫን አልተሳካም');
    } finally {
      setLoadingResults(false);
    }
  };

  const openAiGeneratorModal = async () => {
    setAiForm({
      audience: 'Grade',
      targetGrades: selectedGrade !== 'all' ? [selectedGrade] : ['10ኛ ክፍል'],
      targetShift: 'All',
      course: '',
      resourceIds: [],
      customTitle: '',
      customTopic: '',
      quizType: 'Weekly Quiz',
      questionCount: 10,
      questionMix: 'mixed',
      difficulty: 'medium',
      language: 'amharic',
      duration: 20,
      passingMark: 50,
    });
    setShowAllAiResources(false);
    setShowAiModal(true);

    if (aiResources.length === 0 || aiCourses.length === 0) {
      setLoadingAiSources(true);
      try {
        const resEndpoint = portalRole === 'teacher' ? '/api/resources' : '/api/resources/admin/all';
        const courseEndpoint = portalRole === 'teacher' ? '/api/teacher/my-courses' : '/api/admin/courses';
        const [rRes, cRes] = await Promise.allSettled([
          apiFetch(resEndpoint),
          apiFetch(courseEndpoint),
        ]);
        if (rRes.status === 'fulfilled' && rRes.value.ok) {
          const rData = await rRes.value.json();
          setAiResources(Array.isArray(rData) ? rData : rData?.resources || []);
        }
        if (cRes.status === 'fulfilled' && cRes.value.ok) {
          const cData = await cRes.value.json();
          setAiCourses(Array.isArray(cData) ? cData : cData?.courses || cData?.data || []);
        }
      } catch (err) {
        console.warn('Could not preload resources/courses for AI generator:', err);
      } finally {
        setLoadingAiSources(false);
      }
    }
  };

  const toggleAiGrade = (grade) => {
    setAiForm((prev) => {
      const exists = prev.targetGrades.includes(grade);
      return {
        ...prev,
        targetGrades: exists
          ? prev.targetGrades.filter((g) => g !== grade)
          : [...prev.targetGrades, grade],
      };
    });
  };

  const toggleAiResource = (resId) => {
    setAiForm((prev) => {
      const exists = prev.resourceIds.includes(resId);
      if (exists) {
        return { ...prev, resourceIds: prev.resourceIds.filter((id) => id !== resId) };
      }
      if (prev.resourceIds.length >= 20) {
        toast.info('በአንድ ጊዜ እስከ 20 ማቴሪያሎች መምረጥ ይችላሉ');
        return prev;
      }
      return { ...prev, resourceIds: [...prev.resourceIds, resId] };
    });
  };

  const visibleAiResources = useMemo(() => {
    if (showAllAiResources || aiForm.audience === 'All') return aiResources;
    if (aiForm.audience === 'Course' && aiForm.course) {
      return aiResources.filter((r) => String(r.course?._id || r.course || '') === String(aiForm.course));
    }
    if (aiForm.audience === 'Grade' && aiForm.targetGrades.length > 0) {
      const selectedNums = new Set(
        aiForm.targetGrades.map((g) => String(g).match(/\d+/)?.[0]).filter(Boolean)
      );
      return aiResources.filter((r) => {
        if (r.audience === 'All') return true;
        const rGrades = Array.isArray(r.targetGrades) && r.targetGrades.length > 0
          ? r.targetGrades
          : r.targetGrade
          ? [r.targetGrade]
          : Array.isArray(r.course?.grades) && r.course.grades.length > 0
          ? r.course.grades
          : r.course?.grade
          ? [r.course.grade]
          : [];
        return rGrades.some((g) => selectedNums.has(String(g).match(/\d+/)?.[0]));
      });
    }
    return aiResources;
  }, [aiResources, aiForm.audience, aiForm.course, aiForm.targetGrades, showAllAiResources]);

  const handleGenerateAiExam = async (e) => {
    e.preventDefault();
    if (aiForm.audience === 'Grade' && aiForm.targetGrades.length === 0) {
      toast.error('እባክዎ ቢያንስ አንድ ክፍል ይምረጡ');
      return;
    }
    if (aiForm.audience === 'Course' && !aiForm.course) {
      toast.error('እባክዎ ኮርስ ይምረጡ');
      return;
    }
    const useAllScopeResources = aiForm.resourceIds.length === 0 && !aiForm.customTopic.trim() && visibleAiResources.length > 0;
    if (aiForm.resourceIds.length === 0 && !aiForm.customTopic.trim() && !useAllScopeResources) {
      toast.error('እባክዎ ቢያንስ አንድ ማቴሪያል ይምረጡ ወይም ርዕሰ-ጉዳይ ይጻፉ');
      return;
    }

    setAiGenerating(true);
    try {
      const res = await apiFetch('/api/quizzes/ai-generate', {
        method: 'POST',
        body: JSON.stringify({
          ...aiForm,
          useAllScopeResources,
          autoPublish: false, // Always save as Draft first so Admin can review & edit safely
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'በAI ፈተና ማዘጋጀት አልተሳካም');
      }
      toast.success(data.message || '✨ ረቂቅ ፈተና በAI ተዘጋጅቷል! ጥያቄዎችን ይገምግሙ።');
      setShowAiModal(false);
      await fetchQuizzes();
      // Immediately open in the Visual Question Builder on the Questions tab for review & editing!
      if (data.quiz) {
        openEditModal(data.quiz, 'questions');
      }
    } catch (err) {
      toast.error(err.message || 'በAI ፈተና ማዘጋጀት አልተሳካም');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSaveManualGrade = async (quizId, resultId) => {
    setSavingGrade(true);
    try {
      const res = await apiFetch(`/api/quizzes/${quizId}/results/${resultId}/grade`, {
        method: 'PATCH',
        body: JSON.stringify({ scores: manualScores[resultId] || {} }),
      });
      if (res.ok) {
        toast.success('ውጤቱ በተሳካ ሁኔታ ተመዝግቧል!');
        await openResultsModal(resultsModal.quiz);
        fetchQuizzes();
      } else {
        toast.error('ውጤት ማስቀመጥ አልተሳካም');
      }
    } catch {
      toast.error('ስህተት ተከስቷል');
    } finally {
      setSavingGrade(false);
    }
  };

  const filteredQuizzes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return quizzes.filter((item) => {
      if (statusFilter === 'live' && !item.published) return false;
      if (statusFilter === 'draft' && item.published) return false;
      if (statusFilter === 'grading' && !(Number(item.pendingGrading) > 0)) return false;
      if (selectedGrade !== 'all') {
        const grades = Array.isArray(item.targetGrades) ? item.targetGrades : [];
        const selNum = selectedGrade.match(/\d+/)?.[0];
        const matchesGrade =
          item.audience === 'All' ||
          grades.some((g) => String(g).match(/\d+/)?.[0] === selNum);
        if (!matchesGrade) return false;
      }
      if (q) {
        const hay = `${item.title || ''} ${item.description || ''} ${(item.targetGrades || []).join(' ')} ${item.course?.name || ''} ${item.quizType || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [quizzes, selectedGrade, statusFilter, searchTerm]);

  // Group exam results by unique student so a student who took the exam multiple times is never repeated
  const groupedModalStudents = useMemo(() => {
    const list = resultsModal?.results || [];
    const map = new Map();
    for (const r of list) {
      const stuKey = String(r.student?._id || r.student?.studentId || r._id);
      if (!map.has(stuKey)) {
        map.set(stuKey, {
          studentKey: stuKey,
          student: r.student || null,
          attempts: [],
        });
      }
      map.get(stuKey).attempts.push(r);
    }

    const groups = Array.from(map.values()).map((g) => {
      // Sort attempts newest first
      const sorted = [...g.attempts].sort(
        (a, b) => new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime()
      );
      const bestAttempt = sorted.reduce(
        (best, cur) =>
          (Number(cur.percentage) || 0) > (Number(best.percentage) || 0) ? cur : best,
        sorted[0]
      );
      const latestAttempt = sorted[0];
      const fullName = g.student
        ? [g.student.firstName, g.student.middleName, g.student.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() ||
          g.student.fullName ||
          'ተማሪ'
        : 'ተማሪ';

      return {
        ...g,
        fullName,
        attempts: sorted,
        attemptCount: sorted.length,
        bestAttempt,
        latestAttempt,
        hasPendingGrading: sorted.some((a) => a.needsManualGrading),
        anyPassed: sorted.some((a) => a.passed),
      };
    });

    const q = resultsSearch.trim().toLowerCase();
    return groups.filter((g) => {
      if (resultsStatusFilter === 'passed' && !g.bestAttempt?.passed) return false;
      if (resultsStatusFilter === 'failed' && g.bestAttempt?.passed) return false;
      if (resultsStatusFilter === 'pending' && !g.hasPendingGrading) return false;
      if (q) {
        const hay = `${g.fullName} ${g.student?.christianName || ''} ${g.student?.studentId || ''} ${g.student?.studentPhone || ''} ${g.student?.contactPhone || ''} ${g.student?.grade || ''} ${g.student?.shift || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resultsModal, resultsSearch, resultsStatusFilter]);

  const kpi = useMemo(() => {
    const total = quizzes.length;
    const published = quizzes.filter((q) => q.published).length;
    const submissions = quizzes.reduce((s, q) => s + (Number(q.submissionCount) || 0), 0);
    const pendingGrading = quizzes.reduce((s, q) => s + (Number(q.pendingGrading) || 0), 0);
    return { total, published, submissions, pendingGrading };
  }, [quizzes]);

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <span>📝</span> የፈተና አስተዳደር (Exams)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            በክፍል ደረጃ (1ኛ–12ኛ ክፍል) ፈተናዎችን ያዘጋጁ፣ ውጤቶችን ይከታተሉ እና በቴሌግራም ያሳውቁ
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openAiGeneratorModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 text-sm font-black shadow-sm transition-all cursor-pointer"
          >
            <Sparkles className="w-4 h-4" /> ✨ በAI ፈተና አዘጋጅ
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-sm font-bold shadow-sm transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" /> አዲስ ፈተና ፍጠር
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card variant="default" padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-400 flex items-center justify-center shrink-0">
            <FileQuestion className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">ጠቅላላ ፈተናዎች</p>
            <p className="text-xl font-black text-slate-900 dark:text-white">{kpi.total}</p>
          </div>
        </Card>
        <Card variant="default" padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">የታተሙ (Active)</p>
            <p className="text-xl font-black text-slate-900 dark:text-white">{kpi.published}</p>
          </div>
        </Card>
        <Card variant="default" padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">የተወሰዱ ፈተናዎች</p>
            <p className="text-xl font-black text-slate-900 dark:text-white">{kpi.submissions}</p>
          </div>
        </Card>
        <Card variant="default" padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">እርማት የሚጠብቁ</p>
            <p className="text-xl font-black text-slate-900 dark:text-white">{kpi.pendingGrading}</p>
          </div>
        </Card>
      </div>

      {/* Status Tabs + Grade Filter Pills + Search */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Status Segmented Control */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 w-fit">
            {[
              { id: 'all', label: 'ሁሉም', count: quizzes.length },
              { id: 'live', label: '● የታተሙ', count: quizzes.filter((q) => q.published).length },
              { id: 'draft', label: '○ ረቂቅ', count: quizzes.filter((q) => !q.published).length },
              {
                id: 'grading',
                label: '✍️ እርማት የሚጠብቁ',
                count: quizzes.filter((q) => Number(q.pendingGrading) > 0).length,
              },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  statusFilter === st.id
                    ? 'bg-[#1657b8] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span>{st.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                    statusFilter === st.id
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {st.count}
                </span>
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ፈተና በርዕስ፣ ኮርስ ወይም ክፍል ፈልግ..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedGrade('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              selectedGrade === 'all'
                ? 'bg-[#1657b8] text-white border-[#1657b8]'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
            }`}
          >
            ሁሉም ክፍሎች
          </button>
          {GRADE_OPTIONS.map((grade) => (
            <button
              key={grade}
              type="button"
              onClick={() => setSelectedGrade(grade)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                selectedGrade === grade
                  ? 'bg-[#1657b8] text-white border-[#1657b8]'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
              }`}
            >
              {grade}
            </button>
          ))}
        </div>
      </div>

      {/* Exams List */}
      {loading ? (
        <div className="py-16 text-center text-slate-400">
          <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-[#1657b8]" />
          <p className="text-sm font-semibold">ፈተናዎች በመጫን ላይ ናቸው...</p>
        </div>
      ) : filteredQuizzes.length === 0 ? (
        <Card variant="default" padding="lg" className="text-center py-14 space-y-3">
          <FileQuestion className="w-11 h-11 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
            እስካሁን የተዘጋጀ ፈተና የለም።
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] text-white text-xs font-bold hover:bg-[#124796] cursor-pointer"
          >
            <Plus className="w-4 h-4" /> የመጀመሪያውን ፈተና ይፍጠሩ
          </button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredQuizzes.map((quiz) => {
            const gradesArr = Array.isArray(quiz.targetGrades) ? quiz.targetGrades : [];
            const audienceLabel =
              quiz.audience === 'All'
                ? 'ለሁሉም ክፍሎች'
                : gradesArr.length > 0
                ? gradesArr.length <= 2
                  ? gradesArr.map(formatGradeAmharic).join('፣ ')
                  : `${formatGradeAmharic(gradesArr[0])} – ${formatGradeAmharic(gradesArr[gradesArr.length - 1])} (${gradesArr.length} ክፍሎች)`
                : quiz.course?.name || 'አጠቃላይ';

            return (
              <div
                key={quiz._id}
                className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 overflow-hidden flex flex-col justify-between"
              >
                {/* Thin status accent bar */}
                <div
                  className={`h-1 w-full ${
                    quiz.published
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                      : 'bg-gradient-to-r from-amber-400 to-orange-400'
                  }`}
                />

                <div className="p-5 space-y-4">
                  {/* Minimal Header Row */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          quiz.published
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            quiz.published ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                        />
                        {quiz.published ? 'Live' : 'Draft'}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                        {QUIZ_TYPE_LABELS[quiz.quizType] || quiz.quizType}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {Number(quiz.pendingGrading) > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                          {quiz.pendingGrading} እርማት
                        </span>
                      )}
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#1657b8] dark:bg-blue-950/50 dark:text-blue-300">
                        {audienceLabel}
                      </span>
                    </div>
                  </div>

                  {/* Title & Description */}
                  <div className="space-y-1">
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white leading-snug group-hover:text-[#1657b8] dark:group-hover:text-blue-400 transition-colors">
                      {quiz.title}
                    </h3>
                    {quiz.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {quiz.description}
                      </p>
                    )}
                  </div>

                  {/* Sleek Hairline 3-Metric Strip */}
                  <div className="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 py-2.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800/80">
                    <div className="px-3 text-center">
                      <p className="text-[10px] font-semibold text-slate-400 uppercase">ጥያቄዎች</p>
                      <p className="text-sm font-black text-slate-800 dark:text-white mt-0.5">
                        {quiz.questionCount || 0}
                        <span className="text-[11px] font-semibold text-slate-400 ml-1">
                          ({quiz.totalPoints || 0} ነጥብ)
                        </span>
                      </p>
                    </div>
                    <div className="px-3 text-center">
                      <p className="text-[10px] font-semibold text-slate-400 uppercase">ሰዓት / ማለፊያ</p>
                      <p className="text-sm font-black text-slate-800 dark:text-white mt-0.5">
                        {quiz.duration > 0 ? `${quiz.duration} ደ` : '∞'} · {quiz.passingMark ?? 50}%
                      </p>
                    </div>
                    <div className="px-3 text-center">
                      <p className="text-[10px] font-semibold text-slate-400 uppercase">ተሳታፊዎች</p>
                      <p className="text-sm font-black text-[#1657b8] dark:text-blue-400 mt-0.5">
                        {quiz.submissionCount || 0}
                        {quiz.submissionCount > 0 && (
                          <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 ml-1">
                            ({quiz.avgPercentage}%)
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Clean Action Footer */}
                <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(quiz)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>አስተካክል</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openResultsModal(quiz)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 hover:text-emerald-700 dark:hover:text-emerald-400 text-xs font-bold cursor-pointer transition-colors"
                    >
                      <BarChart3 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>ውጤቶች ({quiz.submissionCount || 0})</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={notifyingId === quiz._id}
                      onClick={() => handleNotifyTelegram(quiz)}
                      className={`p-2 rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${
                        quiz.notifiedTelegram
                          ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-sky-600'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 hover:text-sky-600 hover:border-sky-300'
                      }`}
                      title={quiz.notifiedTelegram ? 'Telegram ተልኳል — ዳግም ላክ' : 'ለቴሌግራም ግሩፕ አሳውቅ'}
                    >
                      {notifyingId === quiz._id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(quiz, 'preview')}
                      className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#1657b8] hover:border-blue-300 cursor-pointer transition-colors"
                      title="የተማሪ ቅድመ-እይታ (Preview)"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={duplicatingId === quiz._id}
                      onClick={() => handleDuplicateExam(quiz)}
                      className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer disabled:opacity-50 transition-colors"
                      title="ፈተናውን አባዛ (Duplicate)"
                    >
                      {duplicatingId === quiz._id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={togglingId === quiz._id}
                      onClick={() => handleTogglePublish(quiz)}
                      className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-amber-600 cursor-pointer disabled:opacity-50 transition-colors"
                      title={quiz.published ? 'ወደ ረቂቅ ቀይር (Hide)' : 'አትም (Publish)'}
                    >
                      {quiz.published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteExam(quiz)}
                      className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 hover:border-rose-200 cursor-pointer transition-colors"
                      title="ሰርዝ"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================== CREATE / EDIT EXAM BUILDER MODAL ==================== */}
      {showBuilder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setShowBuilder(false);
          }}
        >
          <form
            onSubmit={handleSaveExam}
            className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Modal Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#0f3470] to-[#1657b8] text-white flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-base sm:text-lg font-black">
                  {editingId ? '✏️ ፈተናና ጥያቄዎችን አስተካክል' : '📝 አዲስ ፈተና ፍጠር'}
                </h2>
                <p className="text-[11px] text-blue-100">
                  በ2 ቀላል ደረጃዎች፡ የፈተና መረጃ ያስገቡ → ጥያቄዎችን ያክሉ → ያስቀምጡ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBuilder(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-rose-500 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Step Tabs */}
            <div className="flex flex-wrap items-center gap-2 px-5 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 shrink-0">
              <button
                type="button"
                onClick={() => setBuilderTab('info')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  builderTab === 'info'
                    ? 'bg-[#1657b8] text-white shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                1. የፈተና መረጃ (Settings)
              </button>
              <button
                type="button"
                onClick={() => setBuilderTab('questions')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  builderTab === 'questions'
                    ? 'bg-[#1657b8] text-white shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                2. ጥያቄዎች ({questions.filter((q) => q.text.trim()).length}/{questions.length})
              </button>
              <button
                type="button"
                onClick={() => setBuilderTab('preview')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  builderTab === 'preview'
                    ? 'bg-[#1657b8] text-white shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                <Eye className="w-3.5 h-3.5" /> 3. ቅድመ-እይታ (Preview)
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {loadingEdit ? (
                <div className="py-16 text-center text-slate-400">
                  <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-[#1657b8]" />
                  <p className="text-xs font-semibold">የፈተናው ጥያቄዎች በመጫን ላይ ናቸው...</p>
                </div>
              ) : builderTab === 'info' ? (
                <div className="space-y-4">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        የፈተና ርዕስ *
                      </label>
                      <input
                        type="text"
                        required
                        value={form.title}
                        onChange={(e) => setForm({ ...form, title: e.target.value })}
                        placeholder="ለምሳሌ፡ የመጽሐፍ ቅዱስ ጥናት - ሳምንታዊ ፈተና 1"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-[#1657b8]/40"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        አጭር መግለጫ / መመሪያ
                      </label>
                      <textarea
                        rows={2}
                        value={form.description}
                        onChange={(e) => setForm({ ...form, description: e.target.value })}
                        placeholder="ለተማሪዎች የሚታይ አጭር መመሪያ..."
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-[#1657b8]/40"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        የፈተና ዓይነት
                      </label>
                      <select
                        value={form.quizType}
                        onChange={(e) => setForm({ ...form, quizType: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                      >
                        {QUIZ_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        ፈረቃ (Shift)
                      </label>
                      <select
                        value={form.targetShift}
                        onChange={(e) => setForm({ ...form, targetShift: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                      >
                        <option value="All">ሁሉም ፈረቃዎች (All Shifts)</option>
                        <option value="Night">የማታ ፈረቃ (Night)</option>
                        <option value="Weekend">የቅዳሜና እሁድ (Weekend)</option>
                      </select>
                    </div>
                  </div>

                  {/* Audience & Grade / Course Selector */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        ይህ ፈተና ለማን ይድረስ?
                      </label>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, audience: 'Grade' })}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            form.audience === 'Grade'
                              ? 'bg-[#1657b8] text-white'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          🏫 በክፍል ደረጃ
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, audience: 'Course', targetGrades: [] })}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            form.audience === 'Course'
                              ? 'bg-[#1657b8] text-white'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          📘 ለኮርስ
                        </button>
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, audience: 'All', targetGrades: [], course: '' })}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            form.audience === 'All'
                              ? 'bg-[#1657b8] text-white'
                              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          🌍 ለሁሉም ክፍሎች
                        </button>
                      </div>
                    </div>

                    {form.audience === 'Grade' && (
                      <div className="flex flex-wrap gap-1.5">
                        {GRADE_OPTIONS.map((g) => {
                          const active = form.targetGrades.includes(g);
                          return (
                            <button
                              key={g}
                              type="button"
                              onClick={() => toggleGradeChip(g)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                                active
                                  ? 'bg-[#1657b8] text-white border-[#1657b8] shadow-xs'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]'
                              }`}
                            >
                              {active ? '✓ ' : ''}
                              {g}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {form.audience === 'Course' && (
                      <select
                        value={form.course}
                        onChange={(e) => setForm({ ...form, course: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                      >
                        <option value="">-- ኮርስ ይምረጡ --</option>
                        {courses.map((c) => {
                          const cGrades = Array.isArray(c.grades) && c.grades.length > 0 ? c.grades : c.grade ? [c.grade] : [];
                          return (
                            <option key={c._id} value={c._id}>
                              {c.name} {cGrades.length > 0 ? `(${cGrades.map(formatGradeAmharic).join('፣ ')})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    )}
                  </div>

                  {/* Numeric Settings */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        የሰዓት ገደብ (ደቂቃ) — 0 = ያለ ገደብ
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="240"
                        value={form.duration}
                        onChange={(e) => setForm({ ...form, duration: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        ማለፊያ ነጥብ (%)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={form.passingMark}
                        onChange={(e) => setForm({ ...form, passingMark: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                        የሙከራ ብዛት (Max Attempts)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={form.maxAttempts}
                        onChange={(e) => setForm({ ...form, maxAttempts: Number(e.target.value) })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                      />
                    </div>
                  </div>

                  {/* Optional Exam Schedule Window */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                        <CalendarClock className="w-4 h-4 text-[#1657b8]" />
                        የፈተና የጊዜ ገደብ / ቀጠሮ (Optional Schedule)
                      </span>
                      {(form.startDate || form.endDate) && (
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, startDate: '', endDate: '' })}
                          className="text-[11px] font-bold text-rose-500 hover:underline cursor-pointer"
                        >
                          ቀጠሮውን አጽዳ
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                          የሚከፈትበት ቀንና ሰዓት (Opens At)
                        </label>
                        <input
                          type="datetime-local"
                          value={form.startDate}
                          onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                          የሚዘጋበት ቀንና ሰዓት (Closes At)
                        </label>
                        <input
                          type="datetime-local"
                          value={form.endDate}
                          onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Toggles & Integrity Controls */}
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex flex-wrap gap-x-5 gap-y-2.5">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.published}
                          onChange={(e) => setForm({ ...form, published: e.target.checked })}
                          className="rounded text-[#1657b8]"
                        />
                        ወዲያውኑ ለተማሪዎች ይታተም (Publish Now)
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.showAnswersAfterSubmit}
                          onChange={(e) => setForm({ ...form, showAnswersAfterSubmit: e.target.checked })}
                          className="rounded text-[#1657b8]"
                        />
                        ከጨረሱ በኋላ ትክክለኛ መልስ ይታይ
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.randomQuestions}
                          onChange={(e) => setForm({ ...form, randomQuestions: e.target.checked })}
                          className="rounded text-[#1657b8]"
                        />
                        ጥያቄዎችን ደባልቅ (Shuffle Qs)
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.shuffleOptions}
                          onChange={(e) => setForm({ ...form, shuffleOptions: e.target.checked })}
                          className="rounded text-[#1657b8]"
                        />
                        🔀 ምርጫዎችን ደባልቅ (Shuffle Options)
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.requireHonorPledge}
                          onChange={(e) => setForm({ ...form, requireHonorPledge: e.target.checked })}
                          className="rounded text-[#1657b8]"
                        />
                        ✝️ የታማኝነት ቃል ኪዳን (Honor Pledge)
                      </label>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={form.strictMode}
                          onChange={(e) => setForm({ ...form, strictMode: e.target.checked })}
                          className="rounded text-amber-600"
                        />
                        <span>
                          🛡️ ጥብቅ ሁነታ (Strict Mode — ለግማሽ/ማጠቃለያ ፈተናዎች ከገጽ ሲወጡ በራስ-ሰር ያስገባል)
                        </span>
                      </label>
                      {form.strictMode && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-bold text-slate-500">የገጽ መውጣት ገደብ:</span>
                          <input
                            type="number"
                            min="1"
                            max="10"
                            value={form.maxTabSwitches}
                            onChange={(e) =>
                              setForm({ ...form, maxTabSwitches: Math.max(1, Number(e.target.value) || 3) })
                            }
                            className="w-16 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-center"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ) : builderTab === 'questions' ? (
                /* QUESTIONS BUILDER TAB */
                <div className="space-y-4">
                  {/* Quick Action Toolbar: Bulk Import */}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900/60">
                    <div className="text-xs text-slate-700 dark:text-slate-200 font-semibold">
                      💡 ጥያቄዎችን በእጅ ይጻፉ ወይም ከWord/ማስታወሻ በ1 ጠቅታ ይቅዱ (Bulk Import)
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBulkImport((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-[#1657b8]/40 text-[#1657b8] dark:text-blue-300 text-xs font-bold hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {showBulkImport ? 'ዝጋ' : 'በብዛት አስገባ (Bulk Paste)'}
                    </button>
                  </div>

                  {showBulkImport && (
                    <div className="p-4 rounded-2xl border-2 border-dashed border-[#1657b8]/40 bg-white dark:bg-slate-900 space-y-4">
                      {/* Direct PDF / Word / TXT Exam Paper Upload */}
                      <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                            📄 የፈተና ወረቀት ፋይል ይጫኑ (.PDF / .DOCX / .TXT)
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">
                            የአማርኛ/ግእዝ ፈተናዎችን (እውነት/ሐሰት፣ አዛምዱ፣ ምርጫ፣ አጭር መልስ እና የግእዝ ቁጥሮች ፩-፲) በራስ-ሰር ወደ ኦንላይን ጥያቄዎች ይቀይራል።
                          </p>
                        </div>
                        <label className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-bold cursor-pointer shrink-0 shadow-xs">
                          {uploadingExamDoc ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Upload className="w-4 h-4" />
                          )}
                          <span>{uploadingExamDoc ? 'በማንበብ ላይ...' : 'PDF / Word ምረጥ'}</span>
                          <input
                            type="file"
                            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                            disabled={uploadingExamDoc}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) handleUploadExamDocument(f);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                        <p className="font-extrabold text-slate-900 dark:text-white">
                          📋 ወይም ጥያቄዎችን በጽሑፍ ይለጥፉ (Paste)፦
                        </p>
                        <p className="text-[11px] text-slate-500">
                          ለምሳሌ፡ በትክክለኛው ምርጫ መጨረሻ ላይ <code>*</code> ያድርጉ ወይም <code>መልስ: B</code> / <code>Answer: True</code> ይጻፉ።
                        </p>
                      </div>
                      <textarea
                        rows={6}
                        value={bulkImportText}
                        onChange={(e) => setBulkImportText(e.target.value)}
                        placeholder={`1. መጽሐፍ ቅዱስ ስንት መጻሕፍት አሉት?\nA. 66\nB. 81 *\nC. 73\nD. 50\nማብራሪያ: የኢትዮጵያ ኦርቶዶክስ ተዋሕዶ ቤተ ክርስቲያን 81 መጻሕፍትን ትቀበላለች።\n\n2. ቅዱስ ዳዊት መዝሙረ ዳዊትን ጽፏል።\nመልስ: እውነት`}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1657b8]/40"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowBulkImport(false)}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                        >
                          ሰርዝ
                        </button>
                        <button
                          type="button"
                          onClick={handleBulkImportQuestions}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-bold cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> ጥያቄዎችን አስገባ
                        </button>
                      </div>
                    </div>
                  )}

                  {questions.map((q, qIdx) => (
                    <div
                      key={q._localId || qIdx}
                      className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#1657b8] dark:text-blue-400">
                          <span className="w-6 h-6 rounded-full bg-[#1657b8] text-white flex items-center justify-center text-[11px]">
                            {qIdx + 1}
                          </span>
                          ጥያቄ #{qIdx + 1}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={q.type}
                            onChange={(e) => updateQuestion(qIdx, { type: e.target.value })}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                          >
                            <option value="Multiple Choice">ምርጫ (Multiple Choice)</option>
                            <option value="True/False">እውነት/ሐሰት (True/False)</option>
                            <option value="Matching">አዛምዱ (Matching ሀ ↔ ለ)</option>
                            <option value="Short Answer">አጭር መልስ (Short Answer)</option>
                            <option value="Fill in the Blank">ባዶ ቦታ (Fill in the Blank)</option>
                            <option value="Essay">ድርሰት / ማብራሪያ (Essay)</option>
                          </select>
                          <div className="flex items-center gap-1 text-xs">
                            <span className="text-slate-500 font-semibold">ነጥብ:</span>
                            <input
                              type="number"
                              min="1"
                              max="50"
                              value={q.points}
                              onChange={(e) => updateQuestion(qIdx, { points: Number(e.target.value) || 1 })}
                              className="w-14 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-center"
                            />
                          </div>
                          <div className="flex items-center gap-0.5 pl-1 border-l border-slate-200 dark:border-slate-700">
                            <button
                              type="button"
                              disabled={qIdx === 0}
                              onClick={() => moveQuestion(qIdx, -1)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                              title="ወደ ላይ አውጣ"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={qIdx === questions.length - 1}
                              onClick={() => moveQuestion(qIdx, 1)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
                              title="ወደ ታች አውርድ"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateQuestion(qIdx)}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-[#1657b8] cursor-pointer"
                              title="ጥያቄ አባዛ"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {questions.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeQuestion(qIdx)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                title="ጥያቄ ሰርዝ"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={q.text}
                        onChange={(e) => updateQuestion(qIdx, { text: e.target.value })}
                        placeholder="ጥያቄውን እዚህ ይጻፉ..."
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#1657b8]/40"
                      />

                      {/* Multiple Choice Options */}
                      {q.type === 'Multiple Choice' && (
                        <div className="space-y-2">
                          <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            ምርጫዎች (ትክክለኛውን መልስ ለመምረጥ ክቡን ይጫኑ ✓)
                          </p>
                          <div className="grid sm:grid-cols-2 gap-2">
                            {q.options.map((opt, optIdx) => {
                              const letter = String.fromCharCode(65 + optIdx);
                              const isCorrect = Boolean(opt.trim()) && q.correctAnswer === opt;
                              return (
                                <div
                                  key={optIdx}
                                  className={`flex items-center gap-2 p-2 rounded-xl border transition-colors ${
                                    isCorrect
                                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => opt.trim() && updateQuestion(qIdx, { correctAnswer: opt })}
                                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 cursor-pointer transition-colors ${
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
                                    value={opt}
                                    onChange={(e) => updateOption(qIdx, optIdx, e.target.value)}
                                    placeholder={`ምርጫ ${letter}`}
                                    className="flex-1 min-w-0 bg-transparent text-xs font-medium focus:outline-none"
                                  />
                                  {q.options.length > 2 && (
                                    <button
                                      type="button"
                                      onClick={() => removeOption(qIdx, optIdx)}
                                      className="text-slate-400 hover:text-rose-500 p-1 cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          {q.options.length < 6 && (
                            <button
                              type="button"
                              onClick={() => addOption(qIdx)}
                              className="text-[11px] font-bold text-[#1657b8] dark:text-blue-400 hover:underline cursor-pointer"
                            >
                              + ተጨማሪ ምርጫ ጨምር
                            </button>
                          )}
                        </div>
                      )}

                      {/* True / False Selector */}
                      {q.type === 'True/False' && (
                        <div className="flex items-center gap-3">
                          {[
                            { val: 'True', label: '✅ እውነት (True)' },
                            { val: 'False', label: '❌ ሐሰት (False)' },
                          ].map((item) => (
                            <button
                              key={item.val}
                              type="button"
                              onClick={() => updateQuestion(qIdx, { correctAnswer: item.val })}
                              className={`flex-1 py-2.5 px-4 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                                q.correctAnswer === item.val
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Matching (አዛምዱ) Editor */}
                      {q.type === 'Matching' && (
                        <div className="space-y-2.5 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-extrabold text-[#1657b8] dark:text-blue-400">
                              🔗 አዛምዱ (ሀ ↔ ለ) — ለእያንዳንዱ የሀ ጥያቄ ትክክለኛውን የለ መልስ ይምረጡ ወይም ይጻፉ
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                const nextPairs = [...(q.matchingPairs || []), { left: '', right: '' }];
                                updateQuestion(qIdx, { matchingPairs: nextPairs });
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-300 text-[11px] font-bold cursor-pointer"
                            >
                              <Plus className="w-3 h-3" /> ጥንድ ጨምር
                            </button>
                          </div>

                          {(q.matchingPairs || []).map((pair, pIdx) => (
                            <div key={pIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                              <div className="sm:col-span-5 flex items-center gap-1.5">
                                <span className="text-[11px] font-black text-slate-400 w-5">{pIdx + 1}.</span>
                                <input
                                  type="text"
                                  value={pair.left || ''}
                                  onChange={(e) => {
                                    const nextPairs = [...(q.matchingPairs || [])];
                                    nextPairs[pIdx] = { ...nextPairs[pIdx], left: e.target.value };
                                    updateQuestion(qIdx, { matchingPairs: nextPairs });
                                  }}
                                  placeholder="የሀ ረድፍ ጥያቄ..."
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                                />
                              </div>
                              <div className="sm:col-span-6">
                                {Array.isArray(q.options) && q.options.length > 0 ? (
                                  <select
                                    value={pair.right || ''}
                                    onChange={(e) => {
                                      const nextPairs = [...(q.matchingPairs || [])];
                                      nextPairs[pIdx] = { ...nextPairs[pIdx], right: e.target.value };
                                      updateQuestion(qIdx, { matchingPairs: nextPairs });
                                    }}
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/30 text-xs font-semibold"
                                  >
                                    <option value="">-- ትክክለኛውን የለ መልስ ይምረጡ --</option>
                                    {q.options.map((opt, oIdx) => (
                                      <option key={oIdx} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    type="text"
                                    value={pair.right || ''}
                                    onChange={(e) => {
                                      const nextPairs = [...(q.matchingPairs || [])];
                                      nextPairs[pIdx] = { ...nextPairs[pIdx], right: e.target.value };
                                      updateQuestion(qIdx, { matchingPairs: nextPairs });
                                    }}
                                    placeholder="ትክክለኛው የለ መልስ..."
                                    className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/30 text-xs"
                                  />
                                )}
                              </div>
                              <div className="sm:col-span-1 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextPairs = (q.matchingPairs || []).filter((_, i) => i !== pIdx);
                                    updateQuestion(qIdx, { matchingPairs: nextPairs });
                                  }}
                                  className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                                  title="አጥፋ"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Short Answer / Fill in the Blank / Essay Expected */}
                      {['Short Answer', 'Fill in the Blank', 'Essay'].includes(q.type) && (
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                            {q.type === 'Fill in the Blank'
                              ? 'ትክክለኛው ቃል / መልስ (በራስ-ሰር ይታረማል)'
                              : 'የሚጠበቅ መልስ / መመሪያ (አማራጭ — ባዶ ከተተወ በመምህር ይታረማል)'}
                          </label>
                          <input
                            type="text"
                            value={q.correctAnswer}
                            onChange={(e) => updateQuestion(qIdx, { correctAnswer: e.target.value })}
                            placeholder={
                              q.type === 'Fill in the Blank'
                                ? 'ትክክለኛውን ቃል ያስገቡ...'
                                : 'ትክክለኛ አጭር መልስ ወይም የመምህር መመሪያ (optional)...'
                            }
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs"
                          />
                        </div>
                      )}

                      {/* Optional Explanation */}
                      <input
                        type="text"
                        value={q.explanation}
                        onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                        placeholder="💡 አጭር ማብራሪያ ለተማሪው (አማራጭ - ከጨረሱ በኋላ ይታያል)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-600 dark:text-slate-300"
                      />
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={addQuestion}
                    className="w-full py-3 rounded-xl border-2 border-dashed border-[#1657b8]/40 text-[#1657b8] dark:text-blue-400 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" /> አዲስ ጥያቄ ጨምር
                  </button>
                </div>
              ) : (
                /* STUDENT PREVIEW TAB */
                <div className="space-y-5">
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-[#0c2756] via-[#13428c] to-[#1657b8] text-white space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-amber-200">
                        👁️ የተማሪ ቅድመ-እይታ (Student Preview)
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-white/15">
                        {QUIZ_TYPE_LABELS[form.quizType] || form.quizType}
                      </span>
                    </div>
                    <h3 className="text-xl font-black">
                      {form.title.trim() || '(ርዕስ አልገባም)'}
                    </h3>
                    {form.description.trim() && (
                      <p className="text-xs text-blue-100 leading-relaxed">{form.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-blue-100 font-semibold">
                      <span>❓ {questions.filter((q) => q.text.trim()).length} ጥያቄ</span>
                      <span>⏱️ {form.duration > 0 ? `${form.duration} ደቂቃ` : 'ያለ ገደብ'}</span>
                      <span>🎯 ማለፊያ {form.passingMark}%</span>
                      <span>🔁 {form.maxAttempts} ሙከራ</span>
                    </div>
                  </div>

                  {questions.filter((q) => q.text.trim()).length === 0 ? (
                    <div className="py-10 text-center text-slate-400 text-xs font-semibold">
                      ቅድመ-እይታ ለማየት እባክዎ ቢያንስ አንድ ጥያቄ ያክሉ።
                    </div>
                  ) : (
                    <div className="space-y-3.5">
                      {questions
                        .filter((q) => q.text.trim())
                        .map((q, idx) => (
                          <div
                            key={q._localId || idx}
                            className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/40 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                                <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-300 text-xs font-black mr-2">
                                  {idx + 1}
                                </span>
                                {q.text}
                              </p>
                              <Badge variant="neutral" size="xs">{q.points || 1} ነጥብ</Badge>
                            </div>

                            {q.type === 'Multiple Choice' && (
                              <div className="grid sm:grid-cols-2 gap-2">
                                {(q.options || []).filter((o) => o.trim()).map((opt, oi) => {
                                  const isAns = opt === q.correctAnswer;
                                  return (
                                    <div
                                      key={oi}
                                      className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                                        isAns
                                          ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                      }`}
                                    >
                                      <span>
                                        <strong className="mr-1.5">{String.fromCharCode(65 + oi)}.</strong>
                                        {opt}
                                      </span>
                                      {isAns && <span className="text-[10px] font-black">✓ ትክክል</span>}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {q.type === 'True/False' && (
                              <div className="grid grid-cols-2 gap-2">
                                {['True', 'False'].map((v) => (
                                  <div
                                    key={v}
                                    className={`px-3 py-2 rounded-xl border text-xs font-bold text-center ${
                                      q.correctAnswer === v
                                        ? 'border-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {v === 'True' ? '✅ እውነት (True)' : '❌ ሐሰት (False)'}
                                  </div>
                                ))}
                              </div>
                            )}

                            {['Short Answer', 'Fill in the Blank', 'Essay'].includes(q.type) && (
                              <div className="px-3 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 text-xs text-slate-400 italic">
                                የተማሪው የጽሑፍ መልስ ሳጥን ({q.type})
                                {q.correctAnswer ? ` • የሚጠበቅ መልስ: ${q.correctAnswer}` : ''}
                              </div>
                            )}

                            {q.explanation && (
                              <p className="text-[11px] text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/30 px-3 py-1.5 rounded-lg">
                                💡 ማብራሪያ: {q.explanation}
                              </p>
                            )}
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold">
                ጠቅላላ፡ {questions.filter((q) => q.text.trim()).length} ጥያቄ •{' '}
                {questions
                  .filter((q) => q.text.trim())
                  .reduce((s, q) => s + (Number(q.points) || 1), 0)}{' '}
                ነጥብ
              </div>
              <div className="flex items-center gap-2">
                {builderTab === 'info' ? (
                  <button
                    type="button"
                    onClick={() => setBuilderTab('questions')}
                    className="px-4 py-2 rounded-xl bg-slate-800 dark:bg-slate-700 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                  >
                    ቀጣይ፡ ጥያቄዎችን አክል →
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setBuilderTab('info')}
                    className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                  >
                    ← መረጃ
                  </button>
                )}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#1657b8] hover:bg-[#124796] text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  {editingId ? 'ለውጦችን አስቀምጥ' : 'ፈተናውን ፍጠር'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ==================== RESULTS & GRADING MODAL ==================== */}
      {resultsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setResultsModal(null);
          }}
        >
          <div className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-[#0f3470] to-[#1657b8] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 className="font-black text-base truncate">
                  📊 የፈተና ውጤቶችና ትንተና — {resultsModal.quiz?.title}
                </h3>
                <p className="text-[11px] text-blue-100">
                  የተማሪዎችን ውጤት ይመልከቱ፣ ያርሙ፣ የጥያቄዎችን ትንተና ይዩ ወይም በCSV ያውርዱ
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {Array.isArray(resultsModal.results) && resultsModal.results.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      exportExamResultsCsv({
                        quiz: resultsModal.quiz,
                        results: resultsModal.results,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
                    title="ውጤቶችን በExcel/CSV አውርድ"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">CSV አውርድ</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setResultsModal(null)}
                  className="p-1.5 rounded-lg bg-white/15 hover:bg-rose-500 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {loadingResults ? (
                <div className="py-12 text-center text-slate-400">
                  <Loader2 className="w-7 h-7 animate-spin mx-auto mb-2 text-[#1657b8]" />
                  <p className="text-xs font-semibold">ውጤቶች በመጫን ላይ ናቸው...</p>
                </div>
              ) : (
                <>
                  {resultsModal.summary && (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-center">
                        <p className="text-[10px] text-slate-500 font-bold">የተፈተኑ ተማሪዎች</p>
                        <p className="text-lg font-black">
                          {resultsModal.summary.uniqueStudents ?? groupedModalStudents.length}
                        </p>
                        {resultsModal.summary.totalSubmissions >
                          (resultsModal.summary.uniqueStudents ?? groupedModalStudents.length) && (
                          <p className="text-[10px] text-slate-400 font-semibold">
                            ({resultsModal.summary.totalSubmissions} ጠቅላላ ሙከራ)
                          </p>
                        )}
                      </div>
                      <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-center">
                        <p className="text-[10px] text-blue-700 dark:text-blue-300 font-bold">አማካይ ውጤት</p>
                        <p className="text-lg font-black text-[#1657b8] dark:text-blue-400">
                          {resultsModal.summary.avgPercentage}%
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-center">
                        <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold">ያለፉ (Pass Rate)</p>
                        <p className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                          {resultsModal.summary.passRate}%
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-center">
                        <p className="text-[10px] text-indigo-700 dark:text-indigo-300 font-bold">ከፍተኛ / ዝቅተኛ</p>
                        <p className="text-sm font-black text-indigo-700 dark:text-indigo-300 mt-1">
                          {resultsModal.summary.highestPercentage ?? 0}% / {resultsModal.summary.lowestPercentage ?? 0}%
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-center col-span-2 sm:col-span-1">
                        <p className="text-[10px] text-amber-700 dark:text-amber-300 font-bold">እርማት የሚጠብቁ</p>
                        <p className="text-lg font-black text-amber-600 dark:text-amber-400">
                          {resultsModal.summary.pendingGrading}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Results Modal Sub-Tabs */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setResultsTab('students')}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                          resultsTab === 'students'
                            ? 'bg-[#1657b8] text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        👥 የተማሪዎች ውጤት ({resultsModal.summary?.uniqueStudents ?? groupedModalStudents.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setResultsTab('analysis')}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                          resultsTab === 'analysis'
                            ? 'bg-[#1657b8] text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        📈 የጥያቄዎች ትንተና ({resultsModal.questionStats?.length || resultsModal.questions?.length || 0})
                      </button>
                    </div>

                    {resultsTab === 'students' && (resultsModal.results?.length || 0) > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={resultsSearch}
                            onChange={(e) => setResultsSearch(e.target.value)}
                            placeholder="ተማሪ ፈልግ..."
                            className="pl-8 pr-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs w-40"
                          />
                        </div>
                        <select
                          value={resultsStatusFilter}
                          onChange={(e) => setResultsStatusFilter(e.target.value)}
                          className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                        >
                          <option value="all">ሁሉም</option>
                          <option value="passed">✅ ያለፉ</option>
                          <option value="failed">❌ ያላለፉ</option>
                          <option value="pending">✍️ እርማት የሚፈልጉ</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {resultsTab === 'analysis' ? (
                    /* QUESTION ITEM ANALYSIS TAB */
                    (!resultsModal.questionStats || resultsModal.questionStats.length === 0) ? (
                      <div className="py-12 text-center text-slate-400 text-sm">
                        የጥያቄ ትንተና ለማየት መጀመሪያ ተማሪዎች ፈተናውን መውሰድ አለባቸው።
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          እያንዳንዱን ጥያቄ ስንት በመቶ ተማሪዎች በትክክል እንደመለሱት ይመልከቱ — ዝቅተኛ ውጤት ያላቸውን ርዕሶች በክፍል ውስጥ መከለስ ይችላሉ።
                        </p>
                        {resultsModal.questionStats.map((qs) => {
                          const barColor =
                            qs.accuracyRate >= 75
                              ? 'bg-emerald-500'
                              : qs.accuracyRate >= 45
                              ? 'bg-amber-500'
                              : 'bg-rose-500';
                          const textColor =
                            qs.accuracyRate >= 75
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : qs.accuracyRate >= 45
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400';
                          return (
                            <div
                              key={qs.questionId}
                              className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 space-y-2"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white leading-snug">
                                  <span className="text-[#1657b8] dark:text-blue-400 mr-1.5">#{qs.index}</span>
                                  {qs.text}
                                </p>
                                <span className={`text-sm font-black shrink-0 ${textColor}`}>
                                  {qs.accuracyRate}%
                                </span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                                  style={{ width: `${qs.accuracyRate}%` }}
                                />
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                                <span>
                                  ✅ {qs.correctCount} / {qs.totalSubmissions} በትክክል መለሱ • ✍️ {qs.answeredCount} መልስ ሰጡ
                                </span>
                                <span>{qs.type} • {qs.points} ነጥብ</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : (!resultsModal.results || resultsModal.results.length === 0) ? (
                    <div className="py-12 text-center text-slate-400 text-sm">
                      እስካሁን ይህን ፈተና የወሰደ ተማሪ የለም።
                    </div>
                  ) : groupedModalStudents.length === 0 ? (
                    <div className="py-10 text-center text-slate-400 text-xs font-semibold">
                      በመረጡት ማጣሪያ ውስጥ የተገኘ ተማሪ የለም።
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {groupedModalStudents.map((group) => {
                        const isOpen = expandedResultId === group.studentKey;
                        const activeAttemptId = selectedAttemptByStudent[group.studentKey];
                        const r =
                          group.attempts.find((a) => a._id === activeAttemptId) ||
                          group.bestAttempt ||
                          group.latestAttempt;
                        const stu = group.student || {};
                        const phone = stu.studentPhone || stu.contactPhone || stu.phone || '';
                        const shiftLabel =
                          stu.shift === 'night'
                            ? '🌙 የማታ'
                            : stu.shift === 'weekend' || stu.shift === 'day'
                            ? '☀️ የቀን'
                            : stu.shift || '';

                        return (
                          <div
                            key={group.studentKey}
                            className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => setExpandedResultId(isOpen ? null : group.studentKey)}
                              className="w-full px-4 py-3 bg-slate-50/70 dark:bg-slate-800/50 hover:bg-slate-100/70 dark:hover:bg-slate-800 flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer"
                            >
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="font-extrabold text-sm text-slate-900 dark:text-white">
                                    {group.fullName}
                                  </p>
                                  {stu.christianName && (
                                    <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                                      ({stu.christianName})
                                    </span>
                                  )}
                                  {stu.studentId && (
                                    <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                                      {stu.studentId}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                  {stu.grade && (
                                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                                      🏫 {formatGradeAmharic(stu.grade)}
                                    </span>
                                  )}
                                  {shiftLabel && <span>• {shiftLabel}</span>}
                                  {phone && <span>• 📞 {phone}</span>}
                                  {stu.gender && (
                                    <span>• {stu.gender === 'Female' ? 'ሴት' : 'ወንድ'}</span>
                                  )}
                                  <span>• 📅 {formatEthiopianDate(group.latestAttempt?.submittedAt)}</span>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                {/* Exam Taken Count Badge (Never repeat student rows) */}
                                <Badge
                                  variant={group.attemptCount > 1 ? 'primary' : 'neutral'}
                                  size="xs"
                                  title={`ይህ ተማሪ ፈተናውን ${group.attemptCount} ጊዜ ወስዷል`}
                                >
                                  🔁 {group.attemptCount}× ተፈትኗል
                                </Badge>

                                {/* Quiet Integrity Indicator for Teachers */}
                                {(() => {
                                  const switches = Number(r.tabSwitchCount) || 0;
                                  if (r.autoSubmittedReason === 'tab_switches' || switches >= 4) {
                                    return (
                                      <Badge variant="danger" size="xs" title="ተማሪው ከፈተናው ገጽ ብዙ ጊዜ ወጥቷል">
                                        🔴 👀 {switches}× ገጽ ወጥቷል
                                      </Badge>
                                    );
                                  }
                                  if (switches > 0) {
                                    return (
                                      <Badge variant="warning" size="xs" title="ተማሪው ከፈተናው ገጽ ወጥቶ ተመልሷል">
                                        🟡 👀 {switches}×
                                      </Badge>
                                    );
                                  }
                                  return (
                                    <Badge variant="neutral" size="xs" title="ያለ መቆራረጥ የተሠራ">
                                      🟢 ንጹሕ
                                    </Badge>
                                  );
                                })()}
                                {r.serverTimeExceeded && (
                                  <Badge variant="warning" size="xs" title="ከተሰጠው ሰዓት በላይ ቆይቷል">
                                    ⏱️ ሰዓት አልፏል
                                  </Badge>
                                )}
                                {group.hasPendingGrading && (
                                  <Badge variant="gold" size="xs">እርማት ይፈልጋል</Badge>
                                )}
                                <Badge variant={r.passed ? 'success' : 'danger'} size="sm">
                                  {group.attemptCount > 1 ? 'ከፍተኛ: ' : ''}
                                  {r.totalScore}/{r.maxPossibleScore} ({r.percentage}%)
                                </Badge>
                                {isOpen ? (
                                  <ChevronUp className="w-4 h-4 text-slate-400" />
                                ) : (
                                  <ChevronDown className="w-4 h-4 text-slate-400" />
                                )}
                              </div>
                            </button>

                            {isOpen && (
                              <div className="p-4 space-y-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800">
                                {/* Attempt Switcher when student took exam more than once */}
                                {group.attemptCount > 1 && (
                                  <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-100 dark:border-slate-800">
                                    <span className="text-[11px] font-bold text-slate-500 mr-1">
                                      ሙከራዎች ({group.attemptCount}):
                                    </span>
                                    {group.attempts.map((att, aIdx) => {
                                      const isSelected = att._id === r._id;
                                      const attNum = att.attemptNumber || group.attempts.length - aIdx;
                                      return (
                                        <button
                                          key={att._id}
                                          type="button"
                                          onClick={() =>
                                            setSelectedAttemptByStudent((prev) => ({
                                              ...prev,
                                              [group.studentKey]: att._id,
                                            }))
                                          }
                                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                                            isSelected
                                              ? 'bg-[#1657b8] text-white border-[#1657b8]'
                                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
                                          }`}
                                        >
                                          ሙከራ #{attNum} — {att.percentage}% ({formatEthiopianDate(att.submittedAt)})
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}
                                {/* Compact Integrity & Timing Summary */}
                                <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                                  <span>
                                    ⏱️ የፈጀው ጊዜ:{' '}
                                    <strong>
                                      {r.timeSpentSeconds
                                        ? `${Math.floor(r.timeSpentSeconds / 60)} ደቂቃ ${r.timeSpentSeconds % 60} ሰከንድ`
                                        : '—'}
                                    </strong>
                                  </span>
                                  <span>
                                    👀 ከገጽ መውጣት: <strong>{Number(r.tabSwitchCount) || 0}×</strong>
                                  </span>
                                  {Number(r.copyAttempts) > 0 && (
                                    <span className="text-amber-700 dark:text-amber-300">
                                      📋 ቅጂ ሙከራ: <strong>{r.copyAttempts}×</strong>
                                    </span>
                                  )}
                                  {r.honorPledgeAccepted && (
                                    <span className="text-emerald-700 dark:text-emerald-400">
                                      ✝️ ቃል ኪዳን ተቀብሏል
                                    </span>
                                  )}
                                  {r.autoSubmittedReason === 'tab_switches' && (
                                    <span className="text-rose-600 dark:text-rose-400 font-bold">
                                      🛡️ በጥብቅ ሁነታ በራስ-ሰር ገብቷል
                                    </span>
                                  )}
                                  {r.autoSubmittedReason === 'timeout' && (
                                    <span className="text-amber-600 dark:text-amber-400 font-bold">
                                      ⏰ ሰዓቱ ሲያልቅ በራስ-ሰር ገብቷል
                                    </span>
                                  )}
                                </div>
                                {(resultsModal.questions || []).map((q, idx) => {
                                  const ans = (r.answers || []).find(
                                    (a) => String(a.question) === String(q._id)
                                  );
                                  const isManualType = q.type === 'Short Answer' || q.type === 'Essay';
                                  const currentAward =
                                    manualScores[r._id]?.[q._id] !== undefined
                                      ? manualScores[r._id][q._id]
                                      : ans?.pointsEarned ?? 0;

                                  return (
                                    <div
                                      key={q._id}
                                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700 text-xs space-y-1.5"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <p className="font-bold text-slate-800 dark:text-white">
                                          {idx + 1}. {q.text}
                                        </p>
                                        <span className="shrink-0 font-bold text-slate-500">
                                          {ans?.pointsEarned ?? 0} / {q.points || 1} ነጥብ
                                        </span>
                                      </div>
                                      <p className="text-slate-600 dark:text-slate-300">
                                        የተማሪው መልስ:{' '}
                                        <span
                                          className={`font-bold ${
                                            ans?.isCorrect
                                              ? 'text-emerald-600 dark:text-emerald-400'
                                              : 'text-rose-600 dark:text-rose-400'
                                          }`}
                                        >
                                          {ans?.selectedAnswer || '(አልተመለሰም)'}
                                        </span>
                                      </p>
                                      {q.correctAnswer && (
                                        <p className="text-slate-500">
                                          ትክክለኛ መልስ:{' '}
                                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                            {q.correctAnswer}
                                          </span>
                                        </p>
                                      )}
                                      {isManualType && (
                                        <div className="flex items-center gap-2 pt-1">
                                          <span className="text-[11px] font-bold text-amber-600">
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
                                                [r._id]: {
                                                  ...(prev[r._id] || {}),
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

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                                  <button
                                    type="button"
                                    disabled={resettingResultId === r._id}
                                    onClick={() => handleResetStudentAttempt(resultsModal.quiz._id, r)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold cursor-pointer disabled:opacity-50"
                                    title="የተማሪውን ሙከራ ሰርዝ እና እንደገና እንዲፈተን ፍቀድ"
                                  >
                                    {resettingResultId === r._id ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    )}
                                    ሙከራ ሰርዝ (Allow Retake)
                                  </button>

                                  {(resultsModal.questions || []).some(
                                    (q) => q.type === 'Short Answer' || q.type === 'Essay'
                                  ) && (
                                    <button
                                      type="button"
                                      disabled={savingGrade}
                                      onClick={() => handleSaveManualGrade(resultsModal.quiz._id, r._id)}
                                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      {savingGrade ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                      )}
                                      እርማቱን አስቀምጥ
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== AI EXAM GENERATOR MODAL (SAFE DRAFT-FIRST) ==================== */}
      {showAiModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !aiGenerating) setShowAiModal(false);
          }}
        >
          <form
            onSubmit={handleGenerateAiExam}
            className="w-full max-w-3xl max-h-[92vh] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#0f3470] via-[#1657b8] to-indigo-700 text-white flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-base sm:text-lg font-black flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-300" />
                  ✨ በAI ከማቴሪያሎች ፈተና አዘጋጅ (AI Exam Generator)
                </h2>
                <p className="text-[11px] text-blue-100">
                  AI የተጫኑትን PDF / መጻሕፍት / ማስታወሻዎች አንብቦ ረቂቅ ፈተና ያዘጋጃል — እርስዎ አርመው ያትሙታል!
                </p>
              </div>
              <button
                type="button"
                disabled={aiGenerating}
                onClick={() => setShowAiModal(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-rose-500 text-white cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* Step 1: Target Class / Course */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    1. ፈተናው ለየትኛው ክፍል / ኮርስ ይዘጋጅ?
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[
                      { id: 'Grade', label: '🏫 በክፍል ደረጃ' },
                      { id: 'Course', label: '📘 ለኮርስ' },
                      { id: 'All', label: '🌍 ለሁሉም' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAiForm((prev) => ({ ...prev, audience: opt.id }))}
                        className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                          aiForm.audience === opt.id
                            ? 'bg-[#1657b8] text-white'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {aiForm.audience === 'Grade' && (
                  <div className="flex flex-wrap gap-1.5">
                    {GRADE_OPTIONS.map((g) => {
                      const active = aiForm.targetGrades.includes(g);
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => toggleAiGrade(g)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                            active
                              ? 'bg-[#1657b8] text-white border-[#1657b8]'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]'
                          }`}
                        >
                          {active ? '✓ ' : ''}
                          {g}
                        </button>
                      );
                    })}
                  </div>
                )}

                {aiForm.audience === 'Course' && (
                  <select
                    value={aiForm.course}
                    onChange={(e) => setAiForm((prev) => ({ ...prev, course: e.target.value }))}
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                  >
                    <option value="">-- ኮርስ ይምረጡ --</option>
                    {aiCourses.map((c) => {
                      const cGrades = Array.isArray(c.grades) && c.grades.length > 0 ? c.grades : c.grade ? [c.grade] : [];
                      return (
                        <option key={c._id} value={c._id}>
                          {c.name} {cGrades.length > 0 ? `(${cGrades.map(formatGradeAmharic).join('፣ ')})` : ''}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              {/* Step 2: Select Uploaded Resources to Read */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    2. AI የሚያነባቸውን ማቴሪያሎች ይምረጡ ({aiForm.resourceIds.length}/{Math.min(20, visibleAiResources.length || 20)} ተመርጧል)
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {visibleAiResources.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const visibleIds = visibleAiResources.slice(0, 20).map((r) => r._id);
                          const allSelected = visibleIds.every((id) => aiForm.resourceIds.includes(id));
                          setAiForm((prev) => ({
                            ...prev,
                            resourceIds: allSelected ? [] : visibleIds,
                          }));
                        }}
                        className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[11px] font-extrabold text-[#1657b8] dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 cursor-pointer"
                      >
                        {visibleAiResources.slice(0, 20).every((r) => aiForm.resourceIds.includes(r._id))
                          ? 'ሁሉንም አጽዳ'
                          : `✅ ሁሉንም ምረጥ (${Math.min(20, visibleAiResources.length)})`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowAllAiResources((v) => !v)}
                      className="text-[11px] font-bold text-[#1657b8] dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {showAllAiResources ? 'የተመረጠውን ክፍል ብቻ አሳይ' : `ሁሉንም ማቴሪያሎች አሳይ (${aiResources.length})`}
                    </button>
                  </div>
                </div>

                {loadingAiSources ? (
                  <div className="p-6 text-center text-slate-400 text-xs">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1 text-[#1657b8]" />
                    ማቴሪያሎች በመጫን ላይ ናቸው...
                  </div>
                ) : visibleAiResources.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                    ለዚህ ክፍል የተጫነ ማቴሪያል አልተገኘም። ከታች ርዕሰ-ጉዳይ በመጻፍ ፈተና ማዘጋጀት ወይም «ሁሉንም ማቴሪያሎች አሳይ» መጫን ይችላሉ።
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                    {visibleAiResources.map((r) => {
                      const checked = aiForm.resourceIds.includes(r._id);
                      return (
                        <button
                          key={r._id}
                          type="button"
                          onClick={() => toggleAiResource(r._id)}
                          className={`text-left p-3 rounded-xl border transition-all flex items-start gap-2.5 cursor-pointer ${
                            checked
                              ? 'border-[#1657b8] bg-blue-50/80 dark:bg-blue-950/50 ring-2 ring-[#1657b8]/20'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:border-[#1657b8]/50'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center text-[11px] font-black shrink-0 mt-0.5 ${
                              checked
                                ? 'bg-[#1657b8] text-white'
                                : 'bg-slate-100 dark:bg-slate-700 text-slate-400'
                            }`}
                          >
                            {checked ? '✓' : ''}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {r.title}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {r.resourceType} •{' '}
                              {r.course?.name
                                ? `📘 ${r.course.name}`
                                : r.targetGrades?.length
                                ? r.targetGrades.map(formatGradeAmharic).join('፣ ')
                                : 'ሁሉም ክፍሎች'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Step 3: Optional Custom Title & Topic/Instructions */}
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    የፈተና ርዕስ (አማራጭ — ባዶ ከሆነ AI ይሰይመዋል)
                  </label>
                  <input
                    type="text"
                    value={aiForm.customTitle}
                    onChange={(e) => setAiForm({ ...aiForm, customTitle: e.target.value })}
                    placeholder="ለምሳሌ፡ የልሳነ ግእዝ ሳምንታዊ ፈተና 1"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    ልዩ ትኩረት / ርዕሰ-ጉዳይ (አማራጭ)
                  </label>
                  <input
                    type="text"
                    value={aiForm.customTopic}
                    onChange={(e) => setAiForm({ ...aiForm, customTopic: e.target.value })}
                    placeholder="ለምሳሌ፡ ከምዕራፍ 2 (ምስጢረ ጥምቀት) ላይ አተኩር"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                  />
                </div>
              </div>

              {/* Step 4: Exam Settings */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    የጥያቄ ብዛት
                  </label>
                  <select
                    value={aiForm.questionCount}
                    onChange={(e) => setAiForm({ ...aiForm, questionCount: Number(e.target.value) })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                  >
                    {[5, 10, 15, 20].map((n) => (
                      <option key={n} value={n}>
                        {n} ጥያቄዎች
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    የጥያቄ ዓይነት
                  </label>
                  <select
                    value={aiForm.questionMix}
                    onChange={(e) => setAiForm({ ...aiForm, questionMix: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value="mixed">ምርጫ + እውነት/ሐሰት</option>
                    <option value="mcq">ምርጫ ብቻ (MCQ)</option>
                    <option value="all">ሁሉም (+ አጭር መልስ)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    ክብደት (Difficulty)
                  </label>
                  <select
                    value={aiForm.difficulty}
                    onChange={(e) => setAiForm({ ...aiForm, difficulty: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value="easy">ቀላል (Easy)</option>
                    <option value="medium">መካከለኛ (Medium)</option>
                    <option value="hard">ከባድ (Hard)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    ቋንቋ (Language)
                  </label>
                  <select
                    value={aiForm.language}
                    onChange={(e) => setAiForm({ ...aiForm, language: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value="amharic">አማርኛ (Amharic)</option>
                    <option value="english">English</option>
                    <option value="bilingual">አማርኛ + English</option>
                  </select>
                </div>
              </div>

              {/* Safe Draft Guarantee Banner */}
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <span className="text-base leading-none">🛡️</span>
                <div>
                  <strong>ደህንነቱ የተጠበቀ ረቂቅ (Safe Draft Mode):</strong> ፈተናው በቅድሚያ ለተማሪዎች ሳይታይ እንደ{' '}
                  <strong>ረቂቅ (Draft)</strong> ይቀመጣል እና ወዲያውኑ በጥያቄ ማስተካከያው ውስጥ ይከፈትልዎታል። ሁሉንም ጥያቄዎች አይተውና አርመው ሲጨርሱ በ1 ጠቅታ ያትሙታል!
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-3 shrink-0">
              <span className="text-[11px] text-slate-500 font-semibold">
                {aiGenerating
                  ? '🤖 AI ማቴሪያሎቹን በማንበብ ፈተናውን በማዘጋጀት ላይ ነው (10–25 ሰከንድ)...'
                  : 'Powered by Google Gemini (Structured JSON)'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={aiGenerating}
                  onClick={() => setShowAiModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer disabled:opacity-40"
                >
                  ሰርዝ
                </button>
                <button
                  type="submit"
                  disabled={aiGenerating}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 text-xs font-black shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {aiGenerating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {aiGenerating ? 'በማዘጋጀት ላይ...' : '✨ ረቂቅ ፈተና አዘጋጅ'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default ExamsManagement;
