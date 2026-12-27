'use client';

import React, { useState, useMemo } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  Edit,
  Trash2,
  Clock,
  Calendar,
  AlertTriangle,
  LayoutGrid,
  List,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  PageHeader,
  Card,
  Button,
  Input,
  Select,
  Badge,
  DataTable,
  DataTableColumnHeader,
} from '../../components/ui';
import {
  useCoursesAdmin,
  useCreateCourse,
  useUpdateCourse,
  useDeleteCourse,
} from '../../hooks/queries/useCourses';
import { useTeachers } from '../../hooks/queries/useTeachers';
import { courseModalSchema } from '../../schemas';
import { formatGradeAmharic, GRADE_FILTER_OPTIONS } from '../../constants/registrationOptions';

const CoursesManagement = () => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [studentTypeFilter, setStudentTypeFilter] = useState('');
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid'

  // Modal states
  const [showModal, setShowModal] = useState(false);
  const [editingCourse, setEditingCourse] = useState(null);
  const [conflictError, setConflictError] = useState(null);
  const [showScheduleDetails, setShowScheduleDetails] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(courseModalSchema),
    mode: 'all',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      description: '',
      studentType: 'regular',
      grade: 'Grade 1',
      bibleTheme: '',
      teacher: '',
      dayOfWeek: '',
      startTime: '',
      endTime: '',
      shift: '',
      numberOfLessons: 12,
      lessonDuration: 60,
    },
  });

  // Queries & Mutations
  const { data: courses = [], isLoading } = useCoursesAdmin({
    search,
    status: statusFilter,
    studentType: studentTypeFilter,
  });

  const { data: teachers = [] } = useTeachers();
  const createMutation = useCreateCourse();
  const updateMutation = useUpdateCourse();
  const deleteMutation = useDeleteCourse();

  const handleOpenCreate = () => {
    setEditingCourse(null);
    setConflictError(null);
    setShowScheduleDetails(false);
    reset({
      name: '',
      description: '',
      studentType: 'regular',
      grade: 'Grade 1',
      bibleTheme: '',
      teacher: '',
      dayOfWeek: '',
      startTime: '',
      endTime: '',
      shift: '',
      numberOfLessons: 12,
      lessonDuration: 60,
    });
    setShowModal(true);
  };

  const handleOpenEdit = (c) => {
    setEditingCourse(c);
    setConflictError(null);
    setShowScheduleDetails(Boolean(c.dayOfWeek || c.startTime || c.schedule));
    reset({
      name: c.name || '',
      description: c.description || '',
      studentType: c.studentType || 'regular',
      grade: c.grade || 'Grade 1',
      bibleTheme: c.bibleTheme || '',
      teacher: c.teacher?._id || c.teacher || '',
      dayOfWeek: c.dayOfWeek || '',
      startTime: c.startTime || '',
      endTime: c.endTime || '',
      shift: c.shift || '',
      numberOfLessons: c.numberOfLessons || 12,
      lessonDuration: c.lessonDuration || 60,
    });
    setShowModal(true);
  };

  const onSubmit = (data) => {
    setConflictError(null);
    if (editingCourse) {
      updateMutation.mutate(
        { id: editingCourse._id, payload: data },
        {
          onSuccess: () => setShowModal(false),
          onError: (err) => {
            if (err.message) setConflictError(err.message);
          },
        }
      );
    } else {
      createMutation.mutate(data, {
        onSuccess: () => setShowModal(false),
        onError: (err) => {
          if (err.message) setConflictError(err.message);
        },
      });
    }
  };

  const handleDelete = (id) => {
    if (!confirm('ይህን ኮርስ መሰረዝ እርግጠኛ ነዎት?')) return;
    deleteMutation.mutate(id);
  };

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
              {c.bibleTheme && (
                <div className="text-xs text-[var(--brand-primary)] dark:text-blue-400 font-medium">
                  📖 {c.bibleTheme}
                </div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: 'grade',
        header: ({ column }) => <DataTableColumnHeader column={column} title="ክፍል / ደረጃ" />,
        cell: ({ getValue }) => <Badge variant="neutral" size="sm">{formatGradeAmharic(getValue()) || 'ወጣቶች'}</Badge>,
      },
      {
        accessorKey: 'studentType',
        header: ({ column }) => <DataTableColumnHeader column={column} title="ዓይነት" />,
        cell: ({ getValue }) => (
          <Badge variant={getValue() === 'distance' ? 'gold' : 'approved'} size="sm">
            {getValue() === 'distance' ? 'የርቀት' : 'መደበኛ'}
          </Badge>
        ),
      },
      {
        accessorKey: 'teacher',
        header: 'መምህር',
        cell: ({ row }) => {
          const t = row.original.teacher;
          return (
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t?.fullName || t?.name || <span className="text-slate-400 italic">ያልተመደበ</span>}
            </span>
          );
        },
      },
      {
        accessorKey: 'schedule',
        header: 'የክፍል ሰዓት',
        cell: ({ row }) => {
          const c = row.original;
          const scheduleText = c.schedule || (c.dayOfWeek && c.startTime ? `${c.dayOfWeek} ${c.startTime}-${c.endTime}` : null);
          return (
            <span className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1 font-mono">
              <Calendar className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
              {scheduleText || '—'}
            </span>
          );
        },
      },
      {
        accessorKey: 'numberOfLessons',
        header: ({ column }) => <DataTableColumnHeader column={column} title="የትምህርት ብዛት" />,
        cell: ({ row }) => {
          const c = row.original;
          return (
            <span className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-1 font-mono">
              <Clock className="w-3.5 h-3.5 opacity-60" /> {c.numberOfLessons || 12} ({c.lessonDuration || 60} ደቂቃ)
            </span>
          );
        },
      },
      {
        accessorKey: 'status',
        header: ({ column }) => <DataTableColumnHeader column={column} title="ሁኔታ" />,
        cell: ({ getValue }) => {
          const isActive = String(getValue() || 'active').toLowerCase() === 'active';
          return (
            <Badge variant={isActive ? 'approved' : 'neutral'} size="sm">
              {isActive ? 'ንቁ' : 'የማይሰራ'}
            </Badge>
          );
        },
      },
      {
        id: 'actions',
        header: () => <div className="text-right">ተግባራት</div>,
        cell: ({ row }) => {
          const c = row.original;
          return (
            <div className="flex items-center justify-end gap-1.5">
              <button
                onClick={() => handleOpenEdit(c)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-[var(--brand-primary)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="አርም"
              >
                <Edit className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleDelete(c._id)}
                disabled={deleteMutation.isPending}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                title="ሰርዝ"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          );
        },
      },
    ],
    [deleteMutation]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="የትምህርቶች ማዕከል"
        subtitle="የሰንበት ትምህርት ቤት ኮርሶችን፣ የሰዓት መርሃ-ግብር እና መምህራንን ያስተዳድሩ"
        icon={BookOpen}
        badge={<Badge variant="gold" size="sm">{courses.length} ኮርሶች</Badge>}
        actions={
          <div className="flex items-center gap-2">
            <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800">
              <button
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded ${viewMode === 'table' ? 'bg-white dark:bg-slate-700 shadow-xs text-[var(--brand-primary)]' : 'text-slate-400'}`}
                title="የሰንጠረዥ እይታ"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('grid')}
                className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-white dark:bg-slate-700 shadow-xs text-[var(--brand-primary)]' : 'text-slate-400'}`}
                title="የካርድ እይታ"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>
            <Button variant="primary" size="sm" onClick={handleOpenCreate} className="gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              <span>+ አዲስ ኮርስ ፍጠር</span>
            </Button>
          </div>
        }
      />

      {/* Filter Row */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <Input
            icon={Search}
            placeholder="በኮርስ ስም ይፈልጉ..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-full sm:w-44">
          <Select value={studentTypeFilter} onChange={(e) => setStudentTypeFilter(e.target.value)}>
            <option value="">ሁሉም ዓይነቶች</option>
            <option value="regular">መደበኛ</option>
            <option value="distance">የርቀት</option>
          </Select>
        </div>
        <div className="w-full sm:w-40">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">ሁሉም ሁኔታዎች</option>
            <option value="Active">ንቁ</option>
            <option value="Inactive">የማይሰራ</option>
          </Select>
        </div>
      </div>

      {/* View Switching */}
      {viewMode === 'table' ? (
        <DataTable
          columns={columns}
          data={courses}
          isLoading={isLoading}
          emptyMessage="ምንም ኮርስ አልተገኘም"
          emptyIcon={BookOpen}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {courses.map((c) => (
            <Card
              key={c._id}
              variant="default"
              padding="md"
              className="hover:shadow-md transition-shadow flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-2.5">
                  <Badge variant={c.studentType === 'distance' ? 'gold' : 'approved'} size="sm">
                    {c.studentType === 'distance' ? 'የርቀት' : 'መደበኛ'}
                  </Badge>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleOpenEdit(c)}
                      className="p-1 rounded-lg text-slate-400 hover:text-[var(--brand-primary)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      title="አርም"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(c._id)}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                      title="ሰርዝ"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                  {c.name}
                </h3>
                {c.bibleTheme && (
                  <p className="text-xs text-[var(--brand-primary)] dark:text-blue-400 font-semibold mt-1">
                    📖 {c.bibleTheme}
                  </p>
                )}
                {c.schedule && (
                  <div className="mt-2 text-xs font-mono text-slate-600 dark:text-slate-300 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[var(--brand-primary)]" />
                    <span>{c.schedule}</span>
                  </div>
                )}
                {c.teacher && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 font-medium">
                    መምህር: {c.teacher?.fullName || c.teacher?.name || 'የተመደበ'}
                  </p>
                )}
                {c.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                    {c.description}
                  </p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1 font-medium">
                  <Clock className="w-3.5 h-3.5" />
                  {c.numberOfLessons || 12} ትምህርቶች
                </span>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {formatGradeAmharic(c.grade) || c.ageGroup || 'ወጣቶች'}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Course Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl p-5 sm:p-6 w-full max-w-lg space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-3">
              {editingCourse ? 'ኮርስ አርም' : 'አዲስ ኮርስ ፍጠር'}
            </h3>

            {conflictError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{conflictError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  የኮርስ ስም *
                </label>
                <Input
                  {...register('name')}
                  placeholder="ለምሳሌ፡ የነገረ መለኮት መሠረቶች"
                  error={errors.name?.message}
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  አጭር መግለጫ (አማራጭ)
                </label>
                <textarea
                  {...register('description')}
                  rows={2}
                  placeholder="የኮርሱ አጭር መግለጫ..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    የትምህርት ዓይነት
                  </label>
                  <Select {...register('studentType')}>
                    <option value="regular">መደበኛ</option>
                    <option value="distance">የርቀት</option>
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    ደረጃ (1ኛ – 12ኛ ክፍል)
                  </label>
                  <Select {...register('grade')}>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((g) => (
                      <option key={g} value={`Grade ${g}`}>
                        {g}ኛ ክፍል
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  የመጽሐፍ ቅዱስ ጭብጥ
                </label>
                <Input
                  {...register('bibleTheme')}
                  placeholder="ለምሳሌ፡ ዮሐንስ ፫፥፲፮"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  መምህር ይምረጡ
                </label>
                <Select {...register('teacher')}>
                  <option value="">መምህር ይምረጡ</option>
                  {teachers.map((t) => {
                    const teacherValue = t.userId?._id || t.userId || t._id;
                    return (
                      <option key={t._id} value={teacherValue}>
                        {t.fullName || t.name}
                      </option>
                    );
                  })}
                </Select>
              </div>

              {/* Optional Schedule Toggle */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowScheduleDetails(!showScheduleDetails)}
                  className="w-full flex items-center justify-between p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900/60 dark:hover:bg-slate-800/80 transition-colors text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  <span className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-[var(--brand-primary)]" />
                    <span>የክፍል መርሃ-ግብር እና የሰዓት ዝርዝር (አማራጭ)</span>
                  </span>
                  <span className="text-slate-400 font-bold">{showScheduleDetails ? '▲ ደብቅ' : '▼ ዘርዝር'}</span>
                </button>

                {showScheduleDetails && (
                  <div className="mt-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-3 animate-in fade-in duration-150">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">የሳምንቱ ቀን</label>
                        <Select {...register('dayOfWeek')}>
                          <option value="">አልተወሰነም / በፈለጉት ቀን</option>
                          <option value="እሑድ">እሑድ (Sunday)</option>
                          <option value="ቅዳሜ">ቅዳሜ (Saturday)</option>
                          <option value="ሰኞ">ሰኞ (Monday)</option>
                          <option value="ማክሰኞ">ማክሰኞ (Tuesday)</option>
                          <option value="ረቡዕ">ረቡዕ (Wednesday)</option>
                          <option value="ሐሙስ">ሐሙስ (Thursday)</option>
                          <option value="ዓርብ">ዓርብ (Friday)</option>
                        </Select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">ፈረቃ</label>
                        <Select {...register('shift')}>
                          <option value="">አልተወሰነም</option>
                          <option value="የቀን">የቀን (Day)</option>
                          <option value="የማታ">የማታ (Night)</option>
                        </Select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">የመጀመሪያ ሰዓት</label>
                        <Input {...register('startTime')} placeholder="ምሳሌ፡ 08:30" />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">የማብቂያ ሰዓት</label>
                        <Input {...register('endTime')} placeholder="ምሳሌ፡ 10:00" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">የትምህርት ብዛት</label>
                        <Input
                          type="number"
                          {...register('numberOfLessons')}
                          placeholder="12"
                          error={errors.numberOfLessons?.message}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-500 mb-1">ቆይታ (ደቂቃ)</label>
                        <Input
                          type="number"
                          {...register('lessonDuration')}
                          placeholder="60"
                          error={errors.lessonDuration?.message}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2.5 pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => setShowModal(false)}
                >
                  ሰርዝ
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending || isSubmitting}
                >
                  {editingCourse ? 'አሻሽል' : 'ፍጠር'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default CoursesManagement;