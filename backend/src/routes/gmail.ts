import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { config } from '../config.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import {
  disconnectGmail,
  getAuthUrl,
  getGmailConnectionStatus,
  handleOAuthCallback,
} from '../gmail/oauth.js';
import { sendEmailWithGmail } from '../gmail/sendService.js';
import { runGmailSync } from '../gmail/syncService.js';

export const gmailRouter = Router();

const sendEmailSchema = z.object({
  contactId: z.string().min(1, 'Contact is required'),
  outreachId: z.string().optional().nullable(),
  templateId: z.string().optional().nullable(),
  resumeIds: z.array(z.string().min(1)).optional(),
  toEmail: z.string().trim().email('A valid recipient email address is required'),
  subject: z.string().trim().min(1, 'Email subject is required'),
  bodyText: z.string().trim().min(1, 'Email body cannot be empty'),
  bodyHtml: z.string().optional().nullable(),
  clientRequestId: z.string().trim().optional(),
  confirmed: z.boolean(),
});

// GET /api/gmail/status — NEVER exposes tokens
gmailRouter.get(
  '/status',
  asyncHandler(async (_req, res) => {
    const status = await getGmailConnectionStatus();
    res.json(status);
  })
);

// GET /api/gmail/auth-url
gmailRouter.get(
  '/auth-url',
  asyncHandler(async (_req, res) => {
    const { url } = getAuthUrl();
    res.json({ url });
  })
);

// GET /api/gmail/callback — validates OAuth state & redirects to local frontend
gmailRouter.get('/callback', async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const errorParam = typeof req.query.error === 'string' ? req.query.error : '';

  const frontendBase = config.corsOrigin.replace(/\/$/, '');

  if (errorParam) {
    res.redirect(`${frontendBase}/?gmail=error&reason=${encodeURIComponent(errorParam)}`);
    return;
  }

  try {
    const { email } = await handleOAuthCallback(code, state);
    res.redirect(`${frontendBase}/?gmail=connected&email=${encodeURIComponent(email)}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'OAuth callback failed';
    res.redirect(`${frontendBase}/?gmail=error&reason=${encodeURIComponent(message)}`);
  }
});

// POST /api/gmail/disconnect
gmailRouter.post(
  '/disconnect',
  asyncHandler(async (_req, res) => {
    await disconnectGmail();
    const status = await getGmailConnectionStatus();
    res.json(status);
  })
);

// POST /api/gmail/send — requires explicit user confirmation
gmailRouter.post(
  '/send',
  asyncHandler(async (req, res) => {
    const data = sendEmailSchema.parse(req.body);
    if (!data.confirmed) {
      throw new HttpError(400, 'Explicit user confirmation is required before sending.');
    }

    const result = await sendEmailWithGmail({
      contactId: data.contactId,
      outreachId: data.outreachId,
      templateId: data.templateId,
      resumeIds: data.resumeIds,
      toEmail: data.toEmail,
      subject: data.subject,
      bodyText: data.bodyText,
      bodyHtml: data.bodyHtml,
      clientRequestId: data.clientRequestId,
      confirmed: data.confirmed,
    });

    res.status(result.duplicatePrevented ? 200 : 201).json(result);
  })
);

// GET /api/gmail/sent — paginated sent email history
gmailRouter.get(
  '/sent',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const rawPage = Number(req.query.page ?? 1);
    const rawPageSize = Number(req.query.pageSize ?? 20);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
    const pageSize =
      Number.isFinite(rawPageSize) && rawPageSize > 0 ? Math.min(Math.floor(rawPageSize), 100) : 20;

    const whereConditions: Prisma.EmailMessageWhereInput[] = [
      { direction: 'OUTBOUND' },
      status
        ? { status }
        : { status: { in: ['SENT', 'FAILED', 'AMBIGUOUS', 'SENDING'] } },
    ];

    if (q) {
      whereConditions.push({
        OR: [
          { toEmail: { contains: q } },
          { subject: { contains: q } },
          { gmailMessageId: { contains: q } },
          { contact: { firstName: { contains: q } } },
          { contact: { lastName: { contains: q } } },
          { contact: { company: { name: { contains: q } } } },
        ],
      });
    }

    const where: Prisma.EmailMessageWhereInput = { AND: whereConditions };

    const [total, items] = await Promise.all([
      prisma.emailMessage.count({ where }),
      prisma.emailMessage.findMany({
        where,
        include: {
          contact: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              company: { select: { id: true, name: true } },
            },
          },
          outreach: {
            select: {
              id: true,
              roleTitle: true,
              status: true,
              company: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ sentAt: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    res.json({
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  })
);

// POST /api/gmail/sync — manual Sync Now trigger
gmailRouter.post(
  '/sync',
  asyncHandler(async (_req, res) => {
    const result = await runGmailSync();
    res.json(result);
  })
);

// GET /api/gmail/sync-status — detailed sync metrics for Settings (no tokens)
gmailRouter.get(
  '/sync-status',
  asyncHandler(async (_req, res) => {
    const [status, records, repliesCount] = await Promise.all([
      getGmailConnectionStatus(),
      prisma.gmailSync.findMany({ orderBy: { updatedAt: 'desc' } }),
      prisma.emailMessage.count({ where: { direction: 'INBOUND', status: 'RECEIVED' } }),
    ]);

    const active = records.find((r) => r.isEnabled) ?? records[0] ?? null;
    res.json({
      ...status,
      syncEnabled: Boolean(active?.isEnabled && status.hasReadPermission),
      messagesSynced: active?.messagesSynced ?? 0,
      repliesDetected: repliesCount,
      historyIdPresent: Boolean(active?.historyId),
      lastSyncAt: active?.lastSyncAt ?? null,
      lastAttemptAt: active?.lastAttemptAt ?? null,
      lastError: active?.lastError ?? null,
    });
  })
);

// GET /api/gmail/replies — paginated inbox of verified HR replies
gmailRouter.get(
  '/replies',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const companyId = typeof req.query.companyId === 'string' ? req.query.companyId.trim() : '';
    const readFilter = typeof req.query.read === 'string' ? req.query.read.trim() : '';
    const rawPage = Number(req.query.page ?? 1);
    const rawPageSize = Number(req.query.pageSize ?? 20);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
    const pageSize =
      Number.isFinite(rawPageSize) && rawPageSize > 0 ? Math.min(Math.floor(rawPageSize), 100) : 20;

    const whereConditions: Prisma.EmailMessageWhereInput[] = [
      { direction: 'INBOUND' },
      { status: 'RECEIVED' },
    ];

    if (readFilter === 'unread') whereConditions.push({ isRead: false });
    else if (readFilter === 'read') whereConditions.push({ isRead: true });

    if (companyId) {
      whereConditions.push({
        OR: [
          { contact: { companyId } },
          { outreach: { companyId } },
        ],
      });
    }

    if (q) {
      whereConditions.push({
        OR: [
          { subject: { contains: q } },
          { fromEmail: { contains: q } },
          { bodyText: { contains: q } },
          { contact: { firstName: { contains: q } } },
          { contact: { lastName: { contains: q } } },
          { contact: { company: { name: { contains: q } } } },
        ],
      });
    }

    const where: Prisma.EmailMessageWhereInput = { AND: whereConditions };

    const [total, unreadCount, items] = await Promise.all([
      prisma.emailMessage.count({ where }),
      prisma.emailMessage.count({
        where: { direction: 'INBOUND', status: 'RECEIVED', isRead: false },
      }),
      prisma.emailMessage.findMany({
        where,
        include: {
          contact: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              company: { select: { id: true, name: true } },
            },
          },
          outreach: {
            select: {
              id: true,
              roleTitle: true,
              status: true,
              company: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ receivedAt: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    res.json({
      items,
      total,
      unreadCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    });
  })
);

// PATCH /api/gmail/replies/:id/read — toggle read/unread
gmailRouter.patch(
  '/replies/:id/read',
  asyncHandler(async (req, res) => {
    const schema = z.object({ isRead: z.boolean() });
    const { isRead } = schema.parse(req.body);
    const updated = await prisma.emailMessage.update({
      where: { id: req.params.id },
      data: { isRead },
      select: { id: true, isRead: true },
    });
    res.json(updated);
  })
);

// GET /api/gmail/threads/:threadId — chronological conversation view
gmailRouter.get(
  '/threads/:threadId',
  asyncHandler(async (req, res) => {
    const messages = await prisma.emailMessage.findMany({
      where: { gmailThreadId: req.params.threadId },
      include: {
        contact: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            company: { select: { id: true, name: true } },
          },
        },
        outreach: {
          select: { id: true, roleTitle: true, status: true },
        },
      },
      orderBy: [{ sentAt: 'asc' }, { receivedAt: 'asc' }, { createdAt: 'asc' }],
    });

    if (messages.length === 0) {
      throw new HttpError(404, 'Conversation thread not found.');
    }

    // Sort strictly chronologically by actual message timestamp
    messages.sort((a, b) => {
      const ta = new Date(a.sentAt ?? a.receivedAt ?? a.createdAt).getTime();
      const tb = new Date(b.sentAt ?? b.receivedAt ?? b.createdAt).getTime();
      return ta - tb;
    });

    res.json({
      threadId: req.params.threadId,
      gmailUrl: `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(req.params.threadId)}`,
      messages,
    });
  })
);
