import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { basicAuth } from './middleware/basicAuth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { dashboardRouter } from './routes/dashboard.js';
import { contactsRouter } from './routes/contacts.js';
import { companiesRouter } from './routes/companies.js';
import { outreachRouter } from './routes/outreach.js';
import { followUpsRouter } from './routes/followUps.js';
import { templatesRouter } from './routes/templates.js';
import { resumesRouter } from './routes/resumes.js';
import { analyticsRouter } from './routes/analytics.js';
import { settingsRouter } from './routes/settings.js';
import { gmailRouter } from './routes/gmail.js';
import { matchingRouter } from './routes/matching.js';
import { startGmailSyncWorker, stopGmailSyncWorker } from './gmail/syncService.js';
import { prisma } from './lib/prisma.js';

const app = express();

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

app.use(
  cors({
    origin: config.corsOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(basicAuth);

// API routes
app.use('/api/health', healthRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/contacts', contactsRouter);
app.use('/api/companies', companiesRouter);
app.use('/api/outreach', outreachRouter);
app.use('/api/follow-ups', followUpsRouter);
app.use('/api/templates', templatesRouter);
app.use('/api/resumes', resumesRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/gmail', gmailRouter);
app.use('/api/matching', matchingRouter);

app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Serve built frontend in single-service deployments
if (fs.existsSync(config.frontendDistDir)) {
  app.use(express.static(config.frontendDistDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(config.frontendDistDir, 'index.html'));
  });
}

app.use(errorHandler);

const server = app.listen(config.port, config.host, () => {
  console.log(`[ColdMail API] Listening on http://${config.host}:${config.port}`);
  console.log(`[ColdMail API] Environment: ${config.nodeEnv}`);
  if (config.basicAuth.pass) {
    console.log('[ColdMail API] Basic auth gate enabled');
  }
  startGmailSyncWorker();
});

const shutdown = async () => {
  stopGmailSyncWorker();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
