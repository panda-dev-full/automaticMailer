const bcrypt = require('bcryptjs');
const { prisma } = require('./prismaClient');

async function ensureAdmin() {
  const count = await prisma.user.count();
  if (count > 0) return;

  const email = process.env.ADMIN_EMAIL || 'admin@mailauto.local';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  const hash = await bcrypt.hash(password, 10);
  await prisma.user.create({ data: { email, password: hash } });
  console.log(`[Auth] Compte admin créé : ${email}`);
}

function requireAuth(req, res, next) {
  if (req.session?.userId) return next();
  res.status(401).json({ error: 'Non authentifié. Connectez-vous.' });
}

function registerAuthRoutes(app) {
  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: 'Email et mot de passe requis.' });
      }

      const user = await prisma.user.findUnique({ where: { email } });
      if (!user || !(await bcrypt.compare(password, user.password))) {
        return res.status(401).json({ error: 'Identifiants incorrects.' });
      }

      req.session.userId = user.id;
      req.session.userEmail = user.email;
      res.json({ email: user.email });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erreur de connexion.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    req.session.destroy(() => {
      res.json({ message: 'Déconnecté.' });
    });
  });

  app.get('/api/auth/me', (req, res) => {
    if (!req.session?.userId) {
      return res.status(401).json({ error: 'Non authentifié.' });
    }
    res.json({ email: req.session.userEmail });
  });
}

module.exports = { ensureAdmin, requireAuth, registerAuthRoutes };
