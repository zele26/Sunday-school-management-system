// src/features/admin/gradebookHelpers.js

export const ACADEMIC_YEARS = ['2017 ዓ.ም', '2018 ዓ.ም', '2019 ዓ.ም', '2016 ዓ.ም'];

export const SEMESTERS = [
  { value: 'First', label: '1ኛ መንፈቀ ዓመት (First Semester)' },
  { value: 'Second', label: '2ኛ መንፈቀ ዓመት (Second Semester)' },
  { value: 'Annual', label: 'ዓመታዊ (Annual)' },
];

export const SEMESTER_OPTIONS = SEMESTERS;

export const getLetterGradeStyle = (letter) => {
  if (!letter || letter === '—') {
    return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
  if (letter.startsWith('A')) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800';
  }
  if (letter.startsWith('B')) {
    return 'bg-blue-50 text-[#1657b8] border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800';
  }
  if (letter.startsWith('C')) {
    return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800';
  }
  if (letter === 'D') {
    return 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800';
  }
  return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800';
};

export const formatSourceLabel = (source) => {
  switch (source) {
    case 'online_exam':
      return '💻 ኦንላይን ፈተና';
    case 'excel_import':
      return '📊 Excel / CSV';
    case 'hybrid':
      return '🔄 ድብልቅ (Hybrid)';
    default:
      return '✍️ በእጅ የተመዘገበ';
  }
};

export const computeLetterGrade = (score) => {
  const s = Number(score) || 0;
  if (s >= 90) return 'A+';
  if (s >= 85) return 'A';
  if (s >= 80) return 'A-';
  if (s >= 75) return 'B+';
  if (s >= 70) return 'B';
  if (s >= 65) return 'B-';
  if (s >= 60) return 'C+';
  if (s >= 50) return 'C';
  if (s >= 40) return 'D';
  return 'F';
};

export const getGradeBadgeVariant = (letter) => {
  if (!letter || letter === '—') return 'neutral';
  if (letter.startsWith('A')) return 'success';
  if (letter.startsWith('B')) return 'primary';
  if (letter.startsWith('C')) return 'gold';
  if (letter === 'D') return 'warning';
  return 'danger';
};

export const formatRankBadge = (rank) => {
  if (!rank) return '—';
  if (rank === 1) return '🥇 #1';
  if (rank === 2) return '🥈 #2';
  if (rank === 3) return '🥉 #3';
  return `#${rank}`;
};

const escapeCsv = (v) => {
  const str = String(v ?? '').replace(/"/g, '""');
  return /[",\n\r]/.test(str) ? `"${str}"` : str;
};

const triggerCsvDownload = (filename, headers, rows) => {
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

/**
 * Download a pre-filled Excel-compatible CSV template containing the actual students of the selected class.
 */
export const downloadGradeTemplateCsv = ({ grade = '', courseName = '', roster = [] }) => {
  const headers = [
    'StudentID',
    'StudentName',
    'Assignment',
    'Quiz',
    'MidExam',
    'FinalExam',
    'Participation',
    'Attendance',
    'Remarks',
  ];

  const rows = roster.map((row) => [
    row.student?.studentId || '',
    row.student?.fullName || '',
    row.record?.assignmentScore ?? 0,
    row.record?.quizScore ?? 0,
    row.record?.midExamScore ?? 0,
    row.record?.finalExamScore ?? 0,
    row.record?.participationScore ?? 0,
    row.record?.attendanceScore ?? 0,
    row.record?.remarks || '',
  ]);

  const safeCourse = String(courseName || 'Course').replace(/[^\w\u1200-\u137F-]+/g, '_').slice(0, 35);
  const safeGrade = String(grade || 'Class').replace(/[^\w\u1200-\u137F-]+/g, '_');
  triggerCsvDownload(`${safeGrade}_${safeCourse}_Grade_Template.csv`, headers, rows);
};

/**
 * Export full class standings (all courses + Total + Average + Letter Grade + Rank) to Excel/CSV.
 */
export const exportClassStandingsCsv = ({
  grade = '',
  academicYear = '',
  semester = '',
  courses = [],
  standings = [],
}) => {
  const headers = [
    'ደረጃ (Rank)',
    'የተማሪ መለያ (ID)',
    'የተማሪ ስም (Student Name)',
    ...courses.map((c) => c.name || 'Course'),
    'ጠቅላላ (Total)',
    'አማካይ (Avg %)',
    'ደረጃ (Grade)',
    'ውጤት (Status)',
  ];

  const rows = standings.map((s) => [
    s.rank || '—',
    s.student?.studentId || '',
    s.student?.fullName || '',
    ...courses.map((c) => {
      const sc = s.courseScores?.[String(c._id)];
      return sc ? sc.totalScore : '';
    }),
    s.coursesTaken > 0 ? s.totalSum : '',
    s.coursesTaken > 0 ? `${s.average}%` : '',
    s.overallGrade || '—',
    s.status === 'Pass' ? 'አልፏል (Pass)' : s.status === 'Fail' ? 'አላለፈም (Fail)' : 'ያልተሞላ',
  ]);

  const safeGrade = String(grade || 'Class').replace(/[^\w\u1200-\u137F-]+/g, '_');
  triggerCsvDownload(`${safeGrade}_${semester}_${academicYear}_Standings.csv`, headers, rows);
};

/**
 * Split a single CSV/TSV line respecting quoted commas.
 */
const splitLine = (line, delimiter) => {
  if (delimiter === '\t') return line.split('\t').map((c) => c.trim());
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
};

const toNum = (val) => {
  const n = Number(String(val ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) && !Number.isNaN(n) ? Math.min(100, Math.max(0, n)) : 0;
};

/**
 * Parse uploaded CSV or pasted Excel/Google Sheets text into structured grade entries.
 * Flexibly matches columns whether full breakdown (Assignment, Quiz, Mid, Final...) OR simple 1-column Score!
 */
export const parseGradeSpreadsheetText = (rawText) => {
  if (!rawText || !rawText.trim()) return [];
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  // Auto-detect delimiter (Tab for Excel paste, Semicolon or Comma for CSV)
  const firstLine = lines[0];
  const delimiter = firstLine.includes('\t')
    ? '\t'
    : firstLine.split(';').length > firstLine.split(',').length
    ? ';'
    : ',';

  const firstCells = splitLine(firstLine, delimiter).map((c) => c.toLowerCase());
  const hasHeader = firstCells.some((h) =>
    /(student|name|id|score|quiz|mid|final|assign|total|ስም|መለያ|ውጤት|ፈተና)/i.test(h)
  );

  let colMap = {
    studentCode: 0,
    studentName: 1,
    assignmentScore: 2,
    quizScore: 3,
    midExamScore: 4,
    finalExamScore: 5,
    participationScore: 6,
    attendanceScore: 7,
    remarks: 8,
    totalScore: -1,
    phone: -1,
  };

  if (hasHeader) {
    const findIdx = (regex) => firstCells.findIndex((h) => regex.test(h));
    colMap = {
      studentCode: findIdx(/^(student.?id|id|code|መለያ)/i),
      studentName: findIdx(/(name|full.?name|student.?name|ስም)/i),
      phone: findIdx(/(phone|mobile|ስልክ)/i),
      assignmentScore: findIdx(/(assign|hw|home|የቤት|አሳይመንት)/i),
      quizScore: findIdx(/(quiz|test|ኩዊዝ|ሳምንታዊ)/i),
      midExamScore: findIdx(/(mid|ግማሽ)/i),
      finalExamScore: findIdx(/(final|ማጠቃለያ)/i),
      participationScore: findIdx(/(partic|ተሳትፎ)/i),
      attendanceScore: findIdx(/(attend|መገኘት|ተገኝነት)/i),
      totalScore: findIdx(/^(total|score|result|mark|ውጤት|ጠቅላላ|ነጥብ)/i),
      remarks: findIdx(/(remark|note|comment|አስተያየት)/i),
    };
  }

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const parsed = [];

  for (const line of dataLines) {
    const cells = splitLine(line, delimiter);
    if (cells.every((c) => !c)) continue;

    const studentCode = colMap.studentCode >= 0 ? cells[colMap.studentCode] || '' : '';
    const studentName = colMap.studentName >= 0 ? cells[colMap.studentName] || '' : '';
    const phone = colMap.phone >= 0 ? cells[colMap.phone] || '' : '';

    if (!studentCode && !studentName && !phone) continue;

    const hasBreakdownCols =
      colMap.assignmentScore >= 0 ||
      colMap.quizScore >= 0 ||
      colMap.midExamScore >= 0 ||
      colMap.finalExamScore >= 0 ||
      colMap.participationScore >= 0 ||
      colMap.attendanceScore >= 0;

    if (hasBreakdownCols) {
      const assignmentScore = colMap.assignmentScore >= 0 ? toNum(cells[colMap.assignmentScore]) : 0;
      const quizScore = colMap.quizScore >= 0 ? toNum(cells[colMap.quizScore]) : 0;
      const midExamScore = colMap.midExamScore >= 0 ? toNum(cells[colMap.midExamScore]) : 0;
      const finalExamScore = colMap.finalExamScore >= 0 ? toNum(cells[colMap.finalExamScore]) : 0;
      const participationScore = colMap.participationScore >= 0 ? toNum(cells[colMap.participationScore]) : 0;
      const attendanceScore = colMap.attendanceScore >= 0 ? toNum(cells[colMap.attendanceScore]) : 0;
      const total = Math.min(
        100,
        Number((assignmentScore + quizScore + midExamScore + finalExamScore + participationScore + attendanceScore).toFixed(2))
      );

      parsed.push({
        studentCode,
        studentName,
        phone,
        assignmentScore,
        quizScore,
        midExamScore,
        finalExamScore,
        participationScore,
        attendanceScore,
        totalScore: total,
        letterGrade: computeLetterGrade(total),
        remarks: colMap.remarks >= 0 ? cells[colMap.remarks] || '' : '',
      });
    } else {
      // Simple 2- or 3-column sheet: [ID/Name, Score] or [ID, Name, Score]
      const scoreVal =
        colMap.totalScore >= 0
          ? toNum(cells[colMap.totalScore])
          : toNum(cells[cells.length - 1]);
      parsed.push({
        studentCode,
        studentName,
        phone,
        totalScore: scoreVal,
        letterGrade: computeLetterGrade(scoreVal),
        remarks: colMap.remarks >= 0 ? cells[colMap.remarks] || '' : '',
      });
    }
  }

  return parsed;
};
