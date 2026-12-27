// church-server/routes/uploadRoutes.js
// Persistent Contabo VPS local disk file uploads (Resources, Photos, Images, Receipts)
const express = require('express');
const router = express.Router();
const multer = require('multer');
const { protect } = require('../middleware/auth');
const { saveFileToDisk, deleteLocalFileByUrl } = require('../utils/localFileStorage');

// Configure multer for memory storage (50MB max for books, PDFs, audio & video — matches Nginx client_max_body_size 50M)
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      'image/jpeg', 'image/png', 'image/gif', 'image/webp',
      'application/pdf', 'text/plain',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'video/mp4', 'video/mpeg', 'video/webm',
      'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/ogg',
      'application/zip', 'application/x-rar-compressed', 'application/octet-stream',
    ];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type'), false);
    }
  },
});

// ---------- Upload Resource File (protected) -> VPS Disk ----------
router.post('/resource', protect, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }
    const saved = saveFileToDisk(req.file, 'resources');
    return res.json({
      success: true,
      url: saved.url,
      publicId: saved.publicId,
      fileName: req.file.originalname,
      size: saved.size,
      storage: 'vps',
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- Delete Uploaded File (supports local VPS files & legacy Cloudinary fallback) ----------
router.delete('/cloudinary/:publicId', protect, async (req, res) => {
  try {
    const { publicId } = req.params;
    if (String(publicId || '').startsWith('local:')) {
      const rel = String(publicId).replace(/^local:/, '');
      const deleted = deleteLocalFileByUrl(`/api/uploads/${rel}`);
      return res.json({ success: true, deleted });
    }
    // Legacy Cloudinary cleanup if still configured
    if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY) {
      const cloudinary = require('../config/cloudinary');
      const result = await cloudinary.uploader.destroy(publicId);
      return res.json({ success: true, result });
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- Photo / Avatar Upload (PUBLIC or authenticated) -> VPS Disk ----------
router.post('/photo', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'ምንም ፎቶ አልተመረጠም (No photo uploaded)' });
    }
    const saved = saveFileToDisk(req.file, 'photos');
    return res.json({
      success: true,
      url: saved.url,
      publicId: saved.publicId,
      storage: 'vps',
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Image Upload -> VPS Disk ----------
router.post('/image', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }
    const saved = saveFileToDisk(req.file, 'images');
    return res.json({
      success: true,
      url: saved.url,
      publicId: saved.publicId,
      storage: 'vps',
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Receipt Upload (PUBLIC) -> VPS Disk ----------
router.post('/receipt', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }
    const saved = saveFileToDisk(req.file, 'receipts');
    return res.json({
      success: true,
      url: saved.url,
      publicId: saved.publicId,
      storage: 'vps',
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Friendly Multer error handler (e.g. file too large or unsupported MIME type)
router.use((err, req, res, next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      success: false,
      message: 'ፋይሉ ከ50MB በላይ ነው። እባክዎ ከ50MB በታች የሆነ ፋይል ይጫኑ። (File exceeds 50MB limit)',
    });
  }
  if (err) {
    return res.status(400).json({
      success: false,
      message: err.message || 'File upload failed',
    });
  }
  next();
});

module.exports = router;
