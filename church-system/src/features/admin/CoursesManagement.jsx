'use client';

import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Plus,
  Search,
  Edit,
  Trash2,
  AlertTriangle,
  Layers,
  X,
  CheckCircle2,
  Loader2,
  Award,
  FileText,
  ClipboardCheck,
  Users,
} from 'lucide-react';
import {
  PageHeader,
  Card,
  Button,
  Badge,
  DataTable,
  DataTableColumnHeader,
} from '../../components/ui';
import {
  useCoursesAdmin,
  useCreateCourse,
  useBulkCreateCourses,
  useUpdateCourse,
  useDeleteCourse,
} from '../../hooks/queries/useCourses';
import { useTeachers } from '../../hooks/queries/useTeachers';
import { formatGradeAmharic } from '../../constants/registrationOptions';

const ALL_GRADES = Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`);

const QUICK_SUBJECTS = [
  'ትምህርተ ሃይማኖት',
  'መጽሐፍ ቅዱስ ጥናት',
  'ልሳነ ግእዝ',
  'የቤተክርስቲያን ታሪክ',
  'ክርስቲያናዊ ሥነ ምግባር',
  'ሥርዓተ ቤተክርስቲያን',
  'ዜማና መዝሙር',
];

const extractGradeNum = (g) => {
  const m = String(g || '').match(/\d+/);
  return m ? m[0] : '';
};

const getCourseGrades = (c) => {
  if (!c) return [];
  const raw = Array.isArray(c.grades) && c.grades.length > 0
    ? c.grades
    : c.grade
    ? [c.grade]
    : [];
  return Array.from(new Set(raw.filter(Boolean))).sort((a, b) => {
    const na = parseInt(extractGradeNum(a) || '999', 10);
    const nb = parseInt(extractGradeNum(b) || '999', 10);
    return na - nb;
  });
};

const CoursesManagement = () => {
  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('all');

  // Single Create / Edit Modal (supports 1 or multiple shared grades!)
  const [showModal, setShowModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState(null);
  const [form, setForm] = useState({
    name: '',
    grades: ['Grade 1'],
    studentType: 'regular',
    teacher: '',
    description: '',
  });
  const [formError, setFormError] = useState('');

  // Bulk Assign Modal
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkNamesText, setBulkNamesText] = useState('');
  const [bulkGrades, setBulkGrades] = useState([]);
  const [bulkTeacher, setBulkTeacher] = useState('');
  const [bulkAppendGrade, setBulkAppendGrade] = useState(false);
  const [bulkSharedMode, setBulkSharedMode] = useState(false);
  const [bulkError, setBulkError] = useState('');

  // Queries & Mutations
  const { data: courses = [], isLoading } = useCoursesAdmin({});
  const { data: teachers = [] } = useTeachers();
  const createMutation = useCreateCourse();
  const bulkCreateMutation = useBulkCreateCourses();
  const updateMutation = useUpdateCourse();
  const deleteMutation = useDeleteCourse();

  // Counts per grade for filter pills (a shared course counts in every class it belongs to)
  const gradeCounts = useMemo(() => {
    const counts = { all: courses.length };
    ALL_GRADES.forEach((g) => {
      counts[g] = 0;
    });
    for (const c of courses) {
      const nums = new Set(getCourseGrades(c).map(extractGradeNum).filter(Boolean));
      nums.forEach((n) => {
        if (counts[`Grade ${n}`] !== undefined) {
          counts[`Grade ${n}`]++;
        }
      });
    }
    return counts;
  }, [courses]);

  const filteredCourses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return courses.filter((c) => {
      const cGrades = getCourseGrades(c);
      if (gradeFilter !== 'all') {
        const targetNum = extractGradeNum(gradeFilter);
        if (!cGrades.some((g) => extractGradeNum(g) === targetNum)) return false;
      }
      if (q) {
        const hay = `${c.name || ''} ${c.description || ''} ${cGrades.join(' ')} ${c.teacher?.fullName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [courses, gradeFilter, search]);

  const openCreateModal = () => {
    setEditingCourse(null);
    setFormError('');
    setForm({
      name: '',
      grades: [gradeFilter !== 'all' ? gradeFilter : 'Grade 1'],
      studentType: 'regular',
      teacher: '',
      description: '',
    });
    setShowModal(true);
  };

  const openEditModal = (c) => {
    setEditingCourse(c);
    setFormError('');
    const existingGrades = getCourseGrades(c);
    setForm({
      name: c.name || '',
      grades: existingGrades.length > 0 ? existingGrades : ['Grade 1'],
      studentType: c.studentType || 'regular',
      teacher: c.teacher?._id || c.teacher || '',
      description: c.description || '',
    });
    setShowModal(true);
  };

  const toggleFormGrade = (g) => {
    setForm((prev) => {
      const exists = prev.grades.includes(g);
      const next = exists ? prev.grades.filter((item) => item !== g) : [...prev.grades, g];
      next.sort((a, b) => parseInt(extractGradeNum(a) || '999', 10) - parseInt(extractGradeNum(b) || '999', 10));
      return { ...prev, grades: next };
    });
  };

  const openBulkModal = () => {
    setBulkNamesText('');
    setBulkGrades(gradeFilter !== 'all' ? [gradeFilter] : []);
    setBulkTeacher('');
    setBulkAppendGrade(false);
    setBulkSharedMode(false);
    setBulkError('');
    setShowBulkModal(true);
  };

  const handleSaveSingle = (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError('እባክዎ የኮርሱን ስም ያስገቡ');
      return;
    }
    if (form.studentType !== 'distance' && form.grades.length === 0) {
      setFormError('እባክዎ ቢያንስ አንድ ክፍል ይምረጡ');
      return;
    }
    setFormError('');
    const payload = {
      name: form.name.trim(),
      grade: form.grades[0] || 'Grade 1',
      grades: form.grades,
      studentType: form.studentType,
      teacher: form.teacher || '',
      description: form.description.trim(),
    };

    if (editingCourse) {
      updateMutation.mutate(
        { id: editingCourse._id, payload },
        {
          onSuccess: () => setShowModal(false),
          onError: (err) => setFormError(err.message || 'ማሻሻል አልተቻለም'),
        }
      );
    } else {
      createMutation.mutate(payload, {
        onSuccess: () => setShowModal(false),
        onError: (err) => setFormError(err.message || 'መፍጠር አልተቻለም'),
      });
    }
  };

  const parsedBulkNames = useMemo(
    () =>
      Array.from(
        new Set(
          bulkNamesText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
        )
      ),
    [bulkNamesText]
  );

  const toggleBulkGrade = (g) => {
    setBulkGrades((prev) =>
      prev.includes(g) ? prev.filter((item) => item !== g) : [...prev, g]
    );
  };

  const addQuickSubject = (subject) => {
    if (parsedBulkNames.includes(subject)) return;
    setBulkNamesText((prev) => (prev.trim() ? `${prev.trim()}\n${subject}` : subject));
  };

  const handleBulkSubmit = (e) => {
    e.preventDefault();
    if (parsedBulkNames.length === 0) {
      setBulkError('እባክዎ ቢያንስ አንድ የኮርስ ስም ያስገቡ');
      return;
    }
    if (bulkGrades.length === 0) {
      setBulkError('እባክዎ ቢያንስ አንድ ክፍል ይምረጡ');
      return;
    }
    setBulkError('');
    bulkCreateMutation.mutate(
      {
        names: parsedBulkNames,
        grades: bulkGrades,
        studentType: 'regular',
        teacher: bulkTeacher || '',
        appendGradeToName: bulkSharedMode ? false : bulkAppendGrade,
        sharedAcrossGrades: bulkSharedMode,
      },
      {
        onSuccess: () => setShowBulkModal(false),
        onError: (err) => setBulkError(err.message || 'በብዛት መመደብ አልተቻለም'),
      }
    );
  };

  const handleDelete = (c) => {
    const gLabel = getCourseGrades(c).map(formatGradeAmharic).join('፣ ');
    if (!window.confirm(`"${c.name}" (${gLabel}) ኮርስን ለመሰረዝ እርግጠኛ ነዎት?`)) return;
    deleteMutation.mutate(c._id);
  };

  // Clean, minimal 4-column table (no noisy empty schedule / duration / status columns)
  const columns = useMemo(
    () => [
      {
        accessorKey: 'name',
        header: ({ column }) => <DataTableColumnHeader column={column} title="የኮርስ ስም" />,
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div>
              <div className="font-bold text-slate-900 dark:text-white">{c.name}</div>
              {c.description && (
                <div className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                  {c.description}
                </div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: 'grade',
        header: ({ column }) => <DataTableColumnHeader column={column} title="ክፍል" />,
        cell: ({ row }) => {
          const c = row.original;
          const cGrades = getCourseGrades(c);
          return (
            <div className="flex flex-wrap items-center gap-1">
              {cGrades.length > 0 ? (
                cGrades.map((g) => (
                  <Badge key={g} variant="primary" size="sm">
                    {formatGradeAmharic(g)}
                  </Badge>
                ))
              ) : (
                <Badge variant="primary" size="sm">
                  አጠቃላይ
                </Badge>
              )}
              {cGrades.length > 1 && (
                <Badge variant="info" size="xs">
                  🤝 የጋራ
                </Badge>
              )}
              {c.studentType === 'distance' && (
                <Badge variant="gold" size="xs">
                  የርቀት
                </Badge>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: 'teacher',
        header: 'መምህር',
        cell: ({ row }) => {
          const t = row.original.teacher;
          return (
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t?.fullName || t?.name || <span className="text-slate-400">—</span>}
            </span>
          );
        },
      },
      {
        id: 'activity',
        header: 'እንቅስቃሴ (ይዘት / ፈተና / ውጤት)',
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <span className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                📄 {c.resourceCount || 0}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-[#1657b8] dark:text-blue-300">
                📝 {c.examCount || 0}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
                🏆 {c.gradedCount || 0}
                {c.avgCourseScore !== null && c.avgCourseScore !== undefined ? ` (${c.avgCourseScore}%)` : ''}
              </span>
            </div>
          );
        },
      },
      {
        id: 'actions',
        header: () => <div className="text-right">ተግባራት</div>,
        cell: ({ row }) => {
          const c = row.original;
          const cGrades = getCourseGrades(c);
          const firstGrade = cGrades[0] || 'Grade 1';
          return (
            <div className="flex items-center justify-end gap-1">
              <Link
                to={`/admin/grades?grade=${encodeURIComponent(firstGrade)}&courseId=${encodeURIComponent(c._id)}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 text-[11px] font-bold transition-colors"
                title="የዚህን ኮርስ ውጤት መዝግብ"
              >
                <Award className="w-3.5 h-3.5" />
                <span>ውጤት</span>
              </Link>
              <button
                type="button"
                onClick={() => openEditModal(c)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-[#1657b8] hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
                title="አስተካክል"
              >
                <Edit className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(c)}
                disabled={deleteMutation.isPending}
                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
                title="ሰርዝ"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          );
        },
      },
    ],
    [deleteMutation.isPending]
  );

  return (
    <div className="space-y-5 font-sans">
      <PageHeader
        title="የትምህርቶች ማዕከል (Courses)"
        subtitle="ለእያንዳንዱ ክፍል (1ኛ–12ኛ) የሚሰጡ ትምህርቶችን በቀላሉ ይመድቡ"
        icon={BookOpen}
        badge={<Badge variant="gold" size="sm">{courses.length} ኮርሶች</Badge>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/grades"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors"
            >
              <Award className="w-4 h-4" />
              <span>ውጤት እና ደረጃ</span>
            </Link>
            <Button
              variant="outline"
              size="sm"
              onClick={openBulkModal}
              className="gap-1.5 font-bold border-[#1657b8]/40 text-[#1657b8] dark:text-blue-400"
            >
              <Layers className="w-4 h-4" />
              <span>በብዛት መድብ (Bulk)</span>
            </Button>
            <Button variant="primary" size="sm" onClick={openCreateModal} className="gap-1.5 font-bold">
              <Plus className="w-4 h-4" />
              <span>አዲስ ኮርስ</span>
            </Button>
          </div>
        }
      />

      {/* Quick KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card variant="default" padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#1657b8] dark:text-blue-400 flex items-center justify-center shrink-0">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500">ጠቅላላ ኮርሶች</p>
            <p className="text-xl font-black text-slate-900 dark:text-white">{courses.length}</p>
          </div>
        </Card>
        <Card variant="default" padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500">መምህር የተመደበላቸው</p>
            <p className="text-xl font-black text-slate-900 dark:text-white">
              {courses.filter((c) => Boolean(c.teacher)).length}
            </p>
          </div>
        </Card>
        <Card variant="default" padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500">ማቴሪያሎች / ፈተናዎች</p>
            <p className="text-xl font-black text-slate-900 dark:text-white">
              {courses.reduce((s, c) => s + (c.resourceCount || 0), 0)} /{' '}
              {courses.reduce((s, c) => s + (c.examCount || 0), 0)}
            </p>
          </div>
        </Card>
        <Card variant="default" padding="md" className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold text-slate-500">የተመዘገቡ ውጤቶች</p>
            <p className="text-xl font-black text-slate-900 dark:text-white">
              {courses.reduce((s, c) => s + (c.gradedCount || 0), 0)}
            </p>
          </div>
        </Card>
      </div>

      {/* Grade Filter Pills + Search */}
      <Card variant="default" padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setGradeFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              gradeFilter === 'all'
                ? 'bg-[#1657b8] text-white border-[#1657b8]'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
            }`}
          >
            ሁሉም ({gradeCounts.all})
          </button>
          {ALL_GRADES.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGradeFilter(g)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                gradeFilter === g
                  ? 'bg-[#1657b8] text-white border-[#1657b8]'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
              }`}
            >
              {formatGradeAmharic(g)}{gradeCounts[g] > 0 ? ` (${gradeCounts[g]})` : ''}
            </button>
          ))}
        </div>

        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="በኮርስ ስም ወይም መምህር ይፈልጉ..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
          />
        </div>
      </Card>

      {/* Clean 4-Column Courses Table */}
      <DataTable
        columns={columns}
        data={filteredCourses}
        isLoading={isLoading}
        emptyMessage="ምንም ኮርስ አልተገኘም — «በብዛት መድብ» ወይም «አዲስ ኮርስ» ይጫኑ።"
      />

      {/* ==================== SINGLE ADD / EDIT COURSE MODAL (Minimal & Fast) ==================== */}
      {showModal && (
        <div
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
        >
          <form
            onSubmit={handleSaveSingle}
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 sm:p-6 w-full max-w-md space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {editingCourse ? '✏️ ኮርስ አስተካክል' : '📖 አዲስ ኮርስ ፍጠር'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  የኮርስ ስም *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="ለምሳሌ፡ ልሳነ ግእዝ"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-[#1657b8]/40"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    ክፍሎች (1ኛ – 12ኛ ክፍል) *
                  </label>
                  <span className="text-[11px] font-bold text-[#1657b8] dark:text-blue-400">
                    {form.grades.length} ክፍል ተመርጧል
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                  {ALL_GRADES.map((g) => {
                    const active = form.grades.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleFormGrade(g)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1657b8] text-white border-[#1657b8] shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {formatGradeAmharic(g)}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-snug">
                  💡 1 ወይም ከዚያ በላይ ክፍሎችን መምረጥ ይችላሉ — ለምሳሌ <strong>9ኛ እና 10ኛ ክፍልን</strong> ከመረጡ ይህ ኮርስና በስሩ ያሉ ግብአቶች ለሁለቱም ክፍሎች በጋራ ይታያሉ።
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  መምህር (አማራጭ)
                </label>
                <select
                  value={form.teacher}
                  onChange={(e) => setForm({ ...form, teacher: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                >
                  <option value="">-- ያልተመደበ --</option>
                  {teachers.map((t) => {
                    const val = t.userId?._id || t.userId || t._id;
                    return (
                      <option key={t._id} value={val}>
                        {t.fullName || t.name}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  አጭር መግለጫ (አማራጭ)
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="ስለ ኮርሱ አጭር ማብራሪያ..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button variant="outline" size="sm" type="button" onClick={() => setShowModal(false)}>
                ሰርዝ
              </Button>
              <Button
                variant="primary"
                size="sm"
                type="submit"
                disabled={createMutation.isPending || updateMutation.isPending}
                className="font-bold"
              >
                {editingCourse ? 'አስቀምጥ' : 'ኮርሱን ፍጠር'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* ==================== BULK COURSE ASSIGNMENT MODAL ==================== */}
      {showBulkModal && (
        <div
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !bulkCreateMutation.isPending) setShowBulkModal(false);
          }}
        >
          <form
            onSubmit={handleBulkSubmit}
            className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#0f3470] to-[#1657b8] text-white flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-black flex items-center gap-2">
                  <Layers className="w-5 h-5 text-amber-300" />
                  ኮርሶችን ለክፍሎች በብዛት መድብ (Bulk Assign)
                </h3>
                <p className="text-[11px] text-blue-100">
                  1 ወይም ብዙ ኮርሶችን ጽፈው የሚሰጡባቸውን ክፍሎች በአንድ ጊዜ ይምረጡ
                </p>
              </div>
              <button
                type="button"
                disabled={bulkCreateMutation.isPending}
                onClick={() => setShowBulkModal(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-rose-500 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {bulkError && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{bulkError}</span>
                </div>
              )}

              {/* Step 1: Course Names */}
              <div className="space-y-2">
                <label className="block text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  1. የኮርስ ስሞችን ያስገቡ (በእያንዳንዱ መስመር 1 ኮርስ) *
                </label>
                <textarea
                  rows={4}
                  value={bulkNamesText}
                  onChange={(e) => setBulkNamesText(e.target.value)}
                  placeholder={`ልሳነ ግእዝ\nትምህርተ ሃይማኖት\nመጽሐፍ ቅዱስ ጥናት`}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-[#1657b8]/40"
                />
                {/* Quick Subject Suggestion Chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">ፈጣን ምርጫ:</span>
                  {QUICK_SUBJECTS.map((subj) => {
                    const added = parsedBulkNames.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => addQuickSubject(subj)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          added
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]'
                        }`}
                      >
                        {added ? '✓ ' : '+ '}
                        {subj}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 2: Select Target Grades */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                    2. ለየትኞቹ ክፍሎች ይመደቡ? ({bulkGrades.length} ተመርጧል) *
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBulkGrades([...ALL_GRADES])}
                      className="px-2 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#1657b8] cursor-pointer"
                    >
                      ሁሉም (1–12)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkGrades(ALL_GRADES.slice(0, 6))}
                      className="px-2 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#1657b8] cursor-pointer"
                    >
                      1ኛ–6ኛ
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkGrades(ALL_GRADES.slice(6))}
                      className="px-2 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-[#1657b8] cursor-pointer"
                    >
                      7ኛ–12ኛ
                    </button>
                    {bulkGrades.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setBulkGrades([])}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        አጽዳ
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                  {ALL_GRADES.map((g) => {
                    const active = bulkGrades.includes(g);
                    return (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleBulkGrade(g)}
                        className={`py-2 px-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1657b8] text-white border-[#1657b8] shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#1657b8]/50'
                        }`}
                      >
                        {active ? '✓ ' : ''}
                        {formatGradeAmharic(g)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Separate vs. Shared Mode + Optional Teacher */}
              <div className="space-y-3">
                {bulkGrades.length > 1 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setBulkSharedMode(false)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        !bulkSharedMode
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-[#1657b8] ring-1 ring-[#1657b8]/30'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                        🏫 ለእያንዳንዱ ክፍል የተለየ ኮርስ
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        እያንዳንዱ ክፍል የራሱ የተለየ ኮርስና ማቴሪያል ይኖረዋል
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkSharedMode(true)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        bulkSharedMode
                          ? 'bg-blue-50 dark:bg-blue-950/40 border-[#1657b8] ring-1 ring-[#1657b8]/30'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                        🤝 አንድ የጋራ ኮርስ ለተመረጡት ክፍሎች
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        የተመረጡት ክፍሎች አንድ ኮርስና በስሩ ያሉ ግብአቶችን በጋራ ይጠቀማሉ
                      </div>
                    </button>
                  </div>
                )}

                <div className="grid sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      መምህር (አማራጭ)
                    </label>
                    <select
                      value={bulkTeacher}
                      onChange={(e) => setBulkTeacher(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                    >
                      <option value="">-- በኋላ ይመደባል --</option>
                      {teachers.map((t) => {
                        const val = t.userId?._id || t.userId || t._id;
                        return (
                          <option key={t._id} value={val}>
                            {t.fullName || t.name}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {!bulkSharedMode && (
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer pt-4">
                      <input
                        type="checkbox"
                        checked={bulkAppendGrade}
                        onChange={(e) => setBulkAppendGrade(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#1657b8]"
                      />
                      <span>የክፍሉን ስም ከኮርሱ ጎን ጨምር (ምሳሌ፡ ልሳነ ግእዝ (10ኛ ክፍል))</span>
                    </label>
                  )}
                </div>
              </div>
            </div>

            {/* Footer with Live Count Preview */}
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {parsedBulkNames.length > 0 && bulkGrades.length > 0 ? (
                  bulkSharedMode ? (
                    <span>
                      <strong className="text-[#1657b8] dark:text-blue-400">
                        {parsedBulkNames.length} የጋራ ኮርስ(ሶች)
                      </strong>{' '}
                      ለ {bulkGrades.length} ክፍሎች ({bulkGrades.map(formatGradeAmharic).join('፣ ')})
                    </span>
                  ) : (
                    <span>
                      {parsedBulkNames.length} ኮርስ × {bulkGrades.length} ክፍል ={' '}
                      <strong className="text-[#1657b8] dark:text-blue-400">
                        {parsedBulkNames.length * bulkGrades.length} ኮርሶች
                      </strong>{' '}
                      (የነበሩት አይደገሙም)
                    </span>
                  )
                ) : (
                  <span className="text-slate-400">ኮርስ እና ክፍሎችን ይምረጡ</span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={bulkCreateMutation.isPending}
                  onClick={() => setShowBulkModal(false)}
                >
                  ሰርዝ
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={
                    bulkCreateMutation.isPending ||
                    parsedBulkNames.length === 0 ||
                    bulkGrades.length === 0
                  }
                  className="font-bold gap-1.5"
                >
                  {bulkCreateMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>
                    {bulkCreateMutation.isPending
                      ? 'በመመደብ ላይ...'
                      : bulkSharedMode
                      ? `የጋራ ኮርስ ፍጠር (${parsedBulkNames.length})`
                      : `በብዛት ፍጠር (${parsedBulkNames.length * bulkGrades.length})`}
                  </span>
                </Button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default CoursesManagement;
