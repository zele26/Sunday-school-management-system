// church-server/controllers/education/resourceController.js
const Resource = require('../../models/education/Resource');
const Course = require('../../models/education/Course');
const Student = require('../../models/Student');
const Teacher = require('../../models/Teacher');
const { deleteLocalFileByUrl } = require('../../utils/localFileStorage');

const isAdminRole = (user) => {
  if (!user) return false;
  const role = String(user.role || '').toLowerCase();
  if (['admin', 'superadmin', 'department_admin'].includes(role)) return true;
  if (Array.isArray(user.roles) && user.roles.some((r) => ['admin', 'superadmin', 'department_admin'].includes(String(r).toLowerCase()))) {
    return true;
  }
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  return perms.includes('resources:manage') || perms.includes('*');
};

const extractGradeNumber = (g) => {
  if (!g) return '';
  const m = String(g).match(/\d+/);
  return m ? m[0] : String(g).trim().toLowerCase();
};

const normalizeGradeValue = (g) => {
  const s = String(g || '').trim();
  if (!s) return '';
  const m = s.match(/\d+/);
  return m ? `Grade ${m[0]}` : s;
};

const formatGradeAm = (g) => {
  if (!g) return '—';
  const m = String(g).match(/\d+/);
  return m ? `${m[0]}ኛ ክፍል` : String(g);
};

const getCourseGradesList = (courseObj) => {
  if (!courseObj || typeof courseObj !== 'object') return [];
  const raw = Array.isArray(courseObj.grades) && courseObj.grades.length > 0
    ? courseObj.grades
    : courseObj.grade
    ? [courseObj.grade]
    : [];
  return Array.from(new Set(raw.map(normalizeGradeValue).filter(Boolean)));
};

const escapeTgHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const RESOURCE_TYPE_ICON = {
  PDF: '📄',
  Book: '📚',
  Document: '📝',
  Video: '🎬',
  YouTube: '▶️',
  Audio: '🎵',
  Link: '🔗',
  Image: '🖼️',
  Other: '📦',
};

const notifyResourceToTelegramGroups = async (resource) => {
  try {
    const { sendMessageToGroups } = require('../../services/telegramBotService');
    const gradesList = Array.isArray(resource.targetGrades) && resource.targetGrades.length > 0
      ? resource.targetGrades
      : resource.targetGrade
      ? [resource.targetGrade]
      : [];

    const courseGradesList = getCourseGradesList(resource.course);
    const icon = RESOURCE_TYPE_ICON[resource.resourceType] || '📚';
    const audienceText =
      resource.audience === 'All'
        ? 'ሁሉም ክፍሎች (All Grades)'
        : resource.audience === 'Course' && resource.course?.name
        ? `${resource.course.name}${courseGradesList.length > 0 ? ` (${courseGradesList.map(formatGradeAm).join('፣ ')})` : ''}`
        : gradesList.length > 0
        ? gradesList.map(formatGradeAm).join('፣ ')
        : resource.course?.name || 'የትምህርት ክፍል';

    const shiftText =
      resource.targetShift === 'night'
        ? ' • 🌙 የማታ ፈረቃ'
        : resource.targetShift === 'weekend'
        ? ' • ☀️ የቀን ፈረቃ'
        : resource.targetShift === 'distance'
        ? ' • 🌐 የርቀት'
        : '';

    const portalBase = String(process.env.FRONTEND_URL || process.env.WEB_APP_URL || '').replace(/\/+$/, '');
    const resolvedFileUrl =
      resource.fileUrl && resource.fileUrl.startsWith('/') && portalBase
        ? `${portalBase}${resource.fileUrl}`
        : resource.fileUrl || '';
    const openLink = resource.externalLink || resolvedFileUrl;

    const lines = [
      `✝️ <b>አዲስ የመማሪያ ግብአት ተለቋል!</b>`,
      `<i>⛪ ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት</i>`,
      '',
      `<blockquote>${icon} <b>${escapeTgHtml(resource.title)}</b>`,
      `🏫 <b>ክፍል፦</b> ${escapeTgHtml(audienceText)}${shiftText}`,
      `🏷️ <b>ዓይነት፦</b> ${escapeTgHtml(resource.resourceType || 'Resource')}`,
      ...(resource.description ? ['', escapeTgHtml(resource.description)] : []),
      `</blockquote>`,
    ];

    if (openLink) {
      lines.push('', `🔗 <a href="${escapeTgHtml(openLink)}">ፋይሉን / ሊንኩን ለመክፈት እዚህ ይጫኑ</a>`);
    }
    lines.push('', `📌 <i>በተማሪ ዳሽቦርድ «ማቴሪያሎች» ክፍል ውስጥም ያገኙታል።</i>`);
    const messageText = lines.join('\n');

    const targetShift = resource.targetShift && resource.targetShift !== 'all' ? resource.targetShift : null;
    let totalSentGroups = 0;

    if (resource.audience === 'Grade' && gradesList.length > 0) {
      for (const g of gradesList) {
        const res = await sendMessageToGroups({
          messageText,
          targetGrade: g,
          targetShift,
          sendToGroups: true,
          sendToDirectStudents: false,
          parseMode: 'HTML',
        }).catch(() => ({ sentGroups: 0 }));
        totalSentGroups += res?.sentGroups || 0;
      }
    } else if (resource.audience === 'Course' && courseGradesList.length > 0) {
      for (const g of courseGradesList) {
        const res = await sendMessageToGroups({
          messageText,
          targetGrade: g,
          targetShift,
          sendToGroups: true,
          sendToDirectStudents: false,
          parseMode: 'HTML',
        }).catch(() => ({ sentGroups: 0 }));
        totalSentGroups += res?.sentGroups || 0;
      }
    } else if (resource.audience === 'All') {
      const res = await sendMessageToGroups({
        messageText,
        targetGrade: null,
        targetShift,
        sendToGroups: true,
        sendToDirectStudents: false,
        parseMode: 'HTML',
      }).catch(() => ({ sentGroups: 0 }));
      totalSentGroups += res?.sentGroups || 0;
    }

    if (totalSentGroups > 0) {
      await Resource.findByIdAndUpdate(resource._id, { $set: { notifiedTelegram: true } }).catch(() => {});
    }

    return { sentGroups: totalSentGroups };
  } catch (err) {
    console.warn('notifyResourceToTelegramGroups error:', err.message);
    return { sentGroups: 0, error: err.message };
  }
};

// ---------- Teacher / Admin: Create Resource ----------
exports.createResource = async (req, res) => {
  try {
    const {
      title,
      description = '',
      course = null,
      resourceType,
      fileUrl = '',
      fileName = '',
      externalLink = '',
      audience = 'Grade',
      targetGrade = '',
      targetGrades = [],
      targetShift = 'all',
      targetStudents = [],
      notifyTelegram = false,
    } = req.body;

    if (!title || !String(title).trim() || !resourceType) {
      return res.status(400).json({ message: 'እባክዎ የግብአቱን ርዕስና ዓይነት ያስገቡ (Title and resource type are required)' });
    }

    const adminPrivileged = isAdminRole(req.user);

    // Normalize grade list cleanly (supports single targetGrade OR array targetGrades)
    const rawGrades = Array.isArray(targetGrades) && targetGrades.length > 0
      ? targetGrades
      : targetGrade
      ? [targetGrade]
      : [];
    const normalizedGrades = Array.from(new Set(rawGrades.map(normalizeGradeValue).filter(Boolean)));

    if (!adminPrivileged && audience === 'Course' && !course) {
      return res.status(400).json({ message: 'Course is required for teacher course resources' });
    }
    if (audience === 'Course' && !course) {
      return res.status(400).json({ message: 'እባክዎ ኮርስ ይምረጡ (Course is required)' });
    }
    if (audience === 'Grade' && normalizedGrades.length === 0) {
      return res.status(400).json({ message: 'እባክዎ ቢያንስ አንድ የክፍል ደረጃ ይምረጡ (Target grade is required)' });
    }
    if (audience === 'Student' && (!Array.isArray(targetStudents) || targetStudents.length === 0)) {
      return res.status(400).json({ message: 'At least one target student is required' });
    }

    // Teacher ownership check when attaching to a course
    if (req.user.role === 'teacher' && course) {
      const teacherDoc = await Teacher.findOne({ userId: req.user._id }).select('_id');
      const teacherIds = [req.user._id];
      if (teacherDoc) teacherIds.push(teacherDoc._id);

      const found = await Course.findOne({
        _id: course,
        $or: [
          { teacher: { $in: teacherIds } },
          { instructors: { $in: teacherIds } },
        ],
      });
      if (!found) {
        return res.status(403).json({ message: 'You can only add resources to your courses' });
      }
    }

    const resolvedShift = ['all', 'weekend', 'night', 'distance'].includes(String(targetShift).toLowerCase())
      ? String(targetShift).toLowerCase()
      : 'all';

    const resource = await Resource.create({
      title: String(title).trim(),
      description: String(description || '').trim(),
      course: audience === 'Course' ? course : (course || null),
      resourceType,
      audience,
      targetGrade: audience === 'Grade' ? normalizedGrades[0] : '',
      targetGrades: audience === 'Grade' ? normalizedGrades : [],
      targetShift: resolvedShift,
      grade: audience === 'Grade' ? normalizedGrades[0] : undefined,
      targetStudents: audience === 'Student' ? targetStudents : [],
      fileUrl: String(fileUrl || '').trim(),
      fileName: String(fileName || '').trim(),
      externalLink: String(externalLink || '').trim(),
      uploadedBy: req.user._id,
      status: adminPrivileged ? 'Approved' : 'Pending',
      approvedBy: adminPrivileged ? req.user._id : undefined,
      approvedAt: adminPrivileged ? new Date() : undefined,
    });

    await resource.populate('course', 'name grade grades');
    await resource.populate('uploadedBy', 'fullName email');
    await resource.populate('targetStudents', 'firstName middleName lastName studentId grade');

    let telegramInfo = null;
    if (notifyTelegram && adminPrivileged && resource.status === 'Approved') {
      telegramInfo = await notifyResourceToTelegramGroups(resource);
      if (telegramInfo.sentGroups > 0) {
        resource.notifiedTelegram = true;
      }
    }

    res.status(201).json({
      success: true,
      message: adminPrivileged
        ? `ግብአቱ በተሳካ ሁኔታ ተለቋል!${telegramInfo?.sentGroups > 0 ? ` (${telegramInfo.sentGroups} የቴሌግራም ግሩፕ ተልኳል)` : ''}`
        : 'Resource submitted for admin approval',
      telegramSentGroups: telegramInfo?.sentGroups || 0,
      resource,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Teacher / Admin: Bulk Create Resources (with 1 clean summary Telegram message) ----------
exports.bulkCreateResources = async (req, res) => {
  try {
    const {
      audience = 'Grade',
      targetGrade = '',
      targetGrades = [],
      targetShift = 'all',
      course = null,
      notifyTelegram = false,
      items = [],
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'እባክዎ ቢያንስ አንድ ግብአት ያክሉ (At least one item is required)' });
    }
    if (items.length > 30) {
      return res.status(400).json({ message: 'በአንድ ጊዜ እስከ 30 ግብአቶች ብቻ መጫን ይቻላል (Maximum 30 items per batch)' });
    }

    const adminPrivileged = isAdminRole(req.user);

    const rawGrades = Array.isArray(targetGrades) && targetGrades.length > 0
      ? targetGrades
      : targetGrade
      ? [targetGrade]
      : [];
    const normalizedGrades = Array.from(new Set(rawGrades.map(normalizeGradeValue).filter(Boolean)));

    if (audience === 'Course' && !course) {
      return res.status(400).json({ message: 'እባክዎ ኮርስ ይምረጡ (Course is required)' });
    }
    if (audience === 'Grade' && normalizedGrades.length === 0) {
      return res.status(400).json({ message: 'እባክዎ ቢያንስ አንድ የክፍል ደረጃ ይምረጡ (Target grade is required)' });
    }

    // Teacher ownership check when attaching to a course
    let courseDoc = null;
    if (audience === 'Course' && course) {
      courseDoc = await Course.findById(course).select('name grade grades teacher instructors').lean();
      if (!courseDoc) {
        return res.status(404).json({ message: 'የተመረጠው ኮርስ አልተገኘም (Course not found)' });
      }
      if (req.user.role === 'teacher') {
        const teacherDoc = await Teacher.findOne({ userId: req.user._id }).select('_id');
        const teacherIds = [String(req.user._id)];
        if (teacherDoc) teacherIds.push(String(teacherDoc._id));
        const ownsCourse =
          teacherIds.includes(String(courseDoc.teacher || '')) ||
          (Array.isArray(courseDoc.instructors) &&
            courseDoc.instructors.some((id) => teacherIds.includes(String(id))));
        if (!ownsCourse) {
          return res.status(403).json({ message: 'You can only add resources to your courses' });
        }
      }
    }

    const resolvedShift = ['all', 'weekend', 'night', 'distance'].includes(String(targetShift).toLowerCase())
      ? String(targetShift).toLowerCase()
      : 'all';

    const validTypes = new Set(['PDF', 'Video', 'YouTube', 'Audio', 'Link', 'Book', 'Image', 'Document', 'Other']);
    const docsToCreate = [];

    for (const raw of items) {
      const title = String(raw?.title || '').trim();
      const fileUrl = String(raw?.fileUrl || '').trim();
      const externalLink = String(raw?.externalLink || '').trim();
      if (!title || (!fileUrl && !externalLink)) continue;

      const resourceType = validTypes.has(raw.resourceType) ? raw.resourceType : 'PDF';
      docsToCreate.push({
        title,
        description: String(raw?.description || '').trim(),
        course: audience === 'Course' ? course : null,
        resourceType,
        audience,
        targetGrade: audience === 'Grade' ? normalizedGrades[0] : '',
        targetGrades: audience === 'Grade' ? normalizedGrades : [],
        targetShift: resolvedShift,
        grade: audience === 'Grade' ? normalizedGrades[0] : undefined,
        fileUrl,
        fileName: String(raw?.fileName || '').trim(),
        externalLink,
        uploadedBy: req.user._id,
        status: adminPrivileged ? 'Approved' : 'Pending',
        approvedBy: adminPrivileged ? req.user._id : undefined,
        approvedAt: adminPrivileged ? new Date() : undefined,
      });
    }

    if (docsToCreate.length === 0) {
      return res.status(400).json({ message: 'ትክክለኛ ርዕስና ፋይል/ሊንክ ያለው ግብአት አልተገኘም።' });
    }

    const created = await Resource.insertMany(docsToCreate);

    // Send ONE clean summary Telegram notification instead of N separate messages
    let totalSentGroups = 0;
    if (notifyTelegram && adminPrivileged && created.length > 0) {
      try {
        const { sendMessageToGroups } = require('../../services/telegramBotService');
        const bulkCourseGrades = getCourseGradesList(courseDoc);
        const audienceText =
          audience === 'All'
            ? 'ሁሉም ክፍሎች (All Grades)'
            : audience === 'Course'
            ? `${courseDoc?.name || 'ኮርስ'}${bulkCourseGrades.length > 0 ? ` (${bulkCourseGrades.map(formatGradeAm).join('፣ ')})` : ''}`
            : normalizedGrades.map(formatGradeAm).join('፣ ');

        const shiftText =
          resolvedShift === 'night'
            ? ' • 🌙 የማታ ፈረቃ'
            : resolvedShift === 'weekend'
            ? ' • ☀️ የቀን ፈረቃ'
            : resolvedShift === 'distance'
            ? ' • 🌐 የርቀት'
            : '';

        const listLines = created.slice(0, 15).map((r, i) => {
          const icon = RESOURCE_TYPE_ICON[r.resourceType] || '📄';
          return `${i + 1}. ${icon} <b>${escapeTgHtml(r.title)}</b>`;
        });
        if (created.length > 15) {
          listLines.push(`<i>...እና ሌሎች ${created.length - 15} ግብአቶች</i>`);
        }

        const portalBase = String(
          process.env.TELEGRAM_WEBAPP_URL ||
            process.env.FRONTEND_URL ||
            process.env.WEB_APP_URL ||
            'https://teklesawiros-senbet-timhrt-bet-system.duckdns.org'
        ).replace(/\/+$/, '');
        const resourcesLink = `${portalBase}/dashboard/resources`;

        const messageText = [
          `✝️ <b>${created.length} አዳዲስ የመማሪያ ግብአቶች ተለቀዋል!</b>`,
          `<i>⛪ ተክለ ሳዊሮስ ሰንበት ትምህርት ቤት</i>`,
          '',
          `🏫 <b>ክፍል፦</b> ${escapeTgHtml(audienceText)}${shiftText}`,
          '',
          `<blockquote>${listLines.join('\n')}</blockquote>`,
          '',
          `👉 <a href="${escapeTgHtml(resourcesLink)}">ሁሉንም በተማሪ ዳሽቦርድ «ማቴሪያሎች» ውስጥ ይመልከቱ</a>`,
        ].join('\n');

        const tgShift = resolvedShift !== 'all' ? resolvedShift : null;
        if (audience === 'Grade' && normalizedGrades.length > 0) {
          for (const g of normalizedGrades) {
            const resTg = await sendMessageToGroups({
              messageText,
              targetGrade: g,
              targetShift: tgShift,
              sendToGroups: true,
              sendToDirectStudents: false,
              parseMode: 'HTML',
            }).catch(() => ({ sentGroups: 0 }));
            totalSentGroups += resTg?.sentGroups || 0;
          }
        } else if (audience === 'Course' && bulkCourseGrades.length > 0) {
          for (const g of bulkCourseGrades) {
            const resTg = await sendMessageToGroups({
              messageText,
              targetGrade: g,
              targetShift: tgShift,
              sendToGroups: true,
              sendToDirectStudents: false,
              parseMode: 'HTML',
            }).catch(() => ({ sentGroups: 0 }));
            totalSentGroups += resTg?.sentGroups || 0;
          }
        } else if (audience === 'All') {
          const resTg = await sendMessageToGroups({
            messageText,
            targetGrade: null,
            targetShift: tgShift,
            sendToGroups: true,
            sendToDirectStudents: false,
            parseMode: 'HTML',
          }).catch(() => ({ sentGroups: 0 }));
          totalSentGroups += resTg?.sentGroups || 0;
        }

        if (totalSentGroups > 0) {
          await Resource.updateMany(
            { _id: { $in: created.map((c) => c._id) } },
            { $set: { notifiedTelegram: true } }
          ).catch(() => {});
        }
      } catch (tgErr) {
        console.warn('bulkCreateResources Telegram notify error:', tgErr.message);
      }
    }

    res.status(201).json({
      success: true,
      count: created.length,
      telegramSentGroups: totalSentGroups,
      message: `${created.length} ግብአቶች በተሳካ ሁኔታ ተለቀዋል!${totalSentGroups > 0 ? ` (${totalSentGroups} የቴሌግራም ግሩፕ ተልኳል)` : ''}`,
      resources: created,
    });
  } catch (err) {
    console.error('bulkCreateResources error:', err);
    res.status(500).json({ message: err.message });
  }
};

// ---------- Teacher: Get My Resources ----------
exports.getMyResources = async (req, res) => {
  try {
    const resources = await Resource.find({ uploadedBy: req.user._id })
      .populate('course', 'name')
      .populate('uploadedBy', 'fullName email')
      .populate('approvedBy', 'fullName email')
      .populate('targetStudents', 'firstName middleName lastName studentId grade')
      .sort({ uploadDate: -1, createdAt: -1 });

    res.json(resources);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Teacher / Admin: Update Resource ----------
exports.updateResource = async (req, res) => {
  try {
    const resource = await Resource.findById(req.params.id);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const adminPrivileged = isAdminRole(req.user);
    if (!adminPrivileged && resource.uploadedBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to update this resource' });
    }

    const updates = { ...req.body };
    if (updates.audience === 'Grade') {
      const rawGrades = Array.isArray(updates.targetGrades) && updates.targetGrades.length > 0
        ? updates.targetGrades
        : updates.targetGrade
        ? [updates.targetGrade]
        : [];
      const normalizedGrades = Array.from(new Set(rawGrades.map(normalizeGradeValue).filter(Boolean)));
      updates.targetGrades = normalizedGrades;
      updates.targetGrade = normalizedGrades[0] || '';
      updates.grade = normalizedGrades[0] || '';
      updates.course = null;
    } else if (updates.audience === 'All') {
      updates.targetGrades = [];
      updates.targetGrade = '';
      updates.course = null;
    }

    updates.status = adminPrivileged ? updates.status || resource.status : 'Pending';

    const updated = await Resource.findByIdAndUpdate(req.params.id, updates, { new: true })
      .populate('course', 'name')
      .populate('uploadedBy', 'fullName email');

    res.json({ success: true, resource: updated });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Teacher / Admin: Delete Resource ----------
exports.deleteResource = async (req, res) => {
  try {
    const resource = await Resource.findById(req.params.id);
    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    const adminPrivileged = isAdminRole(req.user);
    if (!adminPrivileged && resource.uploadedBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized to delete this resource' });
    }

    if (resource.fileUrl) {
      deleteLocalFileByUrl(resource.fileUrl);
    }
    await Resource.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'ግብአቱ ተሰርዟል (Resource deleted successfully)' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Admin: Notify Grade Telegram Group for Existing Resource ----------
exports.notifyResourceTelegram = async (req, res) => {
  try {
    const resource = await Resource.findById(req.params.id).populate('course', 'name grade grades');
    if (!resource) return res.status(404).json({ success: false, message: 'Resource not found' });

    const result = await notifyResourceToTelegramGroups(resource);
    if (result.sentGroups > 0) {
      return res.json({
        success: true,
        sentGroups: result.sentGroups,
        message: `ወደ ${result.sentGroups} የቴሌግራም ግሩፕ በተሳካ ሁኔታ ተልኳል!`,
      });
    }
    return res.status(400).json({
      success: false,
      sentGroups: 0,
      message: 'ለዚህ ክፍል የተገናኘ የቴሌግራም ግሩፕ አልተገኘም።',
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// ---------- Admin: Get All Resources ----------
exports.getAllResourcesForAdmin = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && ['Pending', 'Approved', 'Rejected'].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.resourceType && req.query.resourceType !== 'all') {
      filter.resourceType = req.query.resourceType;
    }

    let resources = await Resource.find(filter)
      .populate('course', 'name grade grades')
      .populate('uploadedBy', 'fullName email')
      .populate('approvedBy', 'fullName email')
      .populate('targetStudents', 'firstName middleName lastName studentId grade')
      .sort({ uploadDate: -1, createdAt: -1 })
      .lean();

    if (req.query.grade && req.query.grade !== 'all') {
      if (req.query.grade === 'All') {
        resources = resources.filter((r) => r.audience === 'All');
      } else {
        const targetNum = extractGradeNumber(req.query.grade);
        resources = resources.filter((r) => {
          if (r.audience === 'Grade') {
            const list = Array.isArray(r.targetGrades) && r.targetGrades.length > 0
              ? r.targetGrades
              : r.targetGrade
              ? [r.targetGrade]
              : [];
            return list.some((g) => extractGradeNumber(g) === targetNum);
          }
          if (r.audience === 'Course' && r.course) {
            return getCourseGradesList(r.course).some((g) => extractGradeNumber(g) === targetNum);
          }
          return false;
        });
      }
    }

    res.json(resources);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Admin: Approve / Reject Resource ----------
exports.approveResource = async (req, res) => {
  try {
    const { status, action, rejectionReason } = req.body;
    const resolvedStatus = status || (action === 'approve' ? 'Approved' : action === 'reject' ? 'Rejected' : undefined);
    if (!['Approved', 'Rejected'].includes(resolvedStatus)) {
      return res.status(400).json({ message: 'Status must be Approved or Rejected' });
    }

    const updateData = {
      status: resolvedStatus,
      approvedBy: req.user._id,
      approvedAt: new Date(),
    };
    if (resolvedStatus === 'Rejected') {
      updateData.rejectionReason = rejectionReason || 'No reason provided';
    }

    const resource = await Resource.findByIdAndUpdate(req.params.id, updateData, { new: true })
      .populate('course', 'name')
      .populate('uploadedBy', 'fullName email')
      .populate('approvedBy', 'fullName email');

    if (!resource) return res.status(404).json({ message: 'Resource not found' });

    res.json({ success: true, message: `Resource ${resolvedStatus.toLowerCase()} successfully`, resource });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ---------- Student: Get Approved Resources for My Grade, Shift & Enrolled Courses ----------
exports.getStudentResources = async (req, res) => {
  try {
    // Robust tiered student lookup (works even if linked via studentProfileId or phone)
    let student = null;
    if (req.user.studentProfileId) {
      student = await Student.findById(req.user.studentProfileId).lean();
    }
    if (!student) {
      student = await Student.findOne({ userId: req.user._id }).lean();
    }
    if (!student && req.user.email) {
      student = await Student.findOne({ email: String(req.user.email).trim().toLowerCase() }).lean();
    }
    if (!student && req.user.phone) {
      const digits = String(req.user.phone).replace(/\D/g, '').slice(-9);
      if (digits.length >= 8) {
        student = await Student.findOne({ studentPhone: new RegExp(digits + '$') }).lean();
      }
    }
    if (!student) return res.status(404).json({ message: 'Student profile not found' });

    const studentGradeNum = extractGradeNumber(student.grade || student.batch);
    const studentShift = String(student.studentType || '').toLowerCase() === 'distance'
      ? 'distance'
      : /night|ማታ/i.test(String(student.shift || ''))
      ? 'night'
      : 'weekend';

    // Include BOTH explicitly assigned courses AND active courses matching the student's grade (single or shared multi-grade)
    const studentCourseIds = new Set((student.courses || []).map((c) => c.toString()));
    if (studentGradeNum && studentShift !== 'distance') {
      const normalizedStudentGrade = `Grade ${studentGradeNum}`;
      const gradeCourses = await Course.find({
        $or: [{ grade: normalizedStudentGrade }, { grades: normalizedStudentGrade }],
        studentType: { $ne: 'distance' },
        status: { $in: ['active', 'Active', undefined, null] },
      })
        .select('_id')
        .lean();
      for (const gc of gradeCourses) {
        if (gc?._id) studentCourseIds.add(gc._id.toString());
      }
    }

    const requestedCourseId = req.query.courseId ? String(req.query.courseId).trim() : '';

    const allPublished = await Resource.find({
      status: 'Approved',
      visibility: 'Published',
    })
      .populate('course', 'name grade grades')
      .populate('uploadedBy', 'fullName')
      .sort({ uploadDate: -1, createdAt: -1 })
      .lean();

    const matched = allPublished.filter((r) => {
      // Check shift filter if set
      const rShift = String(r.targetShift || 'all').toLowerCase();
      if (rShift !== 'all' && rShift !== studentShift) {
        return false;
      }

      // If a specific courseId filter was requested, ONLY show resources linked to that exact course
      if (requestedCourseId) {
        if (!studentCourseIds.has(requestedCourseId)) return false;
        const cId = (r.course?._id || r.course || '').toString();
        return cId === requestedCourseId;
      }

      if (r.audience === 'All') return true;

      if (r.audience === 'Grade') {
        if (!studentGradeNum) return false;
        const list = Array.isArray(r.targetGrades) && r.targetGrades.length > 0
          ? r.targetGrades
          : r.targetGrade
          ? [r.targetGrade]
          : [];
        return list.some((g) => extractGradeNumber(g) === studentGradeNum);
      }

      if (r.audience === 'Student') {
        return Array.isArray(r.targetStudents) && r.targetStudents.some((id) => id.toString() === student._id.toString());
      }

      // Course audience (or legacy records with no audience)
      const cId = (r.course?._id || r.course || '').toString();
      return Boolean(cId && studentCourseIds.has(cId));
    });

    res.json(matched);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
