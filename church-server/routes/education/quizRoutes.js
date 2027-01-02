// routes/education/quizRoutes.js
const express = require('express');
const router = express.Router();
const multer = require('multer');
const { protect, authorize } = require('../../middleware/auth');
const { parseExamDocumentText } = require('../../utils/examDocumentParser');

const examDocUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB max
});
const Quiz = require('../../models/education/Quiz');
const Question = require('../../models/education/Question');
const ExamResult = require('../../models/education/ExamResult');
const ExamSession = require('../../models/education/ExamSession');
const Student = require('../../models/Student');
const Course = require('../../models/education/Course');
const Resource = require('../../models/education/Resource');
const { sendMessageToGroups } = require('../../services/telegramBotService');
const {
  generateExamFromResources,
  findApprovedResourcesForScope,
} = require('../../services/aiExamGeneratorService');

router.use(protect);

const ADMIN_TEACHER_ROLES = ['teacher', 'admin', 'superadmin', 'department_admin'];

const escapeHtml = (str) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

// Normalize any grade label ("10ኛ ክፍል", "Grade 10", "10", "KG") for accurate matching
const normalizeGradeKey = (val) => {
  if (!val) return '';
  const s = String(val).trim();
  const numMatch = s.match(/\d+/);
  if (numMatch) return `num:${parseInt(numMatch[0], 10)}`;
  return `txt:${s.toLowerCase()}`;
};

const gradeMatchesList = (studentGrade, targetGrades = []) => {
  if (!studentGrade || !Array.isArray(targetGrades) || targetGrades.length === 0) return false;
  const sKey = normalizeGradeKey(studentGrade);
  if (!sKey) return false;
  return targetGrades.some((tg) => normalizeGradeKey(tg) === sKey);
};

const normalizeShift = (val) => {
  const s = String(val || '').trim().toLowerCase();
  if (!s || s === 'all') return 'All';
  if (s.includes('night') || s.includes('ማታ') || s.includes('evening')) return 'Night';
  if (s.includes('weekend') || s.includes('ቅዳሜ') || s.includes('እሁድ') || s.includes('sunday')) return 'Weekend';
  return 'All';
};

const shiftMatches = (studentShift, targetShift) => {
  const normTarget = normalizeShift(targetShift);
  if (normTarget === 'All') return true;
  const normStudent = normalizeShift(studentShift);
  return normStudent === normTarget;
};

// Tiered student lookup matching StudentAttendance & StudentResources
const resolveStudentForUser = async (user) => {
  if (!user) return null;
  let student = await Student.findOne({ userId: user._id });
  if (!student && user.phone) {
    const cleanPhone = String(user.phone).trim();
    student = await Student.findOne({ phone: cleanPhone });
  }
  if (!student && user.studentId) {
    student = await Student.findOne({ studentId: String(user.studentId).trim() });
  }
  return student;
};

const getCourseGradesList = (courseObj) => {
  if (!courseObj || typeof courseObj !== 'object') return [];
  const raw = Array.isArray(courseObj.grades) && courseObj.grades.length > 0
    ? courseObj.grades
    : courseObj.grade
    ? [courseObj.grade]
    : [];
  return Array.from(new Set(raw.filter(Boolean)));
};

const shuffleArray = (arr = []) => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const getQuizScheduleStatus = (quiz) => {
  const now = Date.now();
  if (quiz?.startDate) {
    const startMs = new Date(quiz.startDate).getTime();
    if (!Number.isNaN(startMs) && now < startMs) return 'upcoming';
  }
  if (quiz?.endDate) {
    const endMs = new Date(quiz.endDate).getTime();
    if (!Number.isNaN(endMs) && now > endMs) return 'closed';
  }
  return 'open';
};

const isStudentEligibleForQuiz = (quiz, student) => {
  if (!quiz || !student) return false;
  if (!quiz.published) return false;

  const audience = quiz.audience || (quiz.course ? 'Course' : 'All');
  if (audience === 'All') {
    return shiftMatches(student.shift, quiz.targetShift);
  }
  if (audience === 'Grade') {
    const grades = Array.isArray(quiz.targetGrades) ? quiz.targetGrades : [];
    const gradeOk = grades.length === 0 || gradeMatchesList(student.grade, grades);
    return gradeOk && shiftMatches(student.shift, quiz.targetShift);
  }
  if (audience === 'Course') {
    if (!quiz.course) return true;
    if (!shiftMatches(student.shift, quiz.targetShift)) return false;
    const studentCourses = Array.isArray(student.courses)
      ? student.courses.map((c) => String(c?._id || c))
      : [];
    if (studentCourses.includes(String(quiz.course?._id || quiz.course))) {
      return true;
    }
    const courseGrades = getCourseGradesList(quiz.course);
    if (courseGrades.length > 0 && gradeMatchesList(student.grade || student.batch, courseGrades)) {
      return true;
    }
    return false;
  }
  return false;
};

const sanitizeQuestionsInput = (questionsInput = [], quizId) => {
  if (!Array.isArray(questionsInput)) return [];
  return questionsInput
    .map((q, idx) => {
      const text = String(q.text || q.questionText || '').trim();
      if (!text) return null;
      const type = ['Multiple Choice', 'True/False', 'Short Answer', 'Essay', 'Fill in the Blank', 'Matching'].includes(q.type)
        ? q.type
        : 'Multiple Choice';
      let options = Array.isArray(q.options)
        ? q.options.map((o) => String(o || '').trim()).filter(Boolean)
        : [];
      if (type === 'True/False' && options.length === 0) {
        options = ['True', 'False'];
      }
      const matchingPairs =
        type === 'Matching' && Array.isArray(q.matchingPairs)
          ? q.matchingPairs
              .map((p) => ({
                left: String(p?.left || '').trim(),
                right: String(p?.right || '').trim(),
              }))
              .filter((p) => p.left)
          : [];
      const points = Number(q.points) > 0 ? Number(q.points) : 1;
      return {
        _id: q._id || undefined,
        quiz: quizId,
        type,
        text,
        options,
        matchingPairs,
        correctAnswer: q.correctAnswer !== undefined && q.correctAnswer !== null
          ? String(q.correctAnswer).trim()
          : '',
        explanation: q.explanation ? String(q.explanation).trim() : '',
        points,
        order: typeof q.order === 'number' ? q.order : idx,
      };
    })
    .filter(Boolean);
};

// ---------- Admin/Teacher: Parse Uploaded Exam Paper (.pdf, .docx, .txt) into Structured Questions ----------
router.post(
  '/parse-document',
  authorize(...ADMIN_TEACHER_ROLES),
  examDocUpload.single('file'),
  async (req, res) => {
    try {
      let rawText = String(req.body?.rawText || '').trim();

      if (req.file) {
        const originalName = String(req.file.originalname || '').toLowerCase();
        const mime = String(req.file.mimetype || '').toLowerCase();

        if (originalName.endsWith('.pdf') || mime === 'application/pdf') {
          let pdfParse;
          try {
            pdfParse = require('pdf-parse');
          } catch {
            return res.status(503).json({
              message:
                'PDF parser package (pdf-parse) is not installed on the server yet. Run `npm install` in church-server.',
            });
          }
          const parsedPdf = await pdfParse(req.file.buffer);
          rawText = String(parsedPdf?.text || '').trim();
        } else if (
          originalName.endsWith('.docx') ||
          mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        ) {
          let mammoth;
          try {
            mammoth = require('mammoth');
          } catch {
            return res.status(503).json({
              message:
                'Word parser package (mammoth) is not installed on the server yet. Run `npm install` in church-server.',
            });
          }
          const result = await mammoth.extractRawText({ buffer: req.file.buffer });
          rawText = String(result?.value || '').trim();
        } else if (originalName.endsWith('.txt') || mime.startsWith('text/')) {
          rawText = req.file.buffer.toString('utf8').trim();
        } else {
          return res.status(400).json({
            message: 'Unsupported file format. Please upload a .pdf, .docx, or .txt exam file.',
          });
        }
      }

      if (!rawText) {
        return res.status(400).json({
          message:
            'No readable text found in the uploaded document. If it is a scanned image PDF, please copy-paste the text or upload a text-based PDF/Word file.',
        });
      }

      const parsed = parseExamDocumentText(rawText);
      res.json({
        ...parsed,
        rawTextPreview: rawText.slice(0, 1500),
      });
    } catch (err) {
      console.error('Error parsing exam document:', err);
      res.status(500).json({ message: err.message || 'Failed to parse exam document.' });
    }
  }
);

// ---------- Admin/Teacher: AI Generate Draft Exam from Uploaded Resources (Gemini Structured JSON) ----------
router.post('/ai-generate', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const {
      audience = 'Grade',
      targetGrades = [],
      targetShift = 'All',
      course = null,
      resourceIds = [],
      useAllScopeResources = false,
      customTitle = '',
      customTopic = '',
      quizType = 'Weekly Quiz',
      questionCount = 10,
      questionMix = 'mixed',
      difficulty = 'medium',
      language = 'amharic',
      duration = 20,
      passingMark = 50,
      maxAttempts = 1,
      autoPublish = false,
    } = req.body;

    const cleanGrades = Array.isArray(targetGrades)
      ? targetGrades.map((g) => String(g).trim()).filter(Boolean)
      : [];

    if (audience === 'Grade' && cleanGrades.length === 0) {
      return res.status(400).json({ message: 'እባክዎ ቢያንስ አንድ ክፍል ይምረጡ (Please select at least one grade)' });
    }
    if (audience === 'Course' && !course) {
      return res.status(400).json({ message: 'እባክዎ ኮርስ ይምረጡ (Please select a course)' });
    }

    const cleanResourceIds = Array.isArray(resourceIds) ? resourceIds.filter(Boolean) : [];
    let resources = [];
    if (cleanResourceIds.length > 0) {
      resources = await Resource.find({ _id: { $in: cleanResourceIds } }).lean();
    } else if (useAllScopeResources || !String(customTopic || '').trim()) {
      resources = await findApprovedResourcesForScope({
        audience,
        grades: cleanGrades,
        courseId: course,
        limit: 20,
      });
    }

    if (resources.length === 0 && !String(customTopic || '').trim()) {
      return res.status(400).json({
        message: 'ለዚህ ክፍል የተጫነ ማቴሪያል አልተገኘም — እባክዎ ማቴሪያል ይምረጡ ወይም የፈተናውን ርዕሰ-ጉዳይ ይጻፉ (Select at least one resource or enter a topic)',
      });
    }

    let courseDoc = null;
    if (audience === 'Course' && course) {
      courseDoc = await Course.findById(course).select('name grade grades').lean();
    }

    const courseGrades = getCourseGradesList(courseDoc);
    const gradeLabel =
      audience === 'All'
        ? 'ሁሉም ክፍሎች (1ኛ–12ኛ ክፍል)'
        : audience === 'Course' && courseGrades.length > 0
        ? courseGrades.join('፣ ')
        : cleanGrades.join('፣ ');

    const generated = await generateExamFromResources({
      resources,
      gradeLabel,
      courseName: courseDoc?.name || '',
      customTitle: String(customTitle || '').trim(),
      customTopic: String(customTopic || '').trim(),
      quizType,
      questionCount,
      questionMix,
      difficulty,
      language,
    });

    // Save validated exam into MongoDB as Draft (published: false) by default so Admin can review & edit before publishing
    const quiz = await Quiz.create({
      title: String(customTitle || generated.title).trim(),
      description: generated.description || (resources.length > 0 ? `በ ${resources.map((r) => r.title).join('፣ ')} መሠረት የተዘጋጀ ፈተና` : ''),
      course: audience === 'Course' ? course : null,
      audience,
      targetGrades: audience === 'Grade' ? cleanGrades : [],
      targetShift: targetShift || 'All',
      quizType: quizType || 'Weekly Quiz',
      duration: Math.max(0, Number(duration) || 0),
      passingMark: Math.min(100, Math.max(0, Number(passingMark ?? 50))),
      maxAttempts: Math.max(1, Number(maxAttempts) || 1),
      showAnswersAfterSubmit: true,
      published: Boolean(autoPublish), // Safe default: Draft (false)
      createdBy: req.user._id,
    });

    const questionDocs = generated.questions.map((q, idx) => ({
      quiz: quiz._id,
      type: q.type,
      text: q.text,
      options: q.options || [],
      correctAnswer: q.correctAnswer || '',
      explanation: q.explanation || '',
      points: Number(q.points) || 1,
      order: idx,
    }));

    const createdQuestions = await Question.insertMany(questionDocs);
    const totalPoints = createdQuestions.reduce((sum, q) => sum + (Number(q.points) || 1), 0);
    quiz.maxScore = totalPoints;
    await quiz.save();

    res.status(201).json({
      success: true,
      quiz,
      questions: createdQuestions,
      sourcesUsed: generated.sourcesUsed,
      modelUsed: generated.modelUsed,
      message: `✨ ${createdQuestions.length} ጥያቄዎች ያሉት ረቂቅ ፈተና (Draft) በAI ተዘጋጅቷል — አርመው ማተም ይችላሉ!`,
    });
  } catch (err) {
    console.error('AI Generate Exam error:', err);
    res.status(500).json({ message: err.message || 'በAI ፈተና ማዘጋጀት አልተሳካም' });
  }
});

// ---------- Admin/Teacher: create quiz (optionally with inline questions) ----------
router.post('/', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const {
      title,
      description,
      course,
      audience,
      targetGrades,
      targetShift,
      quizType,
      duration,
      startDate,
      endDate,
      passingMark,
      maxAttempts,
      randomQuestions,
      shuffleOptions,
      requireHonorPledge,
      strictMode,
      maxTabSwitches,
      showAnswersAfterSubmit,
      published,
      questions: questionsInput,
    } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ message: 'የፈተና ርዕስ መግባት አለበት (Exam title is required)' });
    }

    const cleanGrades = Array.isArray(targetGrades)
      ? targetGrades.map((g) => String(g).trim()).filter(Boolean)
      : [];

    const resolvedAudience = audience
      || (course ? 'Course' : cleanGrades.length > 0 ? 'Grade' : 'All');

    const quiz = await Quiz.create({
      title: String(title).trim(),
      description: description ? String(description).trim() : '',
      course: course || null,
      audience: resolvedAudience,
      targetGrades: resolvedAudience === 'Grade' ? cleanGrades : [],
      targetShift: targetShift || 'All',
      quizType: quizType || 'Weekly Quiz',
      duration: Math.max(0, Number(duration) || 0),
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      passingMark: Math.min(100, Math.max(0, Number(passingMark ?? 50))),
      maxAttempts: Math.max(1, Number(maxAttempts) || 1),
      randomQuestions: Boolean(randomQuestions),
      shuffleOptions: shuffleOptions !== false,
      requireHonorPledge: requireHonorPledge !== false,
      strictMode: Boolean(strictMode),
      maxTabSwitches: Math.min(20, Math.max(1, Number(maxTabSwitches) || 3)),
      showAnswersAfterSubmit: showAnswersAfterSubmit !== false,
      published: published !== false,
      createdBy: req.user._id,
    });

    let createdQuestions = [];
    if (Array.isArray(questionsInput) && questionsInput.length > 0) {
      const docs = sanitizeQuestionsInput(questionsInput, quiz._id).map(({ _id, ...rest }) => rest);
      if (docs.length > 0) {
        createdQuestions = await Question.insertMany(docs);
        const totalPoints = createdQuestions.reduce((sum, q) => sum + (Number(q.points) || 1), 0);
        quiz.maxScore = totalPoints;
        await quiz.save();
      }
    }

    res.status(201).json({
      ...quiz.toObject(),
      questionCount: createdQuestions.length,
      questions: createdQuestions,
    });
  } catch (err) {
    console.error('Create quiz error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Admin/Teacher: update quiz & optionally sync questions ----------
router.put('/:quizId', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.quizId);
    if (!quiz) return res.status(404).json({ message: 'ፈተናው አልተገኘም (Exam not found)' });

    const {
      title,
      description,
      course,
      audience,
      targetGrades,
      targetShift,
      quizType,
      duration,
      startDate,
      endDate,
      passingMark,
      maxAttempts,
      randomQuestions,
      shuffleOptions,
      requireHonorPledge,
      strictMode,
      maxTabSwitches,
      showAnswersAfterSubmit,
      published,
      questions: questionsInput,
    } = req.body;

    if (title !== undefined) quiz.title = String(title).trim();
    if (description !== undefined) quiz.description = String(description).trim();
    if (course !== undefined) quiz.course = course || null;
    if (audience !== undefined) quiz.audience = audience;
    if (targetGrades !== undefined) {
      quiz.targetGrades = Array.isArray(targetGrades)
        ? targetGrades.map((g) => String(g).trim()).filter(Boolean)
        : [];
    }
    if (quiz.audience !== 'Grade') {
      quiz.targetGrades = [];
    }
    if (targetShift !== undefined) quiz.targetShift = targetShift || 'All';
    if (quizType !== undefined) quiz.quizType = quizType;
    if (duration !== undefined) quiz.duration = Math.max(0, Number(duration) || 0);
    if (startDate !== undefined) quiz.startDate = startDate || undefined;
    if (endDate !== undefined) quiz.endDate = endDate || undefined;
    if (passingMark !== undefined) quiz.passingMark = Math.min(100, Math.max(0, Number(passingMark)));
    if (maxAttempts !== undefined) quiz.maxAttempts = Math.max(1, Number(maxAttempts) || 1);
    if (randomQuestions !== undefined) quiz.randomQuestions = Boolean(randomQuestions);
    if (shuffleOptions !== undefined) quiz.shuffleOptions = Boolean(shuffleOptions);
    if (requireHonorPledge !== undefined) quiz.requireHonorPledge = Boolean(requireHonorPledge);
    if (strictMode !== undefined) quiz.strictMode = Boolean(strictMode);
    if (maxTabSwitches !== undefined) quiz.maxTabSwitches = Math.min(20, Math.max(1, Number(maxTabSwitches) || 3));
    if (showAnswersAfterSubmit !== undefined) quiz.showAnswersAfterSubmit = Boolean(showAnswersAfterSubmit);
    if (published !== undefined) quiz.published = Boolean(published);

    let syncedQuestions = null;
    if (Array.isArray(questionsInput)) {
      const sanitized = sanitizeQuestionsInput(questionsInput, quiz._id);
      const keepIds = [];

      for (const item of sanitized) {
        if (item._id) {
          const { _id, ...updateData } = item;
          const updated = await Question.findOneAndUpdate(
            { _id, quiz: quiz._id },
            updateData,
            { new: true }
          );
          if (updated) {
            keepIds.push(updated._id);
            continue;
          }
        }
        const { _id, ...createData } = item;
        const created = await Question.create(createData);
        keepIds.push(created._id);
      }

      // Delete removed questions
      await Question.deleteMany({
        quiz: quiz._id,
        _id: { $nin: keepIds },
      });

      syncedQuestions = await Question.find({ quiz: quiz._id }).sort({ order: 1 });
      const totalPoints = syncedQuestions.reduce((sum, q) => sum + (Number(q.points) || 1), 0);
      quiz.maxScore = totalPoints > 0 ? totalPoints : quiz.maxScore;
    }

    await quiz.save();

    res.json({
      ...quiz.toObject(),
      questions: syncedQuestions || (await Question.find({ quiz: quiz._id }).sort({ order: 1 })),
    });
  } catch (err) {
    console.error('Update quiz error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Admin/Teacher: toggle publish status ----------
router.patch('/:quizId/toggle-publish', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.quizId);
    if (!quiz) return res.status(404).json({ message: 'Exam not found' });
    quiz.published = !quiz.published;
    await quiz.save();
    res.json({ success: true, published: quiz.published, quiz });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- Admin/Teacher: duplicate quiz + all its questions as Draft ----------
router.post('/:quizId/duplicate', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const sourceQuiz = await Quiz.findById(req.params.quizId).lean();
    if (!sourceQuiz) return res.status(404).json({ message: 'ፈተናው አልተገኘም (Exam not found)' });

    const {
      _id,
      createdAt,
      updatedAt,
      __v,
      notifiedTelegram,
      published,
      ...restQuiz
    } = sourceQuiz;

    const clonedQuiz = await Quiz.create({
      ...restQuiz,
      title: `${sourceQuiz.title} (ቅጂ)`,
      published: false,
      notifiedTelegram: false,
      createdBy: req.user._id,
    });

    const sourceQuestions = await Question.find({ quiz: sourceQuiz._id })
      .sort({ order: 1, createdAt: 1 })
      .lean();

    let createdQuestions = [];
    if (sourceQuestions.length > 0) {
      const docs = sourceQuestions.map(({ _id: qId, createdAt: cAt, updatedAt: uAt, __v: v, ...qRest }, idx) => ({
        ...qRest,
        quiz: clonedQuiz._id,
        order: typeof qRest.order === 'number' ? qRest.order : idx,
      }));
      createdQuestions = await Question.insertMany(docs);
    }

    res.status(201).json({
      success: true,
      quiz: clonedQuiz,
      questionCount: createdQuestions.length,
      message: 'ፈተናው እንደ ረቂቅ (Draft) ተባዝቷል!',
    });
  } catch (err) {
    console.error('Duplicate quiz error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Admin/Teacher: delete quiz + its questions & results ----------
router.delete('/:quizId', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.quizId);
    if (!quiz) return res.status(404).json({ message: 'Exam not found' });
    await Promise.all([
      Question.deleteMany({ quiz: quiz._id }),
      ExamResult.deleteMany({ quiz: quiz._id }),
      ExamSession.deleteMany({ quiz: quiz._id }),
      Quiz.findByIdAndDelete(quiz._id),
    ]);
    res.json({ success: true, message: 'ፈተናው ተሰርዟል' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- Admin/Teacher: send 1-click Telegram Class Group notification ----------
router.post('/:quizId/notify-telegram', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.quizId).populate('course', 'name grade grades');
    if (!quiz) return res.status(404).json({ message: 'Exam not found' });

    const questionCount = await Question.countDocuments({ quiz: quiz._id });
    if (questionCount === 0) {
      return res.status(400).json({ message: 'ማሳወቂያ ከመላክዎ በፊት ቢያንስ 1 ጥያቄ ያክሉ።' });
    }

    const quizTypeAm = {
      'Weekly Quiz': 'ሳምንታዊ ፈተና',
      'Mid-Term Exam': 'የግማሽ ዓመት ፈተና',
      'Final Exam': 'የማጠቃለያ ፈተና',
      Practical: 'የተግባር ፈተና',
      Oral: 'የቃል ፈተና',
    }[quiz.quizType] || quiz.quizType;

    const shiftAm = {
      All: 'ሁሉም ፈረቃዎች',
      Night: 'የማታ ፈረቃ',
      Weekend: 'የቅዳሜና እሁድ ፈረቃ',
    }[quiz.targetShift || 'All'];

    const courseGrades = getCourseGradesList(quiz.course);
    const targetGrades =
      quiz.audience === 'Grade' && Array.isArray(quiz.targetGrades) && quiz.targetGrades.length > 0
        ? quiz.targetGrades
        : quiz.audience === 'Course' && courseGrades.length > 0
        ? courseGrades
        : ['All'];

    const gradeLabel =
      quiz.audience === 'Course' && quiz.course?.name
        ? `${quiz.course.name}${courseGrades.length > 0 ? ` (${courseGrades.join('፣ ')})` : ''}`
        : targetGrades[0] === 'All'
        ? 'ሁሉም ክፍሎች'
        : targetGrades.join('፣ ');

    const portalBase = (
      process.env.TELEGRAM_WEBAPP_URL ||
      process.env.FRONTEND_URL ||
      'https://teklesawiros-senbet-timhrt-bet-system.duckdns.org'
    ).replace(/\/+$/, '');
    const examUrl = `${portalBase}/dashboard/exams`;
    const durationText = quiz.duration > 0 ? `${quiz.duration} ደቂቃ` : 'ያለ ሰዓት ገደብ';

    const htmlMessage = [
      `✝️ <b>አዲስ የኦንላይን ፈተና ተዘጋጅቷል!</b>`,
      ``,
      `📝 <b>${escapeHtml(quiz.title)}</b>`,
      quiz.description ? `<i>${escapeHtml(quiz.description)}</i>` : null,
      ``,
      `<blockquote>🏫 <b>ክፍል፡</b> ${escapeHtml(gradeLabel)}`,
      `🕐 <b>ፈረቃ፡</b> ${escapeHtml(shiftAm)}`,
      `📌 <b>ዓይነት፡</b> ${escapeHtml(quizTypeAm)}`,
      `❓ <b>ጥያቄዎች፡</b> ${questionCount} ጥያቄ • ⏱️ ${escapeHtml(durationText)}`,
      `🎯 <b>ማለፊያ ነጥብ፡</b> ${quiz.passingMark ?? 50}%</blockquote>`,
      ``,
      `👉 በተማሪ ፖርታል ውስጥ ገብተው ፈተናውን ይውሰዱ፡`,
      `<a href="${examUrl}">📝 ፈተናውን ለመውሰድ እዚህ ይጫኑ</a>`,
      ``,
      `<i>እግዚአብሔር ጥበብንና ማስተዋልን ይስጥዎ!</i> 🙏`,
    ]
      .filter((line) => line !== null)
      .join('\n');

    const tgShift =
      quiz.targetShift && quiz.targetShift !== 'All'
        ? String(quiz.targetShift).toLowerCase()
        : null;

    let sentCount = 0;
    if (targetGrades[0] === 'All') {
      const r = await sendMessageToGroups({
        messageText: htmlMessage,
        targetGrade: null,
        targetShift: tgShift,
        sendToGroups: true,
        sendToDirectStudents: false,
        parseMode: 'HTML',
      }).catch(() => ({ sentGroups: 0 }));
      sentCount += r?.sentGroups || 0;
    } else {
      for (const g of targetGrades) {
        const r = await sendMessageToGroups({
          messageText: htmlMessage,
          targetGrade: g,
          targetShift: tgShift,
          sendToGroups: true,
          sendToDirectStudents: false,
          parseMode: 'HTML',
        }).catch(() => ({ sentGroups: 0 }));
        sentCount += r?.sentGroups || 0;
      }
    }

    if (sentCount > 0) {
      quiz.notifiedTelegram = true;
      await quiz.save();
    }

    res.json({
      success: true,
      sentCount,
      message: sentCount > 0
        ? `ለ ${sentCount} የቴሌግራም ግሩፕ(ፖች) ማሳወቂያ ተልኳል!`
        : 'ከተመረጠው ክፍል ጋር የተገናኘ የቴሌግራም ግሩፕ አልተገኘም።',
    });
  } catch (err) {
    console.error('Notify Telegram exam error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Teacher/Admin: add single question to quiz ----------
router.post('/:quizId/questions', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const count = await Question.countDocuments({ quiz: req.params.quizId });
    const question = await Question.create({
      ...req.body,
      quiz: req.params.quizId,
      order: typeof req.body.order === 'number' ? req.body.order : count,
    });
    res.status(201).json(question);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- List quizzes (Admin/Teacher sees all with stats; Student sees eligible published quizzes with attempt status) ----------
router.get('/', async (req, res) => {
  try {
    const isAdminOrTeacher = ADMIN_TEACHER_ROLES.includes(req.user.role);

    if (!isAdminOrTeacher) {
      const student = await resolveStudentForUser(req.user);
      if (!student) {
        return res.json([]);
      }

      const allPublished = await Quiz.find({ published: true })
        .populate('course', 'name grade grades')
        .populate('createdBy', 'fullName')
        .sort({ createdAt: -1 });

      const eligibleQuizzes = allPublished.filter((q) => isStudentEligibleForQuiz(q, student));
      const quizIds = eligibleQuizzes.map((q) => q._id);

      const [questionStats, myResults] = await Promise.all([
        Question.aggregate([
          { $match: { quiz: { $in: quizIds } } },
          {
            $group: {
              _id: '$quiz',
              questionCount: { $sum: 1 },
              totalPoints: { $sum: { $ifNull: ['$points', 1] } },
            },
          },
        ]),
        ExamResult.find({ quiz: { $in: quizIds }, student: student._id }).sort({ submittedAt: -1 }),
      ]);

      const qStatsMap = new Map(questionStats.map((s) => [String(s._id), s]));
      const resultsByQuiz = new Map();
      for (const r of myResults) {
        const key = String(r.quiz);
        if (!resultsByQuiz.has(key)) resultsByQuiz.set(key, []);
        resultsByQuiz.get(key).push(r);
      }

      const enriched = eligibleQuizzes
        .map((q) => {
          const stats = qStatsMap.get(String(q._id)) || { questionCount: 0, totalPoints: 0 };
          const attempts = resultsByQuiz.get(String(q._id)) || [];
          const latestResult = attempts[0] || null;
          const bestResult = attempts.reduce((best, cur) => {
            if (!best) return cur;
            return (cur.percentage ?? cur.totalScore) > (best.percentage ?? best.totalScore) ? cur : best;
          }, null);
          const maxAttempts = Math.max(1, Number(q.maxAttempts) || 1);
          const scheduleStatus = getQuizScheduleStatus(q);
          const remainingAttempts = Math.max(0, maxAttempts - attempts.length);

          return {
            ...q.toObject(),
            questionCount: stats.questionCount,
            totalPoints: stats.totalPoints,
            myAttempts: attempts.length,
            maxAttempts,
            remainingAttempts,
            scheduleStatus,
            canTake: stats.questionCount > 0 && remainingAttempts > 0 && scheduleStatus === 'open',
            latestResult: latestResult
              ? {
                  _id: latestResult._id,
                  attemptNumber: latestResult.attemptNumber || attempts.length,
                  totalScore: latestResult.totalScore,
                  maxPossibleScore: latestResult.maxPossibleScore || stats.totalPoints,
                  percentage: latestResult.percentage,
                  passed: latestResult.passed,
                  needsManualGrading: latestResult.needsManualGrading,
                  timeSpentSeconds: latestResult.timeSpentSeconds || 0,
                  submittedAt: latestResult.submittedAt,
                }
              : null,
            bestResult: bestResult
              ? {
                  _id: bestResult._id,
                  attemptNumber: bestResult.attemptNumber || 1,
                  totalScore: bestResult.totalScore,
                  maxPossibleScore: bestResult.maxPossibleScore || stats.totalPoints,
                  percentage: bestResult.percentage,
                  passed: bestResult.passed,
                  timeSpentSeconds: bestResult.timeSpentSeconds || 0,
                  submittedAt: bestResult.submittedAt,
                }
              : null,
          };
        })
        // Hide empty quizzes with 0 questions from students
        .filter((q) => q.questionCount > 0);

      return res.json(enriched);
    }

    // Admin / Teacher view
    const { grade, published } = req.query;
    const filter = {};
    if (published === 'true') filter.published = true;
    if (published === 'false') filter.published = false;

    let quizzes = await Quiz.find(filter)
      .populate('course', 'name grade grades')
      .populate('createdBy', 'fullName')
      .sort({ createdAt: -1 });

    if (grade && grade !== 'all') {
      quizzes = quizzes.filter((q) => {
        if (q.audience === 'All') return true;
        return gradeMatchesList(grade, q.targetGrades);
      });
    }

    const quizIds = quizzes.map((q) => q._id);

    const [questionStats, resultStats] = await Promise.all([
      Question.aggregate([
        { $match: { quiz: { $in: quizIds } } },
        {
          $group: {
            _id: '$quiz',
            questionCount: { $sum: 1 },
            totalPoints: { $sum: { $ifNull: ['$points', 1] } },
          },
        },
      ]),
      ExamResult.aggregate([
        { $match: { quiz: { $in: quizIds } } },
        {
          $group: {
            _id: '$quiz',
            submissionCount: { $sum: 1 },
            avgPercentage: { $avg: '$percentage' },
            passedCount: { $sum: { $cond: ['$passed', 1, 0] } },
            pendingGrading: { $sum: { $cond: ['$needsManualGrading', 1, 0] } },
          },
        },
      ]),
    ]);

    const qStatsMap = new Map(questionStats.map((s) => [String(s._id), s]));
    const rStatsMap = new Map(resultStats.map((s) => [String(s._id), s]));

    const enriched = quizzes.map((q) => {
      const qs = qStatsMap.get(String(q._id)) || { questionCount: 0, totalPoints: 0 };
      const rs = rStatsMap.get(String(q._id)) || {
        submissionCount: 0,
        avgPercentage: 0,
        passedCount: 0,
        pendingGrading: 0,
      };
      return {
        ...q.toObject(),
        scheduleStatus: getQuizScheduleStatus(q),
        questionCount: qs.questionCount,
        totalPoints: qs.totalPoints,
        submissionCount: rs.submissionCount,
        avgPercentage: rs.submissionCount > 0 ? Math.round(rs.avgPercentage || 0) : 0,
        passRate: rs.submissionCount > 0 ? Math.round((rs.passedCount / rs.submissionCount) * 100) : 0,
        pendingGrading: rs.pendingGrading,
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('List quizzes error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Student: get questions for a quiz (without correctAnswer) ----------
router.get('/:quizId/take', async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.quizId).populate('course', 'name grade grades');
    if (!quiz) return res.status(404).json({ message: 'ፈተናው አልተገኘም (Exam not found)' });

    const student = await resolveStudentForUser(req.user);
    if (!student) {
      return res.status(403).json({ message: 'የተማሪ መገለጫ አልተገኘም (Student profile not found)' });
    }

    if (!isStudentEligibleForQuiz(quiz, student)) {
      return res.status(403).json({ message: 'ይህ ፈተና ለእርስዎ ክፍል አልተመደበም (You are not eligible for this exam)' });
    }

    const scheduleStatus = getQuizScheduleStatus(quiz);
    if (scheduleStatus === 'upcoming') {
      return res.status(400).json({ message: 'ይህ ፈተና ገና አልተከፈተም (This exam has not started yet)' });
    }
    if (scheduleStatus === 'closed') {
      return res.status(400).json({ message: 'የዚህ ፈተና የመውሰጃ ጊዜ አልቋል (This exam has closed)' });
    }

    const attemptsUsed = await ExamResult.countDocuments({ quiz: quiz._id, student: student._id });
    const maxAttempts = Math.max(1, Number(quiz.maxAttempts) || 1);
    if (attemptsUsed >= maxAttempts) {
      return res.status(400).json({
        message: 'ይህን ፈተና ቀድመው ወስደዋል (You have already completed this exam)',
        alreadyTaken: true,
      });
    }

    let questions = await Question.find({ quiz: req.params.quizId })
      .select('-correctAnswer -explanation')
      .sort({ order: 1, createdAt: 1 })
      .lean();

    if (quiz.randomQuestions && questions.length > 1) {
      questions = shuffleArray(questions);
    }

    // Shuffle Multiple Choice options & strip right-hand answers from Matching questions
    questions = questions.map((q) => {
      if (q.type === 'Matching') {
        const pairs = Array.isArray(q.matchingPairs) ? q.matchingPairs : [];
        const poolSet = new Set([
          ...(Array.isArray(q.options) ? q.options.filter(Boolean) : []),
          ...pairs.map((p) => p.right).filter(Boolean),
        ]);
        return {
          ...q,
          matchingPairs: pairs.map((p) => ({ left: p.left })),
          options: shuffleArray(Array.from(poolSet)),
        };
      }
      if (
        quiz.shuffleOptions !== false &&
        q.type === 'Multiple Choice' &&
        Array.isArray(q.options) &&
        q.options.length > 1
      ) {
        return { ...q, options: shuffleArray(q.options) };
      }
      return q;
    });

    // Check if an active server-tracked session already exists for this attempt (prevents timer reset)
    const nextAttemptNumber = attemptsUsed + 1;
    const existingSession = await ExamSession.findOne({
      quiz: quiz._id,
      student: student._id,
      attemptNumber: nextAttemptNumber,
      completed: false,
    }).lean();

    let activeSession = null;
    if (existingSession) {
      const remainingSeconds =
        existingSession.expiresAt
          ? Math.max(0, Math.round((new Date(existingSession.expiresAt).getTime() - Date.now()) / 1000))
          : null;
      activeSession = {
        startedAt: existingSession.startedAt,
        expiresAt: existingSession.expiresAt,
        remainingSeconds,
      };
    }

    res.json({
      quiz,
      questions,
      attemptsUsed,
      maxAttempts,
      activeSession,
    });
  } catch (err) {
    console.error('Take quiz error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Student: lock server-side exam start timestamp (tamper-proof timer) ----------
router.post('/:quizId/start', async (req, res) => {
  try {
    const student = await resolveStudentForUser(req.user);
    if (!student) return res.status(403).json({ message: 'የተማሪ መገለጫ አልተገኘም' });

    const quiz = await Quiz.findById(req.params.quizId).populate('course', 'name grade grades');
    if (!quiz) return res.status(404).json({ message: 'ፈተናው አልተገኘም' });

    if (!isStudentEligibleForQuiz(quiz, student)) {
      return res.status(403).json({ message: 'ይህ ፈተና ለእርስዎ ክፍል አልተመደበም' });
    }

    const scheduleStatus = getQuizScheduleStatus(quiz);
    if (scheduleStatus !== 'open') {
      return res.status(400).json({
        message: scheduleStatus === 'upcoming' ? 'ይህ ፈተና ገና አልተከፈተም' : 'የዚህ ፈተና የመውሰጃ ጊዜ አልቋል',
      });
    }

    const attemptsUsed = await ExamResult.countDocuments({ quiz: quiz._id, student: student._id });
    const maxAttempts = Math.max(1, Number(quiz.maxAttempts) || 1);
    if (attemptsUsed >= maxAttempts) {
      return res.status(400).json({ message: 'ይህን ፈተና ቀድመው ወስደዋል።' });
    }

    const attemptNumber = attemptsUsed + 1;
    let session = await ExamSession.findOne({
      quiz: quiz._id,
      student: student._id,
      attemptNumber,
    });

    if (!session) {
      const startedAt = new Date();
      const expiresAt =
        quiz.duration > 0 ? new Date(startedAt.getTime() + Math.round(quiz.duration * 60 * 1000)) : null;
      session = await ExamSession.create({
        quiz: quiz._id,
        student: student._id,
        attemptNumber,
        startedAt,
        expiresAt,
      });
    }

    const remainingSeconds =
      session.expiresAt
        ? Math.max(0, Math.round((new Date(session.expiresAt).getTime() - Date.now()) / 1000))
        : null;

    res.json({
      success: true,
      startedAt: session.startedAt,
      expiresAt: session.expiresAt,
      remainingSeconds,
    });
  } catch (err) {
    console.error('Start quiz session error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Student: submit quiz answers ----------
router.post('/:quizId/submit', async (req, res) => {
  try {
    const student = await resolveStudentForUser(req.user);
    if (!student) return res.status(403).json({ message: 'የተማሪ መገለጫ አልተገኘም' });

    const quiz = await Quiz.findById(req.params.quizId).populate('course', 'name grade grades');
    if (!quiz) return res.status(404).json({ message: 'ፈተናው አልተገኘም' });

    if (!isStudentEligibleForQuiz(quiz, student)) {
      return res.status(403).json({ message: 'ይህ ፈተና ለእርስዎ ክፍል አልተመደበም' });
    }

    const attemptsUsed = await ExamResult.countDocuments({ quiz: quiz._id, student: student._id });
    const maxAttempts = Math.max(1, Number(quiz.maxAttempts) || 1);
    if (attemptsUsed >= maxAttempts) {
      return res.status(400).json({ message: 'ይህን ፈተና ቀድመው ወስደዋል።' });
    }

    const answersInput = Array.isArray(req.body.answers) ? req.body.answers : [];
    const clientTimeSpentSeconds = Math.max(0, Number(req.body.timeSpentSeconds) || 0);
    const tabSwitchCount = Math.min(999, Math.max(0, Number(req.body.tabSwitchCount) || 0));
    const copyAttempts = Math.min(999, Math.max(0, Number(req.body.copyAttempts) || 0));
    const honorPledgeAccepted = Boolean(req.body.honorPledgeAccepted);
    const rawAutoReason = String(req.body.autoSubmittedReason || '');
    const autoSubmittedReason = ['timeout', 'tab_switches'].includes(rawAutoReason) ? rawAutoReason : '';

    const attemptNumber = attemptsUsed + 1;

    // Resolve authoritative server-side timer from ExamSession
    const activeSession = await ExamSession.findOne({
      quiz: quiz._id,
      student: student._id,
      attemptNumber,
    });

    let timeSpentSeconds = clientTimeSpentSeconds;
    let serverTimeExceeded = false;
    if (activeSession?.startedAt) {
      const serverElapsed = Math.max(1, Math.round((Date.now() - new Date(activeSession.startedAt).getTime()) / 1000));
      timeSpentSeconds = serverElapsed;
      if (quiz.duration > 0) {
        // 90-second grace buffer for slow mobile networks before marking exceeded
        const allowedWithGrace = Math.round(quiz.duration * 60) + 90;
        if (serverElapsed > allowedWithGrace) {
          serverTimeExceeded = true;
        }
      }
      activeSession.completed = true;
      activeSession.completedAt = new Date();
      await activeSession.save().catch(() => {});
    }

    const questions = await Question.find({ quiz: req.params.quizId }).sort({ order: 1, createdAt: 1 });
    const answerMap = new Map(
      answersInput.map((a) => [String(a.questionId), String(a.selectedAnswer ?? '').trim()])
    );

    let totalScore = 0;
    let maxPossibleScore = 0;
    let needsManualGrading = false;
    const gradedAnswers = [];
    const review = [];

    for (const question of questions) {
      const qPoints = Number(question.points) > 0 ? Number(question.points) : 1;
      maxPossibleScore += qPoints;

      const selectedAnswer = answerMap.get(String(question._id)) || '';
      let isCorrect = false;
      let pointsEarned = 0;

      if (question.type === 'Matching') {
        const pairs = Array.isArray(question.matchingPairs) ? question.matchingPairs : [];
        let studentMatches = {};
        try {
          studentMatches = selectedAnswer ? JSON.parse(selectedAnswer) : {};
        } catch {
          studentMatches = {};
        }
        const gradablePairs = pairs.filter((p) => String(p.right || '').trim());
        if (gradablePairs.length === 0) {
          needsManualGrading = true;
        } else {
          let correctCount = 0;
          pairs.forEach((p, idx) => {
            const expected = String(p.right || '').trim().toLowerCase();
            if (!expected) return;
            const chosen = String(studentMatches[idx] || studentMatches[String(idx)] || '')
              .trim()
              .toLowerCase();
            if (chosen && chosen === expected) {
              correctCount += 1;
            }
          });
          pointsEarned = Math.round((correctCount / gradablePairs.length) * qPoints * 100) / 100;
          isCorrect = correctCount === gradablePairs.length;
        }
      } else if (['Multiple Choice', 'True/False', 'Fill in the Blank'].includes(question.type)) {
        const expected = String(question.correctAnswer || '').trim().toLowerCase();
        if (selectedAnswer && expected && selectedAnswer.toLowerCase() === expected) {
          isCorrect = true;
          pointsEarned = qPoints;
        }
      } else {
        // Short Answer / Essay
        if (question.correctAnswer && selectedAnswer) {
          if (selectedAnswer.toLowerCase() === String(question.correctAnswer).trim().toLowerCase()) {
            isCorrect = true;
            pointsEarned = qPoints;
          } else {
            needsManualGrading = true;
          }
        } else {
          needsManualGrading = true;
        }
      }

      totalScore += pointsEarned;

      gradedAnswers.push({
        question: question._id,
        selectedAnswer,
        isCorrect,
        pointsEarned,
      });

      review.push({
        questionId: question._id,
        text: question.text,
        type: question.type,
        options: question.options,
        points: qPoints,
        selectedAnswer,
        isCorrect,
        pointsEarned,
        correctAnswer: quiz.showAnswersAfterSubmit !== false ? question.correctAnswer : undefined,
        explanation: quiz.showAnswersAfterSubmit !== false ? question.explanation : undefined,
      });
    }

    const percentage = maxPossibleScore > 0 ? Math.round((totalScore / maxPossibleScore) * 100) : 0;
    const passingMark = Number(quiz.passingMark ?? 50);
    const passed = percentage >= passingMark;

    const remainingAttempts = Math.max(0, maxAttempts - attemptNumber);

    const result = await ExamResult.create({
      quiz: quiz._id,
      student: student._id,
      answers: gradedAnswers,
      totalScore,
      maxPossibleScore,
      percentage,
      passed,
      attemptNumber,
      timeSpentSeconds,
      needsManualGrading,
      tabSwitchCount,
      copyAttempts,
      honorPledgeAccepted,
      autoSubmittedReason,
      serverTimeExceeded,
    });

    res.json({
      success: true,
      quizTitle: quiz.title,
      totalScore,
      maxPossibleScore,
      percentage,
      passingMark,
      passed,
      attemptNumber,
      maxAttempts,
      remainingAttempts,
      canRetake: remainingAttempts > 0 && getQuizScheduleStatus(quiz) === 'open',
      timeSpentSeconds,
      needsManualGrading,
      showAnswersAfterSubmit: quiz.showAnswersAfterSubmit !== false,
      result,
      review: quiz.showAnswersAfterSubmit !== false ? review : [],
    });
  } catch (err) {
    console.error('Submit quiz error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Student: review own result(s) for a quiz (supports ?attemptId=) ----------
router.get('/:quizId/my-result', async (req, res) => {
  try {
    const student = await resolveStudentForUser(req.user);
    if (!student) return res.status(403).json({ message: 'Student not found' });

    const quiz = await Quiz.findById(req.params.quizId).populate('course', 'name grade grades');
    if (!quiz) return res.status(404).json({ message: 'Exam not found' });

    const allAttempts = await ExamResult.find({ quiz: quiz._id, student: student._id })
      .sort({ submittedAt: -1 })
      .populate('answers.question');

    if (!allAttempts || allAttempts.length === 0) {
      return res.status(404).json({ message: 'Result not found' });
    }

    const requestedAttemptId = req.query.attemptId ? String(req.query.attemptId).trim() : '';
    const result =
      (requestedAttemptId && allAttempts.find((a) => String(a._id) === requestedAttemptId)) ||
      allAttempts[0];

    const showAnswers = quiz.showAnswersAfterSubmit !== false;
    const review = (result.answers || []).map((a) => {
      const q = a.question;
      return {
        questionId: q?._id || a.question,
        text: q?.text || '',
        type: q?.type || 'Multiple Choice',
        options: q?.options || [],
        points: q?.points || 1,
        selectedAnswer: a.selectedAnswer,
        isCorrect: a.isCorrect,
        pointsEarned: a.pointsEarned,
        correctAnswer: showAnswers ? q?.correctAnswer : undefined,
        explanation: showAnswers ? q?.explanation : undefined,
      };
    });

    const maxAttempts = Math.max(1, Number(quiz.maxAttempts) || 1);
    const remainingAttempts = Math.max(0, maxAttempts - allAttempts.length);

    res.json({
      quiz: {
        _id: quiz._id,
        title: quiz.title,
        description: quiz.description,
        quizType: quiz.quizType,
        course: quiz.course,
        passingMark: quiz.passingMark,
        maxAttempts,
        showAnswersAfterSubmit: showAnswers,
      },
      resultId: result._id,
      attemptNumber: result.attemptNumber || allAttempts.length,
      totalScore: result.totalScore,
      maxPossibleScore: result.maxPossibleScore || review.reduce((s, r) => s + (r.points || 1), 0),
      percentage: result.percentage,
      passed: result.passed,
      needsManualGrading: result.needsManualGrading,
      submittedAt: result.submittedAt,
      timeSpentSeconds: result.timeSpentSeconds || 0,
      remainingAttempts,
      canRetake: remainingAttempts > 0 && getQuizScheduleStatus(quiz) === 'open',
      attempts: allAttempts.map((a, i) => ({
        _id: a._id,
        attemptNumber: a.attemptNumber || (allAttempts.length - i),
        totalScore: a.totalScore,
        maxPossibleScore: a.maxPossibleScore || review.reduce((s, r) => s + (r.points || 1), 0),
        percentage: a.percentage,
        passed: a.passed,
        timeSpentSeconds: a.timeSpentSeconds || 0,
        needsManualGrading: a.needsManualGrading,
        submittedAt: a.submittedAt,
      })),
      review,
    });
  } catch (err) {
    console.error('My result error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Teacher/Admin: view quiz details (with correct answers) ----------
router.get('/:quizId', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.quizId)
      .populate('course', 'name grade grades')
      .populate('createdBy', 'fullName');
    if (!quiz) return res.status(404).json({ message: 'Quiz not found' });

    const questions = await Question.find({ quiz: req.params.quizId }).sort({ order: 1, createdAt: 1 });
    res.json({ quiz, questions });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- Teacher/Admin: view results for a quiz ----------
router.get('/:quizId/results', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.quizId).populate('course', 'name grade grades');
    if (!quiz) return res.status(404).json({ message: 'Quiz not found' });

    const results = await ExamResult.find({ quiz: req.params.quizId })
      .populate(
        'student',
        'firstName middleName lastName studentId registrationNumber grade shift studentPhone contactPhone email christianName gender'
      )
      .populate('quiz', 'title course passingMark')
      .sort({ submittedAt: -1 });

    const questions = await Question.find({ quiz: req.params.quizId }).sort({ order: 1, createdAt: 1 });
    const fallbackMax = questions.reduce((sum, q) => sum + (Number(q.points) || 1), 0);

    const populatedResults = results.map((r) => {
      const obj = r.toObject();
      const maxPts = obj.maxPossibleScore || fallbackMax;
      const pct = typeof obj.percentage === 'number' && obj.maxPossibleScore
        ? obj.percentage
        : maxPts > 0
        ? Math.round((obj.totalScore / maxPts) * 100)
        : 0;
      const passed = typeof obj.passed === 'boolean' && obj.maxPossibleScore
        ? obj.passed
        : pct >= (quiz.passingMark ?? 50);

      return {
        ...obj,
        maxPossibleScore: maxPts,
        percentage: pct,
        passed,
        courseName: quiz.course?.name || '',
      };
    });

    const totalSubmissions = populatedResults.length;
    const uniqueStudentIds = new Set(
      populatedResults.map((r) => String(r.student?._id || r.student || r._id))
    );
    const uniqueStudents = uniqueStudentIds.size;
    const avgPercentage = totalSubmissions > 0
      ? Math.round(populatedResults.reduce((s, r) => s + r.percentage, 0) / totalSubmissions)
      : 0;
    const highestPercentage = totalSubmissions > 0
      ? Math.max(...populatedResults.map((r) => r.percentage))
      : 0;
    const lowestPercentage = totalSubmissions > 0
      ? Math.min(...populatedResults.map((r) => r.percentage))
      : 0;
    const timedResults = populatedResults.filter((r) => Number(r.timeSpentSeconds) > 0);
    const avgTimeSeconds = timedResults.length > 0
      ? Math.round(timedResults.reduce((s, r) => s + Number(r.timeSpentSeconds || 0), 0) / timedResults.length)
      : 0;
    const passedCount = populatedResults.filter((r) => r.passed).length;
    const passRate = totalSubmissions > 0 ? Math.round((passedCount / totalSubmissions) * 100) : 0;

    // Question-by-question item analysis so teachers see which concepts students missed most
    const questionStats = questions.map((q, idx) => {
      const qId = String(q._id);
      let answeredCount = 0;
      let correctCount = 0;
      for (const r of populatedResults) {
        const ans = (r.answers || []).find((a) => String(a.question) === qId);
        if (ans && String(ans.selectedAnswer || '').trim().length > 0) {
          answeredCount += 1;
        }
        if (ans?.isCorrect) {
          correctCount += 1;
        }
      }
      const accuracyRate = totalSubmissions > 0 ? Math.round((correctCount / totalSubmissions) * 100) : 0;
      return {
        questionId: q._id,
        index: idx + 1,
        text: q.text,
        type: q.type,
        points: Number(q.points) || 1,
        answeredCount,
        correctCount,
        totalSubmissions,
        accuracyRate,
      };
    });

    res.json({
      quiz,
      summary: {
        totalSubmissions,
        uniqueStudents,
        avgPercentage,
        highestPercentage,
        lowestPercentage,
        avgTimeSeconds,
        passedCount,
        passRate,
        pendingGrading: populatedResults.filter((r) => r.needsManualGrading).length,
      },
      results: populatedResults,
      questions,
      questionStats,
    });
  } catch (err) {
    console.error('Get quiz results error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Teacher/Admin: delete/reset a single student attempt (allows retake) ----------
router.delete('/:quizId/results/:resultId', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const result = await ExamResult.findOne({
      _id: req.params.resultId,
      quiz: req.params.quizId,
    });
    if (!result) return res.status(404).json({ message: 'Result not found' });

    await Promise.all([
      ExamResult.findByIdAndDelete(result._id),
      ExamSession.deleteMany({
        quiz: req.params.quizId,
        student: result.student,
        attemptNumber: result.attemptNumber || 1,
      }),
    ]);

    res.json({ success: true, message: 'የተማሪው ሙከራ ተሰርዟል — እንደገና መውሰድ ይችላል።' });
  } catch (err) {
    console.error('Delete exam result error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Teacher/Admin: manually grade short-answer / essay responses ----------
router.patch('/:quizId/results/:resultId/grade', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const [quiz, result, questions] = await Promise.all([
      Quiz.findById(req.params.quizId),
      ExamResult.findOne({ _id: req.params.resultId, quiz: req.params.quizId }),
      Question.find({ quiz: req.params.quizId }),
    ]);

    if (!quiz || !result) return res.status(404).json({ message: 'Result not found' });

    const scoreUpdates = req.body.scores || {}; // { [questionId]: pointsEarned }
    const qMap = new Map(questions.map((q) => [String(q._id), q]));

    let totalScore = 0;
    let maxPossibleScore = 0;

    for (const q of questions) {
      maxPossibleScore += Number(q.points) > 0 ? Number(q.points) : 1;
    }

    for (const ans of result.answers) {
      const qId = String(ans.question);
      const q = qMap.get(qId);
      const maxPts = q && Number(q.points) > 0 ? Number(q.points) : 1;

      if (Object.prototype.hasOwnProperty.call(scoreUpdates, qId)) {
        const awarded = Math.min(maxPts, Math.max(0, Number(scoreUpdates[qId]) || 0));
        ans.pointsEarned = awarded;
        ans.isCorrect = awarded >= maxPts;
      }
      totalScore += Number(ans.pointsEarned) || 0;
    }

    const percentage = maxPossibleScore > 0 ? Math.round((totalScore / maxPossibleScore) * 100) : 0;
    result.totalScore = totalScore;
    result.maxPossibleScore = maxPossibleScore;
    result.percentage = percentage;
    result.passed = percentage >= (quiz.passingMark ?? 50);
    result.needsManualGrading = false;
    result.gradedBy = req.user._id;
    await result.save();

    res.json({ success: true, result });
  } catch (err) {
    console.error('Manual grade error:', err);
    res.status(500).json({ message: err.message });
  }
});

// ---------- Teacher/Admin: update a single question ----------
router.put('/:quizId/questions/:questionId', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    const question = await Question.findByIdAndUpdate(req.params.questionId, req.body, { new: true });
    if (!question) return res.status(404).json({ message: 'Question not found' });
    res.json(question);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- Teacher/Admin: delete a single question ----------
router.delete('/:quizId/questions/:questionId', authorize(...ADMIN_TEACHER_ROLES), async (req, res) => {
  try {
    await Question.findByIdAndDelete(req.params.questionId);
    res.json({ success: true, message: 'Question deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
