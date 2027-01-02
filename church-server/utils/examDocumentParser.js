// church-server/utils/examDocumentParser.js
// Smart parser for Ethiopian Orthodox Sunday School exam papers (PDF, DOCX, TXT)
// Supports Ethiopic numerals (፩–፺፱), Amharic/Ge'ez section headers, and Matching (አዛምዱ) columns.

const ETHIOPIC_NUMERALS = '[፩፪፫፬፭፮፯፰፱፲፳፴፵፶፷፸፹፺፻]+';
const ETHIOPIC_LETTERS = 'ሀለሐመሠረሰቀበተቸኀነኘአከኸወዐዘዠየደጀገጠጨጰጸፀፈፐ';

const ETHIOPIC_GRADE_MAP = {
  '፩': 'Grade 1',
  '፪': 'Grade 2',
  '፫': 'Grade 3',
  '፬': 'Grade 4',
  '፭': 'Grade 5',
  '፮': 'Grade 6',
  '፯': 'Grade 7',
  '፰': 'Grade 8',
  '፱': 'Grade 9',
  '፲': 'Grade 10',
  '፲፩': 'Grade 11',
  '፲፪': 'Grade 12',
};

function detectGradeFromText(text) {
  const ethMatch = text.match(/([፩፪፫፬፭፮፯፰፱፲]{1,2})ኛ\s*ክፍል/);
  if (ethMatch && ETHIOPIC_GRADE_MAP[ethMatch[1]]) {
    return ETHIOPIC_GRADE_MAP[ethMatch[1]];
  }
  const numMatch = text.match(/\b(1[0-2]|[1-9])ኛ\s*ክፍል/) || text.match(/Grade\s*(1[0-2]|[1-9])\b/i);
  if (numMatch) {
    return `Grade ${numMatch[1]}`;
  }
  return '';
}

function detectTitleFromLines(lines) {
  const headerLines = lines.slice(0, 6).filter((l) => {
    if (!l) return false;
    if (/^ስም[_\s]/i.test(l) || /^name[_\s:]/i.test(l)) return false;
    if (/^በስመ\s+አብ/.test(l)) return false;
    if (/^ትዕዛዝ\s/.test(l)) return false;
    return true;
  });
  const examLine = headerLines.find((l) => /ፈተና|exam|quiz|test|ሙከራ/i.test(l));
  if (examLine) return examLine.replace(/\s+/g, ' ').trim().slice(0, 120);
  return headerLines[0] ? headerLines[0].slice(0, 120) : '';
}

function detectSectionType(line) {
  const l = line.trim();
  if (/እውነት\s*ወይም\s*ሐሰት|እውነት\/ሐሰት|true\s*(or|\/)\s*false/i.test(l)) return 'True/False';
  if (/አዛምዱ|አዛምድ|matching/i.test(l)) return 'Matching';
  if (/ምርጫ|ትክክለኛውን\s*መልስ\s*ምረጡ|multiple\s*choice/i.test(l)) return 'Multiple Choice';
  if (/ክፍት\s*ቦታ|ባዶ\s*ቦታ|fill\s*in\s*the\s*blank/i.test(l)) return 'Fill in the Blank';
  if (/አጭር\s*መልስ|short\s*answer/i.test(l)) return 'Short Answer';
  if (/ድርሰት|በሰፊው\s*ግለጹ|essay/i.test(l)) return 'Essay';
  return null;
}

const ITEM_PREFIX_RE = new RegExp(`^[_\\s\\-]*((?:${ETHIOPIC_NUMERALS}|\\d+))\\s*[\\.\\)\\-፡:]\\s*(.+)$`);
const OPTION_PREFIX_RE = new RegExp(`^([A-Fa-f]|[${ETHIOPIC_LETTERS}])\\s*[\\.\\)\\-፡:]\\s*(.+)$`);
const INLINE_RIGHT_OPTION_RE = new RegExp(`\\s+([${ETHIOPIC_LETTERS}]|[A-Ja-j])\\.\\s*(.+)$`);

function isNoiseLine(line) {
  const l = line.trim();
  if (!l) return true;
  if (/^--\s*\d+\s+of\s+\d+\s*--$/i.test(l)) return true;
  if (/^ስም[_\s]*.*ቁጥር/i.test(l)) return true;
  if (/^በስመ\s+አብ/.test(l)) return true;
  if (/^🌷|ሠናይ\s+መክፈልት|መልካም\s+ዕድል|good\s+luck/i.test(l)) return true;
  if (/^(መስከረም|ጥቅምት|ኅዳር|ታህሳስ|ጥር|የካቲት|መጋቢት|ሚያዝያ|ግንቦት|ሰኔ|ሐምሌ|ነሐሴ)[፣,\s]/.test(l)) return true;
  return false;
}

function parseMatchingSection(sectionLines, sectionTitle) {
  const leftItems = [];
  const rightOptions = [];

  for (const raw of sectionLines) {
    const line = raw.trim();
    if (!line || isNoiseLine(line)) continue;
    // Skip column header line like "ሀ ለ" or "A B"
    if (/^[ሀA]\s+[ለB]$/i.test(line)) continue;

    const itemMatch = line.match(ITEM_PREFIX_RE);
    if (itemMatch) {
      let body = itemMatch[2].trim();
      // Check if a right-column option (e.g. "ሀ. እግዚአብሔር...") is on the same line
      const rightMatch = body.match(INLINE_RIGHT_OPTION_RE);
      if (rightMatch) {
        const leftPart = body.slice(0, rightMatch.index).trim();
        const rightLetter = rightMatch[1];
        const rightText = rightMatch[2].trim();
        if (leftPart) leftItems.push(leftPart);
        if (rightText) rightOptions.push(`${rightLetter}. ${rightText}`);
      } else {
        leftItems.push(body);
      }
      continue;
    }

    const optMatch = line.match(OPTION_PREFIX_RE);
    if (optMatch) {
      rightOptions.push(`${optMatch[1]}. ${optMatch[2].trim()}`);
    }
  }

  if (leftItems.length === 0) return null;

  // Build matchingPairs with left items; teacher selects/confirms the correct right match in UI
  const matchingPairs = leftItems.map((left) => ({
    left,
    right: '',
  }));

  return {
    type: 'Matching',
    text: sectionTitle || 'አዛምዱ (ከሀ ወደ ለ ትክክለኛውን አዛምዱ)',
    options: rightOptions, // Pool of available column-ለ choices
    matchingPairs,
    correctAnswer: '',
    points: leftItems.length,
    explanation: '',
  };
}

function parseExamDocumentText(rawText) {
  const normalized = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const lines = normalized.split('\n').map((l) => l.trim());
  const detectedTitle = detectTitleFromLines(lines);
  const detectedGrade = detectGradeFromText(normalized);

  // Split lines into sections based on section headers (ትዕዛዝ / Part / Section / detected type header)
  const sections = [];
  let currentSection = { type: null, title: '', lines: [] };

  for (const line of lines) {
    if (!line || isNoiseLine(line)) continue;

    const detectedType = detectSectionType(line);
    const isExplicitHeader = /^(ትዕዛዝ|ክፍል|part|section)\b/i.test(line);

    if (detectedType && (isExplicitHeader || !ITEM_PREFIX_RE.test(line))) {
      if (currentSection.lines.length > 0 && currentSection.type) {
        sections.push(currentSection);
      }
      currentSection = { type: detectedType, title: line, lines: [] };
      continue;
    }

    if (currentSection.type) {
      currentSection.lines.push(line);
    } else if (ITEM_PREFIX_RE.test(line)) {
      // Unlabeled questions before any section header -> default to Short Answer / Multiple Choice
      currentSection = { type: 'Multiple Choice', title: '', lines: [line] };
    }
  }

  if (currentSection.lines.length > 0 && currentSection.type) {
    sections.push(currentSection);
  }

  const questions = [];

  for (const sec of sections) {
    if (sec.type === 'Matching') {
      const matchQ = parseMatchingSection(sec.lines, sec.title);
      if (matchQ) questions.push(matchQ);
      continue;
    }

    if (sec.type === 'True/False') {
      for (const line of sec.lines) {
        const m = line.match(ITEM_PREFIX_RE);
        if (!m) continue;
        const qText = m[2].trim();
        if (!qText) continue;
        questions.push({
          type: 'True/False',
          text: qText,
          options: ['እውነት (True)', 'ሐሰት (False)'],
          correctAnswer: '',
          points: 1,
          explanation: '',
        });
      }
      continue;
    }

    if (sec.type === 'Multiple Choice') {
      let currentMcq = null;
      const flushMcq = () => {
        if (!currentMcq) return;
        // If no options were found, treat as Short Answer instead
        if (currentMcq.options.length < 2) {
          questions.push({
            type: 'Short Answer',
            text: currentMcq.text,
            options: [],
            correctAnswer: '',
            points: 2,
            explanation: '',
          });
        } else {
          questions.push(currentMcq);
        }
        currentMcq = null;
      };

      for (const line of sec.lines) {
        const itemM = line.match(ITEM_PREFIX_RE);
        if (itemM) {
          flushMcq();
          currentMcq = {
            type: 'Multiple Choice',
            text: itemM[2].trim(),
            options: [],
            correctAnswer: '',
            points: 1,
            explanation: '',
          };
          continue;
        }
        const optM = line.match(OPTION_PREFIX_RE);
        if (optM && currentMcq) {
          currentMcq.options.push(optM[2].trim());
        } else if (currentMcq && currentMcq.options.length === 0) {
          currentMcq.text = `${currentMcq.text} ${line}`.trim();
        }
      }
      flushMcq();
      continue;
    }

    // Short Answer / Fill in the Blank / Essay
    for (const line of sec.lines) {
      const m = line.match(ITEM_PREFIX_RE);
      if (!m) continue;
      const qText = m[2].trim();
      if (!qText) continue;
      questions.push({
        type: sec.type,
        text: qText,
        options: [],
        correctAnswer: '',
        points: sec.type === 'Essay' ? 5 : 2,
        explanation: '',
      });
    }
  }

  return {
    detectedTitle,
    detectedGrade,
    sectionCount: sections.length,
    questions,
  };
}

module.exports = {
  parseExamDocumentText,
};
