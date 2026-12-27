// church-server/routes/uploadRoutes.js
const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const cloudinary = require('../config/cloudinary');
const multer = require('multer');
const { protect } = require('../middleware/auth');

// Configure multer for memory storage
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB limit for books, PDFs & audio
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
  }
});

// Helper: Save uploaded file cleanly to local disk if Cloudinary is unavailable
const saveLocalResourceFile = (file) => {
  const uploadsDir = path.join(__dirname, '..', 'uploads', 'resources');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const ext = path.extname(file.originalname || '').slice(0, 12);
  const baseName = path
    .basename(file.originalname || 'resource', ext)
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 50) || 'resource';
  const storedName = `${Date.now()}-${baseName}${ext}`;
  const fullPath = path.join(uploadsDir, storedName);
  fs.writeFileSync(fullPath, file.buffer);
  return {
    url: `/api/uploads/resources/${encodeURIComponent(storedName)}`,
    publicId: `local:${storedName}`,
  };
};

// ---------- Upload Resource File (still protected) ----------
router.post('/resource', protect, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const hasCloudinary = Boolean(
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
    );

    if (hasCloudinary) {
      try {
        const b64 = Buffer.from(req.file.buffer).toString('base64');
        const dataURI = `data:${req.file.mimetype};base64,${b64}`;
        const result = await cloudinary.uploader.upload(dataURI, {
          folder: 'church-resources',
          resource_type: 'auto',
        });
        return res.json({
          success: true,
          url: result.secure_url,
          publicId: result.public_id,
          fileName: req.file.originalname,
        });
      } catch (cloudErr) {
        console.warn('Cloudinary resource upload failed, falling back to local disk:', cloudErr.message);
      }
    }

    const local = saveLocalResourceFile(req.file);
    return res.json({
      success: true,
      url: local.url,
      publicId: local.publicId,
      fileName: req.file.originalname,
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- Delete from Cloudinary (still protected) ----------
router.delete('/cloudinary/:publicId', protect, async (req, res) => {
  try {
    const { publicId } = req.params;
    const result = await cloudinary.uploader.destroy(publicId);
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ---------- Photo / Avatar Upload (PUBLIC or authenticated) ----------
router.post('/photo', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'ምንም ፎቶ አልተመረጠም (No photo uploaded)' });
    }

    const b64 = Buffer.from(req.file.buffer).toString('base64');
    const dataURI = `data:${req.file.mimetype};base64,${b64}`;

    // Try Cloudinary upload if configured
    if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY) {
      try {
        const result = await cloudinary.uploader.upload(dataURI, {
          folder: 'student-photos',
          resource_type: 'image',
          transformation: [
            { width: 800, height: 800, crop: 'limit', quality: 'auto:good' }
          ]
        });
        return res.json({
          success: true,
          url: result.secure_url,
          publicId: result.public_id,
        });
      } catch (cloudErr) {
        console.warn('⚠️ Cloudinary upload warning, falling back to data URI:', cloudErr.message);
      }
    }

    // Fallback: return dataURI directly if Cloudinary is not configured/fails
    res.json({
      success: true,
      url: dataURI,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Alias for image upload
router.post('/image', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }
    const b64 = Buffer.from(req.file.buffer).toString('base64');
    const dataURI = `data:${req.file.mimetype};base64,${b64}`;

    if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY) {
      try {
        const result = await cloudinary.uploader.upload(dataURI, {
          folder: 'church-images',
          resource_type: 'image',
        });
        return res.json({ success: true, url: result.secure_url });
      } catch (cloudErr) {
        console.warn('⚠️ Cloudinary fallback for image:', cloudErr.message);
      }
    }

    res.json({ success: true, url: dataURI });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ---------- Receipt Upload (PUBLIC – no validation, just upload) ----------
router.post('/receipt', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }

    const b64 = Buffer.from(req.file.buffer).toString('base64');
    const dataURI = `data:${req.file.mimetype};base64,${b64}`;

    if (process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY) {
      try {
        const result = await cloudinary.uploader.upload(dataURI, {
          folder: 'receipts',
          resource_type: 'auto',
        });
        return res.json({ url: result.secure_url });
      } catch (cloudErr) {
        console.warn('⚠️ Cloudinary receipt upload failed, returning data URI:', cloudErr.message);
      }
    }

    res.json({ url: dataURI });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;