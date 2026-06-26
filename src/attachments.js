const fs = require('fs');
const path = require('path');
const multer = require('multer');

const UPLOADS_DIR = path.join(__dirname, 'uploads');
const MAX_FILE_SIZE = 10 * 1024 * 1024;

function ensureUploadsDir(subdir) {
  const dir = path.join(UPLOADS_DIR, subdir);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const subdir = req.uploadSubdir || 'misc';
    cb(null, ensureUploadsDir(subdir));
  },
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const ext = path.extname(file.originalname);
    cb(null, `${unique}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE, files: 10 },
});

function filesToAttachments(files) {
  if (!files?.length) return [];
  return files.map((f) => ({
    filename: f.originalname,
    path: path.relative(__dirname, f.path).replace(/\\/g, '/'),
    mimetype: f.mimetype,
  }));
}

function parseAttachmentsJson(json) {
  if (!json) return [];
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function serializeAttachments(attachments) {
  return attachments.length > 0 ? JSON.stringify(attachments) : null;
}

function mergeAttachments(...lists) {
  return lists.flat().filter(Boolean);
}

function deleteAttachmentFiles(attachments) {
  for (const a of attachments) {
    if (!a?.path) continue;
    const fullPath = path.join(__dirname, a.path);
    try {
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    } catch {
      /* ignore */
    }
  }
}

function attachmentsToNodemailer(attachments) {
  return attachments
    .map((a) => ({
      filename: a.filename,
      path: path.join(__dirname, a.path),
    }))
    .filter((a) => fs.existsSync(a.path));
}

function parseKeepAttachments(raw) {
  if (!raw) return null;
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function filterKeptAttachments(existing, keepPaths) {
  if (keepPaths === null) {
    return { kept: existing, removed: [] };
  }
  const keep = new Set(keepPaths);
  const kept = [];
  const removed = [];
  for (const a of existing) {
    if (keep.has(a.path)) kept.push(a);
    else removed.push(a);
  }
  return { kept, removed };
}

module.exports = {
  upload,
  filesToAttachments,
  parseAttachmentsJson,
  serializeAttachments,
  mergeAttachments,
  deleteAttachmentFiles,
  attachmentsToNodemailer,
  parseKeepAttachments,
  filterKeptAttachments,
};
