import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { cancelActiveFollowUpsForOutreach } from '../lib/followUpRules.js';

export const outreachRouter = Router();

export const OUTREACH_STATUSES = [
  'DRAFT',
  'READY_TO_SEND',
  'SENT',
  'FOLLOW_UP_1',
  'FOLLOW_UP_2',
  'REPLIED',
  'INTERVIEW',
  'REJECTED',
  'NO_RESPONSE',
  'CLOSED',
] as const;

export type OutreachStatusType = (typeof OUTREACH_STATUSES)[number];

const STATUS_LABEL_MAP: Record<string, string> = {
  DRAFT: 'Draft',
  READY_TO_SEND: 'Ready to Send',
  SENT: 'Sent',
  FOLLOW_UP_1: 'Follow-up 1',
  FOLLOW_UP_2: 'Follow-up 2',
  REPLIED: 'Replied',
  INTERVIEW: 'Interview',
  REJECTED: 'Rejected',
  NO_RESPONSE: 'No Response',
  CLOSED: 'Closed',
};

function labelStatus(status: string): string {
  return STATUS_LABEL_MAP[status] ?? status;
}

function normalizeUrl(raw?: string | null): string | null {
  if (!raw || raw.trim().length === 0) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function isValidUrl(raw?: string | null): boolean {
  if (!raw || raw.trim().length === 0) return true;
  try {
    const url = new URL(normalizeUrl(raw) ?? '');
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const createOutreachSchema = z
  .object({
    contactId: z.string().min(1, 'Contact is required'),
    companyId: z.string().optional().nullable(),
    resumeId: z.string().optional().nullable(),
    roleTitle: z.string().trim().optional().nullable(),
    jobUrl: z.string().trim().optional().nullable(),
    status: z.enum(OUTREACH_STATUSES).optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
    channel: z.enum(['EMAIL', 'LINKEDIN', 'REFERRAL', 'PORTAL']).optional(),
    outreachDate: z.string().optional().nullable(),
    emailSubject: z.string().trim().optional().nullable(),
    emailBody: z.string().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.jobUrl && !isValidUrl(val.jobUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['jobUrl'],
        message: 'Job description URL must be a valid URL',
      });
    }
  });

const updateOutreachSchema = z
  .object({
    contactId: z.string().min(1).optional(),
    companyId: z.string().optional().nullable(),
    resumeId: z.string().optional().nullable(),
    roleTitle: z.string().trim().optional().nullable(),
    jobUrl: z.string().trim().optional().nullable(),
    status: z.enum(OUTREACH_STATUSES).optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
    channel: z.enum(['EMAIL', 'LINKEDIN', 'REFERRAL', 'PORTAL']).optional(),
    outreachDate: z.string().optional().nullable(),
    emailSubject: z.string().trim().optional().nullable(),
    emailBody: z.string().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.jobUrl && !isValidUrl(val.jobUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['jobUrl'],
        message: 'Job description URL must be a valid URL',
      });
    }
  });

const statusUpdateSchema = z.object({
  status: z.enum(OUTREACH_STATUSES),
  note: z.string().trim().optional().nullable(),
});

const confirmSentSchema = z.object({
  sentAt: z.string().optional().nullable(),
  note: z.string().trim().optional().nullable(),
  subject: z.string().trim().optional().nullable(),
  body: z.string().optional().nullable(),
});

const listInclude = {
  contact: {
    select: { id: true, firstName: true, lastName: true, email: true, title: true },
  },
  company: { select: { id: true, name: true } },
  resume: { select: { id: true, name: true, version: true, fileName: true } },
  _count: { select: { emailMessages: true, followUps: true, activities: true } },
} satisfies Prisma.OutreachInclude;

const detailInclude = {
  contact: true,
  company: true,
  resume: true,
  emailMessages: { orderBy: { createdAt: 'desc' } },
  followUps: { orderBy: { dueAt: 'asc' } },
  activities: { orderBy: { createdAt: 'desc' } },
} satisfies Prisma.OutreachInclude;

// GET /api/outreach
outreachRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const companyId = typeof req.query.companyId === 'string' ? req.query.companyId.trim() : '';
    const contactId = typeof req.query.contactId === 'string' ? req.query.contactId.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const whereConditions: Prisma.OutreachWhereInput[] = [];

    if (status) {
      if (!OUTREACH_STATUSES.includes(status as OutreachStatusType)) {
        throw new HttpError(400, `Invalid status filter: ${status}`);
      }
      whereConditions.push({ status });
    }
    if (companyId) whereConditions.push({ companyId });
    if (contactId) whereConditions.push({ contactId });
    if (q) {
      whereConditions.push({
        OR: [
          { roleTitle: { contains: q } },
          { emailSubject: { contains: q } },
          { contact: { firstName: { contains: q } } },
          { contact: { lastName: { contains: q } } },
          { contact: { email: { contains: q } } },
          { company: { name: { contains: q } } },
        ],
      });
    }

    const items = await prisma.outreach.findMany({
      where: whereConditions.length > 0 ? { AND: whereConditions } : undefined,
      include: listInclude,
      orderBy: { lastActivityAt: 'desc' },
    });

    res.json(items);
  })
);

// GET /api/outreach/:id
outreachRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const item = await prisma.outreach.findUnique({
      where: { id: req.params.id },
      include: detailInclude,
    });
    if (!item) throw new HttpError(404, 'Outreach record not found.');
    res.json(item);
  })
);

// GET /api/outreach/:id/activities
outreachRouter.get(
  '/:id/activities',
  asyncHandler(async (req, res) => {
    const exists = await prisma.outreach.findUnique({
      where: { id: req.params.id },
      select: { id: true },
    });
    if (!exists) throw new HttpError(404, 'Outreach record not found.');

    const activities = await prisma.outreachActivity.findMany({
      where: { outreachId: req.params.id },
      orderBy: { createdAt: 'desc' },
    });
    res.json(activities);
  })
);

// POST /api/outreach
outreachRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = createOutreachSchema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      const contact = await tx.contact.findUnique({
        where: { id: data.contactId },
        select: { id: true, firstName: true, lastName: true, email: true, companyId: true },
      });
      if (!contact) throw new HttpError(404, 'Selected contact not found.');

      const resolvedCompanyId =
        data.companyId !== undefined ? data.companyId || null : contact.companyId;

      if (data.resumeId) {
        const resumeExists = await tx.resume.findUnique({
          where: { id: data.resumeId },
          select: { id: true },
        });
        if (!resumeExists) throw new HttpError(404, 'Selected resume not found.');
      }

      const initialStatus: OutreachStatusType = data.status ?? 'DRAFT';
      const now = new Date();
      const outreachDate = data.outreachDate ? new Date(data.outreachDate) : null;
      const subject = data.emailSubject?.trim() || null;
      const body = data.emailBody?.trim() || null;

      const outreach = await tx.outreach.create({
        data: {
          contactId: contact.id,
          companyId: resolvedCompanyId,
          resumeId: data.resumeId || null,
          roleTitle: data.roleTitle || null,
          jobUrl: normalizeUrl(data.jobUrl),
          status: initialStatus,
          priority: data.priority ?? 'MEDIUM',
          channel: data.channel ?? 'EMAIL',
          outreachDate,
          emailSubject: subject,
          emailBody: body,
          notes: data.notes || null,
          lastActivityAt: now,
        },
      });

      const contactName = [contact.firstName, contact.lastName].filter(Boolean).join(' ');
      await tx.outreachActivity.create({
        data: {
          outreachId: outreach.id,
          contactId: contact.id,
          type: 'OUTREACH_CREATED',
          source: 'MANUAL',
          toStatus: initialStatus,
          title: 'Outreach created',
          description: data.roleTitle
            ? `Created outreach for ${data.roleTitle} with ${contactName} (${labelStatus(initialStatus)}).`
            : `Created outreach with ${contactName} (${labelStatus(initialStatus)}).`,
        },
      });

      if (subject || body) {
        await tx.emailMessage.create({
          data: {
            outreachId: outreach.id,
            contactId: contact.id,
            direction: 'OUTBOUND',
            status: 'DRAFT',
            fromEmail: 'local-user@coldmail.local',
            toEmail: contact.email,
            subject: subject ?? '(No subject)',
            bodyText: body ?? '',
            snippet: (body ?? '').slice(0, 140) || null,
          },
        });

        await tx.outreachActivity.create({
          data: {
            outreachId: outreach.id,
            contactId: contact.id,
            type: 'EMAIL_DRAFTED',
            source: 'MANUAL',
            title: 'Email drafted',
            description: subject ? `Draft saved: "${subject}"` : 'Draft email content saved.',
          },
        });
      }

      return tx.outreach.findUniqueOrThrow({
        where: { id: outreach.id },
        include: listInclude,
      });
    });

    res.status(201).json(created);
  })
);

// PATCH /api/outreach/:id
outreachRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const data = updateOutreachSchema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.outreach.findUnique({
        where: { id: req.params.id },
        include: {
          contact: { select: { id: true, email: true } },
          resume: { select: { id: true, name: true, version: true } },
        },
      });
      if (!existing) throw new HttpError(404, 'Outreach record not found.');

      const now = new Date();
      const activitiesToCreate: Prisma.OutreachActivityCreateManyInput[] = [];
      const updateData: Prisma.OutreachUpdateInput = {
        lastActivityAt: now,
      };

      if (data.contactId !== undefined && data.contactId !== existing.contactId) {
        updateData.contact = { connect: { id: data.contactId } };
      }

      if (data.companyId !== undefined) {
        updateData.company = data.companyId ? { connect: { id: data.companyId } } : { disconnect: true };
      }

      if (data.roleTitle !== undefined) updateData.roleTitle = data.roleTitle || null;
      if (data.jobUrl !== undefined) updateData.jobUrl = normalizeUrl(data.jobUrl);
      if (data.priority !== undefined) updateData.priority = data.priority;
      if (data.channel !== undefined) updateData.channel = data.channel;
      if (data.outreachDate !== undefined) {
        updateData.outreachDate = data.outreachDate ? new Date(data.outreachDate) : null;
      }

      if (data.status !== undefined && data.status !== existing.status) {
        updateData.status = data.status;
        if ((data.status === 'REPLIED' || data.status === 'INTERVIEW') && !existing.repliedAt) {
          updateData.repliedAt = now;
        }
        activitiesToCreate.push({
          outreachId: existing.id,
          contactId: existing.contactId,
          type: 'STATUS_CHANGED',
          source: 'MANUAL',
          fromStatus: existing.status,
          toStatus: data.status,
          title: `Status changed to ${labelStatus(data.status)}`,
          description: `Moved from ${labelStatus(existing.status)} to ${labelStatus(data.status)}.`,
        });
      }

      if (data.resumeId !== undefined && (data.resumeId || null) !== existing.resumeId) {
        let nextResumeLabel = 'None';
        if (data.resumeId) {
          const nextResume = await tx.resume.findUnique({
            where: { id: data.resumeId },
            select: { id: true, name: true, version: true },
          });
          if (!nextResume) throw new HttpError(404, 'Selected resume not found.');
          nextResumeLabel = nextResume.version
            ? `${nextResume.name} (${nextResume.version})`
            : nextResume.name;
          updateData.resume = { connect: { id: nextResume.id } };
        } else {
          updateData.resume = { disconnect: true };
        }
        const prevLabel = existing.resume
          ? existing.resume.version
            ? `${existing.resume.name} (${existing.resume.version})`
            : existing.resume.name
          : 'None';
        activitiesToCreate.push({
          outreachId: existing.id,
          contactId: existing.contactId,
          type: 'RESUME_CHANGED',
          source: 'MANUAL',
          title: 'Resume updated',
          description: `Changed resume from "${prevLabel}" to "${nextResumeLabel}".`,
        });
      }

      if (data.notes !== undefined && (data.notes || null) !== existing.notes) {
        updateData.notes = data.notes || null;
        activitiesToCreate.push({
          outreachId: existing.id,
          contactId: existing.contactId,
          type: 'NOTES_UPDATED',
          source: 'MANUAL',
          title: 'Notes updated',
          description: data.notes ? 'Personal notes were updated.' : 'Personal notes were cleared.',
        });
      }

      const subjectChanged =
        data.emailSubject !== undefined && (data.emailSubject?.trim() || null) !== existing.emailSubject;
      const bodyChanged =
        data.emailBody !== undefined && (data.emailBody?.trim() || null) !== existing.emailBody;

      if (subjectChanged || bodyChanged) {
        const nextSubject =
          data.emailSubject !== undefined ? data.emailSubject?.trim() || null : existing.emailSubject;
        const nextBody =
          data.emailBody !== undefined ? data.emailBody?.trim() || null : existing.emailBody;
        updateData.emailSubject = nextSubject;
        updateData.emailBody = nextBody;

        const existingDraft = await tx.emailMessage.findFirst({
          where: { outreachId: existing.id, direction: 'OUTBOUND', status: 'DRAFT' },
          orderBy: { updatedAt: 'desc' },
        });
        if (existingDraft) {
          await tx.emailMessage.update({
            where: { id: existingDraft.id },
            data: {
              subject: nextSubject ?? '(No subject)',
              bodyText: nextBody ?? '',
              snippet: (nextBody ?? '').slice(0, 140) || null,
            },
          });
        } else if (nextSubject || nextBody) {
          await tx.emailMessage.create({
            data: {
              outreachId: existing.id,
              contactId: existing.contactId,
              direction: 'OUTBOUND',
              status: 'DRAFT',
              fromEmail: 'local-user@coldmail.local',
              toEmail: existing.contact.email,
              subject: nextSubject ?? '(No subject)',
              bodyText: nextBody ?? '',
              snippet: (nextBody ?? '').slice(0, 140) || null,
            },
          });
        }

        activitiesToCreate.push({
          outreachId: existing.id,
          contactId: existing.contactId,
          type: 'EMAIL_DRAFTED',
          source: 'MANUAL',
          title: 'Email draft updated',
          description: nextSubject ? `Draft updated: "${nextSubject}"` : 'Draft email body updated.',
        });
      }

      if (activitiesToCreate.length === 0) {
        activitiesToCreate.push({
          outreachId: existing.id,
          contactId: existing.contactId,
          type: 'DETAILS_UPDATED',
          source: 'MANUAL',
          title: 'Outreach details updated',
          description: 'Opportunity metadata was edited.',
        });
      }

      await tx.outreach.update({
        where: { id: existing.id },
        data: updateData,
      });

      await tx.outreachActivity.createMany({ data: activitiesToCreate });

      if (data.status !== undefined && data.status !== existing.status) {
        await cancelActiveFollowUpsForOutreach(tx, existing.id, existing.contactId, data.status);
      }

      return tx.outreach.findUniqueOrThrow({
        where: { id: existing.id },
        include: detailInclude,
      });
    });

    res.json(updated);
  })
);

// PATCH /api/outreach/:id/status — fast status transition for Kanban drag & dropdown
outreachRouter.patch(
  '/:id/status',
  asyncHandler(async (req, res) => {
    const { status, note } = statusUpdateSchema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.outreach.findUnique({
        where: { id: req.params.id },
      });
      if (!existing) throw new HttpError(404, 'Outreach record not found.');

      const now = new Date();
      if (existing.status === status) {
        return tx.outreach.findUniqueOrThrow({
          where: { id: existing.id },
          include: listInclude,
        });
      }

      await tx.outreach.update({
        where: { id: existing.id },
        data: {
          status,
          lastActivityAt: now,
          ...((status === 'REPLIED' || status === 'INTERVIEW') && !existing.repliedAt
            ? { repliedAt: now }
            : {}),
        },
      });

      await tx.outreachActivity.create({
        data: {
          outreachId: existing.id,
          contactId: existing.contactId,
          type: 'STATUS_CHANGED',
          source: 'MANUAL',
          fromStatus: existing.status,
          toStatus: status,
          title: `Status changed to ${labelStatus(status)}`,
          description:
            note ||
            `Moved from ${labelStatus(existing.status)} to ${labelStatus(status)}.`,
        },
      });

      await cancelActiveFollowUpsForOutreach(tx, existing.id, existing.contactId, status);

      return tx.outreach.findUniqueOrThrow({
        where: { id: existing.id },
        include: listInclude,
      });
    });

    res.json(updated);
  })
);

// POST /api/outreach/:id/confirm-sent — explicit manual confirmation of sending email
outreachRouter.post(
  '/:id/confirm-sent',
  asyncHandler(async (req, res) => {
    const body = confirmSentSchema.parse(req.body ?? {});

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.outreach.findUnique({
        where: { id: req.params.id },
        include: { contact: { select: { id: true, email: true } } },
      });
      if (!existing) throw new HttpError(404, 'Outreach record not found.');

      const sentTimestamp = body.sentAt ? new Date(body.sentAt) : new Date();
      const subject = body.subject?.trim() || existing.emailSubject || '(No subject)';
      const emailBody = body.body ?? existing.emailBody ?? '';

      const shouldAdvanceStatus =
        existing.status === 'DRAFT' || existing.status === 'READY_TO_SEND';
      const nextStatus = shouldAdvanceStatus ? 'SENT' : existing.status;

      await tx.outreach.update({
        where: { id: existing.id },
        data: {
          status: nextStatus,
          sentAt: sentTimestamp,
          outreachDate: existing.outreachDate ?? sentTimestamp,
          emailSubject: subject,
          emailBody,
          lastActivityAt: sentTimestamp,
        },
      });

      const existingDraft = await tx.emailMessage.findFirst({
        where: { outreachId: existing.id, direction: 'OUTBOUND', status: 'DRAFT' },
        orderBy: { updatedAt: 'desc' },
      });

      if (existingDraft) {
        await tx.emailMessage.update({
          where: { id: existingDraft.id },
          data: {
            status: 'SENT',
            subject,
            bodyText: emailBody,
            snippet: emailBody.slice(0, 140) || null,
            sentAt: sentTimestamp,
          },
        });
      } else {
        await tx.emailMessage.create({
          data: {
            outreachId: existing.id,
            contactId: existing.contactId,
            direction: 'OUTBOUND',
            status: 'SENT',
            fromEmail: 'local-user@coldmail.local',
            toEmail: existing.contact.email,
            subject,
            bodyText: emailBody,
            snippet: emailBody.slice(0, 140) || null,
            sentAt: sentTimestamp,
          },
        });
      }

      await tx.outreachActivity.create({
        data: {
          outreachId: existing.id,
          contactId: existing.contactId,
          type: 'EMAIL_SENT',
          source: 'MANUAL',
          fromStatus: existing.status,
          toStatus: nextStatus,
          title: 'Email marked as sent (manual confirmation)',
          description: body.note || `Confirmed sent: "${subject}"`,
        },
      });

      if (shouldAdvanceStatus) {
        await tx.outreachActivity.create({
          data: {
            outreachId: existing.id,
            contactId: existing.contactId,
            type: 'STATUS_CHANGED',
            source: 'SYSTEM',
            fromStatus: existing.status,
            toStatus: nextStatus,
            title: `Status changed to ${labelStatus(nextStatus)}`,
            description: 'Automatically advanced after manual send confirmation.',
          },
        });
      }

      return tx.outreach.findUniqueOrThrow({
        where: { id: existing.id },
        include: detailInclude,
      });
    });

    res.json(updated);
  })
);

// DELETE /api/outreach/:id
outreachRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await prisma.outreach.delete({ where: { id: req.params.id } });
    res.status(204).send();
  })
);
