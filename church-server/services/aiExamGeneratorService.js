// church-server/services/aiExamGeneratorService.js
// Reads uploaded Sunday School resources from VPS disk (or remote URL) and calls Google Gemini
// with strict Structured JSON output to generate validated Ethiopian Orthodox Sunday School exams.

const fs = require('fs');
const path = require('path');
const { resolveLocalFilePath, getMimeTypeForPath } = require('../utils/localFileStorage');

const MAX_INLINE_FILE_BYTES = 15 * 1024 * 1024; // 15MB inline safety cap per file
const MAX_TOTAL_INLINE_BYTES = 18 * 1024 * 1024; // 18MB combined payload cap

const GEMINI_SUPPORTED_BINARY_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/wav',
  'audio/ogg',
]);

const normalizeGoogleDriveDirectUrl = (url) => {
  const s = String(url || '').trim();
  const fileMatch = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) return `https://drive.google.com/uc?export=download&id=${fileMatch[1]}`;
  const openMatch = s.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (openMatch) return `https://drive.google.com/uc?export=download&id=${openMatch[1]}`;
  return s;
};

/**
 * Load a Resource document's binary or text payload for Gemini multimodal input.
 */
const loadResourcePart = async (resource, remainingBytes) => {
  const label = `${resource.title || 'Resource'} (${resource.resourceType || 'File'})`;

  // 1. Try local VPS disk first (fastest & 100% reliable)
  if (resource.fileUrl) {
    const absPath = resolveLocalFilePath(resource.fileUrl);
    if (absPath) {
      const stat = fs.statSync(absPath);
      const mimeType = getMimeTypeForPath(absPath);

      if (mimeType === 'text/plain') {
        const text = fs.readFileSync(absPath, 'utf8').slice(0, 45000);
        return {
          bytesUsed: 0,
          sourceNote: `📄 ${label} (VPS Text)`,
          parts: [{ text: `--- RESOURCE: ${label} ---\n${text}\n--- END RESOURCE ---` }],
        };
      }

      if (GEMINI_SUPPORTED_BINARY_MIMES.has(mimeType) && stat.size <= Math.min(MAX_INLINE_FILE_BYTES, remainingBytes)) {
        const buf = fs.readFileSync(absPath);
        return {
          bytesUsed: buf.length,
          sourceNote: `📄 ${label} (VPS ${(buf.length / (1024 * 1024)).toFixed(1)}MB)`,
          parts: [
            { text: `Resource attached below: "${resource.title || 'Material'}"${resource.description ? ` — ${resource.description}` : ''}` },
            { inlineData: { mimeType, data: buf.toString('base64') } },
          ],
        };
      }

      return {
        bytesUsed: 0,
        sourceNote: `ℹ️ ${label} (metadata only — file type/size not inlineable)`,
        parts: [
          {
            text: `Resource metadata: Title="${resource.title || ''}", Type="${resource.resourceType || ''}", Description="${resource.description || ''}"`,
          },
        ],
      };
    }
  }

  // 2. Fallback: Try fetching remote HTTPS PDF/Image/Text (e.g. legacy Cloudinary or public Google Drive file)
  const rawUrl = resource.fileUrl || resource.externalLink || '';
  if (/^https?:\/\//i.test(rawUrl) && !/youtube\.com|youtu\.be/i.test(rawUrl)) {
    const fetchUrl = normalizeGoogleDriveDirectUrl(rawUrl);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(fetchUrl, { signal: controller.signal });
      clearTimeout(timeout);

      if (res.ok) {
        const contentType = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        const inferredMime = GEMINI_SUPPORTED_BINARY_MIMES.has(contentType)
          ? contentType
          : getMimeTypeForPath(rawUrl.split('?')[0]);

        if (contentType.startsWith('text/plain')) {
          const text = (await res.text()).slice(0, 45000);
          return {
            bytesUsed: 0,
            sourceNote: `🌐 ${label} (Remote Text)`,
            parts: [{ text: `--- RESOURCE: ${label} ---\n${text}\n--- END RESOURCE ---` }],
          };
        }

        if (GEMINI_SUPPORTED_BINARY_MIMES.has(inferredMime)) {
          const ab = await res.arrayBuffer();
          if (ab.byteLength > 0 && ab.byteLength <= Math.min(MAX_INLINE_FILE_BYTES, remainingBytes)) {
            const buf = Buffer.from(ab);
            return {
              bytesUsed: buf.length,
              sourceNote: `🌐 ${label} (Remote ${(buf.length / (1024 * 1024)).toFixed(1)}MB)`,
              parts: [
                { text: `Resource attached below: "${resource.title || 'Material'}"${resource.description ? ` — ${resource.description}` : ''}` },
                { inlineData: { mimeType: inferredMime, data: buf.toString('base64') } },
              ],
            };
          }
        }
      }
    } catch (err) {
      console.warn(`AI Exam Generator remote fetch skipped for "${label}":`, err.message);
    }
  }

  // 3. Metadata fallback (e.g. YouTube link or unfetchable file)
  return {
    bytesUsed: 0,
    sourceNote: `📝 ${label} (title/description)`,
    parts: [
      {
        text: `Resource reference: Title="${resource.title || ''}", Type="${resource.resourceType || ''}", Description="${resource.description || ''}", Link="${resource.externalLink || ''}"`,
      },
    ],
  };
};

const EXAM_JSON_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    description: { type: 'STRING' },
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: {
            type: 'STRING',
            enum: ['Multiple Choice', 'True/False', 'Short Answer'],
          },
          text: { type: 'STRING' },
          options: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          correctAnswer: { type: 'STRING' },
          explanation: { type: 'STRING' },
          points: { type: 'INTEGER' },
        },
        required: ['type', 'text', 'correctAnswer'],
      },
    },
  },
  required: ['title', 'questions'],
};

const cleanAndValidateGeneratedExam = (rawData, fallbackTitle) => {
  if (!rawData || typeof rawData !== 'object') {
    throw new Error('AI did not return a valid exam JSON object.');
  }

  const rawQuestions = Array.isArray(rawData.questions) ? rawData.questions : [];
  const validQuestions = [];
  const seenTexts = new Set();

  for (let i = 0; i < rawQuestions.length; i++) {
    const q = rawQuestions[i];
    const text = String(q?.text || '').trim();
    if (!text || text.length < 4) continue;

    const dedupeKey = text.toLowerCase();
    if (seenTexts.has(dedupeKey)) continue;
    seenTexts.add(dedupeKey);

    let type = ['Multiple Choice', 'True/False', 'Short Answer'].includes(q.type)
      ? q.type
      : 'Multiple Choice';

    let options = Array.isArray(q.options)
      ? Array.from(new Set(q.options.map((o) => String(o || '').trim()).filter(Boolean)))
      : [];

    let correctAnswer = String(q.correctAnswer || '').trim();

    if (type === 'Multiple Choice') {
      if (options.length < 2) continue;
      // Ensure correctAnswer matches one of the options verbatim
      if (!options.includes(correctAnswer)) {
        const ciMatch = options.find((o) => o.toLowerCase() === correctAnswer.toLowerCase());
        if (ciMatch) {
          correctAnswer = ciMatch;
        } else if (/^[A-D]$/i.test(correctAnswer)) {
          const idx = correctAnswer.toUpperCase().charCodeAt(0) - 65;
          correctAnswer = options[idx] || options[0];
        } else {
          correctAnswer = options[0];
        }
      }
    } else if (type === 'True/False') {
      options = ['True', 'False'];
      const lower = correctAnswer.toLowerCase();
      if (lower === 'false' || lower === 'ሐሰት' || lower === 'no' || lower === '0') {
        correctAnswer = 'False';
      } else {
        correctAnswer = 'True';
      }
    } else {
      options = [];
    }

    const points = Math.min(20, Math.max(1, parseInt(q.points, 10) || 1));
    validQuestions.push({
      type,
      text,
      options,
      correctAnswer,
      explanation: String(q.explanation || '').trim(),
      points,
      order: validQuestions.length,
    });
  }

  if (validQuestions.length === 0) {
    throw new Error('AI returned no valid questions. Please try again with clearer resource content or topic.');
  }

  return {
    title: String(rawData.title || fallbackTitle || 'የሰንበት ት/ቤት ፈተና').trim(),
    description: String(rawData.description || '').trim(),
    questions: validQuestions,
  };
};

/**
 * Main AI Exam Generator function using Google Gemini Structured JSON output.
 */
async function generateExamFromResources({
  resources = [],
  gradeLabel = '',
  courseName = '',
  customTitle = '',
  customTopic = '',
  quizType = 'Weekly Quiz',
  questionCount = 10,
  questionMix = 'mixed', // 'mcq' | 'mixed' | 'all'
  difficulty = 'medium', // 'easy' | 'medium' | 'hard'
  language = 'amharic', // 'amharic' | 'english' | 'bilingual'
}) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the VPS server.');
  }

  const safeCount = Math.min(25, Math.max(3, parseInt(questionCount, 10) || 10));

  // Load resource payloads (PDFs/images/text directly from VPS disk)
  const contentParts = [];
  const sourcesUsed = [];
  let bytesBudget = MAX_TOTAL_INLINE_BYTES;

  for (const resDoc of resources.slice(0, 5)) {
    const loaded = await loadResourcePart(resDoc, bytesBudget);
    bytesBudget -= loaded.bytesUsed;
    sourcesUsed.push(loaded.sourceNote);
    contentParts.push(...loaded.parts);
  }

  const languageRule =
    language === 'english'
      ? 'Write the exam title, description, questions, options, and explanations in clear English.'
      : language === 'bilingual'
      ? 'Write primarily in natural Amharic (አማርኛ) with key theological terms also noted in English where helpful.'
      : 'Write the exam title, description, questions, options, and explanations in clear, natural, respectful Amharic (አማርኛ). Note: for True/False questions, keep the JSON "correctAnswer" strictly as "True" or "False" and "options" strictly as ["True", "False"].';

  const mixRule =
    questionMix === 'mcq'
      ? 'Generate ONLY "Multiple Choice" questions, each with 4 distinct options.'
      : questionMix === 'all'
      ? 'Generate a balanced mix of "Multiple Choice" (about 60%, 4 options each), "True/False" (about 25%), and "Short Answer" (about 15%).'
      : 'Generate a mix of "Multiple Choice" (about 70%, 4 options each) and "True/False" (about 30%).';

  const diffRule =
    difficulty === 'easy'
      ? 'Difficulty: Easy — clear recall and foundational understanding.'
      : difficulty === 'hard'
      ? 'Difficulty: Challenging — deeper comprehension, biblical/theological reasoning, and careful distinctions.'
      : 'Difficulty: Medium — balanced comprehension and practical understanding.';

  const promptText = [
    `You are an experienced Ethiopian Orthodox Tewahdo Church Sunday School teacher (የተክለ ሳዊሮስ ሰንበት ትምህርት ቤት መምህር) preparing a well-structured exam.`,
    ``,
    `CONTEXT:`,
    gradeLabel ? `- Target Class / Grade: ${gradeLabel}` : null,
    courseName ? `- Course: ${courseName}` : null,
    `- Exam Type: ${quizType}`,
    customTitle ? `- Preferred Exam Title: ${customTitle}` : null,
    customTopic ? `- Specific Topic / Teacher Instructions: ${customTopic}` : null,
    ``,
    `STRICT REQUIREMENTS:`,
    `1. Generate exactly ${safeCount} high-quality, accurate questions.`,
    resources.length > 0
      ? `2. Base the questions DIRECTLY on the attached study resource(s) so students are tested fairly on what was shared with them.`
      : `2. Base the questions accurately on Ethiopian Orthodox Tewahdo Church Sunday School teachings for the specified topic and grade.`,
    `3. ${mixRule}`,
    `4. ${diffRule}`,
    `5. ${languageRule}`,
    `6. For every "Multiple Choice" question: provide 4 distinct options (do NOT prefix options with "A." or "B."), and set "correctAnswer" to the EXACT string of the correct option.`,
    `7. For every "True/False" question: set "options" to ["True", "False"] and "correctAnswer" to strictly "True" or "False".`,
    `8. Include a short, encouraging "explanation" (1 sentence) for each question so students learn when reviewing their answers.`,
    `9. Set "points" to 1 for Multiple Choice and True/False, and 2 for Short Answer.`,
    `10. Return ONLY valid JSON matching the requested schema.`,
  ]
    .filter(Boolean)
    .join('\n');

  const modelsToTry = Array.from(
    new Set(
      [
        process.env.GEMINI_MODEL,
        'gemini-3.5-flash-lite',
        'gemini-3.5-flash',
        'gemini-2.5-flash',
      ].filter(Boolean)
    )
  );

  let lastError = null;

  for (const model of modelsToTry) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: promptText }, ...contentParts],
            },
          ],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 8192,
            responseMimeType: 'application/json',
            responseSchema: EXAM_JSON_SCHEMA,
          },
        }),
      });

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        lastError = new Error(`Gemini (${model}) HTTP ${response.status}: ${errText.slice(0, 220)}`);
        console.warn('AI Exam Generator model fallback:', lastError.message);
        continue;
      }

      const data = await response.json();
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText) {
        lastError = new Error(`Gemini (${model}) returned empty output.`);
        continue;
      }

      const cleaned = rawText
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      const parsed = JSON.parse(cleaned);
      const validated = cleanAndValidateGeneratedExam(
        parsed,
        customTitle || (courseName ? `${courseName} - ፈተና` : `${gradeLabel || 'ክፍል'} ፈተና`)
      );

      return {
        ...validated,
        modelUsed: model,
        sourcesUsed,
      };
    } catch (err) {
      lastError = err;
      console.warn(`AI Exam Generator (${model}) error:`, err.message);
    }
  }

  throw lastError || new Error('AI exam generation failed. Please try again.');
}

module.exports = {
  generateExamFromResources,
};
