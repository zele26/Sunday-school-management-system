// src/features/admin/examAdminHelpers.js
import { formatEthiopianDate } from '../../utils/ethiopianDate';

/**
 * Convert an ISO date or Date object into a local `YYYY-MM-DDTHH:mm` value for <input type="datetime-local" />.
 */
export const toDateTimeLocalInput = (val) => {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Format seconds into a concise readable Amharic duration.
 */
export const formatSecondsShort = (seconds) => {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (!s) return '—';
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m === 0) return `${rem} ሰከንድ`;
  return rem > 0 ? `${m} ደቂቃ ${rem} ሰከንድ` : `${m} ደቂቃ`;
};

/**
 * Export exam results to a UTF-8 BOM CSV file so Amharic opens cleanly in Microsoft Excel & Google Sheets.
 */
export const exportExamResultsCsv = ({ quiz, results = [] }) => {
  const escapeCsv = (v) => {
    const str = String(v ?? '').replace(/"/g, '""');
    return /[",\n\r]/.test(str) ? `"${str}"` : str;
  };

  const headers = [
    'ተ.ቁ',
    'የተማሪ ሙሉ ስም (Full Name)',
    'መለያ ቁጥር (Student ID)',
    'ክፍል (Grade)',
    'ፈረቃ (Shift)',
    'ስልክ (Phone)',
    'ሙከራ (Attempt)',
    'ነጥብ (Score)',
    'ጠቅላላ (Max)',
    'መቶኛ (%)',
    'ውጤት (Status)',
    'የፈጀው ጊዜ (Time)',
    'ከገጽ መውጣት (Tab Switches)',
    'የተላከበት ቀን (Submitted)',
  ];

  const rows = results.map((r, idx) => {
    const name = r.student
      ? [r.student.firstName, r.student.middleName, r.student.lastName].filter(Boolean).join(' ') || r.student.fullName || 'ተማሪ'
      : 'ተማሪ';
    const status = r.needsManualGrading
      ? 'እርማት ይፈልጋል'
      : r.passed
      ? 'አልፏል (Passed)'
      : 'አላለፈም (Failed)';

    return [
      idx + 1,
      name,
      r.student?.studentId || '',
      r.student?.grade || '',
      r.student?.shift || '',
      r.student?.studentPhone || r.student?.contactPhone || r.student?.phone || '',
      r.attemptNumber || 1,
      r.totalScore ?? 0,
      r.maxPossibleScore ?? 0,
      `${r.percentage ?? 0}%`,
      status,
      formatSecondsShort(r.timeSpentSeconds),
      Number(r.tabSwitchCount) || 0,
      r.submittedAt ? formatEthiopianDate(r.submittedAt) : '',
    ]
      .map(escapeCsv)
      .join(',');
  });

  const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeName = String(quiz?.title || 'exam-results')
    .replace(/[^\w\u1200-\u137F-]+/g, '_')
    .slice(0, 60);
  link.href = url;
  link.download = `${safeName}_results.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

/**
 * Smart plain-text bulk question parser.
 * Accepts numbered/blank-line-separated blocks like:
 *
 * 1. መጽሐፍ ቅዱስ ስንት መጻሕፍት አሉት?
 * A. 66
 * B. 81 *
 * C. 73
 * D. 50
 * Explanation: የኢትዮጵያ ኦርቶዶክስ ተዋሕዶ ቤተ ክርስቲያን 81 መጻሕፍትን ትቀበላለች።
 *
 * Also supports `Answer: B`, `መልስ: B`, True/False, and Short Answer.
 */
export const parseBulkQuestionsText = (rawText) => {
  if (!rawText || !rawText.trim()) return [];

  // Normalize line endings and split into question blocks by blank lines
  const blocks = rawText
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  const parsed = [];

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    // First line is the question text (strip leading "1.", "Q1:", "1)" etc.)
    const questionText = lines[0].replace(/^(?:Q?\d+[\.\)\-:]\s*)/i, '').trim();
    if (!questionText) continue;

    const options = [];
    let markedCorrect = '';
    let explicitAnswer = '';
    let explanation = '';
    let points = 1;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];

      // Explanation line
      const expMatch = line.match(/^(?:Explanation|ማብራሪያ|Note)\s*[:\-፦]\s*(.+)$/i);
      if (expMatch) {
        explanation = expMatch[1].trim();
        continue;
      }

      // Points line
      const ptsMatch = line.match(/^(?:Points?|ነጥብ)\s*[:\-፦]\s*(\d+)/i);
      if (ptsMatch) {
        points = Math.max(1, parseInt(ptsMatch[1], 10) || 1);
        continue;
      }

      // Explicit Answer line
      const ansMatch = line.match(/^(?:Answer|Ans|Correct|መልስ|ትክክለኛ መልስ)\s*[:\-፦]\s*(.+)$/i);
      if (ansMatch) {
        explicitAnswer = ansMatch[1].trim();
        continue;
      }

      // Option line: A. ..., B) ..., ሀ. ..., ለ) ..., - ...
      const optMatch = line.match(/^(?:([A-F])[\.\)\-:]\s*|([ሀ-ረ])[\.\)\-:]\s*|[-•]\s*)(.+)$/i);
      if (optMatch) {
        let optText = (optMatch[3] || '').trim();
        const isStarred = /\*$/.test(optText) || /^\*/.test(optText) || /\[correct\]/i.test(optText);
        optText = optText
          .replace(/^\*+|\*+$/g, '')
          .replace(/\[correct\]/gi, '')
          .trim();
        if (optText) {
          options.push(optText);
          if (isStarred) markedCorrect = optText;
        }
      }
    }

    const baseId = `imp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${parsed.length}`;

    if (options.length >= 2) {
      let correctAnswer = markedCorrect;
      if (!correctAnswer && explicitAnswer) {
        // Match by letter A-F
        const letterMatch = explicitAnswer.match(/^([A-F])(?:[\.\)\-]|$)/i);
        const geezLetters = ['ሀ', 'ለ', 'ሐ', 'መ', 'ሠ', 'ረ'];
        const geezIdx = geezLetters.indexOf(explicitAnswer.charAt(0));

        if (letterMatch) {
          const idx = letterMatch[1].toUpperCase().charCodeAt(0) - 65;
          correctAnswer = options[idx] || '';
        } else if (geezIdx >= 0 && options[geezIdx]) {
          correctAnswer = options[geezIdx];
        } else {
          const exact = options.find((o) => o.toLowerCase() === explicitAnswer.toLowerCase());
          correctAnswer = exact || options[0];
        }
      }
      parsed.push({
        _localId: baseId,
        type: 'Multiple Choice',
        text: questionText,
        options,
        correctAnswer: correctAnswer || options[0],
        explanation,
        points,
      });
    } else if (/^(?:true|false|እውነት|ሐሰት)$/i.test(explicitAnswer)) {
      const isFalse = /^(?:false|ሐሰት)$/i.test(explicitAnswer);
      parsed.push({
        _localId: baseId,
        type: 'True/False',
        text: questionText,
        options: ['True', 'False'],
        correctAnswer: isFalse ? 'False' : 'True',
        explanation,
        points,
      });
    } else {
      parsed.push({
        _localId: baseId,
        type: 'Short Answer',
        text: questionText,
        options: [],
        correctAnswer: explicitAnswer,
        explanation,
        points,
      });
    }
  }

  return parsed;
};
