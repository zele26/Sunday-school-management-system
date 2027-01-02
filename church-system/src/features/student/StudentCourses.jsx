'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, FileText, ClipboardCheck, ArrowRight, Calendar, Trophy } from 'lucide-react';
import { Badge, Card } from '../../components/ui';
import { apiFetch } from '../../api/apiClient';
import { useMyEnrolledCourses } from '../../hooks/queries/useStudentPortal';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { formatRankBadge, getLetterGradeStyle } from '../admin/gradebookHelpers';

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

  // Count resources strictly linked to each specific course (never bleed general grade resources into every course!)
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

  const generalResourcesCount = useMemo(
    () => resources.filter((r) => !(r.course?._id || r.course)).length,
    [resources]
  );

  const pendingExamsCount = useMemo(
    () => exams.filter((e) => e.canTake && (e.myAttempts || 0) === 0).length,
    [exams]
  );

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-800 dark:text-white tracking-tight">
            📚 የተመዘገቡባቸው ትምህርቶች
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            ለክፍልዎ የተመደቡ የነገረ መለኮት፣ የመጽሐፍ ቅዱስና የቤተክርስቲያን ታሪክ ኮርሶች።
          </p>
        </div>
        <Badge variant="gold" size="md">
          {courses.length} ትምህርቶች
        </Badge>
      </div>

      {/* Clear Top Quick-Access Hub: General Grade Resources, Exams & Grades/Rank */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Link
          to="/dashboard/resources"
          className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-gradient-to-r from-[#0f3470] to-[#1657b8] text-white shadow-sm hover:shadow-md transition-all group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <p className="font-extrabold text-sm leading-tight">
                የመማሪያ ማቴሪያሎች
              </p>
              <p className="text-[11px] text-blue-100 mt-0.5">
                {resources.length} ጠቅላላ ({generalResourcesCount} የክፍል)
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </Link>

        <Link
          to="/dashboard/exams"
          className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-400 text-slate-950 shadow-sm hover:shadow-md transition-all group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-950/10 flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-5 h-5 text-slate-950" />
            </div>
            <div className="min-w-0">
              <p className="font-extrabold text-sm leading-tight">
                የክፍሌ ፈተናዎች (Exams)
              </p>
              <p className="text-[11px] text-slate-900/80 font-semibold mt-0.5">
                {pendingExamsCount > 0
                  ? `${pendingExamsCount} አዲስ የሚወሰድ ፈተና`
                  : `${exams.length} የተመደቡ ፈተናዎች`}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </Link>

        <Link
          to="/dashboard/results"
          className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm hover:shadow-md transition-all group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <p className="font-extrabold text-sm leading-tight">
                የኮርስ ውጤቶችና ደረጃ
              </p>
              <p className="text-[11px] text-emerald-100 mt-0.5">
                {reportCard?.summary?.courseCount > 0
                  ? `${reportCard.summary.classRank ? `${formatRankBadge(reportCard.summary.classRank)} ከ ${reportCard.summary.classOutOf} · ` : ''}አማካይ ${reportCard.summary.average}%`
                  : 'የሪፖርት ካርድ እና ደረጃ ይመልከቱ'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </Link>
      </div>

      {isLoading ? (
        <div className="py-16 text-center text-slate-400">
          <div className="w-8 h-8 border-4 border-[#1657b8] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          <p className="text-sm font-medium">ኮርሶች በመጫን ላይ ናቸው...</p>
        </div>
      ) : courses.length === 0 ? (
        <div className="py-14 text-center text-slate-400 bg-slate-50 dark:bg-slate-900 rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 p-8 space-y-3">
          <BookOpen className="w-12 h-12 mx-auto opacity-40 text-[#1657b8]" />
          <p className="text-base font-bold text-slate-700 dark:text-slate-300">
            ለክፍልዎ የተመደበ ኮርስ እስካሁን የለም
          </p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            አስተዳዳሪዎች ለክፍልዎ ኮርሶችን ሲጨምሩ እዚህ ወዲያውኑ ይታያሉ። ከላይ ባለው «ሁሉም የመማሪያ ማቴሪያሎች» ቁልፍ የክፍልዎን ማቴሪያሎች ማግኘት ይችላሉ።
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {courses.map((c) => {
            const cId = String(c._id || c.id || '');
            const cName = c.name || c.title || 'ኮርስ';
            const courseResCount = resourceCountByCourse[cId] || 0;
            const scheduleText =
              c.schedule ||
              (c.dayOfWeek && c.startTime ? `${c.dayOfWeek} ${c.startTime}${c.endTime ? `-${c.endTime}` : ''}` : null);

            return (
              <Card
                key={cId}
                variant="default"
                padding="lg"
                className="hover:shadow-md transition-all flex flex-col justify-between space-y-4 group relative overflow-hidden"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-11 h-11 bg-blue-50 dark:bg-blue-950/50 text-[#1657b8] dark:text-blue-400 border border-blue-100 dark:border-blue-900/50 rounded-2xl flex items-center justify-center text-xl font-bold shrink-0">
                        📖
                      </span>
                      <div className="min-w-0">
                        <h3 className="font-extrabold text-base text-slate-900 dark:text-white group-hover:text-[#1657b8] dark:group-hover:text-blue-400 transition-colors leading-snug">
                          {cName}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          {(() => {
                            const cGrades = Array.isArray(c.grades) && c.grades.length > 0 ? c.grades : c.grade ? [c.grade] : [];
                            return cGrades.length > 0 ? (
                              <span className="text-[11px] font-bold text-[#1657b8] dark:text-blue-400">
                                🏫 {cGrades.map(formatGradeAmharic).join('፣ ')}
                              </span>
                            ) : null;
                          })()}
                          {c.code && (
                            <span className="text-[11px] font-mono text-slate-400">
                              • {c.code}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {(() => {
                      const cg = gradeByCourse[cId];
                      if (!cg) {
                        return (
                          <Badge variant="approved" size="xs">
                            ንቁ
                          </Badge>
                        );
                      }
                      return (
                        <Link
                          to="/dashboard/results"
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-extrabold border ${getLetterGradeStyle(cg.letterGrade)}`}
                          title="የኮርሱ ውጤት እና ደረጃ"
                        >
                          <span>{cg.totalScore}%</span>
                          <span>({cg.letterGrade})</span>
                          {cg.courseRank && (
                            <span className="opacity-85">· {formatRankBadge(cg.courseRank)}</span>
                          )}
                        </Link>
                      );
                    })()}
                  </div>

                  {c.bibleTheme && (
                    <div className="p-2.5 bg-amber-50/70 dark:bg-amber-950/30 rounded-xl text-xs text-amber-900 dark:text-amber-200 border border-amber-100 dark:border-amber-800/40 flex items-start gap-2">
                      <span>✝️</span>
                      <div>
                        <span className="font-bold">ጭብጥ: </span>
                        <span>{c.bibleTheme}</span>
                      </div>
                    </div>
                  )}

                  {c.description && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                      {c.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <span className="font-semibold text-slate-400">መምህር: </span>
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {c.teacher?.fullName || c.teacherName || 'ሊቀ ማእምራን'}
                      </span>
                    </div>
                    {scheduleText && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium">
                        <Calendar className="w-3.5 h-3.5 text-[#1657b8]" />
                        {scheduleText}
                      </span>
                    )}
                  </div>
                </div>

                {/* Course-Specific Action Buttons */}
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <Link
                    to={`/dashboard/resources?courseId=${encodeURIComponent(cId)}&courseName=${encodeURIComponent(cName)}`}
                    className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold text-center transition-colors border ${
                      courseResCount > 0
                        ? 'bg-[#1657b8] hover:bg-[#124796] text-white border-[#1657b8]'
                        : 'bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    📄 የኮርሱ ማቴሪያሎች ({courseResCount})
                  </Link>
                  <Link
                    to="/dashboard/exams"
                    className="py-2.5 px-3.5 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl text-xs font-bold text-center shadow-2xs transition-colors shrink-0"
                  >
                    📝 ፈተናዎች
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default StudentCourses;
