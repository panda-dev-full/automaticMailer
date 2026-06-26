require('dotenv').config();
const nodemailer = require('nodemailer');
const { prisma } = require('./prismaClient');
const { parseAttachmentsJson, attachmentsToNodemailer, assertGmailMessageSize } = require('./attachments');

let transporter = null;
let cachedKey = null;
let queueChain = Promise.resolve();

function log(level, message, details = '') {
  const ts = new Date().toISOString();
  const suffix = details ? ` — ${details}` : '';
  console[level](`[${ts}] [Mailer] ${message}${suffix}`);
}

async function getSmtpCredentials() {
  const config = await prisma.smtpConfig.findUnique({ where: { id: 1 } });
  if (config?.gmailUser && config?.gmailPass) {
    return { user: config.gmailUser, pass: config.gmailPass };
  }
  if (process.env.GMAIL_USER && process.env.GMAIL_PASS) {
    return { user: process.env.GMAIL_USER, pass: process.env.GMAIL_PASS };
  }
  return null;
}

async function getTransporter() {
  const creds = await getSmtpCredentials();
  if (!creds) {
    throw new Error('Gmail non configuré. Connectez votre compte dans le panel.');
  }

  const key = `${creds.user}:${creds.pass}`;
  if (!transporter || cachedKey !== key) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: creds.user, pass: creds.pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    cachedKey = key;
  }

  return { transporter, user: creds.user };
}

function resetTransporter() {
  transporter = null;
  cachedKey = null;
}

async function getSmtpStatus() {
  const creds = await getSmtpCredentials();
  if (!creds) {
    return { configured: false, email: null };
  }
  return { configured: true, email: creds.user };
}

async function saveSmtpConfig(gmailUser, gmailPass) {
  const pass = gmailPass.replace(/\s/g, '');
  await prisma.smtpConfig.upsert({
    where: { id: 1 },
    create: { id: 1, gmailUser, gmailPass: pass },
    update: { gmailUser, gmailPass: pass },
  });
  resetTransporter();
}

async function verifySmtp() {
  try {
    const { transporter: t, user } = await getTransporter();
    await t.verify();
    log('log', 'Connexion SMTP Gmail OK', user);
    return { ok: true, email: user };
  } catch (err) {
    log('error', 'Connexion SMTP Gmail échouée', err.message);
    return { ok: false, error: err.message };
  }
}

async function runProcessQueue() {
  let mailUser;
  let t;
  try {
    ({ transporter: t, user: mailUser } = await getTransporter());
  } catch (err) {
    log('error', 'File d\'attente en pause', err.message);
    return;
  }

  const pendingEmails = await prisma.emailQueue.findMany({
    where: { status: 'PENDING' },
    orderBy: { scheduledAt: 'asc' },
    take: 10,
  });

  if (pendingEmails.length > 0) {
    log('log', `${pendingEmails.length} email(s) en attente de traitement`);
  }

  for (const email of pendingEmails) {
    try {
      log('log', `Envoi vers ${email.to}`, `id=${email.id}`);
      const attachments = attachmentsToNodemailer(parseAttachmentsJson(email.attachmentsJson));
      assertGmailMessageSize(
        parseAttachmentsJson(email.attachmentsJson),
        email.bodyHtml,
      );
      const mailOptions = {
        from: mailUser,
        to: email.to,
        subject: email.subject,
        html: email.bodyHtml,
      };
      if (attachments.length > 0) {
        mailOptions.attachments = attachments;
        log('log', `${attachments.length} pièce(s) jointe(s)`, `id=${email.id}`);
      }
      await t.sendMail(mailOptions);

      await prisma.emailQueue.update({
        where: { id: email.id },
        data: { status: 'SENT', errorMessage: null, processedAt: new Date() },
      });
      log('log', 'Envoi réussi', `${email.to} (id=${email.id})`);
    } catch (err) {
      const errorMessage = err.message || String(err);
      log('error', `Échec envoi vers ${email.to}`, errorMessage);
      await prisma.emailQueue.update({
        where: { id: email.id },
        data: {
          status: 'FAILED',
          attempts: { increment: 1 },
          errorMessage,
          processedAt: new Date(),
        },
      });
    }
  }
}

function processQueue() {
  queueChain = queueChain
    .then(() => runProcessQueue())
    .catch((err) => log('error', 'Erreur processQueue', err.message));
  return queueChain;
}

function startQueueWorker() {
  verifySmtp();
  processQueue();
  setInterval(processQueue, 30_000);
}

module.exports = {
  processQueue,
  startQueueWorker,
  prisma,
  getSmtpStatus,
  saveSmtpConfig,
  verifySmtp,
  resetTransporter,
};
