import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import {
  classifyFollowUp,
  computeFollowUpSuggestion,
  getOrCreateAppSettings,
} from '../lib/followUpRules.js';

export const followUpsRouter = Router();

const createFollowUpSchema = z.object({
  contactId: z.string().min(1).optional(),
  outreachId: z.string().min(1).optional().nullable(),
  title: z.string().trim().min(1).optional(),
  note: z.string().trim().optional().nullable(),
  dueAt: z.string().min(1).optional(),
  type: z.enum(['EMAIL', 'LINKEDIN', 'CALL', 'APPLICATION_CHECK', 'OTHER']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
});

const updateFollowUpSchema = z.object({
  title: z.string().trim().min(1).optional(),
  note: z.string().trim().optional().nullable(),
  dueAt: z.string().min(1).optional(),
  status: z.enum(['PENDING', 'COMPLETED', 'CANCELLED', 'SNOOZED']).optional(),
  type: z.enum(['EMAIL', 'LINKEDIN', 'CALL', 'APPLICATION_CHECK', 'OTHER']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).optional(),
  markManual: z.boolean().optional(),
});

const snoozeSchema = z.object({
  dueAt: z.string().min(1).optional(),
  days: z.number().int().min(1).max(60).optional(),
  note: z.string().trim().optional().nullable(),
});

const listInclude = {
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
      sentAt: true,
      company: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.FollowUpInclude;

// GET /api/follow-ups/suggest/:outreachId
followUpsRouter.get(
  '/suggest/:outreachId',
  asyncHandler(async (req, res) => {
    const suggestion = await computeFollowUpSuggestion(req.params.outreachId);
    res.json(suggestion);
  })
);

// GET /api/follow-ups — list with real IST bucket classification & filters
followUpsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const outreachId = typeof req.query.outreachId === 'string' ? req.query.outreachId.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'dueAt';
    const sortDir = req.query.sortDir === 'desc' ? 'desc' : 'asc';

    const [items, settings] = await Promise.all([
      prisma.followUp.findMany({
        where: {
          ...(status ? { status } : {}),
          ...(outreachId ? { outreachId } : {}),
        },
        include: listInclude,
        orderBy:
          sortBy === 'sequence'
            ? [{ sequenceNumber: sortDir }, { dueAt: 'asc' }]
            : sortBy === 'createdAt'
              ? [{ createdAt: sortDir }]
              : [{ dueAt: sortDir }],
      }),
      getOrCreateAppSettings(),
    ]);

    const now = new Date();
    let enriched = items.map((item) => ({
      ...item,
      bucket: classifyFollowUp(item, now, settings.timezone),
      lastEmailDate: item.outreach?.sentAt ?? null,
    }));

    if (q) {
      enriched = enriched.filter((item) => {
        const name = `${item.contact.firstName} ${item.contact.lastName ?? ''}`.toLowerCase();
        const companyName = (
          item.outreach?.company?.name ??
          item.contact.company?.name ??
          ''
        ).toLowerCase();
        const role = (item.outreach?.roleTitle ?? '').toLowerCase();
        return (
          name.includes(q) ||
          item.contact.email.toLowerCase().includes(q) ||
          companyName.includes(q) ||
          role.includes(q) ||
          item.title.toLowerCase().includes(q)
        );
      });
    }

    res.json(enriched);
  })
);

// POST /api/follow-ups — enforces rules: sent email required, no drafts, no terminal, no duplicate active
followUpsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = createFollowUpSchema.parse(req.body);

    const created = await prisma.$transaction(async (tx) => {
      let resolvedContactId = data.contactId ?? '';
      let sequenceNumber = 1;
      let dueAtDate: Date | null = data.dueAt ? new Date(data.dueAt) : null;
      let isManuallyEdited = Boolean(data.dueAt);
      let defaultTitle = data.title?.trim() || 'Follow-up';

      if (data.outreachId) {
        const suggestion = await computeFollowUpSuggestion(data.outreachId, tx);
        if (!suggestion.isAllowed) {
          const isDup = Boolean(suggestion.activeFollowUpId);
          throw new HttpError(
            isDup ? 409 : 400,
            suggestion.reason ?? 'Follow-up cannot be scheduled for this outreach.'
          );
        }

        const outreach = await tx.outreach.findUnique({
          where: { id: data.outreachId },
          select: { id: true, contactId: true, roleTitle: true },
        });
        if (!outreach) throw new HttpError(404, 'Outreach record not found.');

        resolvedContactId = outreach.contactId;
        sequenceNumber = suggestion.sequenceNumber;
        if (!dueAtDate && suggestion.suggestedDueAt) {
          dueAtDate = suggestion.suggestedDueAt;
          isManuallyEdited = false;
        }
        if (!data.title) {
          defaultTitle = outreach.roleTitle
            ? `Follow-up #${sequenceNumber} — ${outreach.roleTitle}`
            : `Follow-up #${sequenceNumber}`;
        }
      } else {
        if (!resolvedContactId) {
          throw new HttpError(400, 'Either an outreach record or a contact is required.');
        }
        if (!dueAtDate) {
          throw new HttpError(400, 'Scheduled date is required.');
        }
      }

      if (!dueAtDate || Number.isNaN(dueAtDate.getTime())) {
        throw new HttpError(400, 'Invalid scheduled date.');
      }

      const followUp = await tx.followUp.create({
        data: {
          contactId: resolvedContactId,
          outreachId: data.outreachId || null,
          sequenceNumber,
          title: defaultTitle,
          note: data.note || null,
          dueAt: dueAtDate,
          isManuallyEdited,
          status: 'PENDING',
          type: data.type ?? 'EMAIL',
          priority: data.priority ?? 'MEDIUM',
        },
        include: listInclude,
      });

      if (data.outreachId) {
        await tx.outreach.update({
          where: { id: data.outreachId },
          data: { lastActivityAt: new Date() },
        });
        await tx.outreachActivity.create({
          data: {
            outreachId: data.outreachId,
            contactId: resolvedContactId,
            type: 'FOLLOW_UP_SCHEDULED',
            source: 'MANUAL',
            title: `Follow-up #${sequenceNumber} scheduled`,
            description: `Scheduled for ${dueAtDate.toISOString().slice(0, 10)}.`,
          },
        });
      }

      return followUp;
    });

    res.status(201).json(created);
  })
);

// PATCH /api/follow-ups/:id — edit date/note/status without fabricating EMAIL_SENT
followUpsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const data = updateFollowUpSchema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.followUp.findUnique({ where: { id: req.params.id } });
      if (!existing) throw new HttpError(404, 'Follow-up not found.');

      const updateData: Prisma.FollowUpUpdateInput = {};
      if (data.title !== undefined) updateData.title = data.title;
      if (data.note !== undefined) updateData.note = data.note || null;
      if (data.type !== undefined) updateData.type = data.type;
      if (data.priority !== undefined) updateData.priority = data.priority;

      if (data.dueAt !== undefined) {
        const parsed = new Date(data.dueAt);
        if (Number.isNaN(parsed.getTime())) throw new HttpError(400, 'Invalid scheduled date.');
        updateData.dueAt = parsed;
        updateData.isManuallyEdited = data.markManual ?? true;
      }

      if (data.status !== undefined && data.status !== existing.status) {
        updateData.status = data.status;
        if (data.status === 'COMPLETED') {
          updateData.completedAt = new Date();
        } else {
          updateData.completedAt = null;
        }
      }

      const saved = await tx.followUp.update({
        where: { id: req.params.id },
        data: updateData,
        include: listInclude,
      });

      if (existing.outreachId && data.status && data.status !== existing.status) {
        await tx.outreach.update({
          where: { id: existing.outreachId },
          data: { lastActivityAt: new Date() },
        });
        await tx.outreachActivity.create({
          data: {
            outreachId: existing.outreachId,
            contactId: existing.contactId,
            type:
              data.status === 'COMPLETED'
                ? 'FOLLOW_UP_COMPLETED'
                : data.status === 'CANCELLED'
                  ? 'FOLLOW_UP_CANCELLED'
                  : 'FOLLOW_UP_UPDATED',
            source: 'MANUAL',
            title:
              data.status === 'COMPLETED'
                ? `Follow-up #${existing.sequenceNumber} marked completed`
                : data.status === 'CANCELLED'
                  ? `Follow-up #${existing.sequenceNumber} cancelled`
                  : `Follow-up #${existing.sequenceNumber} updated to ${data.status}`,
            description:
              data.status === 'COMPLETED'
                ? 'Marked completed manually (no email send event fabricated).'
                : data.note ?? undefined,
          },
        });
      }

      return saved;
    });

    res.json(updated);
  })
);

// POST /api/follow-ups/:id/snooze
followUpsRouter.post(
  '/:id/snooze',
  asyncHandler(async (req, res) => {
    const data = snoozeSchema.parse(req.body ?? {});

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.followUp.findUnique({ where: { id: req.params.id } });
      if (!existing) throw new HttpError(404, 'Follow-up not found.');

      let nextDue: Date;
      if (data.dueAt) {
        nextDue = new Date(data.dueAt);
      } else {
        const days = data.days ?? 2;
        const base = existing.dueAt.getTime() > Date.now() ? existing.dueAt : new Date();
        nextDue = new Date(base.getTime());
        nextDue.setUTCDate(nextDue.getUTCDate() + days);
      }
      if (Number.isNaN(nextDue.getTime())) throw new HttpError(400, 'Invalid snooze date.');

      const saved = await tx.followUp.update({
        where: { id: req.params.id },
        data: {
          dueAt: nextDue,
          status: 'SNOOZED',
          isManuallyEdited: true,
          ...(data.note !== undefined ? { note: data.note || null } : {}),
        },
        include: listInclude,
      });

      if (existing.outreachId) {
        await tx.outreachActivity.create({
          data: {
            outreachId: existing.outreachId,
            contactId: existing.contactId,
            type: 'FOLLOW_UP_SNOOZED',
            source: 'MANUAL',
            title: `Follow-up #${existing.sequenceNumber} snoozed`,
            description: `Rescheduled to ${nextDue.toISOString().slice(0, 10)}.`,
          },
        });
      }

      return saved;
    });

    res.json(updated);
  })
);

// DELETE /api/follow-ups/:id
followUpsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await prisma.followUp.delete({ where: { id: req.params.id } });
    res.status(204).send();
  })
);
