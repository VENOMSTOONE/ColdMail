import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { config } from '../config.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { getOrCreateAppSettings } from '../lib/followUpRules.js';
import { personalizationService } from '../services/personalization.js';
import { BACKUP_DIR, createBackup, listBackups, restoreBackup } from '../lib/backup.js';

export const settingsRouter = Router();

const followUpRulesSchema = z.object({
  followUpFirstDays: z.number().int().min(1, 'Must be at least 1 day').max(90),
  followUpSecondDays: z.number().int().min(1, 'Must be at least 1 day').max(90),
  followUpThirdDays: z.number().int().min(1, 'Must be at least 1 day').max(90),
  timezone: z.string().trim().min(1).optional(),
});

const personalizationSchema = z.object({
  senderFullName: z.string().trim().optional().nullable(),
  senderEmail: z
    .string()
    .trim()
    .email('Enter a valid email address')
    .optional()
    .nullable()
    .or(z.literal('')),
  defaultSignature: z.string().optional().nullable(),
  defaultResumeId: z.string().trim().optional().nullable(),
});

settingsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [gmailSyncAccounts, counts, appSettings] = await Promise.all([
      prisma.gmailSync.findMany({
        orderBy: { updatedAt: 'desc' },
      }),
      Promise.all([
        prisma.company.count(),
        prisma.contact.count(),
        prisma.outreach.count(),
        prisma.emailMessage.count(),
        prisma.followUp.count(),
        prisma.emailTemplate.count(),
        prisma.resume.count(),
      ]),
      getOrCreateAppSettings(),
    ]);

    res.json({
      environment: config.nodeEnv,
      storage: {
        engine: 'SQLite (local)',
        databaseUrl: config.databaseUrl,
        resumeStorageDir: config.resumeStorageDir,
      },
      followUpRules: {
        followUpFirstDays: appSettings.followUpFirstDays,
        followUpSecondDays: appSettings.followUpSecondDays,
        followUpThirdDays: appSettings.followUpThirdDays,
        timezone: appSettings.timezone,
      },
      personalization: {
        senderFullName: appSettings.senderFullName,
        senderEmail: appSettings.senderEmail,
        defaultSignature: appSettings.defaultSignature,
        defaultResumeId: appSettings.defaultResumeId,
      },
      aiPersonalization: {
        enabled: personalizationService.isEnabled(),
        provider: personalizationService.id,
      },
      gmailIntegration: {
        available: false,
        phase: 'Planned for a future phase',
        accounts: gmailSyncAccounts,
      },
      databaseCounts: {
        companies: counts[0],
        contacts: counts[1],
        outreaches: counts[2],
        emailMessages: counts[3],
        followUps: counts[4],
        emailTemplates: counts[5],
        resumes: counts[6],
      },
    });
  })
);

settingsRouter.patch(
  '/follow-up-rules',
  asyncHandler(async (req, res) => {
    const data = followUpRulesSchema.parse(req.body);
    const tz = data.timezone ?? 'Asia/Kolkata';
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    } catch {
      throw new HttpError(400, `Invalid timezone identifier: ${tz}`);
    }

    const updated = await prisma.appSettings.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        followUpFirstDays: data.followUpFirstDays,
        followUpSecondDays: data.followUpSecondDays,
        followUpThirdDays: data.followUpThirdDays,
        timezone: tz,
      },
      update: {
        followUpFirstDays: data.followUpFirstDays,
        followUpSecondDays: data.followUpSecondDays,
        followUpThirdDays: data.followUpThirdDays,
        timezone: tz,
      },
    });

    res.json({
      followUpFirstDays: updated.followUpFirstDays,
      followUpSecondDays: updated.followUpSecondDays,
      followUpThirdDays: updated.followUpThirdDays,
      timezone: updated.timezone,
    });
  })
);

settingsRouter.patch(
  '/personalization',
  asyncHandler(async (req, res) => {
    const data = personalizationSchema.parse(req.body);

    const updated = await prisma.appSettings.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        senderFullName: data.senderFullName || null,
        senderEmail: data.senderEmail || null,
        defaultSignature: data.defaultSignature || null,
        defaultResumeId: data.defaultResumeId || null,
      },
      update: {
        ...(data.senderFullName !== undefined ? { senderFullName: data.senderFullName || null } : {}),
        ...(data.senderEmail !== undefined ? { senderEmail: data.senderEmail || null } : {}),
        ...(data.defaultSignature !== undefined
          ? { defaultSignature: data.defaultSignature || null }
          : {}),
        ...(data.defaultResumeId !== undefined
          ? { defaultResumeId: data.defaultResumeId || null }
          : {}),
      },
    });

    res.json({
      senderFullName: updated.senderFullName,
      senderEmail: updated.senderEmail,
      defaultSignature: updated.defaultSignature,
      defaultResumeId: updated.defaultResumeId,
    });
  })
);

settingsRouter.get(
  '/backups',
  asyncHandler(async (_req, res) => {
    res.json({
      backupDir: BACKUP_DIR,
      backups: listBackups(),
    });
  })
);

settingsRouter.post(
  '/backups',
  asyncHandler(async (_req, res) => {
    const entry = await createBackup();
    res.status(201).json(entry);
  })
);

settingsRouter.post(
  '/backups/restore',
  asyncHandler(async (req, res) => {
    const schema = z.object({ fileName: z.string().min(1, 'Backup file name is required') });
    const { fileName } = schema.parse(req.body);
    const result = await restoreBackup(fileName);
    res.json(result);
  })
);
