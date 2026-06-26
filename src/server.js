require('dotenv').config();
const express = require('express');
const path = require('path');
const session = require('express-session');
const {
  prisma,
  startQueueWorker,
  processQueue,
  getSmtpStatus,
  saveSmtpConfig,
  verifySmtp,
} = require('./mailer');
const { ensureAdmin, requireAuth, registerAuthRoutes } = require('./auth');
const {
  upload,
  filesToAttachments,
  parseAttachmentsJson,
  serializeAttachments,
  mergeAttachments,
  deleteAttachmentFiles,
  parseKeepAttachments,
  filterKeptAttachments,
} = require('./attachments');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || 'mailauto-dev-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    sameSite: 'lax',
  },
}));

registerAuthRoutes(app);

app.get('/', (req, res) => {
  if (!req.session?.userId) return res.redirect('/login.html');
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use(express.static(path.join(__dirname, 'public'), { index: false }));

app.get('/api/smtp', requireAuth, async (req, res) => {
  try {
    const status = await getSmtpStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/smtp', requireAuth, async (req, res) => {
  try {
    let { gmailUser, gmailPass } = req.body;
    if (!gmailUser) {
      return res.status(400).json({ error: 'Adresse Gmail requise.' });
    }

    if (!gmailPass) {
      const existing = await prisma.smtpConfig.findUnique({ where: { id: 1 } });
      if (!existing?.gmailPass) {
        return res.status(400).json({ error: 'Mot de passe d\'application requis.' });
      }
      gmailPass = existing.gmailPass;
    }

    await saveSmtpConfig(gmailUser, gmailPass);
    const result = await verifySmtp();
    if (!result.ok) {
      return res.status(400).json({
        error: 'Identifiants enregistrés mais connexion échouée.',
        detail: result.error,
      });
    }
    res.json({ message: 'Gmail connecté avec succès.', email: result.email });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Impossible de sauvegarder la configuration.' });
  }
});

app.post('/api/smtp/test', requireAuth, async (req, res) => {
  try {
    const result = await verifySmtp();
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    res.json({ message: 'Connexion Gmail OK.', email: result.email });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/templates', requireAuth, async (req, res) => {
  try {
    const templates = await prisma.emailTemplate.findMany({
      orderBy: { createdAt: 'desc' },
    });
    res.json(templates.map((t) => ({
      ...t,
      attachments: parseAttachmentsJson(t.attachmentsJson),
    })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Impossible de récupérer les templates.' });
  }
});

app.get('/api/templates/:id', requireAuth, async (req, res) => {
  try {
    const template = await prisma.emailTemplate.findUnique({
      where: { id: Number(req.params.id) },
    });
    if (!template) {
      return res.status(404).json({ error: 'Template introuvable.' });
    }
    res.json({
      ...template,
      attachments: parseAttachmentsJson(template.attachmentsJson),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Impossible de récupérer le template.' });
  }
});

app.post('/api/templates', requireAuth, (req, res, next) => {
  req.uploadSubdir = 'templates';
  upload.array('attachments', 10)(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    const { subject, htmlContent } = req.body;
    if (!subject || !htmlContent) {
      deleteAttachmentFiles(filesToAttachments(req.files));
      return res.status(400).json({ error: 'Sujet et contenu HTML requis.' });
    }
    const attachments = filesToAttachments(req.files);
    const template = await prisma.emailTemplate.create({
      data: {
        subject,
        htmlContent,
        attachmentsJson: serializeAttachments(attachments),
      },
    });
    res.status(201).json({
      ...template,
      attachments: parseAttachmentsJson(template.attachmentsJson),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Impossible de créer le template.' });
  }
});

app.put('/api/templates/:id', requireAuth, (req, res, next) => {
  req.uploadSubdir = 'templates';
  upload.array('attachments', 10)(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await prisma.emailTemplate.findUnique({ where: { id } });
    if (!existing) {
      deleteAttachmentFiles(filesToAttachments(req.files));
      return res.status(404).json({ error: 'Template introuvable.' });
    }

    const { subject, htmlContent } = req.body;
    if (!subject || !htmlContent) {
      deleteAttachmentFiles(filesToAttachments(req.files));
      return res.status(400).json({ error: 'Sujet et contenu HTML requis.' });
    }

    const currentAttachments = parseAttachmentsJson(existing.attachmentsJson);
    const keepPaths = parseKeepAttachments(req.body.keepAttachments);
    const { kept, removed } = filterKeptAttachments(currentAttachments, keepPaths);
    deleteAttachmentFiles(removed);

    const newAttachments = mergeAttachments(kept, filesToAttachments(req.files));
    const template = await prisma.emailTemplate.update({
      where: { id },
      data: {
        subject,
        htmlContent,
        attachmentsJson: serializeAttachments(newAttachments),
      },
    });
    res.json({
      ...template,
      attachments: parseAttachmentsJson(template.attachmentsJson),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Impossible de modifier le template.' });
  }
});

app.delete('/api/templates/:id', requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await prisma.emailTemplate.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: 'Template introuvable.' });
    }

    deleteAttachmentFiles(parseAttachmentsJson(existing.attachmentsJson));
    await prisma.emailTemplate.delete({ where: { id } });
    res.json({ message: 'Template supprimé.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Impossible de supprimer le template.' });
  }
});

app.post('/api/send-bulk', requireAuth, (req, res, next) => {
  req.uploadSubdir = 'campaigns';
  upload.array('attachments', 10)(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message });
    next();
  });
}, async (req, res) => {
  try {
    const { emails, templateId } = req.body;
    if (!emails || !templateId) {
      deleteAttachmentFiles(filesToAttachments(req.files));
      return res.status(400).json({ error: 'Liste emails et templateId requis.' });
    }

    const smtp = await getSmtpStatus();
    if (!smtp.configured) {
      deleteAttachmentFiles(filesToAttachments(req.files));
      return res.status(400).json({ error: 'Configurez Gmail dans le panel avant d\'envoyer.' });
    }

    const template = await prisma.emailTemplate.findUnique({
      where: { id: Number(templateId) },
    });
    if (!template) {
      deleteAttachmentFiles(filesToAttachments(req.files));
      return res.status(404).json({ error: 'Template introuvable.' });
    }

    const emailList = emails
      .split(',')
      .map((e) => e.trim())
      .filter((e) => e.length > 0);

    if (emailList.length === 0) {
      deleteAttachmentFiles(filesToAttachments(req.files));
      return res.status(400).json({ error: 'Aucune adresse email valide.' });
    }

    const templateAttachments = parseAttachmentsJson(template.attachmentsJson);
    const campaignAttachments = filesToAttachments(req.files);
    const allAttachments = mergeAttachments(templateAttachments, campaignAttachments);
    const attachmentsJson = serializeAttachments(allAttachments);

    const queueEntries = emailList.map((to) => ({
      to,
      subject: template.subject,
      bodyHtml: template.htmlContent,
      attachmentsJson,
      status: 'PENDING',
    }));

    await prisma.emailQueue.createMany({ data: queueEntries });
    processQueue().catch((err) => console.error('[Send-bulk] processQueue:', err.message));

    res.status(201).json({
      message: `${emailList.length} email(s) ajouté(s) à la file d'attente.`,
      count: emailList.length,
      attachments: allAttachments.length,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Impossible d'ajouter les emails à la file." });
  }
});


app.get('/api/logs', requireAuth, async (req, res) => {
  try {
    const logs = await prisma.emailQueue.findMany({
      orderBy: { scheduledAt: 'desc' },
    });
    res.json(logs);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Impossible de récupérer les logs.' });
  }
});

async function bootstrap() {
  await ensureAdmin();

  const smtp = await getSmtpStatus();
  if (!smtp.configured && process.env.GMAIL_USER && process.env.GMAIL_PASS) {
    await saveSmtpConfig(process.env.GMAIL_USER, process.env.GMAIL_PASS);
    console.log('[SMTP] Configuration importée depuis .env');
  }

  app.listen(PORT, () => {
    console.log(`Serveur démarré sur http://localhost:${PORT}`);
    startQueueWorker();
  });
}

bootstrap().catch((err) => {
  console.error('Erreur au démarrage:', err);
  process.exit(1);
});
