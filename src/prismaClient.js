require('dotenv').config();
const path = require('path');
const { PrismaBetterSqlite3 } = require('@prisma/adapter-better-sqlite3');
const { PrismaClient } = require('@prisma/client');

const dbPath = process.env.DATABASE_URL || `file:${path.join(__dirname, 'prisma', 'dev.db')}`;

const adapter = new PrismaBetterSqlite3({ url: dbPath });
const prisma = new PrismaClient({ adapter });

module.exports = { prisma };
