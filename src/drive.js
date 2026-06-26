const fs = require('fs');
const path = require('path');
const { ensureUploadsDir } = require('./attachments');

const EXPORT_MIME = {
  'application/vnd.google-apps.document': { mimeType: 'application/pdf', ext: '.pdf' },
  'application/vnd.google-apps.spreadsheet': { mimeType: 'application/pdf', ext: '.pdf' },
  'application/vnd.google-apps.presentation': { mimeType: 'application/pdf', ext: '.pdf' },
  'application/vnd.google-apps.drawing': { mimeType: 'application/pdf', ext: '.pdf' },
};

function parseDriveFolderId(raw) {
  if (!raw) return '';
  const value = String(raw).trim();
  const fromUrl = value.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (fromUrl) return fromUrl[1];
  if (/^[a-zA-Z0-9_-]+$/.test(value)) return value;
  return '';
}

function getGoogleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID || '';
  const apiKey = process.env.GOOGLE_API_KEY || '';
  const appId = process.env.GOOGLE_APP_ID || '';
  const driveFolderId = parseDriveFolderId(process.env.GOOGLE_DRIVE_FOLDER_ID);
  return {
    enabled: Boolean(clientId && apiKey),
    clientId,
    apiKey,
    appId,
    driveFolderId,
  };
}

function parseDriveFilesField(raw) {
  if (!raw) return [];
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(arr)) return [];
    return arr.filter((f) => f?.id && f?.name);
  } catch {
    return [];
  }
}

async function downloadDriveFile(file, accessToken, destDir) {
  const isGoogleDoc = file.mimeType?.startsWith('application/vnd.google-apps.');
  let url;
  let filename = file.name;

  if (isGoogleDoc) {
    if (file.mimeType === 'application/vnd.google-apps.folder') {
      throw new Error(`Les dossiers Drive ne sont pas supportés : ${file.name}`);
    }
    const exp = EXPORT_MIME[file.mimeType] || { mimeType: 'application/pdf', ext: '.pdf' };
    if (!path.extname(filename)) filename += exp.ext;
    url = `https://www.googleapis.com/drive/v3/files/${file.id}/export?mimeType=${encodeURIComponent(exp.mimeType)}`;
  } else {
    url = `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`;
  }

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Impossible de télécharger « ${file.name} » depuis Drive.${detail ? ` (${res.status})` : ''}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const ext = path.extname(filename) || '';
  const storedName = `${unique}${ext}`;
  const fullPath = path.join(destDir, storedName);
  fs.writeFileSync(fullPath, buffer);

  return {
    filename,
    path: path.relative(path.join(__dirname), fullPath).replace(/\\/g, '/'),
    mimetype: isGoogleDoc ? (EXPORT_MIME[file.mimeType]?.mimeType || 'application/pdf') : (file.mimeType || 'application/octet-stream'),
    size: buffer.length,
    source: 'drive',
  };
}

async function importFromDrive(files, accessToken, subdir = 'drive') {
  if (!files.length) return [];
  if (!accessToken) {
    throw new Error('Token Google Drive requis pour importer des fichiers.');
  }

  const destDir = ensureUploadsDir(subdir);
  const results = [];
  for (const file of files) {
    results.push(await downloadDriveFile(file, accessToken, destDir));
  }
  return results;
}

module.exports = {
  getGoogleConfig,
  parseDriveFilesField,
  importFromDrive,
};
