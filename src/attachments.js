const fs = require('fs');
const path = require('path');
const multer = require('multer');

const UPLOADS_DIR = path.join(__dirname, 'uploads');
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_ATTACHMENTS = 25;
/** Limite Gmail ~25 Mo message complet ; marge pour encodage MIME base64 + en-têtes */
const GMAIL_MAX_MESSAGE_BYTES = 25 * 1024 * 1024;
const GMAIL_SAFE_ATTACHMENT_BYTES = 18 * 1024 * 1024;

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
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_ATTACHMENTS },
});

function filesToAttachments(files) {
  if (!files?.length) return [];
  return files.map((f) => ({
    filename: f.originalname,
    path: path.relative(__dirname, f.path).replace(/\\/g, '/'),
    mimetype: f.mimetype,
    size: f.size,
  }));
}

function getAttachmentFileSize(att) {
  if (!att?.path) return att?.size || 0;
  const fullPath = path.join(__dirname, att.path);
  if (!fs.existsSync(fullPath)) return att.size || 0;
  return fs.statSync(fullPath).size;
}

function getTotalAttachmentsBytes(attachments) {
  return attachments.reduce((sum, a) => sum + getAttachmentFileSize(a), 0);
}

function formatMegabytes(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

function estimateMessageBytes(attachments, htmlBody = '') {
  const bodyBytes = Buffer.byteLength(htmlBody || '', 'utf8');
  const rawAttach = getTotalAttachmentsBytes(attachments);
  const encodedAttach = Math.ceil(rawAttach * 4 / 3);
  return bodyBytes + encodedAttach + 4096;
}

function assertGmailMessageSize(attachments, htmlBody = '') {
  const totalRaw = getTotalAttachmentsBytes(attachments);
  if (totalRaw > GMAIL_SAFE_ATTACHMENT_BYTES) {
    throw new Error(
      `Pièces jointes trop volumineuses (${formatMegabytes(totalRaw)}). ` +
      `Maximum recommandé : ${formatMegabytes(GMAIL_SAFE_ATTACHMENT_BYTES)} (limite Gmail 25 Mo par message).`
    );
  }
  const estimated = estimateMessageBytes(attachments, htmlBody);
  if (estimated > GMAIL_MAX_MESSAGE_BYTES) {
    throw new Error(
      `Message trop volumineux pour Gmail (≈ ${formatMegabytes(estimated)}). ` +
      `Réduisez les pièces jointes ou le contenu HTML.`
    );
  }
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

function assertAttachmentLimit(count, label = 'pièces jointes') {
  if (count > MAX_ATTACHMENTS) {
    throw new Error(`Maximum ${MAX_ATTACHMENTS} ${label} autorisées.`);
  }
}

module.exports = {
  upload,
  ensureUploadsDir,
  filesToAttachments,
  parseAttachmentsJson,
  serializeAttachments,
  mergeAttachments,
  deleteAttachmentFiles,
  attachmentsToNodemailer,
  parseKeepAttachments,
  filterKeptAttachments,
  assertAttachmentLimit,
  assertGmailMessageSize,
  getTotalAttachmentsBytes,
  formatMegabytes,
  MAX_ATTACHMENTS,
  MAX_FILE_SIZE,
  GMAIL_SAFE_ATTACHMENT_BYTES,
};
