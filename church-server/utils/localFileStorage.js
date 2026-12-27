// church-server/utils/localFileStorage.js
// Centralized persistent VPS local disk storage for resources, photos, images, and receipts.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const REPO_UPLOADS_FALLBACK = path.join(__dirname, '..', 'uploads');
const CONTABO_PERSISTENT_ROOT = '/var/www/sunday-school/uploads';

/**
 * Resolve the persistent uploads root directory.
 * Priority:
 * 1. Explicit process.env.UPLOADS_DIR
 * 2. /var/www/sunday-school/uploads on Contabo Linux VPS (lives outside the git repo so git pull never touches it)
 * 3. <repo>/church-server/uploads (local development fallback)
 */
const getUploadsRoot = () => {
  if (process.env.UPLOADS_DIR && String(process.env.UPLOADS_DIR).trim()) {
    const dir = path.resolve(String(process.env.UPLOADS_DIR).trim());
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  if (process.platform === 'linux' && fs.existsSync('/var/www/sunday-school')) {
    fs.mkdirSync(CONTABO_PERSISTENT_ROOT, { recursive: true });
    return CONTABO_PERSISTENT_ROOT;
  }

  fs.mkdirSync(REPO_UPLOADS_FALLBACK, { recursive: true });
  return REPO_UPLOADS_FALLBACK;
};

const EXT_FROM_MIME = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'text/plain': '.txt',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
};

const MIME_FROM_EXT = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain',
  '.md': 'text/plain',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

const sanitizeFolder = (folder) => {
  const clean = String(folder || 'resources').replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase();
  return clean || 'resources';
};

/**
 * Save a Multer memory file buffer to persistent VPS disk.
 */
const saveFileToDisk = (file, folder = 'resources') => {
  const safeFolder = sanitizeFolder(folder);
  const root = getUploadsRoot();
  const targetDir = path.join(root, safeFolder);
  fs.mkdirSync(targetDir, { recursive: true });

  const originalName = file.originalname || 'file';
  let ext = path.extname(originalName).toLowerCase().slice(0, 12);
  if (!ext && file.mimetype && EXT_FROM_MIME[file.mimetype]) {
    ext = EXT_FROM_MIME[file.mimetype];
  }

  const baseName =
    path
      .basename(originalName, path.extname(originalName))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 50) || safeFolder.slice(0, 16);

  const rand = crypto.randomBytes(3).toString('hex');
  const storedName = `${Date.now()}-${rand}-${baseName}${ext}`;
  const fullPath = path.join(targetDir, storedName);

  fs.writeFileSync(fullPath, file.buffer);

  return {
    url: `/api/uploads/${safeFolder}/${encodeURIComponent(storedName)}`,
    publicId: `local:${safeFolder}/${storedName}`,
    storedName,
    fullPath,
    size: file.buffer.length,
    mimeType: file.mimetype || MIME_FROM_EXT[ext] || 'application/octet-stream',
  };
};

/**
 * Safely resolve a local upload URL (/api/uploads/... or /uploads/...) to an absolute path on disk.
 * Checks both the active persistent root AND legacy repo fallback folder.
 */
const resolveLocalFilePath = (fileUrl) => {
  if (!fileUrl) return null;
  let clean = String(fileUrl).trim();

  // Strip domain if full URL points to our own /api/uploads/ or /uploads/
  const match = clean.match(/(?:\/api)?\/uploads\/(.+?)(?:\?.*|#.*)?$/i);
  if (!match) return null;

  let relativePart;
  try {
    relativePart = decodeURIComponent(match[1]);
  } catch {
    relativePart = match[1];
  }

  // Prevent path traversal
  const normalizedRel = path.normalize(relativePart).replace(/^(\.\.(\/|\\|$))+/, '');
  if (!normalizedRel || normalizedRel.includes('..')) return null;

  const roots = Array.from(new Set([getUploadsRoot(), REPO_UPLOADS_FALLBACK]));
  for (const root of roots) {
    const candidate = path.resolve(root, normalizedRel);
    if (candidate.startsWith(path.resolve(root)) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
};

/**
 * Delete a local file on disk if it matches /api/uploads/... or /uploads/...
 */
const deleteLocalFileByUrl = (fileUrl) => {
  try {
    const absPath = resolveLocalFilePath(fileUrl);
    if (absPath && fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
      return true;
    }
  } catch (err) {
    console.warn('deleteLocalFileByUrl notice:', err.message);
  }
  return false;
};

const getMimeTypeForPath = (filePath) => {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return MIME_FROM_EXT[ext] || 'application/octet-stream';
};

module.exports = {
  getUploadsRoot,
  REPO_UPLOADS_FALLBACK,
  saveFileToDisk,
  resolveLocalFilePath,
  deleteLocalFileByUrl,
  getMimeTypeForPath,
};
