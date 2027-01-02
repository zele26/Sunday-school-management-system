'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, FileText, ClipboardCheck, ArrowRight, Calendar, Trophy, User } from 'lucide-react';
import { Badge } from '../../components/ui';
import { apiFetch } from '../../api/apiClient';
import { useMyEnrolledCourses } from '../../hooks/queries/useStudentPortal';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { formatRankBadge, getLetterGradeStyle } from '../admin/gradebookHelpers';

const COURSE_ACCENTS = [
  { bar: 'from-[#1657b8] to-sky-500', iconBg: 'bg-blue-50 dark:bg-blue-950/50 text-[#1657b8] dark:text-blue-400' },
  { bar: 'from-emerald-500 to-teal-500', iconBg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400' },
  { bar: 'from-indigo-500 to-violet-500', iconBg: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400' },
  { bar: 'from-amber-500 to-orange-500', iconBg: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400' },
  { bar: 'from-rose-500 to-pink-500', iconBg: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400' },
  { bar: 'from-cyan-500 to-blue-500', iconBg: 'bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400' },
];

const StudentCourses = () => {
  const { data: courses = [], isLoading } = useMyEnrolledCourses();
  const [resources, setResources] = useState([]);
  const [exams, setExams] = useState([]);
  const [reportCard, setReportCard] = useState(null);

  useEffect(() => {
    let mounted = true;
    Promise.allSettled([
      apiFetch('/api/resources/student/my'),
      apiFetch('/api/quizzes'),
      apiFetch('/api/gradebook/my-report-card'),
    ]).then(async ([resResult, examResult, gradeResult]) => {
      if (!mounted) return;
      if (resResult.status === 'fulfilled' && resResult.value.ok) {
        const data = await resResult.value.json().catch(() => []);
        if (mounted && Array.isArray(data)) setResources(data);
      }
      if (examResult.status === 'fulfilled' && examResult.value.ok) {
        const data = await examResult.value.json().catch(() => []);
        if (mounted && Array.isArray(data)) setExams(data);
      }
      if (gradeResult.status === 'fulfilled' && gradeResult.value.ok) {
        const data = await gradeResult.value.json().catch(() => null);
        if (mounted && data) setReportCard(data);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const gradeByCourse = useMemo(() => {
    const map = {};
    for (const c of reportCard?.courses || []) {
      const cId = String(c.course?._id || c.course || '');
      if (cId) map[cId] = c;
    }
    return map;
  }, [reportCard]);

  const resourceCountByCourse = useMemo(() => {
    const map = {};
    for (const r of resources) {
      const cId = String(r.course?._id || r.course || '');
      if (cId) {
        map[cId] = (map[cId] || 0) + 1;
      }
    }
    return map;
  }, [resources]);

  const pendingExamsCount = useMemo(
    () => exams.filter((e) => e.canTake && (e.myAttempts || 0) === 0).length,
    [exams]
  );

  return (
    <div className="space-y-6 font-sans">
      {/* Clean Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <h2 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight">
            የተመዘገቡባቸው ትምህርቶች
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            ለክፍልዎ የተመደቡ ትምህርቶች፣ ማቴሪያሎች እና የኮርስ ውጤቶች።
          </p>
        </div>
        <Badge variant="primary" size="md">
          {courses.length} ትምህርቶች
        </Badge>
      </div>

      {/* Airy, Modern Quick-Nav Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link
          to="/dashboard/resources"
          className="group flex items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-md hover:border-[#1657b8]/40 transition-all"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-[#1657b8] dark:text-blue-400 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-extrabold text-sm text-slate-900 dark:text-white leading-tight">
                የመማሪያ ማቴሪያሎች
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {resources.length} ማቴሪያሎች
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1657b8] group-hover:translate-x-0.5 transition-all shrink-0" />
        </Link>

        <Link
          to="/dashboard/exams"
          className="group flex items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-md hover:border-amber-400/60 transition-all"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-extrabold text-sm text-slate-900 dark:text-white leading-tight">
                የክፍሌ ፈተናዎች
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {pendingExamsCount > 0
                  ? `${pendingExamsCount} አዲስ ፈተና አለ`
                  : `${exams.length} ፈተናዎች`}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-600 group-hover:translate-x-0.5 transition-all shrink-0" />
        </Link>

        <Link
          to="/dashboard/results"
          className="group flex items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-md hover:border-emerald-400/60 transition-all"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-extrabold text-sm text-slate-900 dark:text-white leading-tight">
                ውጤቶችና ደረጃ
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {reportCard?.summary?.courseCount > 0
                  ? `${reportCard.summary.classRank ? `${formatRankBadge(reportCard.summary.classRank)} · ` : ''}አማካይ ${reportCard.summary.average}%`
                  : 'ሪፖርት ካርድ ይመልከቱ'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition-all shrink-0" />
        </Link>
      </div>

      {/* Courses Grid */}
      {isLoading ? (
        <div className="py-16 text-center text-slate-400">
          <div className="w-8 h-8 border-4 border-[#1657b8] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <p className="text-sm font-medium">ኮርሶች በመጫን ላይ ናቸው...</p>
        </div>
      ) : courses.length === 0 ? (
        <div className="py-14 text-center text-slate-400 bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 p-8 space-y-2">
          <BookOpen className="w-11 h-11 mx-auto opacity-35 text-[#1657b8]" />
          <p className="text-base font-bold text-slate-700 dark:text-slate-300">
            ለክፍልዎ የተመደበ ኮርስ እስካሁን የለም
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            አስተዳዳሪዎች ለክፍልዎ ኮርሶችን ሲጨምሩ እዚህ ወዲያውኑ ይታያሉ።
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {courses.map((c, idx) => {
            const cId = String(c._id || c.id || '');
            const cName = c.name || c.title || 'ኮርስ';
            const courseResCount = resourceCountByCourse[cId] || 0;
            const cg = gradeByCourse[cId];
            const accent = COURSE_ACCENTS[idx % COURSE_ACCENTS.length];
            const cGrades = Array.isArray(c.grades) && c.grades.length > 0 ? c.grades : c.grade ? [c.grade] : [];
            const scheduleText =
              c.schedule ||
              (c.dayOfWeek && c.startTime ? `${c.dayOfWeek} ${c.startTime}${c.endTime ? `-${c.endTime}` : ''}` : null);

            return (
              <div
                key={cId}
                className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 overflow-hidden flex flex-col justify-between"
              >
                <div className={`h-1.5 w-full bg-gradient-to-r ${accent.bar}`} />

                <div className="p-5 flex-1 flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className={`w-11 h-11 rounded-xl ${accent.iconBg} flex items-center justify-center shrink-0`}>
                      <BookOpen className="w-5 h-5" />
                    </div>

                    {cg ? (
                      <Link
                        to="/dashboard/results"
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${getLetterGradeStyle(cg.letterGrade)}`}
                        title="የኮርሱ ውጤት እና ደረጃ"
                      >
                        <span>{cg.totalScore}%</span>
                        <span>({cg.letterGrade})</span>
                        {cg.courseRank && <span>· {formatRankBadge(cg.courseRank)}</span>}
                      </Link>
                    ) : cGrades.length > 0 ? (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {formatGradeAmharic(cGrades[0])}
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <h3 className="font-extrabold text-base text-slate-900 dark:text-white group-hover:text-[#1657b8] dark:group-hover:text-blue-400 transition-colors leading-snug">
                      {cName}
                    </h3>
                    {c.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {c.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-auto space-y-1.5 pt-2 text-xs text-slate-500 dark:text-slate-400">
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate font-medium text-slate-700 dark:text-slate-300">
                        {c.teacher?.fullName || c.teacherName || 'መምህር'}
                      </span>
                    </div>
                    {scheduleText && (
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{scheduleText}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Clean, Balanced Footer */}
                <div className="px-5 py-3.5 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                  <Link
                    to={`/dashboard/resources?courseId=${encodeURIComponent(cId)}&courseName=${encodeURIComponent(cName)}`}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-colors ${
                      courseResCount > 0
                        ? 'bg-[#1657b8] hover:bg-[#124796] text-white'
                        : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>ማቴሪያሎች ({courseResCount})</span>
                  </Link>
                  <Link
                    to="/dashboard/exams"
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#1657b8]/50 hover:text-[#1657b8] text-xs font-bold transition-colors shrink-0"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>ፈተና</span>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StudentCourses;
