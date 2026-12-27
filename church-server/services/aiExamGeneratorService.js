// church-server/services/aiExamGeneratorService.js
// Reads ALL uploaded Sunday School resources from VPS disk (PDF, DOCX, PPTX, TXT, Audio, Images —
// using inline base64 for fast small files and Google Gemini Files API for large 12MB–50MB files or large batches)
// and calls Google Gemini with strict Structured JSON output to generate validated Ethiopian Orthodox exams.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const Resource = require('../models/education/Resource');
const Course = require('../models/education/Course');
const { resolveLocalFilePath, getMimeTypeForPath } = require('../utils/localFileStorage');

const MAX_INLINE_FILE_BYTES = 12 * 1024 * 1024; // 12MB fast inline threshold per file
const MAX_TOTAL_INLINE_BYTES = 16 * 1024 * 1024; // 16MB combined inline budget
const MAX_FILES_API_BYTES = 50 * 1024 * 1024; // 50MB via Gemini Files API (matches Nginx/Multer cap)
const MAX_RESOURCES_PER_EXAM = 20;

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
  'video/mp4',
  'video/webm',
]);

const OFFICE_ZIP_MIMES = new Set([
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const normalizeGoogleDriveDirectUrl = (url) => {
  const s = String(url || '').trim();
  const fileMatch = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) return `https://drive.google.com/uc?export=download&id=${fileMatch[1]}`;
  const openMatch = s.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (openMatch) return `https://drive.google.com/uc?export=download&id=${openMatch[1]}`;
  return s;
};

const extractGradeNumber = (val) => {
  const m = String(val || '').match(/\d+/);
  return m ? m[0] : '';
};

const getCourseGradesList = (courseObj) => {
  if (!courseObj || typeof courseObj !== 'object') return [];
  const raw =
    Array.isArray(courseObj.grades) && courseObj.grades.length > 0
      ? courseObj.grades
      : courseObj.grade
      ? [courseObj.grade]
      : [];
  return Array.from(new Set(raw.filter(Boolean)));
};

/**
 * Zero-dependency ZIP reader to extract clean Amharic/English text from .docx and .pptx files.
 */
const extractTextFromOfficeZip = (buffer, ext) => {
  try {
    // Locate End of Central Directory (EOCD) signature 0x06054b50
    let eocdOffset = -1;
    const minOffset = Math.max(0, buffer.length - 65557);
    for (let i = buffer.length - 22; i >= minOffset; i--) {
      if (buffer.readUInt32LE(i) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) return '';

    const cdSize = buffer.readUInt32LE(eocdOffset + 12);
    const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
    const cdEnd = Math.min(buffer.length, cdOffset + cdSize);

    const xmlChunks = [];
    let ptr = cdOffset;

    while (ptr + 46 <= cdEnd && buffer.readUInt32LE(ptr) === 0x02014b50) {
      const compressionMethod = buffer.readUInt16LE(ptr + 10);
      const compressedSize = buffer.readUInt32LE(ptr + 20);
      const fileNameLen = buffer.readUInt16LE(ptr + 28);
      const extraLen = buffer.readUInt16LE(ptr + 30);
      const commentLen = buffer.readUInt16LE(ptr + 32);
      const localHeaderOffset = buffer.readUInt32LE(ptr + 42);

      const fileName = buffer.toString('utf8', ptr + 46, ptr + 46 + fileNameLen);
      ptr += 46 + fileNameLen + extraLen + commentLen;

      const isTargetXml =
        (ext === '.docx' && /^word\/(document|header\d*|footer\d*)\.xml$/i.test(fileName)) ||
        (ext === '.pptx' && /^ppt\/slides\/slide\d+\.xml$/i.test(fileName));

      if (!isTargetXml) continue;
      if (localHeaderOffset + 30 > buffer.length) continue;
      if (buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue;

      const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
      const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > buffer.length) continue;

      const compressed = buffer.subarray(dataStart, dataEnd);
      let rawXml = '';
      if (compressionMethod === 0) {
        rawXml = compressed.toString('utf8');
      } else if (compressionMethod === 8) {
        rawXml = zlib.inflateRawSync(compressed).toString('utf8');
      }
      if (!rawXml) continue;

      const plain = rawXml
        .replace(/<\/(w:p|a:p|w:tr|a:br|w:br)>/g, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      if (plain) xmlChunks.push({ name: fileName, text: plain });
    }

    // Sort slides / document sections naturally
    xmlChunks.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return xmlChunks.map((c) => c.text).join('\n\n').slice(0, 60000);
  } catch (err) {
    console.warn('Office ZIP text extraction notice:', err.message);
    return '';
  }
};

/**
 * Upload a large file (12MB–50MB or overflow batch) to Google Gemini Files API so AI can read ALL files.
 */
const uploadBufferToGeminiFilesApi = async ({ buffer, mimeType, displayName, apiKey }) => {
  if (!apiKey || !buffer || buffer.length === 0 || buffer.length > MAX_FILES_API_BYTES) {
    return null;
  }
  try {
    const boundary = `----GeminiBoundary${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const metadataJson = JSON.stringify({
      file: { display_name: String(displayName || 'sunday-school-resource').slice(0, 120) },
    });

    const headerPart = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataJson}\r\n` +
        `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      'utf8'
    );
    const footerPart = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
    const bodyBuffer = Buffer.concat([headerPart, buffer, footerPart]);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    const uploadRes = await fetch(
      `https://generativelanguage.googleapis.com/upload/v1beta/files?uploadType=multipart&key=${apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': `multipart/related; boundary=${boundary}`,
          'Content-Length': String(bodyBuffer.length),
        },
        body: bodyBuffer,
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);

    if (!uploadRes.ok) {
      const errTxt = await uploadRes.text().catch(() => '');
      console.warn(`Gemini Files API upload HTTP ${uploadRes.status}:`, errTxt.slice(0, 180));
      return null;
    }

    const data = await uploadRes.json();
    const fileObj = data.file || data;
    if (!fileObj?.uri) return null;

    // Wait briefly if Gemini is still processing a large video/audio/PDF file
    let state = fileObj.state;
    let attempts = 0;
    while (state === 'PROCESSING' && attempts < 10 && fileObj.name) {
      await new Promise((r) => setTimeout(r, 1500));
      const checkRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${fileObj.name}?key=${apiKey}`
      ).catch(() => null);
      if (checkRes && checkRes.ok) {
        const checkData = await checkRes.json().catch(() => ({}));
        state = checkData.state || 'ACTIVE';
      } else {
        break;
      }
      attempts++;
    }

    if (state === 'FAILED') return null;
    return {
      uri: fileObj.uri,
      name: fileObj.name || '',
      mimeType: fileObj.mimeType || mimeType,
    };
  } catch (err) {
    console.warn('Gemini Files API upload notice:', err.message);
    return null;
  }
};

const cleanupGeminiUploadedFiles = async (uploadedNames = [], apiKey = '') => {
  if (!apiKey || !Array.isArray(uploadedNames) || uploadedNames.length === 0) return;
  for (const name of uploadedNames) {
    if (!name) continue;
    fetch(`https://generativelanguage.googleapis.com/v1beta/${name}?key=${apiKey}`, {
      method: 'DELETE',
    }).catch(() => {});
  }
};

/**
 * Load a Resource document's binary or text payload for Gemini multimodal input.
 * Supports: VPS local PDF/Images/Audio/Video (inline OR Files API), DOCX/PPTX, TXT, Remote URLs.
 */
const loadResourcePart = async (resource, remainingInlineBytes, { apiKey = '', uploadedGeminiNames = [] } = {}) => {
  const label = `${resource.title || 'Resource'} (${resource.resourceType || 'File'})`;

  // 1. Try local VPS disk first (fastest & 100% reliable)
  if (resource.fileUrl) {
    const absPath = resolveLocalFilePath(resource.fileUrl);
    if (absPath && fs.existsSync(absPath)) {
      const stat = fs.statSync(absPath);
      const ext = path.extname(absPath).toLowerCase();
      const mimeType = getMimeTypeForPath(absPath);

      // Plain Text
      if (mimeType === 'text/plain' || ext === '.txt') {
        const text = fs.readFileSync(absPath, 'utf8').slice(0, 50000);
        return {
          bytesUsed: 0,
          sourceNote: `📄 ${label} (VPS Text)`,
          parts: [{ text: `--- RESOURCE: ${label} ---\n${text}\n--- END RESOURCE ---` }],
        };
      }

      // Word (.docx) & PowerPoint (.pptx) native zero-dep text extraction
      if (OFFICE_ZIP_MIMES.has(mimeType) || ext === '.docx' || ext === '.pptx') {
        const buf = fs.readFileSync(absPath);
        const extracted = extractTextFromOfficeZip(buf, ext || (mimeType.includes('word') ? '.docx' : '.pptx'));
        if (extracted) {
          return {
            bytesUsed: 0,
            sourceNote: `📝 ${label} (VPS Office Text)`,
            parts: [{ text: `--- RESOURCE: ${label} ---\n${extracted}\n--- END RESOURCE ---` }],
          };
        }
      }

      // PDF / Image / Audio / Video
      if (GEMINI_SUPPORTED_BINARY_MIMES.has(mimeType) && stat.size <= MAX_FILES_API_BYTES) {
        const buf = fs.readFileSync(absPath);
        const mbStr = (buf.length / (1024 * 1024)).toFixed(1);

        // Fast inline path when small & within budget
        if (buf.length <= Math.min(MAX_INLINE_FILE_BYTES, remainingInlineBytes)) {
          return {
            bytesUsed: buf.length,
            sourceNote: `📄 ${label} (VPS ${mbStr}MB)`,
            parts: [
              { text: `Resource attached below: "${resource.title || 'Material'}"${resource.description ? ` — ${resource.description}` : ''}` },
              { inlineData: { mimeType, data: buf.toString('base64') } },
            ],
          };
        }

        // Large file (12MB–50MB) or multi-file batch overflow -> Gemini Files API!
        if (apiKey) {
          const uploaded = await uploadBufferToGeminiFilesApi({
            buffer: buf,
            mimeType,
            displayName: resource.title || path.basename(absPath),
            apiKey,
          });
          if (uploaded?.uri) {
            if (uploaded.name) uploadedGeminiNames.push(uploaded.name);
            return {
              bytesUsed: 0,
              sourceNote: `☁️ ${label} (Gemini File ${mbStr}MB)`,
              parts: [
                { text: `Resource attached below: "${resource.title || 'Material'}"${resource.description ? ` — ${resource.description}` : ''}` },
                { fileData: { mimeType: uploaded.mimeType, fileUri: uploaded.uri } },
              ],
            };
          }
        }
      }

      return {
        bytesUsed: 0,
        sourceNote: `ℹ️ ${label} (metadata only)`,
        parts: [
          {
            text: `Resource metadata: Title="${resource.title || ''}", Type="${resource.resourceType || ''}", Description="${resource.description || ''}"`,
          },
        ],
      };
    }
  }

  // 2. Fallback: Try fetching remote HTTPS PDF/DOCX/Image/Text (e.g. legacy Cloudinary or public Google Drive file)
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
        const urlNoQuery = rawUrl.split('?')[0];
        const ext = path.extname(urlNoQuery).toLowerCase();
        const inferredMime = GEMINI_SUPPORTED_BINARY_MIMES.has(contentType)
          ? contentType
          : getMimeTypeForPath(urlNoQuery);

        if (contentType.startsWith('text/plain')) {
          const text = (await res.text()).slice(0, 50000);
          return {
            bytesUsed: 0,
            sourceNote: `🌐 ${label} (Remote Text)`,
            parts: [{ text: `--- RESOURCE: ${label} ---\n${text}\n--- END RESOURCE ---` }],
          };
        }

        if (OFFICE_ZIP_MIMES.has(contentType) || ext === '.docx' || ext === '.pptx') {
          const ab = await res.arrayBuffer();
          const extracted = extractTextFromOfficeZip(Buffer.from(ab), ext || '.docx');
          if (extracted) {
            return {
              bytesUsed: 0,
              sourceNote: `🌐 ${label} (Remote Office Text)`,
              parts: [{ text: `--- RESOURCE: ${label} ---\n${extracted}\n--- END RESOURCE ---` }],
            };
          }
        }

        if (GEMINI_SUPPORTED_BINARY_MIMES.has(inferredMime)) {
          const ab = await res.arrayBuffer();
          if (ab.byteLength > 0 && ab.byteLength <= MAX_FILES_API_BYTES) {
            const buf = Buffer.from(ab);
            const mbStr = (buf.length / (1024 * 1024)).toFixed(1);
            if (buf.length <= Math.min(MAX_INLINE_FILE_BYTES, remainingInlineBytes)) {
              return {
                bytesUsed: buf.length,
                sourceNote: `🌐 ${label} (Remote ${mbStr}MB)`,
                parts: [
                  { text: `Resource attached below: "${resource.title || 'Material'}"${resource.description ? ` — ${resource.description}` : ''}` },
                  { inlineData: { mimeType: inferredMime, data: buf.toString('base64') } },
                ],
              };
            }
            if (apiKey) {
              const uploaded = await uploadBufferToGeminiFilesApi({
                buffer: buf,
                mimeType: inferredMime,
                displayName: resource.title || 'remote-resource',
                apiKey,
              });
              if (uploaded?.uri) {
                if (uploaded.name) uploadedGeminiNames.push(uploaded.name);
                return {
                  bytesUsed: 0,
                  sourceNote: `🌐 ${label} (Remote Gemini File ${mbStr}MB)`,
                  parts: [
                    { text: `Resource attached below: "${resource.title || 'Material'}"${resource.description ? ` — ${resource.description}` : ''}` },
                    { fileData: { mimeType: uploaded.mimeType, fileUri: uploaded.uri } },
                  ],
                };
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn(`AI Exam Generator remote fetch skipped for "${label}":`, err.message);
    }
  }

  // 3. Metadata fallback (e.g. YouTube link or unfetchable external URL)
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

/**
 * Find ALL approved published resources belonging to a Grade, Course, or All scope
 * (includes shared multi-grade courses automatically!).
 */
const findApprovedResourcesForScope = async ({
  audience = 'Grade',
  grades = [],
  courseId = null,
  limit = MAX_RESOURCES_PER_EXAM,
} = {}) => {
  const allApproved = await Resource.find({
    status: 'Approved',
    visibility: { $in: ['Published', undefined, null] },
  })
    .populate('course', 'name grade grades')
    .sort({ uploadDate: -1, createdAt: -1 })
    .lean();

  if (audience === 'Course' && courseId) {
    return allApproved
      .filter((r) => String(r.course?._id || r.course || '') === String(courseId))
      .slice(0, limit);
  }

  if (audience === 'Grade') {
    const targetNums = new Set(
      (Array.isArray(grades) ? grades : [grades]).map(extractGradeNumber).filter(Boolean)
    );
    if (targetNums.size === 0) return allApproved.slice(0, limit);

    // Also find courses matching those grades (covers both single & shared multi-grade courses)
    const gradeStrings = Array.from(targetNums).map((n) => `Grade ${n}`);
    const matchingCourses = await Course.find({
      $or: [{ grade: { $in: gradeStrings } }, { grades: { $in: gradeStrings } }],
    })
      .select('_id')
      .lean();
    const courseIdSet = new Set(matchingCourses.map((c) => String(c._id)));

    const matched = allApproved.filter((r) => {
      if (r.audience === 'All') return true;
      if (r.audience === 'Grade') {
        const list =
          Array.isArray(r.targetGrades) && r.targetGrades.length > 0
            ? r.targetGrades
            : r.targetGrade
            ? [r.targetGrade]
            : [];
        return list.some((g) => targetNums.has(extractGradeNumber(g)));
      }
      if (r.audience === 'Course') {
        const cid = String(r.course?._id || r.course || '');
        if (cid && courseIdSet.has(cid)) return true;
        return getCourseGradesList(r.course).some((g) => targetNums.has(extractGradeNumber(g)));
      }
      return false;
    });

    return matched.slice(0, limit);
  }

  return allApproved.slice(0, limit);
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

    const type = ['Multiple Choice', 'True/False', 'Short Answer'].includes(q.type)
      ? q.type
      : 'Multiple Choice';

    let options = Array.isArray(q.options)
      ? Array.from(new Set(q.options.map((o) => String(o || '').trim()).filter(Boolean)))
      : [];

    let correctAnswer = String(q.correctAnswer || '').trim();

    if (type === 'Multiple Choice') {
      if (options.length < 2) continue;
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
 * Reads up to 20 uploaded resources (inline for small files + Gemini Files API for large 12MB–50MB files + native DOCX/PPTX text).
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

  const safeCount = Math.min(30, Math.max(3, parseInt(questionCount, 10) || 10));

  const contentParts = [];
  const sourcesUsed = [];
  const uploadedGeminiNames = [];
  let bytesBudget = MAX_TOTAL_INLINE_BYTES;

  for (const resDoc of resources.slice(0, MAX_RESOURCES_PER_EXAM)) {
    const loaded = await loadResourcePart(resDoc, bytesBudget, { apiKey, uploadedGeminiNames });
    bytesBudget = Math.max(0, bytesBudget - loaded.bytesUsed);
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
      ? `2. Base the questions DIRECTLY on ALL attached study resources (${resources.length} resource(s)), covering concepts across them fairly so students are tested on what was shared with them.`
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

  try {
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
  } finally {
    // Clean up any temporary Gemini Files API uploads in the background
    cleanupGeminiUploadedFiles(uploadedGeminiNames, apiKey);
  }
}

module.exports = {
  generateExamFromResources,
  loadResourcePart,
  findApprovedResourcesForScope,
  cleanupGeminiUploadedFiles,
  MAX_RESOURCES_PER_EXAM,
};
