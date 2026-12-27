'use client';

import React, { useState, useEffect } from 'react';
import { 
  FileText, 
  Download, 
  Search, 
  User, 
  GraduationCap, 
  BookOpen, 
  Calendar, 
  Clock, 
  CheckCircle2, 
  XCircle,
  TrendingUp,
  Award,
  Users,
  Printer,
  Phone,
  Mail,
  Building,
  Layers,
  ChevronRight,
  Edit2,
  Check,
  X,
  Send,
  AlertTriangle,
  BarChart3
} from 'lucide-react';
import { apiFetch } from '../../api/apiClient';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Select } from '../../components/ui/Select';
import { Input } from '../../components/ui/Input';
import { toast } from '../../utils/toast';
import { formatEthiopianDate, getEthiopianLocalDateString } from '../../utils/ethiopianDate';
import { formatGradeAmharic, GRADE_FILTER_OPTIONS } from '../../constants/registrationOptions';

// ─── CSV helpers & Exporter with UTF-8 BOM ───────────────────────────
const escapeCSV = (val) => {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
};

const downloadCSV = (csvString, filename) => {
  // Prepend UTF-8 BOM (\uFEFF) so Excel natively detects UTF-8 encoding and renders Amharic cleanly
  const blob = new Blob(['\uFEFF' + csvString], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

const generateCSV = (data, reportType) => {
  const churchHeader = [
    '"ማህደረ ስብሐት ቅድስት ልደታ ለማርያም ደብረ መድኃኒት መድኃኔዓለም ቤተክርስቲያን — ተክለ ሳዊሮስ ሰንበት ት/ቤት"',
    '"የሰንበት ትምህርት ቤት አስተዳደር ስርዓት (Sunday School Management System)"',
    `"የተዘጋጀበት ቀን:",${escapeCSV(formatEthiopianDate(new Date()) + ' (' + new Date().toLocaleDateString() + ')')}`,
    `"የተዘጋጀው በ:",${escapeCSV('የሰንበት ት/ቤት አስተዳደር (Admin)')}`,
    '""'
  ];

  switch (reportType) {
    case 'student': {
      const { student, summary = {}, courseSummaries = [], attendanceHistory = [] } = data;
      const studentTypeLabel = student.studentType === 'distance' ? 'የርቀት (Distance)' : student.studentType === 'adult' ? 'የአዋቂ (Adult)' : 'መደበኛ (Regular)';
      const shiftLabel = student.shift === 'night' ? 'የማታ (Night)' : student.shift === 'morning' ? 'የጠዋት (Morning)' : 'የሳምንት መጨረሻ (Weekend)';

      const rows = [
        ...churchHeader,
        '"=== የተማሪው መረጃ (STUDENT PROFILE) ==="',
        `"ሙሉ ስም:",${escapeCSV(student.fullName)},"የተማሪ መለያ ቁጥር (ID):",${escapeCSV(student.studentId || '—')}`,
        `"የክፍል ደረጃ:",${escapeCSV(formatGradeAmharic(student.grade))},"የትምህርት ዓይነት:",${escapeCSV(studentTypeLabel)}`,
        `"ፈረቃ (Shift):",${escapeCSV(shiftLabel)},"ስልክ ቁጥር:",${escapeCSV(student.phone || '—')}`,
        `"ኢሜይል:",${escapeCSV(student.email || '—')}`,
        '""',
        '"=== አጠቃላይ የመገኘት ማጠቃለያ (ATTENDANCE KPI SUMMARY) ==="',
        `"የተመዘገበባቸው ኮርሶች ብዛት:",${summary.totalCourses ?? courseSummaries.length}`,
        `"አጠቃላይ የተካሄዱ ክፍለ-ጊዜዎች:",${summary.totalSessions ?? 0}`,
        `"የተገኘባቸው ክፍለ-ጊዜዎች:",${summary.totalAttended ?? 0}`,
        `"ያመለጠው / የቀረበት:",${summary.totalMissed ?? 0}`,
        `"አጠቃላይ የመገኘት ምጣኔ:",${escapeCSV((summary.overallRate ?? 0) + '%')}`,
        `"የመገኘት ደረጃ:",${escapeCSV((summary.overallRate ?? 0) >= 80 ? 'በጣም ጥሩ (Excellent)' : (summary.overallRate ?? 0) >= 60 ? 'ጥሩ (Good)' : 'ማሻሻያ የሚያስፈልገው (Needs Improvement)')}`,
        '""',
        '"=== የኮርሶች ዝርዝር ማጠቃለያ (COURSES BREAKDOWN) ==="',
        '"ተ.ቁ","የኮርስ ኮድ","የኮርስ ስም","መምህር","ክፍል","የተካሄደ ክፍለ ጊዜ","የተገኘበት","የቀረበት","የመገኘት ምጣኔ %","ሁኔታ"'
      ];

      courseSummaries.forEach((c, idx) => {
        const rate = c.rate ?? (c.totalSessions > 0 ? Math.round((c.attended / c.totalSessions) * 100) : 0);
        const statusText = rate >= 80 ? 'በጣም ጥሩ' : rate >= 60 ? 'ጥሩ' : 'ዝቅተኛ';
        rows.push([
          idx + 1,
          escapeCSV(c.courseCode || '—'),
          escapeCSV(c.courseName || '—'),
          escapeCSV(c.teacherName || '—'),
          escapeCSV(formatGradeAmharic(c.grade)),
          c.totalSessions || 0,
          c.attended || 0,
          c.missed || 0,
          escapeCSV(`${rate}%`),
          escapeCSV(statusText)
        ].join(','));
      });

      rows.push('""');
      rows.push('"=== የተሳትፎና የመገኘት ታሪክ (ATTENDANCE LOG HISTORY) ==="');
      rows.push('"ተ.ቁ","ቀን (በኢትዮጵያ)","ቀን (በፈረንጆች)","የመግቢያ ሰዓት","የኮርስ ኮድ","የኮርስ ስም","መምህር","ፈረቃ","ሁኔታ"');

      attendanceHistory.forEach((h, idx) => {
        const timeStr = h.checkInTime ? new Date(h.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
        const dateStr = h.date ? new Date(h.date).toISOString().split('T')[0] : '—';
        rows.push([
          idx + 1,
          escapeCSV(formatEthiopianDate(h.date)),
          escapeCSV(dateStr),
          escapeCSV(timeStr),
          escapeCSV(h.courseCode || '—'),
          escapeCSV(h.courseName || '—'),
          escapeCSV(h.teacherName || '—'),
          escapeCSV(h.shift || '—'),
          escapeCSV(h.status || 'Present')
        ].join(','));
      });

      return rows.join('\n');
    }

    case 'grade': {
      const { grade, summary = {}, students = [], filters = {} } = data;
      const shiftText = filters.shift === 'night' ? 'የማታ ፈረቃ' : filters.shift === 'weekend' ? 'የቀን / ሳምንት መጨረሻ' : 'ሁሉም ፈረቃ';
      const typeText = filters.studentType === 'distance' ? 'የርቀት' : filters.studentType === 'regular' ? 'መደበኛ' : 'ሁሉም ዘርፍ';
      const dateText = filters.startDate && filters.endDate ? `${filters.startDate} እስከ ${filters.endDate}` : filters.startDate ? `ከ ${filters.startDate}` : filters.endDate ? `እስከ ${filters.endDate}` : 'አጠቃላይ (All-Time)';

      const rows = [
        ...churchHeader,
        `"=== የክፍል ደረጃ የመገኘትና የክትትል ሪፖርት: ${grade} ==="`,
        `"የክፍል ደረጃ:",${escapeCSV(grade)},"ፈረቃ:",${escapeCSV(shiftText)}`,
        `"የትምህርት ዓይነት:",${escapeCSV(typeText)},"የቀን ክልል:",${escapeCSV(dateText)}`,
        `"አጠቃላይ የተማሪዎች ብዛት:",${summary.totalStudents ?? students.length}`,
        `"አጠቃላይ የተካሄዱ ክፍለ-ጊዜዎች:",${summary.totalSessions ?? 0}`,
        `"አጠቃላይ የተመዘገቡ መገኘቶች:",${summary.totalAttended ?? 0}`,
        `"አማካይ የክፍሉ የመገኘት ምጣኔ:",${escapeCSV((summary.averageRate ?? 0) + '%')}`,
        '""',
        '"=== የተማሪዎች ዝርዝር የመገኘት መረጃ (STUDENTS ATTENDANCE) ==="',
        '"ተ.ቁ","የተማሪ መለያ ቁጥር","ሙሉ ስም","የትምህርት ዓይነት","ፈረቃ","ስልክ","ኢሜይል","የተገኘበት","የዘገየበት","በፈቃድ","አጠቃላይ ክፍለ ጊዜ","ያመለጠው / የቀረበት","የመገኘት ምጣኔ %","ደረጃ"'
      ];

      students.forEach((s, idx) => {
        const rate = s.overallRate ?? (s.overallSessions > 0 ? Math.round((s.overallAttended / s.overallSessions) * 100) : 0);
        const level = rate >= 75 ? 'በጣም ጥሩ' : rate >= 50 ? 'መካከለኛ' : 'ዝቅተኛ';
        rows.push([
          idx + 1,
          escapeCSV(s.studentCustomId || '—'),
          escapeCSV(s.studentName || '—'),
          escapeCSV(s.studentType === 'distance' ? 'የርቀት' : s.studentType === 'adult' ? 'የአዋቂ' : 'መደበኛ'),
          escapeCSV(s.shift === 'night' ? 'የማታ' : 'የቀን / ሳምንት መጨረሻ'),
          escapeCSV(s.phone || '—'),
          escapeCSV(s.email || '—'),
          s.overallAttended || 0,
          s.late || 0,
          s.excused || 0,
          s.overallSessions || 0,
          s.overallMissed ?? Math.max(0, (s.overallSessions || 0) - (s.overallAttended || 0)),
          escapeCSV(`${rate}%`),
          escapeCSV(level)
        ].join(','));
      });

      return rows.join('\n');
    }

    case 'course': {
      const { course = {}, summary = {}, students = [] } = data;
      const rows = [
        ...churchHeader,
        `"=== የኮርስ መገኘትና የተማሪዎች ክትትል ሪፖርት: ${course.name || '—'} ==="`,
        `"የኮርስ ስም:",${escapeCSV(course.name || '—')},"የኮርስ ኮድ:",${escapeCSV(course.code || '—')}`,
        `"የተመደበው መምህር:",${escapeCSV(course.teacherName || 'ያልተመደበ')},"የመምህር ስልክ/ኢሜይል:",${escapeCSV((course.teacherPhone || '—') + ' / ' + (course.teacherEmail || '—'))}`,
        `"የክፍል ደረጃ / ፈረቃ:",${escapeCSV((formatGradeAmharic(course.grade)) + ' / ' + (course.shift || '—'))}`,
        `"የተመዘገቡ ተማሪዎች ብዛት:",${summary.totalEnrolled ?? students.length}`,
        `"አጠቃላይ የተካሄዱ የክፍል ቀናት:",${summary.totalSessions ?? 0}`,
        `"አማካይ የኮርስ የመገኘት ምጣኔ:",${escapeCSV((summary.averageRate ?? 0) + '%')}`,
        '""',
        '"=== በኮርሱ የተመዘገቡ ተማሪዎች ዝርዝር መገኘት (ENROLLED STUDENTS) ==="',
        '"ተ.ቁ","የተማሪ መለያ ቁጥር","ሙሉ ስም","ክፍል","ስልክ ቁጥር","የተገኘበት","የቀረበት","አጠቃላይ ክፍለ ጊዜ","የመገኘት ምጣኔ %","ውጤት / ደረጃ"'
      ];

      students.forEach((s, idx) => {
        const rate = s.rate ?? (s.totalSessions > 0 ? Math.round((s.attended / s.totalSessions) * 100) : 0);
        const statusText = rate >= 80 ? 'በጣም ጥሩ' : rate >= 60 ? 'ጥሩ' : 'ዝቅተኛ';
        rows.push([
          idx + 1,
          escapeCSV(s.studentCustomId || '—'),
          escapeCSV(s.studentName || '—'),
          escapeCSV(formatGradeAmharic(s.grade || course.grade)),
          escapeCSV(s.phone || '—'),
          s.attended || 0,
          s.missed || 0,
          s.totalSessions || 0,
          escapeCSV(`${rate}%`),
          escapeCSV(statusText)
        ].join(','));
      });

      return rows.join('\n');
    }

    case 'teacher': {
      const { teacher = {}, summary = {}, courses = [] } = data;
      const rows = [
        ...churchHeader,
        `"=== የመምህር የኮርሶችና የተማሪዎች ክትትል ሪፖርት: ${teacher.fullName || '—'} ==="`,
        `"የመምህር ስም:",${escapeCSV(teacher.fullName || '—')}`,
        `"ኢሜይል:",${escapeCSV(teacher.email || '—')},"ስልክ ቁጥር:",${escapeCSV(teacher.phone || '—')}`,
        `"የተመደቡ ኮርሶች ብዛት:",${summary.totalCourses ?? courses.length}`,
        `"አጠቃላይ የሚያስተምሯቸው ተማሪዎች:",${summary.totalStudents ?? 0}`,
        '""'
      ];

      courses.forEach((c, cIdx) => {
        rows.push(`"=== ኮርስ ${cIdx + 1}: ${c.courseName} (${c.courseCode || '—'}) | ክፍል: ${formatGradeAmharic(c.grade)} | የተካሄዱ ቀናት: ${c.totalSessions || 0} ==="`);
        rows.push('"ተ.ቁ","የተማሪ መለያ ቁጥር","ሙሉ ስም","ክፍል","የተገኘበት","የቀረበት","አጠቃላይ ክፍለ ጊዜ","የመገኘት ምጣኔ %"');
        (c.students || []).forEach((s, sIdx) => {
          const rate = s.rate ?? (s.totalSessions > 0 ? Math.round((s.attended / s.totalSessions) * 100) : 0);
          rows.push([
            sIdx + 1,
            escapeCSV(s.studentCustomId || '—'),
            escapeCSV(s.studentName || '—'),
            escapeCSV(formatGradeAmharic(s.grade || c.grade)),
            s.attended || 0,
            s.missed || 0,
            s.totalSessions || 0,
            escapeCSV(`${rate}%`)
          ].join(','));
        });
        rows.push('""');
      });

      return rows.join('\n');
    }

    case 'date': {
      const { date, summary = {}, records = [] } = data;
      const rows = [
        ...churchHeader,
        `"=== የዕለታዊ መገኘት ዝርዝር መዝገብ ሪፖርት ==="`,
        `"ቀን (በኢትዮጵያ):",${escapeCSV(formatEthiopianDate(date))}`,
        `"ቀን (በፈረንጆች):",${escapeCSV(date)}`,
        `"የተገኙ ተማሪዎች አጠቃላይ ብዛት:",${summary.totalPresent ?? records.length}`,
        '""',
        '"=== የዕለቱ የተማሪዎች የመገኘት መዝገብ (DAILY ATTENDANCE LOG) ==="',
        '"ተ.ቁ","የመግቢያ ሰዓት","የተማሪ መለያ ቁጥር","የተማሪው ስም","ክፍል","የትምህርት ዓይነት","ፈረቃ","የኮርስ ስም","የኮርስ ኮድ","መምህር","ሁኔታ"'
      ];

      records.forEach((r, idx) => {
        const timeStr = r.time ? new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—';
        rows.push([
          idx + 1,
          escapeCSV(timeStr),
          escapeCSV(r.studentId || '—'),
          escapeCSV(r.studentName || '—'),
          escapeCSV(formatGradeAmharic(r.grade)),
          escapeCSV(r.studentType === 'distance' ? 'የርቀት' : r.studentType === 'adult' ? 'የአዋቂ' : 'መደበኛ'),
          escapeCSV(r.shift === 'night' ? 'የማታ' : 'የቀን / ሳምንት መጨረሻ'),
          escapeCSV(r.courseName || '—'),
          escapeCSV(r.courseCode || '—'),
          escapeCSV(r.teacherName || '—'),
          escapeCSV(r.status || 'Present')
        ].join(','));
      });

      return rows.join('\n');
    }

    case 'overview': {
      const { summary = {}, byGrade = [], byGradeShift = [], atRiskStudents = [], filters = {} } = data;
      const formatShiftCsv = (sh, stType) => {
        if (String(stType || '').toLowerCase() === 'distance' || sh === 'distance') return 'የርቀት';
        return /night|ማታ/i.test(String(sh || '')) ? 'የማታ' : 'የቀን / ቅዳሜና እሁድ';
      };
      const dateText = filters.startDate && filters.endDate ? `${filters.startDate} እስከ ${filters.endDate}` : 'አጠቃላይ (All-Time)';
      const rows = [
        ...churchHeader,
        '"=== አጠቃላይ የሰንበት ት/ቤት የተገኝነት እና ዝቅተኛ መገኘት ሪፖርት ==="',
        `"የቀን ክልል:",${escapeCSV(dateText)},"ዝቅተኛ መለኪያ:",${escapeCSV('<' + (filters.threshold || 75) + '%')}`,
        `"ጠቅላላ መዝገቦች:",${summary.totalRecords ?? 0},"አጠቃላይ ተገኝነት:",${escapeCSV((summary.attendanceRate ?? 0) + '%')}`,
        `"በሰዓቱ:",${summary.present ?? 0},"የዘገዩ:",${summary.late ?? 0},"በፈቃድ:",${summary.excused ?? 0},"ያልተገኙ:",${summary.absent ?? 0}`,
        `"ዝቅተኛ መገኘት ያላቸው:",${summary.atRiskCount ?? atRiskStudents.length}`,
        '""',
        '"=== በክፍል እና በፈረቃ ማጠቃለያ (BY GRADE & SHIFT) ==="',
        '"ክፍል","ፈረቃ","ጠቅላላ","በሰዓቱ","የዘገዩ","በፈቃድ","ያልተገኙ","የመገኘት ምጣኔ %"'
      ];
      (byGradeShift.length > 0 ? byGradeShift : byGrade).forEach((g) => {
        rows.push([
          escapeCSV(formatGradeAmharic(g.grade)),
          escapeCSV(g.shift ? formatShiftCsv(g.shift) : 'ሁሉም'),
          g.total || 0,
          g.present || 0,
          g.late || 0,
          g.excused || 0,
          g.absent || 0,
          escapeCSV(`${g.rate || 0}%`)
        ].join(','));
      });
      rows.push('""');
      rows.push(`"=== ክትትል የሚያስፈልጋቸው ተማሪዎች (<${filters.threshold || 75}%) ==="`);
      rows.push('"ተ.ቁ","መለያ ቁጥር","ሙሉ ስም","ክፍል","ፈረቃ","ስልክ","በሰዓቱ","የዘገዩ","በፈቃድ","ያልተገኙ","ጠቅላላ","የመገኘት ምጣኔ %"');
      atRiskStudents.forEach((s, idx) => {
        rows.push([
          idx + 1,
          escapeCSV(s.studentCustomId || '—'),
          escapeCSV(s.studentName || '—'),
          escapeCSV(formatGradeAmharic(s.grade)),
          escapeCSV(formatShiftCsv(s.shift, s.studentType)),
          escapeCSV(s.phone || '—'),
          s.present || 0,
          s.late || 0,
          s.excused || 0,
          s.absent || 0,
          s.total || 0,
          escapeCSV(`${s.rate || 0}%`)
        ].join(','));
      });
      return rows.join('\n');
    }

    default:
      return '';
  }
};

// ─── Format Report Summary for Telegram Sharing ──────────────────────
const buildTelegramReportMessage = (data, reportType) => {
  const dateLabel = formatEthiopianDate(new Date());
  if (reportType === 'overview') {
    const { summary = {}, byGrade = [], atRiskStudents = [], filters = {} } = data;
    let msg = `📊 *አጠቃላይ የሰንበት ት/ቤት የተገኝነት ሪፖርት*\n`;
    msg += `📅 ቀን፦ ${dateLabel}\n`;
    if (filters.startDate || filters.endDate) {
      msg += `🗓️ ጊዜ፦ ${filters.startDate || '...'} እስከ ${filters.endDate || '...'}\n`;
    }
    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `📋 *ጠቅላላ መዝገቦች፦* ${summary.totalRecords ?? 0}\n`;
    msg += `🟢 በሰዓቱ፦ ${summary.present ?? 0} | 🟡 የዘገዩ፦ ${summary.late ?? 0}\n`;
    msg += `🔵 በፈቃድ፦ ${summary.excused ?? 0} | 🔴 ያልተገኙ፦ ${summary.absent ?? 0}\n`;
    msg += `📈 *አጠቃላይ ተገኝነት፦* *${summary.attendanceRate ?? 0}%*\n`;
    msg += `⚠️ *ዝቅተኛ (<${filters.threshold || 75}%)፦* ${summary.atRiskCount ?? 0} ተማሪዎች\n`;
    if (byGrade.length > 0) {
      msg += `\n🏫 *በክፍል ዝርዝር፦*\n`;
      byGrade.slice(0, 10).forEach((g) => {
        msg += `• *${formatGradeAmharic(g.grade)}* — *${g.rate}%* (✅${g.attended} ❌${g.absent})\n`;
      });
    }
    if (atRiskStudents.length > 0) {
      msg += `\n🚨 *ቅድሚያ ክትትል የሚያስፈልጋቸው፦*\n`;
      atRiskStudents.slice(0, 8).forEach((s) => {
        msg += `• *${s.studentName}* (${formatGradeAmharic(s.grade)}) — ${s.rate}%${s.phone && s.phone !== '—' ? ` 📞 ${s.phone}` : ''}\n`;
      });
    }
    return msg;
  }

  if (reportType === 'grade') {
    const { grade, summary = {}, students = [] } = data;
    const atRisk = students.filter((s) => s.isAtRisk || (s.overallSessions > 0 && s.overallRate < 75));
    let msg = `🏫 *የክፍል ተገኝነት ሪፖርት — ${formatGradeAmharic(grade)}*\n`;
    msg += `📅 ቀን፦ ${dateLabel}\n━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `👥 ተማሪዎች፦ *${summary.totalStudents ?? students.length}* | 📅 ክፍለ-ጊዜያት፦ *${summary.totalSessions ?? 0}*\n`;
    msg += `🟢 የተገኙ፦ ${summary.totalAttended ?? 0} | 🟡 የዘገዩ፦ ${summary.totalLate ?? 0}\n`;
    msg += `🔵 በፈቃድ፦ ${summary.totalExcused ?? 0} | 🔴 የቀሩ፦ ${summary.totalAbsent ?? 0}\n`;
    msg += `📈 *አማካይ ተገኝነት፦* *${summary.averageRate ?? 0}%*\n`;
    if (atRisk.length > 0) {
      msg += `\n⚠️ *ዝቅተኛ ተገኝነት (<75%) — ${atRisk.length} ተማሪዎች፦*\n`;
      atRisk.slice(0, 10).forEach((s) => {
        msg += `• *${s.studentName}* — ${s.overallRate}% (❌ ${s.overallMissed ?? s.absent ?? 0})\n`;
      });
    }
    return msg;
  }

  if (reportType === 'date') {
    const { date, summary = {}, records = [] } = data;
    const absentees = records.filter((r) => r.status === 'Absent');
    let msg = `📅 *የዕለታዊ ተገኝነት ሪፖርት*\n`;
    msg += `🗓️ ቀን፦ ${formatEthiopianDate(date)} (${date})\n━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `📋 ጠቅላላ መዝገቦች፦ *${summary.totalRecords ?? records.length}*\n`;
    msg += `🟢 በሰዓቱ፦ ${summary.totalOnTime ?? 0} | 🟡 የዘገዩ፦ ${summary.totalLate ?? 0}\n`;
    msg += `🔵 በፈቃድ፦ ${summary.totalExcused ?? 0} | 🔴 ያልተገኙ፦ ${summary.totalAbsent ?? 0}\n`;
    msg += `📈 *የተገኝነት ምጣኔ፦* *${summary.attendanceRate ?? 0}%*\n`;
    if (absentees.length > 0) {
      msg += `\n❌ *ያልተገኙ ተማሪዎች (${absentees.length})፦*\n`;
      absentees.slice(0, 12).forEach((a) => {
        msg += `• *${a.studentName}* (${formatGradeAmharic(a.grade)})\n`;
      });
    }
    return msg;
  }

  if (reportType === 'student') {
    const { student = {}, summary = {} } = data;
    return `👤 *የተማሪ ተገኝነት ሪፖርት*\n` +
      `ስም፦ *${student.fullName}* (${student.studentId || '—'})\n` +
      `ክፍል፦ ${formatGradeAmharic(student.grade)}\n━━━━━━━━━━━━━━━━━━━━\n` +
      `📅 ጠቅላላ ክፍለ-ጊዜያት፦ ${summary.totalSessions ?? 0}\n` +
      `🟢 በሰዓቱ፦ ${summary.totalPresent ?? 0} | 🟡 የዘገዩ፦ ${summary.totalLate ?? 0}\n` +
      `🔵 በፈቃድ፦ ${summary.totalExcused ?? 0} | 🔴 የቀሩ፦ ${summary.totalMissed ?? 0}\n` +
      `📈 *የተገኝነት ምጣኔ፦* *${summary.overallRate ?? 0}%*`;
  }

  if (reportType === 'course') {
    const { course = {}, summary = {} } = data;
    return `📘 *የኮርስ ተገኝነት ሪፖርት — ${course.name || '—'}*\n` +
      `መምህር፦ ${course.teacherName || '—'} | ክፍል፦ ${formatGradeAmharic(course.grade)}\n━━━━━━━━━━━━━━━━━━━━\n` +
      `👥 ተማሪዎች፦ ${summary.totalEnrolled ?? 0} | 📅 ክፍለ-ጊዜያት፦ ${summary.totalSessions ?? 0}\n` +
      `📈 *አማካይ ተገኝነት፦* *${summary.averageRate ?? 0}%* | ⚠️ ዝቅተኛ (<75%)፦ ${summary.atRiskCount ?? 0}`;
  }

  const { teacher = {}, summary = {} } = data;
  return `👨‍🏫 *የመምህር ሪፖርት — ${teacher.fullName || '—'}*\n` +
    `📚 ኮርሶች፦ ${summary.totalCourses ?? 0} | 👥 ተማሪዎች፦ ${summary.totalStudents ?? 0}\n📅 ቀን፦ ${dateLabel}`;
};

const ReportsManagement = () => {
  const [reportType, setReportType] = useState('overview');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);

  const [students, setStudents] = useState([]);
  const [courses, setCourses] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const grades = GRADE_FILTER_OPTIONS.filter((g) => g.value !== '').map((g) => g.value);

  const [selectedStudent, setSelectedStudent] = useState('');
  const [selectedGrade, setSelectedGrade] = useState('');
  const [selectedCourse, setSelectedCourse] = useState('');
  const [selectedTeacher, setSelectedTeacher] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => getEthiopianLocalDateString());

  // Enhanced Filter Options: Shift, Student Type, Date Range, Threshold, Table Search
  const [selectedShift, setSelectedShift] = useState('all'); // 'all' | 'weekend' | 'night'
  const [selectedStudentType, setSelectedStudentType] = useState('all'); // 'all' | 'regular' | 'distance'
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [atRiskThreshold, setAtRiskThreshold] = useState('75');
  const [customSessions, setCustomSessions] = useState('');
  const [isEditingSessions, setIsEditingSessions] = useState(false);
  const [tempSessionsInput, setTempSessionsInput] = useState('');

  // In-report filtering & Telegram share state
  const [tableSearch, setTableSearch] = useState('');
  const [onlyAtRisk, setOnlyAtRisk] = useState(false);
  const [riskSegment, setRiskSegment] = useState('all'); // 'all' | 'active' | 'never'
  const [sendingTelegram, setSendingTelegram] = useState(false);
  const [telegramTarget, setTelegramTarget] = useState('self'); // 'self' | 'group' | 'both'

  // Monthly / Quarterly Student Report Dispatch Modal State
  const [showPeriodicModal, setShowPeriodicModal] = useState(false);
  const [periodicType, setPeriodicType] = useState('monthly'); // 'monthly' | 'quarterly'
  const [periodicLabel, setPeriodicLabel] = useState('');
  const [periodicStart, setPeriodicStart] = useState('');
  const [periodicEnd, setPeriodicEnd] = useState('');
  const [periodicGrade, setPeriodicGrade] = useState('all');
  const [periodicShift, setPeriodicShift] = useState('all');
  const [periodicNote, setPeriodicNote] = useState('');
  const [periodicToDashboard, setPeriodicToDashboard] = useState(true);
  const [periodicToTelegram, setPeriodicToTelegram] = useState(true);
  const [periodicPreview, setPeriodicPreview] = useState(null);
  const [previewingPeriodic, setPreviewingPeriodic] = useState(false);
  const [sendingPeriodic, setSendingPeriodic] = useState(false);
  const [periodicResult, setPeriodicResult] = useState(null);
  const [periodicHistory, setPeriodicHistory] = useState([]);

  const initPeriodicDates = (pType) => {
    const todayStr = getEthiopianLocalDateString();
    const today = new Date(`${todayStr}T12:00:00Z`);
    const s = new Date(today);
    s.setUTCDate(s.getUTCDate() - (pType === 'quarterly' ? 89 : 29));
    const sStr = s.toISOString().split('T')[0];
    setPeriodicType(pType);
    setPeriodicStart(sStr);
    setPeriodicEnd(todayStr);
    setPeriodicLabel(
      pType === 'quarterly'
        ? `የሩብ ዓመት ሪፖርት (${formatEthiopianDate(s)} — ${formatEthiopianDate(today)})`
        : `ወርሃዊ ሪፖርት (${formatEthiopianDate(s)} — ${formatEthiopianDate(today)})`
    );
    setPeriodicPreview(null);
    setPeriodicResult(null);
    return { sStr, todayStr };
  };

  const fetchPeriodicHistory = async () => {
    try {
      const res = await apiFetch('/api/admin/reports/periodic-history');
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.batches)) setPeriodicHistory(json.batches);
      }
    } catch {
      // non-fatal
    }
  };

  const runPeriodicPreview = async (overrides = {}) => {
    const pType = overrides.periodType || periodicType;
    const sDate = overrides.startDate ?? periodicStart;
    const eDate = overrides.endDate ?? periodicEnd;
    const gVal = overrides.grade ?? periodicGrade;
    const shVal = overrides.shift ?? periodicShift;
    if (!sDate || !eDate) return;
    setPreviewingPeriodic(true);
    try {
      const res = await apiFetch('/api/admin/reports/send-periodic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          periodType: pType,
          periodLabel: overrides.periodLabel ?? periodicLabel,
          startDate: sDate,
          endDate: eDate,
          grade: gVal,
          shift: shVal,
          dryRun: true,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setPeriodicPreview(json);
      } else {
        toast.error(json.message || 'ቅድመ-እይታ ማምጣት አልተቻለም');
      }
    } catch (err) {
      toast.error(err.message || 'ቅድመ-እይታ ማምጣት አልተቻለም');
    } finally {
      setPreviewingPeriodic(false);
    }
  };

  const openPeriodicModal = () => {
    const { sStr, todayStr } = initPeriodicDates('monthly');
    setPeriodicGrade(selectedGrade && selectedGrade !== 'all' ? selectedGrade : 'all');
    setPeriodicShift(selectedShift || 'all');
    setPeriodicNote('');
    setPeriodicToDashboard(true);
    setPeriodicToTelegram(true);
    setShowPeriodicModal(true);
    fetchPeriodicHistory();
    runPeriodicPreview({
      periodType: 'monthly',
      startDate: sStr,
      endDate: todayStr,
      grade: selectedGrade && selectedGrade !== 'all' ? selectedGrade : 'all',
      shift: selectedShift || 'all',
    });
  };

  const handleSendPeriodicReports = async () => {
    if (!periodicStart || !periodicEnd) {
      toast.error('እባክዎ የመጀመሪያና የመጨረሻ ቀን ይምረጡ');
      return;
    }
    if (!periodicToDashboard && !periodicToTelegram) {
      toast.error('ቢያንስ ዳሽቦርድ ወይም ቴሌግራም ይምረጡ');
      return;
    }
    setSendingPeriodic(true);
    setPeriodicResult(null);
    try {
      const res = await apiFetch('/api/admin/reports/send-periodic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          periodType: periodicType,
          periodLabel: periodicLabel.trim(),
          startDate: periodicStart,
          endDate: periodicEnd,
          grade: periodicGrade,
          shift: periodicShift,
          customNote: periodicNote.trim(),
          sendToDashboard: periodicToDashboard,
          sendToTelegram: periodicToTelegram,
          dryRun: false,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setPeriodicResult(json);
        toast.success(json.message || 'ሪፖርቱ ለተማሪዎች ተልኳል!');
        fetchPeriodicHistory();
      } else {
        toast.error(json.message || 'ሪፖርቱን መላክ አልተቻለም');
      }
    } catch (err) {
      toast.error(err.message || 'ሪፖርቱን መላክ አልተቻለም');
    } finally {
      setSendingPeriodic(false);
    }
  };

  const applyDatePreset = (preset) => {
    const todayStr = getEthiopianLocalDateString();
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    const today = new Date(`${todayStr}T12:00:00Z`);
    if (preset === 'today') {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (preset === '7d') {
      const s = new Date(today);
      s.setUTCDate(s.getUTCDate() - 6);
      setStartDate(s.toISOString().split('T')[0]);
      setEndDate(todayStr);
    } else if (preset === '30d') {
      const s = new Date(today);
      s.setUTCDate(s.getUTCDate() - 29);
      setStartDate(s.toISOString().split('T')[0]);
      setEndDate(todayStr);
    } else if (preset === '90d') {
      const s = new Date(today);
      s.setUTCDate(s.getUTCDate() - 89);
      setStartDate(s.toISOString().split('T')[0]);
      setEndDate(todayStr);
    }
  };

  const handleSendToTelegram = async () => {
    if (!data || !reportType) return;
    setSendingTelegram(true);
    try {
      const messageText = buildTelegramReportMessage(data, reportType);
      const res = await apiFetch('/api/admin/reports/send-telegram', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageText,
          targetGrade: reportType === 'grade' ? selectedGrade : (selectedGrade && selectedGrade !== 'all' ? selectedGrade : null),
          targetShift: selectedShift && selectedShift !== 'all' ? selectedShift : null,
          sendToSelf: telegramTarget === 'self' || telegramTarget === 'both',
          sendToGroups: telegramTarget === 'group' || telegramTarget === 'both',
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(json.message || 'ሪፖርቱ ወደ ቴሌግራም ተልኳል!');
      } else {
        toast.error(json.message || 'ወደ ቴሌግራም መላክ አልተቻለም');
      }
    } catch (err) {
      toast.error('የቴሌግራም ግንኙነት ስህተት ተፈጥሯል');
    } finally {
      setSendingTelegram(false);
    }
  };

  const handleSaveInPlaceSessions = () => {
    const num = parseInt(tempSessionsInput, 10);
    if (isNaN(num) || num <= 0) {
      toast.error('እባክዎ ትክክለኛ የክፍለ-ጊዜ ቁጥር ያስገቡ');
      return;
    }
    setCustomSessions(String(num));
    setIsEditingSessions(false);
    setData((prev) => {
      if (!prev || !prev.students) return prev;
      let totalAbsent = 0;
      let totalCountable = 0;
      let atRiskCount = 0;
      const updatedStudents = prev.students.map((s) => {
        const overallSessions = num;
        const missed = Math.max(0, overallSessions - s.attended - (s.excused || 0));
        const countable = Math.max(0, overallSessions - (s.excused || 0));
        const overallRate = countable > 0 ? Math.min(100, Math.round((s.attended / countable) * 100)) : 100;
        const isAtRisk = countable > 0 && overallRate < 75;
        totalAbsent += missed;
        totalCountable += countable;
        if (isAtRisk) atRiskCount++;
        return {
          ...s,
          absent: missed,
          overallSessions,
          overallMissed: missed,
          overallRate,
          isAtRisk,
          level: overallRate >= 85 ? 'በጣም ጥሩ' : overallRate >= 75 ? 'መካከለኛ' : 'ዝቅተኛ',
        };
      });
      const averageRate = totalCountable > 0
        ? Math.min(100, Math.round((prev.summary.totalAttended / totalCountable) * 100))
        : 100;
      return {
        ...prev,
        summary: {
          ...prev.summary,
          totalSessions: num,
          isManuallyAdjusted: true,
          totalAbsent,
          atRiskCount,
          averageRate,
        },
        students: updatedStudents,
      };
    });
    toast.success(`የተካሄዱ ክፍለ-ጊዜዎች ቁጥር ወደ ${num} ተቀይሯል!`);
  };

  useEffect(() => {
    const fetchDropdowns = async () => {
      try {
        const [sRes, cRes, tRes] = await Promise.all([
          apiFetch('/api/admin/students?limit=1000'),
          apiFetch('/api/admin/courses'),
          apiFetch('/api/admin/teachers'),
        ]);
        if (sRes.ok) {
          const sData = await sRes.json();
          setStudents(sData.students || sData || []);
        }
        if (cRes.ok) {
          const cData = await cRes.json();
          setCourses(Array.isArray(cData) ? cData : cData.courses || []);
        }
        if (tRes.ok) {
          const tData = await tRes.json();
          setTeachers(Array.isArray(tData) ? tData : tData.teachers || []);
        }
      } catch (err) {
        console.error('Failed to load dropdowns:', err);
      }
    };
    fetchDropdowns();
    // Auto-load Overview Report on first mount so admin sees immediate analytics
    (async () => {
      setLoading(true);
      try {
        const res = await apiFetch('/api/admin/reports/overview?threshold=75');
        if (res.ok) {
          const overviewData = await res.json();
          setData(overviewData);
        }
      } catch (err) {
        console.warn('Initial overview load notice:', err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const fetchReport = async () => {
    if (!reportType) {
      toast.info('እባክዎ የሪፖርት ዓይነት ይምረጡ');
      return;
    }
    setLoading(true);
    setData(null);

    let url = '';
    try {
      setTableSearch('');
      setOnlyAtRisk(false);
      switch (reportType) {
        case 'overview': {
          const params = new URLSearchParams();
          if (selectedShift && selectedShift !== 'all') params.append('shift', selectedShift);
          if (selectedStudentType && selectedStudentType !== 'all') params.append('studentType', selectedStudentType);
          if (selectedGrade && selectedGrade !== 'all') params.append('grade', selectedGrade);
          if (startDate) params.append('startDate', startDate);
          if (endDate) params.append('endDate', endDate);
          if (atRiskThreshold) params.append('threshold', atRiskThreshold);
          const q = params.toString() ? `?${params.toString()}` : '';
          url = `/api/admin/reports/overview${q}`;
          break;
        }
        case 'student': {
          if (!selectedStudent) {
            toast.error('እባክዎ ተማሪ ይምረጡ');
            setLoading(false);
            return;
          }
          const params = new URLSearchParams();
          if (startDate) params.append('startDate', startDate);
          if (endDate) params.append('endDate', endDate);
          const q = params.toString() ? `?${params.toString()}` : '';
          url = `/api/admin/reports/student/${selectedStudent}${q}`;
          break;
        }
        case 'grade': {
          if (!selectedGrade || selectedGrade === 'all') {
            toast.error('እባክዎ የክፍል ደረጃ ይምረጡ');
            setLoading(false);
            return;
          }
          const params = new URLSearchParams();
          if (selectedShift && selectedShift !== 'all') params.append('shift', selectedShift);
          if (selectedStudentType && selectedStudentType !== 'all') params.append('studentType', selectedStudentType);
          if (startDate) params.append('startDate', startDate);
          if (endDate) params.append('endDate', endDate);
          if (customSessions && !isNaN(customSessions) && Number(customSessions) > 0) {
            params.append('totalSessionsOverride', customSessions);
          }
          const q = params.toString() ? `?${params.toString()}` : '';
          url = `/api/admin/reports/grade/${encodeURIComponent(selectedGrade)}${q}`;
          break;
        }
        case 'course': {
          if (!selectedCourse) {
            toast.error('እባክዎ ኮርስ ይምረጡ');
            setLoading(false);
            return;
          }
          const params = new URLSearchParams();
          if (startDate) params.append('startDate', startDate);
          if (endDate) params.append('endDate', endDate);
          const q = params.toString() ? `?${params.toString()}` : '';
          url = `/api/admin/reports/course/${selectedCourse}${q}`;
          break;
        }
        case 'teacher': {
          if (!selectedTeacher) {
            toast.error('እባክዎ መምህር ይምረጡ');
            setLoading(false);
            return;
          }
          const params = new URLSearchParams();
          if (startDate) params.append('startDate', startDate);
          if (endDate) params.append('endDate', endDate);
          const q = params.toString() ? `?${params.toString()}` : '';
          url = `/api/admin/reports/teacher/${selectedTeacher}${q}`;
          break;
        }
        case 'date': {
          if (!selectedDate) {
            toast.error('እባክዎ ቀን ይምረጡ');
            setLoading(false);
            return;
          }
          const params = new URLSearchParams({ date: selectedDate });
          if (selectedShift && selectedShift !== 'all') params.append('shift', selectedShift);
          if (selectedGrade && selectedGrade !== 'all') params.append('grade', selectedGrade);
          url = `/api/admin/reports/date?${params.toString()}`;
          break;
        }
        default:
          return;
      }
      const res = await apiFetch(url);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'ሪፖርቱን መጫን አልተቻለም');
      }
      const reportData = await res.json();
      setData(reportData);
      toast.success('ሪፖርቱ በተሳካ ሁኔታ ተዘጋጅቷል!');
    } catch (err) {
      toast.error(err.message || 'ሪፖርቱን ማምጣት አልተቻለም');
    } finally {
      setLoading(false);
    }
  };

  const escapeHtml = (val) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const formatShiftPlain = (sh, stType) => {
    if (String(stType || '').toLowerCase() === 'distance' || sh === 'distance') return 'የርቀት';
    if (/night|ማታ/i.test(String(sh || ''))) return 'ማታ';
    return 'ቀን';
  };

  const buildPrintableReportHtml = () => {
    if (!data) return '';
    const todayEth = formatEthiopianDate(new Date());
    const fileTitle = `Tekle-Sawiros-${reportType}-report-${getEthiopianLocalDateString()}`;
    const q = tableSearch.trim().toLowerCase();

    const rateBadgeHtml = (rate) => {
      const r = Number(rate) || 0;
      const cls = r >= 75 ? 'badge-ok' : r >= 50 ? 'badge-warn' : 'badge-bad';
      return `<span class="badge ${cls}">${r}%</span>`;
    };

    const statusLabelHtml = (status) => {
      if (status === 'Late') return '<span class="badge badge-warn">የዘገየ</span>';
      if (status === 'Excused') return '<span class="badge badge-info">በፈቃድ</span>';
      if (status === 'Absent') return '<span class="badge badge-bad">ቀሪ</span>';
      return '<span class="badge badge-ok">ተገኝቷል</span>';
    };

    let docTitle = 'የመገኘት ሪፖርት';
    let docSubtitle = '';
    let bodyHtml = '';

    if (reportType === 'overview') {
      const { summary = {}, byGradeShift = [], atRiskStudents = [], filters = {} } = data;
      const thresholdVal = filters.threshold || 75;
      const segmentLabel =
        riskSegment === 'active'
          ? 'ንቁ ተማሪዎች ብቻ'
          : riskSegment === 'never'
          ? 'ያልጀመሩ (0%) ብቻ'
          : 'ሁሉም ዝቅተኛ ተገኝነት';

      const filteredRisk = atRiskStudents.filter((s) => {
        if (riskSegment === 'active' && (s.attended || 0) === 0) return false;
        if (riskSegment === 'never' && (s.attended || 0) > 0) return false;
        if (!q) return true;
        const shiftWord = formatShiftPlain(s.shift, s.studentType);
        return `${s.studentName || ''} ${s.studentCustomId || ''} ${s.grade || ''} ${shiftWord} ${s.shift || ''} ${s.phone || ''}`
          .toLowerCase()
          .includes(q);
      });

      docTitle = 'አጠቃላይ የሰንበት ት/ቤት የተገኝነት እና ዝቅተኛ መገኘት ሪፖርት';
      docSubtitle = `የቀን ክልል: ${filters.startDate || 'ሁሉም'} — ${filters.endDate || 'ዛሬ'} | መለኪያ: <${thresholdVal}% | ማጣሪያ: ${segmentLabel}`;

      const kpiStrip = `
        <div class="kpi-grid kpi-4">
          <div class="kpi-box">
            <div class="kpi-label">አጠቃላይ ተገኝነት</div>
            <div class="kpi-val text-brand">${summary.attendanceRate ?? 0}%</div>
            ${
              summary.activeTrackedStudents > 0 && summary.neverAttendedCount > 0
                ? `<div class="kpi-sub text-ok">ንቁ ተማሪዎች (${summary.activeTrackedStudents}): ${summary.activeAttendanceRate ?? 0}%</div>`
                : `<div class="kpi-sub">${summary.totalSessions ?? 0} ክፍለ-ጊዜያት</div>`
            }
          </div>
          <div class="kpi-box">
            <div class="kpi-label">የተከታተሉ ተማሪዎች</div>
            <div class="kpi-val">${summary.trackedStudents ?? 0}</div>
            <div class="kpi-sub">ንቁ: ${summary.activeTrackedStudents ?? 0} • 0%: ${summary.neverAttendedCount ?? 0}</div>
          </div>
          <div class="kpi-box kpi-danger">
            <div class="kpi-label">ዝቅተኛ (&lt;${thresholdVal}%)</div>
            <div class="kpi-val text-bad">${summary.atRiskCount ?? atRiskStudents.length}</div>
            <div class="kpi-sub">ያልጀመሩ (0%): ${summary.neverAttendedCount ?? 0}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">ጥሩ ተገኝነት (≥90%)</div>
            <div class="kpi-val text-ok">${summary.excellentCount ?? 0}</div>
            <div class="kpi-sub">በሰዓቱ ምጣኔ: ${summary.onTimeRate ?? 0}%</div>
          </div>
        </div>`;

      const gradeShiftSummaryHtml =
        byGradeShift.length > 0
          ? `
            <div class="section-title">በክፍል እና በፈረቃ ማጠቃለያ (By Grade &amp; Shift)</div>
            <div class="compact-grid">
              ${byGradeShift
                .map(
                  (gs) => `
                <div class="compact-item">
                  <span><strong>${escapeHtml(formatGradeAmharic(gs.grade))}</strong> <span class="shift-pill">${escapeHtml(formatShiftPlain(gs.shift))}</span></span>
                  <span>${rateBadgeHtml(gs.rate)}</span>
                </div>`
                )
                .join('')}
            </div>`
          : '';

      const hasAnyTransferredOverview = filteredRisk.some((s) => s.hasShiftTransferHistory);
      const rowsHtml =
        filteredRisk.length === 0
          ? `<tr><td colspan="10" class="empty-cell">በተመረጠው መለኪያ (&lt;${thresholdVal}%) ዝቅተኛ ተገኝነት ያለው ተማሪ አልተገኘም።</td></tr>`
          : filteredRisk
              .map(
                (s, idx) => `
              <tr>
                <td class="c">${idx + 1}</td>
                <td class="mono">${escapeHtml(s.studentCustomId || '—')}</td>
                <td class="bold">${escapeHtml(s.studentName)}</td>
                <td>${escapeHtml(formatGradeAmharic(s.grade))}</td>
                <td class="c">${escapeHtml(formatShiftPlain(s.shift, s.studentType))}${s.hasShiftTransferHistory ? ' <span class="xfer">⇄</span>' : ''}</td>
                <td class="mono">${escapeHtml(s.phone || '—')}</td>
                <td class="c text-ok bold">${s.attended ?? 0}</td>
                <td class="c text-bad bold">${s.absent ?? 0}</td>
                <td class="c">${s.total ?? 0}</td>
                <td class="c">${rateBadgeHtml(s.rate)}</td>
              </tr>`
              )
              .join('');

      bodyHtml = `
        ${kpiStrip}
        ${gradeShiftSummaryHtml}
        <div class="section-title">ቅድሚያ ክትትል የሚያስፈልጋቸው ተማሪዎች (&lt;${thresholdVal}%) — ${filteredRisk.length} ተማሪዎች</div>
        <table>
          <thead>
            <tr>
              <th class="c" style="width:32px">ተ.ቁ</th>
              <th style="width:92px">መለያ ቁጥር</th>
              <th>የተማሪ ስም</th>
              <th style="width:66px">ክፍል</th>
              <th class="c" style="width:52px">ፈረቃ</th>
              <th style="width:84px">ስልክ</th>
              <th class="c" style="width:44px">የተገኘ</th>
              <th class="c" style="width:44px">የቀረ</th>
              <th class="c" style="width:46px">ጠቅላላ</th>
              <th class="c" style="width:52px">ምጣኔ</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        ${hasAnyTransferredOverview ? '<p class="xfer-note">⇄ ከሌላ ፈረቃ የተዛወሩ ተማሪዎች ቀድሞ የነበራቸው የመገኘት ታሪክ (የሁለቱም ፈረቃዎች) በጠቅላላው ተካቷል።</p>' : ''}`;
    } else if (reportType === 'grade') {
      const { grade, summary = {}, students: gradeStudents = [], filters = {} } = data;
      const shiftLabel =
        filters.shift === 'night' ? 'የማታ ፈረቃ' : filters.shift === 'weekend' ? 'የቀን / ቅዳሜና እሁድ' : 'ሁሉም ፈረቃ';
      const dateLabel =
        filters.startDate || filters.endDate
          ? ` | ቀን: ${filters.startDate || 'ሁሉም'} — ${filters.endDate || 'ዛሬ'}`
          : '';
      const filtered = gradeStudents.filter((s) => {
        const sRate = s.overallRate ?? (s.overallSessions > 0 ? Math.round((s.overallAttended / s.overallSessions) * 100) : 0);
        if (onlyAtRisk && !(s.overallSessions > 0 && sRate < 75)) return false;
        if (q) {
          const hay = `${s.studentName || ''} ${s.studentCustomId || ''} ${s.phone || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      docTitle = `የ${formatGradeAmharic(grade)} የመገኘትና የክትትል ሪፖርት`;
      docSubtitle = `ፈረቃ: ${shiftLabel}${dateLabel}${onlyAtRisk ? ' | ዝቅተኛ ብቻ (<75%)' : ''}`;

      const hasAnyTransferredGrade = filtered.some((s) => s.hasShiftTransferHistory);
      const rowsHtml =
        filtered.length === 0
          ? `<tr><td colspan="10" class="empty-cell">በተመረጡት ማጣሪያዎች የተገኘ ተማሪ የለም።</td></tr>`
          : filtered
              .map((s, idx) => {
                const sRate = s.overallRate ?? (s.overallSessions > 0 ? Math.round((s.overallAttended / s.overallSessions) * 100) : 0);
                return `
                <tr>
                  <td class="c">${idx + 1}</td>
                  <td class="mono">${escapeHtml(s.studentCustomId || '—')}</td>
                  <td class="bold">${escapeHtml(s.studentName)}</td>
                  <td class="c">${escapeHtml(formatShiftPlain(s.shift, s.studentType))}${s.hasShiftTransferHistory ? ' <span class="xfer">⇄</span>' : ''}</td>
                  <td class="c text-ok bold">${s.overallAttended || 0}</td>
                  <td class="c">${s.late || 0}</td>
                  <td class="c">${s.excused || 0}</td>
                  <td class="c text-bad bold">${s.overallMissed ?? s.absent ?? 0}</td>
                  <td class="c">${s.overallSessions || 0}</td>
                  <td class="c">${rateBadgeHtml(sRate)}</td>
                </tr>`;
              })
              .join('');

      bodyHtml = `
        <div class="kpi-grid kpi-4">
          <div class="kpi-box">
            <div class="kpi-label">አጠቃላይ ተማሪዎች</div>
            <div class="kpi-val">${summary.totalStudents ?? gradeStudents.length}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">የተካሄዱ ክፍለ-ጊዜዎች</div>
            <div class="kpi-val">${summary.totalSessions ?? 0}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">አማካይ የመገኘት ምጣኔ</div>
            <div class="kpi-val text-brand">${summary.averageRate ?? 0}%</div>
          </div>
          <div class="kpi-box kpi-danger">
            <div class="kpi-label">ዝቅተኛ (&lt;75%)</div>
            <div class="kpi-val text-bad">${summary.atRiskCount ?? 0}</div>
          </div>
        </div>
        <div class="section-title">የተማሪዎች ዝርዝር የመገኘት ሁኔታ — ${filtered.length} ተማሪዎች</div>
        <table>
          <thead>
            <tr>
              <th class="c" style="width:32px">ተ.ቁ</th>
              <th style="width:94px">መለያ ቁጥር</th>
              <th>የተማሪ ስም</th>
              <th class="c" style="width:52px">ፈረቃ</th>
              <th class="c" style="width:46px">የተገኘ</th>
              <th class="c" style="width:44px">የዘገየ</th>
              <th class="c" style="width:44px">በፈቃድ</th>
              <th class="c" style="width:44px">የቀረ</th>
              <th class="c" style="width:48px">ክፍለ-ጊዜ</th>
              <th class="c" style="width:52px">ምጣኔ</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        ${hasAnyTransferredGrade ? '<p class="xfer-note">⇄ ከሌላ ፈረቃ የተዛወሩ ተማሪዎች ቀድሞ የነበራቸው የመገኘት ታሪክ (የሁለቱም ፈረቃዎች) በጠቅላላው ተካቷል።</p>' : ''}`;
    } else if (reportType === 'date') {
      const { date, summary = {}, records = [] } = data;
      const filteredRecords = records.filter((r) => {
        if (!q) return true;
        return `${r.studentName || ''} ${r.studentId || ''} ${r.grade || ''} ${r.courseName || ''} ${r.status || ''}`
          .toLowerCase()
          .includes(q);
      });

      docTitle = `የዕለታዊ መገኘት ሪፖርት: ${formatEthiopianDate(date)}`;
      docSubtitle = `ቀን: ${date} | ጠቅላላ ተማሪዎች: ${summary.totalRecords ?? records.length}`;

      const rowsHtml =
        filteredRecords.length === 0
          ? `<tr><td colspan="8" class="empty-cell">በዚህ ቀን የተመዘገበ መገኘት የለም።</td></tr>`
          : filteredRecords
              .map(
                (r, idx) => `
              <tr>
                <td class="c">${idx + 1}</td>
                <td class="mono">${r.time ? escapeHtml(new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : '—'}</td>
                <td class="mono">${escapeHtml(r.studentId || '—')}</td>
                <td class="bold">${escapeHtml(r.studentName)}</td>
                <td>${escapeHtml(formatGradeAmharic(r.grade))}</td>
                <td class="c">${escapeHtml(formatShiftPlain(r.shift, r.studentType))}</td>
                <td>${escapeHtml(r.courseName || '—')}</td>
                <td class="c">${statusLabelHtml(r.status)}</td>
              </tr>`
              )
              .join('');

      bodyHtml = `
        <div class="kpi-grid kpi-5">
          <div class="kpi-box"><div class="kpi-label">በሰዓቱ</div><div class="kpi-val text-ok">${summary.totalOnTime ?? 0}</div></div>
          <div class="kpi-box"><div class="kpi-label">የዘገዩ</div><div class="kpi-val text-warn">${summary.totalLate ?? 0}</div></div>
          <div class="kpi-box"><div class="kpi-label">በፈቃድ</div><div class="kpi-val text-info">${summary.totalExcused ?? 0}</div></div>
          <div class="kpi-box"><div class="kpi-label">ያልተገኙ</div><div class="kpi-val text-bad">${summary.totalAbsent ?? 0}</div></div>
          <div class="kpi-box"><div class="kpi-label">ምጣኔ</div><div class="kpi-val text-brand">${summary.attendanceRate ?? 0}%</div></div>
        </div>
        <div class="section-title">የዕለቱ የተማሪዎች መዝገብ (${filteredRecords.length})</div>
        <table>
          <thead>
            <tr>
              <th class="c" style="width:32px">ተ.ቁ</th>
              <th style="width:58px">ሰዓት</th>
              <th style="width:92px">መለያ ቁጥር</th>
              <th>የተማሪ ስም</th>
              <th style="width:66px">ክፍል</th>
              <th class="c" style="width:46px">ፈረቃ</th>
              <th>ክፍለ-ጊዜ / ኮርስ</th>
              <th class="c" style="width:64px">ሁኔታ</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>`;
    } else if (reportType === 'student') {
      const { student = {}, summary = {}, courseSummaries = [], attendanceHistory = [] } = data;
      docTitle = `የተማሪ ${student.fullName || '—'} የመገኘት ሪፖርት`;
      docSubtitle = `መለያ: ${student.studentId || '—'} | ክፍል: ${formatGradeAmharic(student.grade)} | ፈረቃ: ${formatShiftPlain(student.shift, student.studentType)} | ስልክ: ${student.phone || '—'}`;

      const courseRows =
        courseSummaries.length === 0
          ? `<tr><td colspan="6" class="empty-cell">የተመዘገበበት ኮርስ የለም።</td></tr>`
          : courseSummaries
              .map((cs) => {
                const cRate = cs.rate ?? (cs.totalSessions > 0 ? Math.round((cs.attended / cs.totalSessions) * 100) : 0);
                return `
                <tr>
                  <td class="bold">${escapeHtml(cs.courseName)}</td>
                  <td>${escapeHtml(cs.teacherName || '—')}</td>
                  <td class="c">${cs.totalSessions || 0}</td>
                  <td class="c text-ok bold">${cs.attended || 0}</td>
                  <td class="c text-bad bold">${cs.missed || 0}</td>
                  <td class="c">${rateBadgeHtml(cRate)}</td>
                </tr>`;
              })
              .join('');

      const histRows =
        attendanceHistory.length === 0
          ? `<tr><td colspan="5" class="empty-cell">የመገኘት ታሪክ አልተገኘም።</td></tr>`
          : attendanceHistory
              .map(
                (h, idx) => `
              <tr>
                <td class="c">${idx + 1}</td>
                <td>${escapeHtml(formatEthiopianDate(h.date))}</td>
                <td>${escapeHtml(h.courseName || '—')}</td>
                <td class="c">${escapeHtml(formatShiftPlain(h.shift))}</td>
                <td class="c">${statusLabelHtml(h.status)}</td>
              </tr>`
              )
              .join('');

      bodyHtml = `
        <div class="kpi-grid kpi-4">
          <div class="kpi-box"><div class="kpi-label">ክፍለ-ጊዜዎች</div><div class="kpi-val">${summary.totalSessions ?? 0}</div></div>
          <div class="kpi-box"><div class="kpi-label">የተገኘበት</div><div class="kpi-val text-ok">${summary.totalAttended ?? 0}</div></div>
          <div class="kpi-box"><div class="kpi-label">የቀረበት</div><div class="kpi-val text-bad">${summary.totalMissed ?? 0}</div></div>
          <div class="kpi-box"><div class="kpi-label">የመገኘት ምጣኔ</div><div class="kpi-val text-brand">${summary.overallRate ?? 0}%</div></div>
        </div>
        <div class="section-title">የኮርሶች ማጠቃለያ (${courseSummaries.length})</div>
        <table>
          <thead>
            <tr>
              <th>ኮርስ</th>
              <th>መምህር</th>
              <th class="c">ክፍለ-ጊዜ</th>
              <th class="c">የተገኘ</th>
              <th class="c">የቀረ</th>
              <th class="c">ምጣኔ</th>
            </tr>
          </thead>
          <tbody>${courseRows}</tbody>
        </table>
        <div class="section-title">የመገኘት ታሪክ (${attendanceHistory.length})</div>
        <table>
          <thead>
            <tr>
              <th class="c" style="width:36px">ተ.ቁ</th>
              <th style="width:130px">ቀን</th>
              <th>ኮርስ / ክፍለ-ጊዜ</th>
              <th class="c" style="width:54px">ፈረቃ</th>
              <th class="c" style="width:70px">ሁኔታ</th>
            </tr>
          </thead>
          <tbody>${histRows}</tbody>
        </table>`;
    } else if (reportType === 'course') {
      const { course = {}, summary = {}, students: courseStudents = [] } = data;
      docTitle = `የኮርስ መገኘት ሪፖርት: ${course.name || '—'}`;
      docSubtitle = `ኮድ: ${course.code || '—'} | መምህር: ${course.teacherName || 'ያልተመደበ'} | ክፍል: ${formatGradeAmharic(course.grade)}`;

      const rowsHtml =
        courseStudents.length === 0
          ? `<tr><td colspan="8" class="empty-cell">በዚህ ኮርስ የተመዘገበ ተማሪ የለም።</td></tr>`
          : courseStudents
              .map((s, idx) => {
                const sRate = s.rate ?? (s.totalSessions > 0 ? Math.round((s.attended / s.totalSessions) * 100) : 0);
                return `
                <tr>
                  <td class="c">${idx + 1}</td>
                  <td class="mono">${escapeHtml(s.studentCustomId || '—')}</td>
                  <td class="bold">${escapeHtml(s.studentName)}</td>
                  <td class="mono">${escapeHtml(s.phone || '—')}</td>
                  <td class="c text-ok bold">${s.attended || 0}</td>
                  <td class="c text-bad bold">${s.missed || 0}</td>
                  <td class="c">${s.totalSessions || 0}</td>
                  <td class="c">${rateBadgeHtml(sRate)}</td>
                </tr>`;
              })
              .join('');

      bodyHtml = `
        <div class="kpi-grid kpi-3">
          <div class="kpi-box"><div class="kpi-label">የተመዘገቡ ተማሪዎች</div><div class="kpi-val">${summary.totalEnrolled ?? courseStudents.length}</div></div>
          <div class="kpi-box"><div class="kpi-label">አጠቃላይ ክፍለ-ጊዜዎች</div><div class="kpi-val">${summary.totalSessions ?? 0}</div></div>
          <div class="kpi-box"><div class="kpi-label">አማካይ ምጣኔ</div><div class="kpi-val text-brand">${summary.averageRate ?? 0}%</div></div>
        </div>
        <div class="section-title">የተማሪዎች ዝርዝር (${courseStudents.length})</div>
        <table>
          <thead>
            <tr>
              <th class="c" style="width:32px">ተ.ቁ</th>
              <th style="width:94px">መለያ ቁጥር</th>
              <th>የተማሪ ስም</th>
              <th style="width:88px">ስልክ</th>
              <th class="c">የተገኘ</th>
              <th class="c">የቀረ</th>
              <th class="c">ጠቅላላ</th>
              <th class="c">ምጣኔ</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>`;
    } else if (reportType === 'teacher') {
      const { teacher = {}, summary = {}, courses: teacherCourses = [] } = data;
      docTitle = `የመምህር ${teacher.fullName || '—'} የኮርሶችና የተማሪዎች ሪፖርት`;
      docSubtitle = `ኢሜይል: ${teacher.email || '—'} | ስልክ: ${teacher.phone || '—'}`;

      const courseBlocks = teacherCourses
        .map((c) => {
          const rows =
            (c.students || []).length === 0
              ? `<tr><td colspan="7" class="empty-cell">የተመዘገበ ተማሪ የለም።</td></tr>`
              : (c.students || [])
                  .map((s, sIdx) => {
                    const rate = s.rate ?? (s.totalSessions > 0 ? Math.round((s.attended / s.totalSessions) * 100) : 0);
                    return `
                    <tr>
                      <td class="c">${sIdx + 1}</td>
                      <td class="mono">${escapeHtml(s.studentCustomId || '—')}</td>
                      <td class="bold">${escapeHtml(s.studentName)}</td>
                      <td>${escapeHtml(formatGradeAmharic(s.grade || c.grade))}</td>
                      <td class="c text-ok bold">${s.attended || 0}</td>
                      <td class="c text-bad bold">${s.missed || 0}</td>
                      <td class="c">${rateBadgeHtml(rate)}</td>
                    </tr>`;
                  })
                  .join('');

          return `
            <div class="section-title">${escapeHtml(c.courseName)} (${escapeHtml(c.courseCode || '—')} • ${escapeHtml(formatGradeAmharic(c.grade))} • ${c.totalSessions || 0} ቀናት)</div>
            <table>
              <thead>
                <tr>
                  <th class="c" style="width:32px">ተ.ቁ</th>
                  <th style="width:94px">መለያ ቁጥር</th>
                  <th>የተማሪ ስም</th>
                  <th style="width:74px">ክፍል</th>
                  <th class="c">የተገኘ</th>
                  <th class="c">የቀረ</th>
                  <th class="c">ምጣኔ</th>
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>`;
        })
        .join('');

      bodyHtml = `
        <div class="kpi-grid kpi-2">
          <div class="kpi-box"><div class="kpi-label">የተመደቡ ኮርሶች</div><div class="kpi-val">${summary.totalCourses ?? teacherCourses.length}</div></div>
          <div class="kpi-box"><div class="kpi-label">አጠቃላይ ተማሪዎች</div><div class="kpi-val">${summary.totalStudents ?? 0}</div></div>
        </div>
        ${courseBlocks}`;
    }

    return `<!DOCTYPE html>
<html lang="am">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(fileTitle)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Noto Sans Ethiopic', 'Nyala', 'Abyssinica SIL', 'Segoe UI', system-ui, sans-serif;
      font-size: 11px;
      line-height: 1.4;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 12px;
      border-bottom: 2px solid #1657b8;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .church-line {
      font-size: 9.5px;
      font-weight: 700;
      color: #1657b8;
      margin: 0 0 3px 0;
    }
    .doc-title {
      font-size: 15px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 2px 0;
    }
    .doc-sub {
      font-size: 10px;
      color: #475569;
      margin: 0;
    }
    .doc-date {
      text-align: right;
      white-space: nowrap;
      font-size: 9.5px;
      color: #475569;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 4px 8px;
      background: #f8fafc;
    }
    .doc-date strong { display: block; color: #0f172a; font-size: 10.5px; }
    .kpi-grid { display: grid; gap: 8px; margin-bottom: 12px; }
    .kpi-2 { grid-template-columns: repeat(2, 1fr); }
    .kpi-3 { grid-template-columns: repeat(3, 1fr); }
    .kpi-4 { grid-template-columns: repeat(4, 1fr); }
    .kpi-5 { grid-template-columns: repeat(5, 1fr); }
    .kpi-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 7px 9px;
      background: #f8fafc;
    }
    .kpi-danger { background: #fef2f2; border-color: #fecaca; }
    .kpi-label { font-size: 9.5px; font-weight: 700; color: #475569; }
    .kpi-val { font-size: 16px; font-weight: 900; color: #0f172a; margin-top: 2px; }
    .kpi-sub { font-size: 9px; color: #64748b; margin-top: 1px; }
    .section-title {
      font-size: 11.5px;
      font-weight: 800;
      color: #0f172a;
      margin: 10px 0 6px 0;
      padding-left: 6px;
      border-left: 3px solid #1657b8;
    }
    .compact-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 5px 10px;
      margin-bottom: 12px;
    }
    .compact-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border: 1px solid #e2e8f0;
      border-radius: 5px;
      padding: 4px 7px;
      font-size: 10px;
      background: #ffffff;
    }
    .shift-pill {
      display: inline-block;
      font-size: 8.5px;
      font-weight: 700;
      padding: 1px 4px;
      border-radius: 3px;
      background: #f1f5f9;
      color: #334155;
      margin-left: 3px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
      font-size: 10px;
    }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th {
      background: #eff6ff;
      color: #0f172a;
      font-weight: 800;
      font-size: 9.5px;
      text-align: left;
      padding: 6px 5px;
      border: 1px solid #cbd5e1;
    }
    td {
      padding: 4.5px 5px;
      border: 1px solid #e2e8f0;
      color: #1e293b;
      vertical-align: middle;
    }
    tbody tr:nth-child(even) td { background: #f8fafc; }
    .c { text-align: center; }
    .bold { font-weight: 700; }
    .mono { font-family: Consolas, 'Courier New', monospace; font-size: 9.5px; }
    .text-brand { color: #1657b8; }
    .text-ok { color: #059669; }
    .text-warn { color: #d97706; }
    .text-info { color: #2563eb; }
    .text-bad { color: #dc2626; }
    .badge {
      display: inline-block;
      padding: 1px 5px;
      border-radius: 4px;
      font-weight: 800;
      font-size: 9.5px;
    }
    .badge-ok { background: #dcfce7; color: #166534; }
    .badge-warn { background: #fef3c7; color: #92400e; }
    .badge-info { background: #dbeafe; color: #1e40af; }
    .badge-bad { background: #fee2e2; color: #991b1b; }
    .xfer { color: #1657b8; font-weight: 800; font-size: 9px; }
    .xfer-note { font-size: 9px; color: #475569; margin: 2px 0 8px 0; }
    .empty-cell { text-align: center; padding: 14px; color: #64748b; }
    .doc-footer {
      margin-top: 12px;
      padding-top: 6px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="doc-header">
    <div>
      <p class="church-line">ማህደረ ስብሐት ቅድስት ልደታ ለማርያም ደብረ መድኃኒት መድኃኔዓለም ቤተክርስቲያን • ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት</p>
      <h1 class="doc-title">${escapeHtml(docTitle)}</h1>
      <p class="doc-sub">${escapeHtml(docSubtitle)}</p>
    </div>
    <div class="doc-date">
      የተዘጋጀበት ቀን
      <strong>${escapeHtml(todayEth)}</strong>
    </div>
  </div>
  ${bodyHtml}
  <div class="doc-footer">
    <span>ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት — የመገኘት ክትትል ሥርዓት</span>
    <span>የተዘጋጀበት ቀን: ${escapeHtml(todayEth)}</span>
  </div>
</body>
</html>`;
  };

  const handlePrint = () => {
    if (!data) {
      toast.error('እባክዎ መጀመሪያ ሪፖርት ያመንጩ');
      return;
    }
    const html = buildPrintableReportHtml();
    if (!html) {
      window.print();
      return;
    }

    // Print via a clean, isolated hidden iframe so sidebar/header/backdrop-blur never corrupt the PDF
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const fileTitle = `Tekle-Sawiros-${reportType}-report-${getEthiopianLocalDateString()}`;
    const prevDocTitle = document.title;

    const cleanup = () => {
      document.title = prevDocTitle;
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    try {
      const iframeWin = iframe.contentWindow;
      const iframeDoc = iframeWin.document;
      iframeDoc.open();
      iframeDoc.write(html);
      iframeDoc.close();

      let printed = false;
      const triggerPrint = () => {
        if (printed) return;
        printed = true;
        try {
          document.title = fileTitle;
          iframeWin.onafterprint = cleanup;
          iframeWin.focus();
          iframeWin.print();
        } catch (err) {
          cleanup();
          window.print();
        }
        setTimeout(cleanup, 120000);
      };

      if (iframeDoc.fonts && iframeDoc.fonts.ready) {
        iframeDoc.fonts.ready.then(() => setTimeout(triggerPrint, 80)).catch(triggerPrint);
        setTimeout(triggerPrint, 450);
      } else {
        setTimeout(triggerPrint, 180);
      }
    } catch (err) {
      cleanup();
      window.print();
    }
  };

  // ─── Header Banner for UI & Print ──────────────────────────────────
  const ReportHeaderBanner = ({ title, subtitle }) => (
    <div className="bg-gradient-to-r from-[#1657b8]/10 via-amber-500/5 to-transparent p-5 rounded-2xl border border-blue-100 dark:border-blue-900/40 mb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-[#1657b8] animate-pulse"></span>
          <p className="text-xs font-bold tracking-wider text-[#1657b8] dark:text-blue-400 uppercase">
            ማህደረ ስብሐት ቅድስት ልደታ ለማርያም ደብረ መድኃኒት መድኃኔዓለም ቤተክርስቲያን • ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት
          </p>
        </div>
        <h2 className="text-xl font-black text-main tracking-tight">{title}</h2>
        {subtitle && <p className="text-xs text-muted font-medium">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-3 text-right">
        <div className="bg-white/80 dark:bg-slate-900/80 px-3.5 py-2 rounded-xl border border-subtle text-xs space-y-0.5">
          <div className="text-muted font-medium">የተዘጋጀበት ቀን</div>
          <div className="font-bold text-main">{formatEthiopianDate(new Date())}</div>
        </div>
      </div>
    </div>
  );

  // ─── Student Report View ──────────────────────────────────────────
  const renderStudentReport = () => {
    if (!data) return null;
    const { student, summary = {}, courseSummaries = [], attendanceHistory = [] } = data;
    const studentTypeLabel = student.studentType === 'distance' ? 'የርቀት' : student.studentType === 'adult' ? 'የአዋቂ' : 'መደበኛ';
    const shiftLabel = student.shift === 'night' ? 'የማታ' : student.shift === 'morning' ? 'የጠዋት' : 'የሳምንት መጨረሻ';
    const rate = summary.overallRate ?? 0;

    return (
      <div className="space-y-6">
        <ReportHeaderBanner 
          title={`የተማሪ ${student.fullName} የተሟላ የመገኘትና የትምህርት ሪፖርት`}
          subtitle={`የተማሪ መለያ ቁጥር: ${student.studentId || '—'} | ክፍል: ${formatGradeAmharic(student.grade)}`}
        />

        {/* Student Profile & Quick Info */}
        <Card className="p-6 bg-surface-card border-subtle overflow-hidden relative">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-muted uppercase">ሙሉ ስም</span>
              <div className="text-base font-bold text-main flex items-center gap-2">
                <User className="w-4 h-4 text-brand-primary" /> {student.fullName}
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-muted uppercase">መለያ ቁጥር / ክፍል</span>
              <div className="text-sm font-bold text-main flex items-center gap-2">
                <Badge variant="primary">{student.studentId || '—'}</Badge>
                <Badge variant="neutral">{formatGradeAmharic(student.grade)}</Badge>
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-muted uppercase">ዓይነት / ፈረቃ</span>
              <div className="text-sm font-medium text-main flex items-center gap-1.5">
                <Badge variant="info">{studentTypeLabel}</Badge>
                <Badge variant="warning">{shiftLabel}</Badge>
              </div>
            </div>
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-muted uppercase">አድራሻ</span>
              <div className="text-xs text-muted space-y-0.5">
                <div className="flex items-center gap-1.5"><Phone className="w-3 h-3 text-muted" /> {student.phone || '—'}</div>
                <div className="flex items-center gap-1.5"><Mail className="w-3 h-3 text-muted" /> {student.email || '—'}</div>
              </div>
            </div>
          </div>
        </Card>

        {/* Attendance Summary KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <Card className="p-4 bg-surface-card border-subtle flex flex-col justify-between">
            <span className="text-xs text-muted font-medium flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-blue-500" /> የተመዘገቡ ኮርሶች
            </span>
            <div className="text-2xl font-black text-main mt-2">
              {summary.totalCourses ?? courseSummaries.length}
            </div>
            <span className="text-[10px] text-muted mt-1">አጠቃላይ ኮርሶች</span>
          </Card>

          <Card className="p-4 bg-surface-card border-subtle flex flex-col justify-between">
            <span className="text-xs text-muted font-medium flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-500" /> ክፍለ ጊዜዎች
            </span>
            <div className="text-2xl font-black text-main mt-2">
              {summary.totalSessions ?? 0}
            </div>
            <span className="text-[10px] text-muted mt-1">የተካሄዱ ቀናት</span>
          </Card>

          <Card className="p-4 bg-surface-card border-subtle flex flex-col justify-between">
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> የተገኘበት
            </span>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2">
              {summary.totalAttended ?? 0}
            </div>
            <span className="text-[10px] text-muted mt-1">የተሳተፈባቸው ቀናት</span>
          </Card>

          <Card className="p-4 bg-surface-card border-subtle flex flex-col justify-between">
            <span className="text-xs text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1.5">
              <XCircle className="w-3.5 h-3.5" /> የቀረበት
            </span>
            <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-2">
              {summary.totalMissed ?? 0}
            </div>
            <span className="text-[10px] text-muted mt-1">ያመለጠው ክፍለ ጊዜ</span>
          </Card>

          <Card className="p-4 bg-surface-card border-subtle flex flex-col justify-between col-span-2 sm:col-span-1">
            <span className="text-xs text-muted font-medium flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-amber-500" /> የመገኘት ምጣኔ
            </span>
            <div className="text-2xl font-black text-main mt-2 flex items-center gap-2">
              {rate}%
            </div>
            <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
              <div 
                className={`h-full rounded-full transition-all duration-500 ${rate >= 75 ? 'bg-emerald-500' : rate >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`}
                style={{ width: `${Math.min(100, Math.max(0, rate))}%` }}
              ></div>
            </div>
          </Card>
        </div>

        {/* Courses Summary Table */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-sm text-main flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-brand-primary" /> የኮርሶች ዝርዝር የመገኘት ማጠቃለያ
            </h4>
            <Badge variant="neutral">{courseSummaries.length} ኮርሶች</Badge>
          </div>
          
          <div className="overflow-x-auto rounded-xl border border-subtle">
            <table className="w-full text-left text-sm text-muted">
              <thead className="bg-surface-page text-xs font-bold text-main uppercase border-b border-subtle">
                <tr>
                  <th className="py-3 px-4">የኮርስ ኮድ</th>
                  <th className="py-3 px-4">የኮርስ ስም</th>
                  <th className="py-3 px-4">መምህር</th>
                  <th className="py-3 px-4 text-center">ክፍለ ጊዜ</th>
                  <th className="py-3 px-4 text-center">የተገኘበት</th>
                  <th className="py-3 px-4 text-center">የቀረበት</th>
                  <th className="py-3 px-4 text-center">የመገኘት ምጣኔ</th>
                  <th className="py-3 px-4 text-center">ሁኔታ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {courseSummaries.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="py-6 text-center text-xs text-muted">የተመዘገበበት ኮርስ የለም።</td>
                  </tr>
                ) : (
                  courseSummaries.map((cs) => {
                    const cRate = cs.rate ?? (cs.totalSessions > 0 ? Math.round((cs.attended / cs.totalSessions) * 100) : 0);
                    return (
                      <tr key={cs.courseId} className="hover:bg-surface-page/50 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs font-bold text-brand-primary">{cs.courseCode || '—'}</td>
                        <td className="py-3 px-4 font-semibold text-main">{cs.courseName}</td>
                        <td className="py-3 px-4 text-xs font-medium text-main">{cs.teacherName}</td>
                        <td className="py-3 px-4 text-center font-semibold text-main">{cs.totalSessions}</td>
                        <td className="py-3 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">{cs.attended}</td>
                        <td className="py-3 px-4 text-center font-bold text-rose-600 dark:text-rose-400">{cs.missed}</td>
                        <td className="py-3 px-4 text-center font-bold">
                          <span className={cRate >= 75 ? 'text-emerald-600 dark:text-emerald-400' : cRate >= 50 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}>
                            {cRate}%
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <Badge variant={cRate >= 75 ? 'success' : cRate >= 50 ? 'warning' : 'danger'}>
                            {cRate >= 75 ? 'በጣም ጥሩ' : cRate >= 50 ? 'መካከለኛ' : 'ዝቅተኛ'}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Attendance History Table */}
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-sm text-main flex items-center gap-2">
              <Calendar className="w-4 h-4 text-brand-primary" /> የተሳትፎና የመገኘት ታሪክ መዝገብ
            </h4>
            <Badge variant="neutral">{attendanceHistory.length} ምዝገባዎች</Badge>
          </div>

          <div className="overflow-x-auto rounded-xl border border-subtle">
            <table className="w-full text-left text-sm text-muted">
              <thead className="bg-surface-page text-xs font-bold text-main uppercase border-b border-subtle">
                <tr>
                  <th className="py-3 px-4">ተ.ቁ</th>
                  <th className="py-3 px-4">ቀን (በኢትዮጵያ)</th>
                  <th className="py-3 px-4">የመግቢያ ሰዓት</th>
                  <th className="py-3 px-4">ኮርስ</th>
                  <th className="py-3 px-4">መምህር</th>
                  <th className="py-3 px-4">ፈረቃ</th>
                  <th className="py-3 px-4 text-center">ሁኔታ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {attendanceHistory.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="py-6 text-center text-xs text-muted">የመገኘት ታሪክ አልተገኘም።</td>
                  </tr>
                ) : (
                  attendanceHistory.map((h, idx) => (
                    <tr key={h._id || idx} className="hover:bg-surface-page/50 transition-colors">
                      <td className="py-3 px-4 text-xs text-muted">{idx + 1}</td>
                      <td className="py-3 px-4 font-medium text-main">{formatEthiopianDate(h.date)}</td>
                      <td className="py-3 px-4 font-mono text-xs text-muted">
                        {h.checkInTime ? new Date(h.checkInTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                      </td>
                      <td className="py-3 px-4 font-medium text-main">
                        {h.courseName} {h.courseCode && <span className="text-xs text-muted">({h.courseCode})</span>}
                      </td>
                      <td className="py-3 px-4 text-xs text-muted">{h.teacherName || '—'}</td>
                      <td className="py-3 px-4 text-xs text-muted">{h.shift || '—'}</td>
                      <td className="py-3 px-4 text-center">
                        {(() => {
                          const st = h.status || 'Present';
                          const cfg =
                            st === 'Present'
                              ? { variant: 'success', label: 'ተገኝቷል (Present)', Icon: CheckCircle2 }
                              : st === 'Late'
                              ? { variant: 'warning', label: 'ዘግይቷል (Late)', Icon: Clock }
                              : st === 'Excused'
                              ? { variant: 'info', label: 'በፈቃድ (Excused)', Icon: AlertTriangle }
                              : { variant: 'danger', label: 'ቀሪ (Absent)', Icon: XCircle };
                          const StatusIcon = cfg.Icon;
                          return (
                            <div className="inline-flex flex-col items-center gap-0.5">
                              <Badge variant={cfg.variant}>
                                <StatusIcon className="w-3 h-3 mr-1" /> {cfg.label}
                              </Badge>
                              {h.note && (
                                <span className="text-[10px] text-muted max-w-[160px] truncate" title={h.note}>
                                  📝 {h.note}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  };

  // ─── Grade Report View ───────────────────────────────────────────
  const renderGradeReport = () => {
    if (!data) return null;
    const { grade, summary = {}, students: gradeStudents = [], filters = {} } = data;
    return (
      <div className="space-y-6">
        <ReportHeaderBanner 
          title={`የ${grade} የመገኘትና የክትትል ሪፖርት`}
          subtitle={`አጠቃላይ ተማሪዎች: ${summary.totalStudents ?? gradeStudents.length} | አማካይ የመገኘት ምጣኔ: ${summary.averageRate ?? 0}%`}
        />

        {/* Active Filters Summary Pill Bar */}
        <div className="flex flex-wrap items-center gap-2 p-3 bg-surface-card rounded-2xl border border-subtle text-xs">
          <span className="font-bold text-main">የተመረጡ ማጣሪያዎች፦</span>
          <Badge variant="brand">
            ክፍል: {formatGradeAmharic(grade)}
          </Badge>
          <Badge variant={filters.shift === 'night' ? 'warning' : 'neutral'}>
            ፈረቃ: {filters.shift === 'night' ? 'የማታ ፈረቃ (Night)' : filters.shift === 'weekend' ? 'የቀን / ቅዳሜና እሁድ (Weekend/Day)' : 'ሁሉም ፈረቃ (All Shifts)'}
          </Badge>
          <Badge variant={filters.studentType === 'distance' ? 'info' : 'neutral'}>
            ዘርፍ: {filters.studentType === 'distance' ? 'የርቀት (Distance)' : filters.studentType === 'regular' ? 'መደበኛ (Regular)' : 'ሁሉም ዘርፍ (All Types)'}
          </Badge>
          {(filters.startDate || filters.endDate) && (
            <Badge variant="neutral">
              ቀን: {filters.startDate && filters.endDate ? `${filters.startDate} እስከ ${filters.endDate}` : filters.startDate ? `ከ ${filters.startDate}` : `እስከ ${filters.endDate}`}
            </Badge>
          )}
          {(summary.isManuallyAdjusted || customSessions) && (
            <Badge variant="warning">
              ክፍለ-ጊዜ: {summary.totalSessions} (በእጅ የተስተካከለ)
            </Badge>
          )}
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <Card className="p-4 bg-surface-card border-subtle">
            <span className="text-xs text-muted font-medium flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-blue-500" /> አጠቃላይ ተማሪዎች
            </span>
            <div className="text-2xl font-black text-main mt-2">
              {summary.totalStudents ?? gradeStudents.length}
            </div>
          </Card>
          <Card className="p-4 bg-surface-card border-subtle relative group">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted font-medium flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-500" /> የተካሄዱ ክፍለ-ጊዜዎች
              </span>
              <div className="flex items-center gap-1">
                {summary.isManuallyAdjusted && (
                  <Badge variant="warning" size="xs">የተስተካከለ</Badge>
                )}
                {!isEditingSessions && (
                  <button
                    type="button"
                    onClick={() => {
                      setTempSessionsInput(String(summary.totalSessions ?? 0));
                      setIsEditingSessions(true);
                    }}
                    title="ይህንን ቁጥር በእጅ ያስተካክሉ"
                    className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-indigo-600 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {isEditingSessions ? (
              <div className="flex items-center gap-1.5 mt-2">
                <input
                  type="number"
                  min="1"
                  value={tempSessionsInput}
                  onChange={(e) => setTempSessionsInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveInPlaceSessions();
                    if (e.key === 'Escape') setIsEditingSessions(false);
                  }}
                  autoFocus
                  className="w-20 px-2 py-1 text-base font-black rounded-lg border border-indigo-400 dark:border-indigo-600 bg-white dark:bg-slate-900 text-main focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
                <button
                  type="button"
                  onClick={handleSaveInPlaceSessions}
                  className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                  title="አስቀምጥ"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingSessions(false)}
                  className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 transition-colors cursor-pointer"
                  title="ሰርዝ"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="text-2xl font-black text-main mt-2 flex items-baseline justify-between">
                <span>{summary.totalSessions ?? 0}</span>
                <span className="text-[10px] text-muted font-normal">ክፍለ-ጊዜ</span>
              </div>
            )}
          </Card>
          <Card className="p-4 bg-surface-card border-subtle">
            <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> አጠቃላይ መገኘት
            </span>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2">
              {summary.totalAttended ?? 0}
            </div>
            {summary.totalLate > 0 && (
              <span className="text-[10px] text-amber-500 font-bold block mt-1">
                ({summary.totalLate} ዘግይቶ የተገኘ)
              </span>
            )}
          </Card>
          <Card className="p-4 bg-surface-card border-subtle">
            <span className="text-xs text-rose-600 dark:text-rose-400 font-medium flex items-center gap-1.5">
              <XCircle className="w-3.5 h-3.5" /> ቀሪ / በፈቃድ
            </span>
            <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-2">
              {summary.totalAbsent ?? 0}
            </div>
            {(summary.totalExcused > 0 || summary.atRiskCount > 0) && (
              <span className="text-[10px] text-muted font-bold block mt-1">
                {summary.totalExcused > 0 ? `🔵 ${summary.totalExcused} በፈቃድ ` : ''}
                {summary.atRiskCount > 0 ? `• ⚠️ ${summary.atRiskCount} ዝቅተኛ` : ''}
              </span>
            )}
          </Card>
          <Card className="p-4 bg-surface-card border-subtle">
            <span className="text-xs text-amber-500 font-medium flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5" /> አማካይ የመገኘት ምጣኔ
            </span>
            <div className="text-2xl font-black text-main mt-2">
              {summary.averageRate ?? 0}%
            </div>
          </Card>
        </div>

        {/* Recent Class Sessions Held for this Grade */}
        {Array.isArray(data.sessions) && data.sessions.length > 0 && (
          <Card className="p-5 space-y-3">
            <h4 className="font-bold text-sm text-main flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-500" /> የተካሄዱ የክፍል ክፍለ-ጊዜያት ({data.sessions.length})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {data.sessions.slice(0, 9).map((cs) => (
                <div
                  key={cs._id}
                  className="p-3 rounded-xl bg-surface-page/70 border border-subtle flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-main truncate">{cs.title || formatGradeAmharic(grade)}</p>
                    <p className="text-[11px] text-muted">
                      📅 {cs.sessionDate ? formatEthiopianDate(cs.sessionDate) : '—'}
                      {cs.startTime ? ` • ⏰ ${cs.startTime}` : ''}
                    </p>
                  </div>
                  <Badge variant={cs.status === 'open' || cs.status === 'active' ? 'success' : 'neutral'} size="xs">
                    {cs.status === 'open' || cs.status === 'active' ? 'ክፍት' : 'ተዘግቷል'}
                  </Badge>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Grade Students Table */}
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="font-bold text-sm text-main flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-brand-primary" /> የተማሪዎች ዝርዝር የመገኘት ሁኔታ
              {summary.atRiskCount > 0 && (
                <Badge variant="danger" size="xs">⚠️ {summary.atRiskCount} ዝቅተኛ (&lt;75%)</Badge>
              )}
            </h4>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="ስም ወይም መለያ ፈልግ..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-subtle bg-surface-page text-main focus:outline-none focus:ring-2 focus:ring-brand-primary/30 w-44"
                />
              </div>
              <button
                type="button"
                onClick={() => setOnlyAtRisk((v) => !v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  onlyAtRisk
                    ? 'bg-rose-600 text-white border-rose-600'
                    : 'bg-surface-page text-muted border-subtle hover:text-main'
                }`}
              >
                ⚠️ ዝቅተኛ ብቻ (&lt;75%)
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-subtle">
            <table className="w-full text-left text-sm text-muted">
              <thead className="bg-surface-page text-xs font-bold text-main uppercase border-b border-subtle">
                <tr>
                  <th className="py-3 px-3">ተ.ቁ</th>
                  <th className="py-3 px-3">መለያ ቁጥር</th>
                  <th className="py-3 px-3">የተማሪ ስም</th>
                  <th className="py-3 px-3">ዓይነት / ፈረቃ</th>
                  <th className="py-3 px-3 text-center">የተገኘበት</th>
                  <th className="py-3 px-3 text-center">የዘገየበት</th>
                  <th className="py-3 px-3 text-center">በፈቃድ</th>
                  <th className="py-3 px-3 text-center">የቀረበት</th>
                  <th className="py-3 px-3 text-center">ክፍለ ጊዜ</th>
                  <th className="py-3 px-3 text-center">የመገኘት ምጣኔ</th>
                  <th className="py-3 px-3 text-center">ደረጃ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {(() => {
                  const q = tableSearch.trim().toLowerCase();
                  const filtered = gradeStudents.filter((s) => {
                    const sRate = s.overallRate ?? (s.overallSessions > 0 ? Math.round((s.overallAttended / s.overallSessions) * 100) : 0);
                    if (onlyAtRisk && !(s.overallSessions > 0 && sRate < 75)) return false;
                    if (q) {
                      const hay = `${s.studentName || ''} ${s.studentCustomId || ''} ${s.phone || ''}`.toLowerCase();
                      if (!hay.includes(q)) return false;
                    }
                    return true;
                  });
                  if (filtered.length === 0) {
                    return (
                      <tr>
                        <td colSpan="11" className="py-6 text-center text-xs text-muted">በተመረጡት ማጣሪያዎች የተገኘ ተማሪ የለም።</td>
                      </tr>
                    );
                  }
                  return filtered.map((s, idx) => {
                    const sRate = s.overallRate ?? (s.overallSessions > 0 ? Math.round((s.overallAttended / s.overallSessions) * 100) : 0);
                    return (
                      <tr key={s.studentId || idx} className="hover:bg-surface-page/50 transition-colors">
                        <td className="py-3 px-3 text-xs text-muted">{idx + 1}</td>
                        <td className="py-3 px-3 font-mono text-xs font-bold text-brand-primary">{s.studentCustomId || '—'}</td>
                        <td className="py-3 px-3 font-semibold text-main">{s.studentName}</td>
                        <td className="py-3 px-3 text-xs">
                          <span className="font-medium text-main">{s.studentType === 'distance' ? 'የርቀት' : 'መደበኛ'}</span>
                          <span className="text-muted ml-1">({s.shift === 'night' ? 'ማታ' : 'ቀን'})</span>
                          {s.hasShiftTransferHistory && (
                            <span
                              className="ml-1 inline-flex items-center px-1 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-[10px] font-bold"
                              title={
                                s.shiftHistory
                                  ? `ከሌላ ፈረቃ የተዛወረ — ${s.shiftHistory.currentShift === 'night' ? 'ማታ' : 'ቀን'}: ${s.shiftHistory.currentShiftAttended}/${s.shiftHistory.currentShiftTotal} • ቀድሞ (${s.shiftHistory.otherShift === 'night' ? 'ማታ' : 'ቀን'}): ${s.shiftHistory.otherShiftAttended}/${s.shiftHistory.otherShiftTotal}`
                                  : 'ከሌላ ፈረቃ የተዛወረ (ቀድሞ የነበረው ታሪክ ተካቷል)'
                              }
                            >
                              ⇄
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-emerald-600 dark:text-emerald-400">{s.overallAttended || 0}</td>
                        <td className="py-3 px-3 text-center font-medium text-amber-600 dark:text-amber-400">{s.late || 0}</td>
                        <td className="py-3 px-3 text-center font-medium text-blue-600 dark:text-blue-400">{s.excused || 0}</td>
                        <td className="py-3 px-3 text-center font-bold text-rose-600 dark:text-rose-400">{s.overallMissed ?? s.absent ?? 0}</td>
                        <td className="py-3 px-3 text-center font-medium text-main">{s.overallSessions || 0}</td>
                        <td className="py-3 px-3 text-center font-bold">
                          <span className={sRate >= 75 ? 'text-emerald-600 dark:text-emerald-400' : sRate >= 50 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}>
                            {sRate}%
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <Badge variant={sRate >= 75 ? 'success' : sRate >= 50 ? 'warning' : 'danger'}>
                            {sRate >= 75 ? 'በጣም ጥሩ' : sRate >= 50 ? 'መካከለኛ' : 'ዝቅተኛ'}
                          </Badge>
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  };

  // ─── Course Report View ──────────────────────────────────────────
  const renderCourseReport = () => {
    if (!data) return null;
    const { course = {}, summary = {}, students: courseStudents = [] } = data;
    return (
      <div className="space-y-6">
        <ReportHeaderBanner 
          title={`የኮርስ መገኘት ሪፖርት: ${course.name || '—'}`}
          subtitle={`ኮድ: ${course.code || '—'} | መምህር: ${course.teacherName || 'ያልተመደበ'} | ክፍል: ${formatGradeAmharic(course.grade)}`}
        />

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <Card className="p-4 bg-surface-card border-subtle">
            <span className="text-xs text-muted font-medium flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-blue-500" /> የተመዘገቡ ተማሪዎች
            </span>
            <div className="text-2xl font-black text-main mt-2">
              {summary.totalEnrolled ?? courseStudents.length}
            </div>
          </Card>
          <Card className="p-4 bg-surface-card border-subtle">
            <span className="text-xs text-muted font-medium flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-500" /> አጠቃላይ ክፍለ-ጊዜዎች
            </span>
            <div className="text-2xl font-black text-main mt-2">
              {summary.totalSessions ?? 0}
            </div>
          </Card>
          <Card className="p-4 bg-surface-card border-subtle col-span-2 sm:col-span-1">
            <span className="text-xs text-amber-500 font-medium flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5" /> አማካይ የኮርስ የመገኘት ምጣኔ
            </span>
            <div className="text-2xl font-black text-main mt-2">
              {summary.averageRate ?? 0}%
            </div>
          </Card>
        </div>

        {/* Students in Course Table */}
        <Card className="p-5 space-y-4">
          <h4 className="font-bold text-sm text-main flex items-center gap-2">
            <Users className="w-4 h-4 text-brand-primary" /> በኮርሱ የተመዘገቡ ተማሪዎች መገኘት
          </h4>

          <div className="overflow-x-auto rounded-xl border border-subtle">
            <table className="w-full text-left text-sm text-muted">
              <thead className="bg-surface-page text-xs font-bold text-main uppercase border-b border-subtle">
                <tr>
                  <th className="py-3 px-4">ተ.ቁ</th>
                  <th className="py-3 px-4">መለያ ቁጥር</th>
                  <th className="py-3 px-4">የተማሪ ስም</th>
                  <th className="py-3 px-4">ስልክ</th>
                  <th className="py-3 px-4 text-center">የተገኘበት</th>
                  <th className="py-3 px-4 text-center">የቀረበት</th>
                  <th className="py-3 px-4 text-center">ክፍለ ጊዜ</th>
                  <th className="py-3 px-4 text-center">የመገኘት ምጣኔ</th>
                  <th className="py-3 px-4 text-center">ሁኔታ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {courseStudents.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="py-6 text-center text-xs text-muted">በዚህ ኮርስ የተመዘገበ ተማሪ የለም።</td>
                  </tr>
                ) : (
                  courseStudents.map((s, idx) => {
                    const sRate = s.rate ?? (s.totalSessions > 0 ? Math.round((s.attended / s.totalSessions) * 100) : 0);
                    return (
                      <tr key={s.studentId || idx} className="hover:bg-surface-page/50 transition-colors">
                        <td className="py-3 px-4 text-xs text-muted">{idx + 1}</td>
                        <td className="py-3 px-4 font-mono text-xs font-bold text-brand-primary">{s.studentCustomId || '—'}</td>
                        <td className="py-3 px-4 font-semibold text-main">{s.studentName}</td>
                        <td className="py-3 px-4 text-xs text-muted">{s.phone || '—'}</td>
                        <td className="py-3 px-4 text-center font-bold text-emerald-600 dark:text-emerald-400">{s.attended}</td>
                        <td className="py-3 px-4 text-center font-bold text-rose-600 dark:text-rose-400">{s.missed}</td>
                        <td className="py-3 px-4 text-center font-medium text-main">{s.totalSessions}</td>
                        <td className="py-3 px-4 text-center font-bold">
                          <span className={sRate >= 75 ? 'text-emerald-600 dark:text-emerald-400' : sRate >= 50 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}>
                            {sRate}%
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <Badge variant={sRate >= 75 ? 'success' : sRate >= 50 ? 'warning' : 'danger'}>
                            {sRate >= 75 ? 'በጣም ጥሩ' : sRate >= 50 ? 'መካከለኛ' : 'ዝቅተኛ'}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  };

  // ─── Teacher Report View ─────────────────────────────────────────
  const renderTeacherReport = () => {
    if (!data) return null;
    const { teacher = {}, summary = {}, courses: teacherCourses = [] } = data;
    return (
      <div className="space-y-6">
        <ReportHeaderBanner 
          title={`የመምህር ${teacher.fullName || '—'} የኮርሶችና የተማሪዎች ሪፖርት`}
          subtitle={`ኢሜይል: ${teacher.email || '—'} | ስልክ: ${teacher.phone || '—'}`}
        />

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 gap-4">
          <Card className="p-4 bg-surface-card border-subtle">
            <span className="text-xs text-muted font-medium flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-blue-500" /> የተመደቡ ኮርሶች
            </span>
            <div className="text-2xl font-black text-main mt-2">
              {summary.totalCourses ?? teacherCourses.length}
            </div>
          </Card>
          <Card className="p-4 bg-surface-card border-subtle">
            <span className="text-xs text-muted font-medium flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-indigo-500" /> አጠቃላይ ተማሪዎች
            </span>
            <div className="text-2xl font-black text-main mt-2">
              {summary.totalStudents ?? 0}
            </div>
          </Card>
        </div>

        {/* Courses Cards */}
        {(teacherCourses || []).map((c, idx) => (
          <Card key={c.courseId || idx} className="p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-subtle">
              <div>
                <h4 className="font-bold text-base text-main">{c.courseName}</h4>
                <div className="flex items-center gap-2 mt-1">
                  <Badge variant="primary">{c.courseCode || '—'}</Badge>
                  <Badge variant="neutral">ክፍል: {formatGradeAmharic(c.grade)}</Badge>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="info">የተካሄዱ ቀናት: {c.totalSessions || 0}</Badge>
                <Badge variant="neutral">ተማሪዎች: {c.enrolledCount || (c.students || []).length}</Badge>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-subtle">
              <table className="w-full text-left text-xs text-muted">
                <thead className="bg-surface-page text-[11px] font-bold text-main uppercase border-b border-subtle">
                  <tr>
                    <th className="py-2.5 px-3">ተ.ቁ</th>
                    <th className="py-2.5 px-3">የተማሪ መለያ ቁጥር</th>
                    <th className="py-2.5 px-3">የተማሪ ሙሉ ስም</th>
                    <th className="py-2.5 px-3">ክፍል</th>
                    <th className="py-2.5 px-3 text-center">የተገኘበት</th>
                    <th className="py-2.5 px-3 text-center">የቀረበት</th>
                    <th className="py-2.5 px-3 text-center">አጠቃላይ ክፍለ ጊዜ</th>
                    <th className="py-2.5 px-3 text-center">የመገኘት ምጣኔ %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-subtle">
                  {(c.students || []).length === 0 ? (
                    <tr>
                      <td colSpan="8" className="py-4 text-center text-muted">የተመዘገበ ተማሪ የለም።</td>
                    </tr>
                  ) : (
                    (c.students || []).map((s, sIdx) => {
                      const rate = s.rate ?? (s.totalSessions > 0 ? Math.round((s.attended / s.totalSessions) * 100) : 0);
                      return (
                        <tr key={s.studentId || sIdx} className="hover:bg-surface-page/50">
                          <td className="py-2.5 px-3">{sIdx + 1}</td>
                          <td className="py-2.5 px-3 font-mono font-bold text-brand-primary">{s.studentCustomId || '—'}</td>
                          <td className="py-2.5 px-3 font-semibold text-main">{s.studentName}</td>
                          <td className="py-2.5 px-3">{formatGradeAmharic(s.grade || c.grade)}</td>
                          <td className="py-2.5 px-3 text-center font-bold text-emerald-600">{s.attended || 0}</td>
                          <td className="py-2.5 px-3 text-center font-bold text-rose-500">{s.missed || 0}</td>
                          <td className="py-2.5 px-3 text-center">{s.totalSessions || 0}</td>
                          <td className="py-2.5 px-3 text-center font-bold">{rate}%</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        ))}
      </div>
    );
  };

  // ─── Overview & At-Risk Report View ──────────────────────────────
  const renderOverviewReport = () => {
    if (!data) return null;
    const { summary = {}, byGrade = [], byGradeShift = [], atRiskStudents = [], filters = {} } = data;
    const formatShiftLabel = (sh, stType) => {
      if (String(stType || '').toLowerCase() === 'distance' || sh === 'distance') {
        return { text: '🌐 የርቀት', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800' };
      }
      if (/night|ማታ/i.test(String(sh || ''))) {
        return { text: '🌙 ማታ', cls: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700' };
      }
      return { text: '☀️ ቀን', cls: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800' };
    };
    const activeAtRiskCount = atRiskStudents.filter((s) => (s.attended || 0) > 0).length;
    const neverAttendedAtRiskCount = atRiskStudents.filter((s) => (s.attended || 0) === 0).length;
    const q = tableSearch.trim().toLowerCase();
    const filteredRisk = atRiskStudents.filter((s) => {
      if (riskSegment === 'active' && (s.attended || 0) === 0) return false;
      if (riskSegment === 'never' && (s.attended || 0) > 0) return false;
      if (!q) return true;
      const shiftWord = formatShiftLabel(s.shift, s.studentType).text;
      return `${s.studentName || ''} ${s.studentCustomId || ''} ${s.grade || ''} ${shiftWord} ${s.shift || ''} ${s.phone || ''}`.toLowerCase().includes(q);
    });

    return (
      <div className="space-y-6">
        <ReportHeaderBanner
          title="አጠቃላይ የሰንበት ት/ቤት የተገኝነት እና ዝቅተኛ መገኘት ሪፖርት"
          subtitle={`የቀን ክልል: ${filters.startDate || 'ሁሉም'} — ${filters.endDate || 'ዛሬ'} | ዝቅተኛ መለኪያ: <${filters.threshold || 75}%`}
        />

        {/* KPI Grid — Executive Summary (no misleading raw cumulative Present/Absent record sums) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <Card className="p-4 bg-surface-card border-subtle">
            <span className="text-[11px] text-muted font-medium">አጠቃላይ ተገኝነት</span>
            <div className="text-2xl font-black text-brand-primary mt-1">{summary.attendanceRate ?? 0}%</div>
            {summary.activeTrackedStudents > 0 && summary.neverAttendedCount > 0 ? (
              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block mt-0.5">
                ንቁ ተማሪዎች ({summary.activeTrackedStudents}): {summary.activeAttendanceRate ?? 0}%
              </span>
            ) : (
              <span className="text-[10px] text-muted block">{summary.totalSessions ?? 0} ክፍለ-ጊዜያት</span>
            )}
          </Card>
          <Card className="p-4 bg-surface-card border-subtle">
            <span className="text-[11px] text-muted font-medium">የተከታተሉ ተማሪዎች</span>
            <div className="text-2xl font-black text-main mt-1">{summary.trackedStudents ?? 0}</div>
            <span className="text-[10px] text-muted block">
              ንቁ: <strong className="text-emerald-600">{summary.activeTrackedStudents ?? 0}</strong> • 0%: <strong className="text-rose-600">{summary.neverAttendedCount ?? 0}</strong>
            </span>
          </Card>
          <Card className="p-4 bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/40">
            <span className="text-[11px] text-rose-600 font-bold flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" /> ዝቅተኛ (&lt;{filters.threshold || 75}%)
            </span>
            <div className="text-2xl font-black text-rose-600 mt-1">{summary.atRiskCount ?? atRiskStudents.length}</div>
            {summary.neverAttendedCount > 0 && (
              <span className="text-[10px] font-semibold text-rose-600/80 dark:text-rose-400 block">
                ያልጀመሩ (0%): {summary.neverAttendedCount}
              </span>
            )}
          </Card>
          <Card className="p-4 bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/40">
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">🌟 ጥሩ ተገኝነት (≥90%)</span>
            <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{summary.excellentCount ?? 0}</div>
            <span className="text-[10px] text-muted block">በሰዓቱ ምጣኔ: {summary.onTimeRate ?? 0}%</span>
          </Card>
        </div>

        {/* Grade+Shift Breakdown + Overall Grade Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-5 space-y-4">
            <h4 className="font-bold text-sm text-main flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-brand-primary" /> በክፍል እና በፈረቃ ንጽጽር (By Grade &amp; Shift)
            </h4>
            {byGradeShift.length === 0 ? (
              <p className="text-xs text-muted py-6 text-center">በዚህ ጊዜ ውስጥ የተመዘገበ መረጃ የለም።</p>
            ) : (
              <div className="space-y-2.5">
                {byGradeShift.map((gs) => {
                  const badge = formatShiftLabel(gs.shift);
                  return (
                    <div key={`${gs.grade}_${gs.shift}`} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-semibold text-main inline-flex items-center gap-1.5">
                          <span>{formatGradeAmharic(gs.grade)}</span>
                          <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${badge.cls}`}>
                            {badge.text}
                          </span>
                        </span>
                        <span className="font-bold text-main shrink-0">
                          {gs.rate}% <span className="text-[10px] text-muted font-normal">(✅{gs.attended} • 🟡{gs.late} • ❌{gs.absent})</span>
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-surface-page rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${gs.rate >= 75 ? 'bg-emerald-500' : gs.rate >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`}
                          style={{ width: `${Math.min(100, gs.rate)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-5 space-y-4">
            <h4 className="font-bold text-sm text-main flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-brand-primary" /> በክፍል ደረጃ ንጽጽር (By Grade)
            </h4>
            {byGrade.length === 0 ? (
              <p className="text-xs text-muted py-6 text-center">የክፍል መረጃ የለም።</p>
            ) : (
              <div className="space-y-2.5">
                {byGrade.map((g) => (
                  <div key={g.grade} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-main">{formatGradeAmharic(g.grade)}</span>
                      <span className="font-bold text-main">
                        {g.rate}% <span className="text-[10px] text-muted font-normal">(✅{g.attended} • 🟡{g.late} • ❌{g.absent})</span>
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-surface-page rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${g.rate >= 75 ? 'bg-indigo-500' : g.rate >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`}
                        style={{ width: `${Math.min(100, g.rate)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* At-Risk Students Table */}
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="font-bold text-sm text-rose-600 dark:text-rose-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" /> ቅድሚያ ክትትል የሚያስፈልጋቸው ተማሪዎች (&lt;{filters.threshold || 75}%) — {filteredRisk.length}
            </h4>
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <div className="inline-flex items-center rounded-lg border border-subtle bg-surface-page p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setRiskSegment('all')}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    riskSegment === 'all'
                      ? 'bg-brand-primary text-white shadow-2xs'
                      : 'text-muted hover:text-main'
                  }`}
                >
                  ሁሉም ({atRiskStudents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRiskSegment('active')}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    riskSegment === 'active'
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'text-muted hover:text-main'
                  }`}
                >
                  ንቁ ተማሪዎች ({activeAtRiskCount})
                </button>
                <button
                  type="button"
                  onClick={() => setRiskSegment('never')}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    riskSegment === 'never'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'text-muted hover:text-main'
                  }`}
                >
                  ያልጀመሩ 0% ({neverAttendedAtRiskCount})
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="ስም፣ ክፍል ወይም ስልክ ፈልግ..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-subtle bg-surface-page text-main focus:outline-none focus:ring-2 focus:ring-brand-primary/30 w-52"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-subtle">
            <table className="w-full text-left text-sm text-muted">
              <thead className="bg-surface-page text-xs font-bold text-main uppercase border-b border-subtle">
                <tr>
                  <th className="py-3 px-3">ተ.ቁ</th>
                  <th className="py-3 px-3">መለያ ቁጥር</th>
                  <th className="py-3 px-3">የተማሪ ስም</th>
                  <th className="py-3 px-3">ክፍል</th>
                  <th className="py-3 px-3">ፈረቃ</th>
                  <th className="py-3 px-3">ስልክ</th>
                  <th className="py-3 px-3 text-center">የተገኘ</th>
                  <th className="py-3 px-3 text-center">በፈቃድ</th>
                  <th className="py-3 px-3 text-center">የቀረ</th>
                  <th className="py-3 px-3 text-center">ጠቅላላ</th>
                  <th className="py-3 px-3 text-center">ምጣኔ %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {filteredRisk.length === 0 ? (
                  <tr>
                    <td colSpan="11" className="py-6 text-center text-xs text-muted">
                      🎉 በተመረጠው መለኪያ (&lt;{filters.threshold || 75}%) ዝቅተኛ ተገኝነት ያለው ተማሪ አልተገኘም።
                    </td>
                  </tr>
                ) : (
                  filteredRisk.map((s, idx) => {
                    const shiftBadge = formatShiftLabel(s.shift, s.studentType);
                    return (
                    <tr key={s.studentId || idx} className="hover:bg-surface-page/50">
                      <td className="py-2.5 px-3 text-xs">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-mono text-xs font-bold text-brand-primary">{s.studentCustomId || '—'}</td>
                      <td className="py-2.5 px-3 font-semibold text-main">{s.studentName}</td>
                      <td className="py-2.5 px-3 text-xs">{formatGradeAmharic(s.grade)}</td>
                      <td className="py-2.5 px-3 text-xs">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border whitespace-nowrap ${shiftBadge.cls}`}
                          title={s.hasShiftTransferHistory ? 'ከሌላ ፈረቃ የተዛወረ (የቀድሞ ፈረቃ የመገኘት ታሪክ ተካቷል)' : undefined}
                        >
                          {shiftBadge.text}
                          {s.hasShiftTransferHistory && <span className="text-blue-600 dark:text-blue-400">⇄</span>}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs">{s.phone || '—'}</td>
                      <td className="py-2.5 px-3 text-center font-bold text-emerald-600">{s.attended}</td>
                      <td className="py-2.5 px-3 text-center text-blue-600">{s.excused}</td>
                      <td className="py-2.5 px-3 text-center font-bold text-rose-600">{s.absent}</td>
                      <td className="py-2.5 px-3 text-center">{s.total}</td>
                      <td className="py-2.5 px-3 text-center">
                        <Badge variant="danger">{s.rate}%</Badge>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  };

  // ─── Date Report View ────────────────────────────────────────────
  const renderDateReport = () => {
    if (!data) return null;
    const { date, summary = {}, records = [] } = data;
    const q = tableSearch.trim().toLowerCase();
    const filteredRecords = records.filter((r) => {
      if (!q) return true;
      return `${r.studentName || ''} ${r.studentId || ''} ${r.grade || ''} ${r.courseName || ''} ${r.status || ''}`.toLowerCase().includes(q);
    });

    const getDateStatusBadge = (status) => {
      if (status === 'Late') return <Badge variant="warning">🟡 የዘገየ (Late)</Badge>;
      if (status === 'Excused') return <Badge variant="info">🔵 በፈቃድ (Excused)</Badge>;
      if (status === 'Absent') return <Badge variant="danger">🔴 አልተገኘም (Absent)</Badge>;
      return <Badge variant="success"><CheckCircle2 className="w-3 h-3 mr-1" /> ተገኝቷል (Present)</Badge>;
    };

    return (
      <div className="space-y-6">
        <ReportHeaderBanner 
          title={`የዕለታዊ መገኘት ሪፖርት: ${formatEthiopianDate(date)}`}
          subtitle={`ቀን (በፈረንጆች): ${date} | ጠቅላላ መዝገቦች: ${summary.totalRecords ?? records.length} | ተገኝነት: ${summary.attendanceRate ?? 0}%`}
        />

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <Card className="p-3.5 bg-surface-card border-subtle">
            <span className="text-xs text-muted">በሰዓቱ (Present)</span>
            <div className="text-xl font-black text-emerald-600 mt-1">{summary.totalOnTime ?? 0}</div>
          </Card>
          <Card className="p-3.5 bg-surface-card border-subtle">
            <span className="text-xs text-muted">የዘገዩ (Late)</span>
            <div className="text-xl font-black text-amber-600 mt-1">{summary.totalLate ?? 0}</div>
          </Card>
          <Card className="p-3.5 bg-surface-card border-subtle">
            <span className="text-xs text-muted">በፈቃድ (Excused)</span>
            <div className="text-xl font-black text-blue-600 mt-1">{summary.totalExcused ?? 0}</div>
          </Card>
          <Card className="p-3.5 bg-surface-card border-subtle">
            <span className="text-xs text-muted">ያልተገኙ (Absent)</span>
            <div className="text-xl font-black text-rose-600 mt-1">{summary.totalAbsent ?? 0}</div>
          </Card>
          <Card className="p-3.5 bg-surface-card border-subtle">
            <span className="text-xs text-muted">የተገኝነት ምጣኔ</span>
            <div className="text-xl font-black text-brand-primary mt-1">{summary.attendanceRate ?? 0}%</div>
          </Card>
        </div>

        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="font-bold text-sm text-main flex items-center gap-2">
              <Calendar className="w-4 h-4 text-brand-primary" /> የዕለቱ የተማሪዎች የመገኘት መዝገብ ({filteredRecords.length})
            </h4>
            <div className="relative print:hidden">
              <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="ተማሪ፣ ክፍል ወይም ሁኔታ ፈልግ..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-subtle bg-surface-page text-main focus:outline-none focus:ring-2 focus:ring-brand-primary/30 w-52"
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-subtle">
            <table className="w-full text-left text-sm text-muted">
              <thead className="bg-surface-page text-xs font-bold text-main uppercase border-b border-subtle">
                <tr>
                  <th className="py-3 px-4">ተ.ቁ</th>
                  <th className="py-3 px-4">የመግቢያ ሰዓት</th>
                  <th className="py-3 px-4">መለያ ቁጥር</th>
                  <th className="py-3 px-4">የተማሪ ስም</th>
                  <th className="py-3 px-4">ክፍል</th>
                  <th className="py-3 px-4">ዓይነት / ፈረቃ</th>
                  <th className="py-3 px-4">ክፍለ-ጊዜ / ኮርስ</th>
                  <th className="py-3 px-4">ማስታወሻ</th>
                  <th className="py-3 px-4 text-center">ሁኔታ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-subtle">
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="py-6 text-center text-xs text-muted">በዚህ ቀን የተመዘገበ መገኘት የለም።</td>
                  </tr>
                ) : (
                  filteredRecords.map((r, idx) => (
                    <tr key={r._id || idx} className="hover:bg-surface-page/50 transition-colors">
                      <td className="py-3 px-4 text-xs text-muted">{idx + 1}</td>
                      <td className="py-3 px-4 font-mono text-xs font-bold text-main">
                        {r.time ? new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs font-bold text-brand-primary">{r.studentId || '—'}</td>
                      <td className="py-3 px-4 font-semibold text-main">{r.studentName}</td>
                      <td className="py-3 px-4 font-medium text-main">{formatGradeAmharic(r.grade)}</td>
                      <td className="py-3 px-4 text-xs">
                        <span className="text-main">{r.studentType === 'distance' ? 'የርቀት' : 'መደበኛ'}</span>
                        <span className="text-muted ml-1">({r.shift === 'night' ? 'ማታ' : 'ቀን'})</span>
                      </td>
                      <td className="py-3 px-4 font-medium text-main">
                        {r.courseName} {r.courseCode && r.courseCode !== '—' && <span className="text-xs text-muted">({r.courseCode})</span>}
                      </td>
                      <td className="py-3 px-4 text-xs text-muted">{r.note || '—'}</td>
                      <td className="py-3 px-4 text-center">
                        {getDateStatusBadge(r.status)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="print:hidden">
      <PageHeader
        title="የመገኘትና የስርዓት ሪፖርቶች"
        subtitle="አጠቃላይ፣ በተማሪ፣ በክፍል፣ በኮርስ፣ በመምህር ወይም በቀን ዝርዝር ሪፖርቶችን ያመንጩ፣ በExcel/CSV ያውርዱ ወይም ወደ ቴሌግራም ይላኩ።"
        icon={FileText}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={openPeriodicModal}
              className="shadow-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
            >
              <Calendar className="w-3.5 h-3.5 mr-1.5" /> ወርሃዊ / ሩብ ዓመት ላክ
            </Button>
            {data && (
              <>
                <div className="flex items-center gap-1.5 bg-surface-card border border-subtle rounded-lg px-2 py-1">
                  <select
                    value={telegramTarget}
                    onChange={(e) => setTelegramTarget(e.target.value)}
                    className="text-xs bg-transparent text-main focus:outline-none"
                    title="የቴሌግራም መድረሻ"
                  >
                    <option value="self">ወደ እኔ (Admin DM)</option>
                    <option value="group">ወደ ክፍል ግሩፕ</option>
                    <option value="both">ሁለቱም</option>
                  </select>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleSendToTelegram}
                    disabled={sendingTelegram}
                    className="shadow-sm font-semibold"
                  >
                    <Send className="w-3.5 h-3.5 mr-1" /> {sendingTelegram ? 'በመላክ ላይ...' : 'ወደ ቴሌግራም ላክ'}
                  </Button>
                </div>
                <Button
                  variant="outline"
                  onClick={handlePrint}
                  className="shadow-sm"
                >
                  <Printer className="w-4 h-4 mr-1.5" /> አትም / PDF
                </Button>
                <Button
                  variant="outline"
                  onClick={() => downloadCSV(generateCSV(data, reportType), `${reportType}-report-${getEthiopianLocalDateString()}.csv`)}
                  className="shadow-sm"
                >
                  <Download className="w-4 h-4 mr-1.5" /> CSV
                </Button>
              </>
            )}
          </div>
        }
      />
      </div>

      {/* Filters Card */}
      <Card className="p-5 space-y-4 print:hidden">
        <div className="flex flex-wrap gap-4 items-end">
          <div className="flex-1 min-w-[220px]">
            <Select
              label="የሪፖርት ዓይነት"
              value={reportType}
              onChange={(e) => {
                const nextType = e.target.value;
                setReportType(nextType);
                setData(null);
                if (nextType === 'grade' && selectedGrade === 'all') {
                  setSelectedGrade('');
                }
              }}
            >
              <option value="overview">📊 አጠቃላይ እና ዝቅተኛ መገኘት (Overview & At-Risk)</option>
              <option value="grade">🏫 በክፍል ደረጃ (By Grade)</option>
              <option value="date">📅 በቀን (By Date)</option>
              <option value="student">👤 በተማሪ (By Student)</option>
              <option value="course">📘 በኮርስ (By Course)</option>
              <option value="teacher">👨‍🏫 በመምህር (By Teacher)</option>
            </Select>
          </div>

          {reportType === 'overview' && (
            <>
              <div className="flex-1 min-w-[160px]">
                <Select
                  label="የክፍል ደረጃ (አማራጭ)"
                  value={selectedGrade || 'all'}
                  onChange={(e) => setSelectedGrade(e.target.value)}
                >
                  <option value="all">ሁሉም ክፍሎች</option>
                  {grades.map((g) => (
                    <option key={g} value={g}>{formatGradeAmharic(g)}</option>
                  ))}
                </Select>
              </div>
              <div className="flex-1 min-w-[150px]">
                <Select
                  label="ፈረቃ (Shift)"
                  value={selectedShift}
                  onChange={(e) => setSelectedShift(e.target.value)}
                >
                  <option value="all">ሁሉም ፈረቃ</option>
                  <option value="weekend">ቀን / ቅዳሜና እሁድ</option>
                  <option value="night">የማታ ፈረቃ</option>
                </Select>
              </div>
              <div className="flex-1 min-w-[140px]">
                <Select
                  label="የትምህርት ዓይነት"
                  value={selectedStudentType}
                  onChange={(e) => setSelectedStudentType(e.target.value)}
                >
                  <option value="all">ሁሉም ዘርፍ</option>
                  <option value="regular">መደበኛ (Regular)</option>
                  <option value="distance">የርቀት (Distance)</option>
                </Select>
              </div>
              <div className="w-28">
                <Input
                  label="ዝቅተኛ መለኪያ (%)"
                  type="number"
                  min="10"
                  max="100"
                  value={atRiskThreshold}
                  onChange={(e) => setAtRiskThreshold(e.target.value)}
                />
              </div>
              <div className="flex-1 min-w-[135px]">
                <Input
                  label="ከቀን"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="flex-1 min-w-[135px]">
                <Input
                  label="እስከ ቀን"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </>
          )}

          {reportType === 'student' && (
            <>
              <div className="flex-1 min-w-[220px]">
                <Select
                  label="ተማሪ ይምረጡ"
                  value={selectedStudent}
                  onChange={(e) => setSelectedStudent(e.target.value)}
                >
                  <option value="">ተማሪ ይምረጡ</option>
                  {students.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.firstName} {s.middleName || ''} {s.lastName || ''} ({s.studentId ? s.studentId : formatGradeAmharic(s.grade)})
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex-1 min-w-[135px]">
                <Input label="ከቀን (አማራጭ)" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="flex-1 min-w-[135px]">
                <Input label="እስከ ቀን (አማራጭ)" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </>
          )}

          {reportType === 'grade' && (
            <>
              <div className="flex-1 min-w-[170px]">
                <Select
                  label="የክፍል ደረጃ ይምረጡ"
                  value={selectedGrade}
                  onChange={(e) => setSelectedGrade(e.target.value)}
                >
                  <option value="">የክፍል ደረጃ ይምረጡ</option>
                  {grades.map((g) => (
                    <option key={g} value={g}>
                      {formatGradeAmharic(g)}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex-1 min-w-[170px]">
                <Select
                  label="ፈረቃ (Shift)"
                  value={selectedShift}
                  onChange={(e) => setSelectedShift(e.target.value)}
                >
                  <option value="all">ሁሉም ፈረቃ (All Shifts)</option>
                  <option value="weekend">ቀን / ቅዳሜና እሁድ (Weekend/Day)</option>
                  <option value="night">የማታ ፈረቃ (Night)</option>
                </Select>
              </div>

              <div className="flex-1 min-w-[160px]">
                <Select
                  label="የትምህርት ዓይነት"
                  value={selectedStudentType}
                  onChange={(e) => setSelectedStudentType(e.target.value)}
                >
                  <option value="all">ሁሉም ዘርፍ (All Types)</option>
                  <option value="regular">መደበኛ (Regular)</option>
                  <option value="distance">የርቀት (Distance)</option>
                </Select>
              </div>

              <div className="flex-1 min-w-[140px]">
                <Input
                  label="ከቀን (Start Date)"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>

              <div className="flex-1 min-w-[140px]">
                <Input
                  label="እስከ ቀን (End Date)"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>

              <div className="flex-1 min-w-[140px]">
                <Input
                  label="ክፍለ-ጊዜ ብዛት (Override)"
                  type="number"
                  min="1"
                  placeholder="በራስ-ሰር (Auto)"
                  value={customSessions}
                  onChange={(e) => setCustomSessions(e.target.value)}
                />
              </div>
            </>
          )}

          {reportType === 'course' && (
            <>
              <div className="flex-1 min-w-[220px]">
                <Select
                  label="ኮርስ ይምረጡ"
                  value={selectedCourse}
                  onChange={(e) => setSelectedCourse(e.target.value)}
                >
                  <option value="">ኮርስ ይምረጡ</option>
                  {courses.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} {c.code ? `(${c.code})` : ''}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex-1 min-w-[140px]">
                <Input
                  label="ከቀን (አማራጭ)"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="flex-1 min-w-[140px]">
                <Input
                  label="እስከ ቀን (አማራጭ)"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </>
          )}

          {reportType === 'teacher' && (
            <>
              <div className="flex-1 min-w-[200px]">
                <Select
                  label="መምህር ይምረጡ"
                  value={selectedTeacher}
                  onChange={(e) => setSelectedTeacher(e.target.value)}
                >
                  <option value="">መምህር ይምረጡ</option>
                  {teachers.map((t) => (
                    <option key={t._id} value={t._id}>
                      {t.fullName}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex-1 min-w-[140px]">
                <Input
                  label="ከቀን (አማራጭ)"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="flex-1 min-w-[140px]">
                <Input
                  label="እስከ ቀን (አማራጭ)"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </>
          )}

          {reportType === 'date' && (
            <>
              <div className="flex-1 min-w-[170px]">
                <Input
                  label="ቀን ይምረጡ"
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
              </div>

              <div className="flex-1 min-w-[160px]">
                <Select
                  label="የክፍል ደረጃ (አማራጭ)"
                  value={selectedGrade}
                  onChange={(e) => setSelectedGrade(e.target.value)}
                >
                  <option value="all">ሁሉም ክፍሎች</option>
                  {grades.map((g) => (
                    <option key={g} value={g}>
                      {formatGradeAmharic(g)}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex-1 min-w-[160px]">
                <Select
                  label="ፈረቃ (አማራጭ)"
                  value={selectedShift}
                  onChange={(e) => setSelectedShift(e.target.value)}
                >
                  <option value="all">ሁሉም ፈረቃ</option>
                  <option value="weekend">ቀን / ቅዳሜና እሁድ</option>
                  <option value="night">ማታ</option>
                </Select>
              </div>
            </>
          )}

          <Button variant="primary" onClick={fetchReport} disabled={loading} className="font-semibold">
            <Search className="w-4 h-4 mr-1.5" /> {loading ? 'በማመንጨት ላይ...' : 'ሪፖርት አውጣ'}
          </Button>
        </div>

        {/* Quick Date Range Presets */}
        {['overview', 'grade', 'student', 'course'].includes(reportType) && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-subtle text-xs">
            <span className="text-muted font-medium">ፈጣን የቀን ምርጫ፦</span>
            {[
              { id: 'today', label: 'ዛሬ' },
              { id: '7d', label: 'ያለፉት 7 ቀናት' },
              { id: '30d', label: 'ወርሃዊ (30 ቀናት)' },
              { id: '90d', label: 'ሩብ ዓመት (90 ቀናት)' },
              { id: 'all', label: 'ሁሉም ጊዜ' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyDatePreset(p.id)}
                className="px-2.5 py-1 rounded-md border border-subtle bg-surface-page hover:bg-brand-primary/10 hover:border-brand-primary/40 text-main transition-colors cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Loading state */}
      {loading && (
        <Card className="py-16 text-center text-muted">
          <div className="w-10 h-10 border-4 border-brand-primary border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
          <p className="text-sm font-semibold text-main">የተሟላ ሪፖርት በመዘጋጀት ላይ ነው...</p>
          <p className="text-xs text-muted mt-1">እባክዎ ትንሽ ይጠብቁ</p>
        </Card>
      )}

      {/* Render Report Content */}
      {!loading && data && (
        <div className="report-content-area">
          {reportType === 'overview' && renderOverviewReport()}
          {reportType === 'student' && renderStudentReport()}
          {reportType === 'grade' && renderGradeReport()}
          {reportType === 'course' && renderCourseReport()}
          {reportType === 'teacher' && renderTeacherReport()}
          {reportType === 'date' && renderDateReport()}
        </div>
      )}

      {/* Monthly / Quarterly Student Attendance Report Dispatch Modal */}
      {showPeriodicModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs print:hidden">
          <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-emerald-600" />
                  ወርሃዊ / ሩብ ዓመት የመገኘት ሪፖርት ለተማሪዎች መላኪያ
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  ለእያንዳንዱ ተማሪ የራሱን ትክክለኛ የመገኘት ሪፖርት ወደ ተማሪ ዳሽቦርድ እና ወደ ቴሌግራም በአንድ ጊዜ ይላኩ።
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPeriodicModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Period Type Toggle */}
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { id: 'monthly', title: '📊 ወርሃዊ ሪፖርት (Monthly)', sub: 'ያለፉት 30 ቀናት' },
                { id: 'quarterly', title: '📆 የሩብ ዓመት ሪፖርት (Quarterly)', sub: 'ያለፉት 90 ቀናት' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    const { sStr, todayStr } = initPeriodicDates(opt.id);
                    runPeriodicPreview({ periodType: opt.id, startDate: sStr, endDate: todayStr });
                  }}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                    periodicType === opt.id
                      ? 'border-[#1657b8] bg-blue-50 dark:bg-blue-950/50 ring-2 ring-[#1657b8]/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-[#1657b8]/50'
                  }`}
                >
                  <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">{opt.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{opt.sub}</div>
                </button>
              ))}
            </div>

            {/* Period Label & Date Range */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">የሪፖርት ርዕስ / ስም (Period Label)</label>
                <input
                  type="text"
                  value={periodicLabel}
                  onChange={(e) => setPeriodicLabel(e.target.value)}
                  placeholder="ምሳሌ፦ የታኅሣሥ ወር ሪፖርት ወይም 1ኛ ሩብ ዓመት"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30 focus:border-[#1657b8]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">ከቀን (Start Date)</label>
                <input
                  type="date"
                  value={periodicStart}
                  onChange={(e) => {
                    setPeriodicStart(e.target.value);
                    setPeriodicPreview(null);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">እስከ ቀን (End Date)</label>
                <input
                  type="date"
                  value={periodicEnd}
                  onChange={(e) => {
                    setPeriodicEnd(e.target.value);
                    setPeriodicPreview(null);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">ክፍል (Grade)</label>
                <select
                  value={periodicGrade}
                  onChange={(e) => {
                    setPeriodicGrade(e.target.value);
                    setPeriodicPreview(null);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
                >
                  <option value="all">ሁሉም ክፍሎች</option>
                  {grades.map((g) => (
                    <option key={g} value={g}>{formatGradeAmharic(g)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">ፈረቃ (Shift)</label>
                <select
                  value={periodicShift}
                  onChange={(e) => {
                    setPeriodicShift(e.target.value);
                    setPeriodicPreview(null);
                  }}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30"
                >
                  <option value="all">ሁሉም ፈረቃ</option>
                  <option value="weekend">☀️ ቀን / ቅዳሜና እሁድ</option>
                  <option value="night">🌙 የማታ ፈረቃ</option>
                </select>
              </div>
            </div>

            {/* Delivery Channels */}
            <div className="flex flex-wrap items-center gap-4 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={periodicToDashboard}
                  onChange={(e) => setPeriodicToDashboard(e.target.checked)}
                  className="w-4 h-4 rounded accent-blue-600"
                />
                📊 ወደ ተማሪ ዳሽቦርድ (Student Dashboard)
              </label>
              <label className="inline-flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={periodicToTelegram}
                  onChange={(e) => setPeriodicToTelegram(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-600"
                />
                ✈️ ወደ ተማሪ ቴሌግራም (Telegram DM)
              </label>
            </div>

            {/* Optional Note */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">አማራጭ መልእክት (Optional Note)</label>
              <input
                type="text"
                value={periodicNote}
                onChange={(e) => setPeriodicNote(e.target.value)}
                placeholder="ምሳሌ፦ በርቱ! በሚቀጥለው ወር ሙሉ ተገኝነት እናስመዝግብ።"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#1657b8]/30 focus:border-[#1657b8]"
              />
            </div>

            {/* Live Preview Box */}
            <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">ቅድመ-እይታ (Recipient Preview)</span>
                <button
                  type="button"
                  onClick={() => runPeriodicPreview()}
                  disabled={previewingPeriodic}
                  className="text-xs font-bold text-[#1657b8] dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {previewingPeriodic ? 'በማስላት ላይ...' : '🔄 አድስ (Refresh Preview)'}
                </button>
              </div>
              {periodicPreview ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">ተማሪዎች (Dashboard)</span>
                    <strong className="text-base font-black text-slate-900 dark:text-white">{periodicPreview.totalTargetStudents ?? 0}</strong>
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">ቴሌግራም የተገናኙ</span>
                    <strong className="text-base font-black text-emerald-600 dark:text-emerald-400">{periodicPreview.linkedTelegramCount ?? 0}</strong>
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">አማካይ ምጣኔ</span>
                    <strong className="text-base font-black text-[#1657b8] dark:text-blue-400">{periodicPreview.averageRate ?? 0}%</strong>
                  </div>
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">ዝቅተኛ (&lt;75%)</span>
                    <strong className="text-base font-black text-rose-600 dark:text-rose-400">{periodicPreview.atRiskCount ?? 0}</strong>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {previewingPeriodic ? 'ተማሪዎችን በመቁጠር ላይ...' : 'ማጣሪያውን ከቀየሩ «አድስ» ይጫኑ።'}
                </p>
              )}
            </div>

            {/* Dispatch Result */}
            {periodicResult && (
              <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-xs space-y-1">
                <p className="font-bold text-emerald-800 dark:text-emerald-300">✅ {periodicResult.message}</p>
                {periodicToTelegram && (
                  <p className="text-emerald-700 dark:text-emerald-400">
                    ቴሌግራም፦ {periodicResult.telegramSent} ተልኳል • {periodicResult.telegramNotLinked} ቴሌግራም ያልተገናኙ
                    {periodicResult.telegramFailed > 0 ? ` • ${periodicResult.telegramFailed} ያልተሳኩ` : ''}
                  </p>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <Button variant="outline" onClick={() => setShowPeriodicModal(false)}>
                ዝጋ
              </Button>
              <Button
                variant="primary"
                onClick={handleSendPeriodicReports}
                disabled={sendingPeriodic || previewingPeriodic || (!periodicToDashboard && !periodicToTelegram)}
                className="font-bold bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
              >
                <Send className="w-4 h-4 mr-1.5" />
                {sendingPeriodic ? 'በመላክ ላይ... (እባክዎ ይጠብቁ)' : 'ሪፖርቱን ላክ (Send Now)'}
              </Button>
            </div>

            {/* Recent Sent Batches */}
            {periodicHistory.length > 0 && (
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-bold text-slate-500 dark:text-slate-400">ቀድሞ የተላኩ ሪፖርቶች (Recent Dispatches)</p>
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {periodicHistory.slice(0, 5).map((b) => (
                    <div
                      key={b.batchId}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-[11px]"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {b.periodType === 'quarterly' ? '📆 ' : '📊 '}
                          {b.periodLabel}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400 ml-2">({b.startDate} — {b.endDate})</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-slate-600 dark:text-slate-300">
                        <span>👥 {b.totalStudents}</span>
                        <span>✈️ {b.telegramSent}</span>
                        <span className="font-bold text-[#1657b8] dark:text-blue-400">{b.averageRate}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default ReportsManagement;