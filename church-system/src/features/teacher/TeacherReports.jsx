// src/features/teacher/TeacherReports.jsx
'use client';

import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText, Printer, Download, RefreshCw, AlertTriangle } from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { formatEthiopianDate, getEthiopianLocalDateString } from '../../utils/ethiopianDate';
import { formatGradeAmharic } from '../../constants/registrationOptions';
import { toast } from '../../utils/toast';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button } from '../../components/ui';

const csvCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

const downloadCsvFile = (headers, rows, filename) => {
  const csv = '\uFEFF' + [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

const TeacherReports = () => {
  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [summaries, setSummaries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exportingLogs, setExportingLogs] = useState(false);

  const loadData = async (courseId = selectedCourseId) => {
    setLoading(true);
    try {
      const url = courseId
        ? `/api/teacher/attendance-summary?courseId=${encodeURIComponent(courseId)}`
        : '/api/teacher/attendance-summary';
      const res = await apiFetch(url);
      if (res.ok) {
        const data = await res.json();
        setSummaries(Array.isArray(data) ? data : []);
      }
    } catch {
      toast.error('የሪፖርት መረጃ መጫን አልተቻለም');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch('/api/teacher/my-courses');
        if (res.ok && active) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data.courses || [];
          setCourses(list);
        }
      } catch {}
      if (active) loadData('');
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleCourseChange = (e) => {
    const val = e.target.value;
    setSelectedCourseId(val);
    loadData(val);
  };

  const handleDownloadSummaryCSV = () => {
    const flatRows = [];
    summaries.forEach((course) => {
      (course.students || []).forEach((s) => {
        flatRows.push([
          course.courseName || '—',
          formatGradeAmharic(course.grade || s.grade),
          s.studentCode || '—',
          s.studentName || '—',
          s.present ?? 0,
          s.late ?? 0,
          s.excused ?? 0,
          s.absent ?? 0,
          s.totalClasses ?? 0,
          s.attendanceRate !== null && s.attendanceRate !== undefined ? `${s.attendanceRate}%` : '—',
          s.isAtRisk ? 'አሳሳቢ (<75%)' : 'ጥሩ',
        ]);
      });
    });

    if (flatRows.length === 0) {
      toast.info('የሚወርድ የመገኘት ማጠቃለያ የለም');
      return;
    }

    const headers = [
      'ኮርስ',
      'ክፍል',
      'የተማሪ መለያ',
      'የተማሪ ስም',
      'ተገኝቷል (Present)',
      'ዘግይቷል (Late)',
      'በፈቃድ (Excused)',
      'አልተገኘም (Absent)',
      'ጠቅላላ ክፍለ-ጊዜ',
      'የመገኘት ምጣኔ (%)',
      'ደረጃ',
    ];
    downloadCsvFile(headers, flatRows, `teacher-attendance-summary-${getEthiopianLocalDateString()}.csv`);
    toast.success('የመገኘት ማጠቃለያ Excel/CSV ወርዷል!');
  };

  const handleDownloadDetailedLogsCSV = async () => {
    setExportingLogs(true);
    try {
      const params = new URLSearchParams();
      if (selectedCourseId) params.append('courseId', selectedCourseId);
      if (startDate) params.append('startDate', startDate);
      if (endDate) params.append('endDate', endDate);
      const res = await apiFetch(`/api/teacher/attendance?${params.toString()}`);
      if (!res.ok) {
        toast.error('ዝርዝር መዝገቦችን ማምጣት አልተቻለም');
        return;
      }
      const list = await res.json();
      if (!Array.isArray(list) || list.length === 0) {
        toast.info('በተመረጠው መስፈርት ምንም የመገኘት መዝገብ የለም');
        return;
      }

      const headers = ['ቀን', 'ኮርስ / ክፍለ-ጊዜ', 'ክፍል', 'የተማሪ መለያ', 'ተማሪ', 'ሁኔታ', 'ማስታወሻ'];
      const rows = list.map((r) => [
        formatEthiopianDate(r.date),
        r.sessionId?.title || r.course?.name || r.courseName || '—',
        formatGradeAmharic(r.student?.grade || r.grade),
        r.student?.studentId || '—',
        r.student
          ? [r.student.firstName, r.student.middleName, r.student.lastName].filter(Boolean).join(' ')
          : r.studentName || '—',
        r.status || '—',
        r.excuseReason || r.note || '',
      ]);
      downloadCsvFile(headers, rows, `teacher-attendance-logs-${getEthiopianLocalDateString()}.csv`);
      toast.success(`${list.length} የመገኘት መዝገቦች በExcel/CSV ወርደዋል!`);
    } catch {
      toast.error('የኔትወርክ ስህተት አጋጥሟል');
    } finally {
      setExportingLogs(false);
    }
  };

  return (
    <Card variant="default" padding="lg" className="space-y-6">
      <CardHeader className="pb-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle>የመምህራን ሪፖርት (Teacher Reports)</CardTitle>
          <CardDescription>የክፍል መገኘት ማጠቃለያ እና ዝርዝር ሪፖርቶችን በExcel/CSV ወይም በPDF ያውጡ።</CardDescription>
        </div>
        <Button variant="neutral" size="sm" onClick={() => loadData(selectedCourseId)} className="flex items-center gap-1.5 self-start sm:self-auto">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>አድስ</span>
        </Button>
      </CardHeader>

      <CardContent className="space-y-5 p-0">
        {/* Simple Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 print:hidden">
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">ኮርስ</label>
            <select
              value={selectedCourseId}
              onChange={handleCourseChange}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white"
            >
              <option value="">ሁሉም ኮርሶቼ</option>
              {courses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} {c.grade ? `(${formatGradeAmharic(c.grade)})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">ከቀን (ለዝርዝር መዝገብ)</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">እስከ ቀን (ለዝርዝር መዝገብ)</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-white"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap gap-3 print:hidden">
          <Button
            variant="default"
            size="sm"
            onClick={handleDownloadSummaryCSV}
            disabled={loading || summaries.length === 0}
            className="flex items-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>የመገኘት ማጠቃለያ (Excel / CSV)</span>
          </Button>
          <Button
            variant="neutral"
            size="sm"
            onClick={handleDownloadDetailedLogsCSV}
            disabled={exportingLogs}
            className="flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>{exportingLogs ? 'በማውረድ ላይ...' : 'ዝርዝር የቀን መዝገብ (Excel / CSV)'}</span>
          </Button>
          <Button
            variant="neutral"
            size="sm"
            onClick={() => window.print()}
            disabled={loading || summaries.length === 0}
            className="flex items-center gap-2"
          >
            <Printer className="w-4 h-4" />
            <span>አትም / PDF</span>
          </Button>
        </div>

        {/* Live Course Attendance Preview */}
        {loading ? (
          <div className="py-10 text-center text-xs font-semibold text-slate-500">ሪፖርት በመጫን ላይ...</div>
        ) : summaries.length === 0 ? (
          <div className="py-10 text-center text-xs font-semibold text-slate-500">
            ምንም የተመደበ ኮርስ ወይም የመገኘት ሪፖርት አልተገኘም።
          </div>
        ) : (
          <div className="space-y-5">
            {summaries.map((course) => (
              <div key={course.courseId} className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#1657b8]" />
                      <span>{course.courseName}</span>
                      {course.grade && (
                        <span className="text-xs font-bold text-slate-500">({formatGradeAmharic(course.grade)})</span>
                      )}
                    </h4>
                  </div>
                  <div className="flex items-center gap-3 text-xs font-bold">
                    <span className="text-slate-600 dark:text-slate-300">ክፍለ-ጊዜዎች፦ {course.totalClasses}</span>
                    <span className="text-emerald-600 dark:text-emerald-400">አማካይ፦ {course.averageRate}%</span>
                    {course.atRiskCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>አሳሳቢ (&lt;75%)፦ {course.atRiskCount}</span>
                      </span>
                    )}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">መለያ</th>
                        <th className="py-2.5 px-3 font-bold">ተማሪ</th>
                        <th className="py-2.5 px-3 font-bold text-center">ተገኝቷል</th>
                        <th className="py-2.5 px-3 font-bold text-center">ዘግይቷል</th>
                        <th className="py-2.5 px-3 font-bold text-center">በፈቃድ</th>
                        <th className="py-2.5 px-3 font-bold text-center">አልተገኘም</th>
                        <th className="py-2.5 px-3 font-bold text-right">ምጣኔ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {(course.students || []).map((s) => (
                        <tr key={s.studentId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 font-mono text-slate-500">{s.studentCode || '—'}</td>
                          <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">{s.studentName}</td>
                          <td className="py-2 px-3 text-center font-semibold text-emerald-600">{s.present}</td>
                          <td className="py-2 px-3 text-center font-semibold text-amber-600">{s.late}</td>
                          <td className="py-2 px-3 text-center font-semibold text-blue-600">{s.excused}</td>
                          <td className="py-2 px-3 text-center font-semibold text-rose-600">{s.absent}</td>
                          <td className="py-2 px-3 text-right font-black">
                            <span
                              className={
                                s.attendanceRate === null
                                  ? 'text-slate-400'
                                  : s.attendanceRate >= 85
                                    ? 'text-emerald-600'
                                    : s.attendanceRate >= 75
                                      ? 'text-amber-600'
                                      : 'text-rose-600'
                              }
                            >
                              {s.attendanceRate !== null ? `${s.attendanceRate}%` : '—'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default TeacherReports;
