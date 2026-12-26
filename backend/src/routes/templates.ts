import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { extractPlaceholders } from '../lib/placeholders.js';

export const templatesRouter = Router();

export const TEMPLATE_CATEGORIES = [
  'JOB_INQUIRY',
  'INTERNSHIP',
  'REFERRAL',
  'APPLICATION_FOLLOW_UP',
  'RECRUITER_FOLLOW_UP',
  'THANK_YOU',
  'CUSTOM',
] as const;

const createTemplateSchema = z.object({
  name: z.string().trim().min(1, 'Template name is required'),
  category: z.enum(TEMPLATE_CATEGORIES).default('JOB_INQUIRY'),
  description: z.string().trim().optional().nullable(),
  subject: z.string().trim().min(1, 'Subject is required'),
  body: z.string().trim().min(1, 'Body is required'),
  isFavorite: z.boolean().optional(),
  isDefault: z.boolean().optional(),
});

const updateTemplateSchema = createTemplateSchema.partial();

const saveDraftSchema = z.object({
  contactId: z.string().min(1, 'Contact is required'),
  outreachId: z.string().optional().nullable(),
  templateId: z.string().optional().nullable(),
  resumeId: z.string().optional().nullable(),
  subject: z.string().trim().min(1, 'Subject is required'),
  body: z.string().trim().min(1, 'Body is required'),
});

// GET /api/templates — search, category filter, favorite filter
templatesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const favorite = req.query.favorite === 'true';

    const whereConditions: Prisma.EmailTemplateWhereInput[] = [];
    if (q) {
      whereConditions.push({
        OR: [
          { name: { contains: q } },
          { description: { contains: q } },
          { subject: { contains: q } },
          { body: { contains: q } },
        ],
      });
    }
    if (category) {
      whereConditions.push({ category });
    }
    if (favorite) {
      whereConditions.push({ isFavorite: true });
    }

    const items = await prisma.emailTemplate.findMany({
      where: whereConditions.length > 0 ? { AND: whereConditions } : undefined,
      orderBy: [{ isFavorite: 'desc' }, { updatedAt: 'desc' }],
    });
    res.json(items);
  })
);

// POST /api/templates/save-draft — save composed email as a DRAFT (never fabricates EMAIL_SENT)
templatesRouter.post(
  '/save-draft',
  asyncHandler(async (req, res) => {
    const data = saveDraftSchema.parse(req.body);

    const saved = await prisma.$transaction(async (tx) => {
      const contact = await tx.contact.findUnique({
        where: { id: data.contactId },
        select: { id: true, email: true, companyId: true },
      });
      if (!contact) throw new HttpError(404, 'Selected contact not found.');

      const settings = await tx.appSettings.findUnique({ where: { id: 'default' } });
      const fromEmail = settings?.senderEmail?.trim() || 'local-user@coldmail.local';

      let targetOutreachId = data.outreachId || null;
      if (targetOutreachId) {
        const outreach = await tx.outreach.findUnique({
          where: { id: targetOutreachId },
          select: { id: true },
        });
        if (!outreach) throw new HttpError(404, 'Selected outreach not found.');

        await tx.outreach.update({
          where: { id: targetOutreachId },
          data: {
            emailSubject: data.subject,
            emailBody: data.body,
            ...(data.resumeId !== undefined ? { resumeId: data.resumeId || null } : {}),
            lastActivityAt: new Date(),
          },
        });
      }

      const draftMessage = await tx.emailMessage.create({
        data: {
          contactId: contact.id,
          outreachId: targetOutreachId,
          templateId: data.templateId || null,
          direction: 'OUTBOUND',
          status: 'DRAFT',
          fromEmail,
          toEmail: contact.email,
          subject: data.subject,
          bodyText: data.body,
          snippet: data.body.slice(0, 140),
        },
      });

      if (data.templateId) {
        await tx.emailTemplate
          .update({
            where: { id: data.templateId },
            data: { usageCount: { increment: 1 } },
          })
          .catch(() => null);
      }

      if (targetOutreachId) {
        await tx.outreachActivity.create({
          data: {
            outreachId: targetOutreachId,
            contactId: contact.id,
            type: 'EMAIL_DRAFTED',
            source: 'MANUAL',
            title: 'Email draft saved',
            description: `Saved draft: "${data.subject}"`,
          },
        });
      }

      return draftMessage;
    });

    res.status(201).json(saved);
  })
);

// GET /api/templates/:id
templatesRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const item = await prisma.emailTemplate.findUnique({ where: { id: req.params.id } });
    if (!item) throw new HttpError(404, 'Template not found.');
    res.json(item);
  })
);

// POST /api/templates
templatesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = createTemplateSchema.parse(req.body);
    const variables = extractPlaceholders(`${data.subject}\n${data.body}`);

    const created = await prisma.emailTemplate.create({
      data: {
        name: data.name,
        category: data.category,
        description: data.description || null,
        subject: data.subject,
        body: data.body,
        variables: variables.length > 0 ? JSON.stringify(variables) : null,
        isFavorite: data.isFavorite ?? false,
        isDefault: data.isDefault ?? false,
      },
    });
    res.status(201).json(created);
  })
);

// POST /api/templates/:id/duplicate
templatesRouter.post(
  '/:id/duplicate',
  asyncHandler(async (req, res) => {
    const original = await prisma.emailTemplate.findUnique({ where: { id: req.params.id } });
    if (!original) throw new HttpError(404, 'Template not found.');

    const baseName = `${original.name} (Copy)`;
    let candidate = baseName;
    let counter = 2;
    while (await prisma.emailTemplate.findUnique({ where: { name: candidate } })) {
      candidate = `${original.name} (Copy ${counter})`;
      counter += 1;
    }

    const duplicated = await prisma.emailTemplate.create({
      data: {
        name: candidate,
        category: original.category,
        description: original.description,
        subject: original.subject,
        body: original.body,
        variables: original.variables,
        isFavorite: false,
        usageCount: 0,
        isDefault: false,
      },
    });
    res.status(201).json(duplicated);
  })
);

// PATCH /api/templates/:id
templatesRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const data = updateTemplateSchema.parse(req.body);
    const existing = await prisma.emailTemplate.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new HttpError(404, 'Template not found.');

    const nextSubject = data.subject ?? existing.subject;
    const nextBody = data.body ?? existing.body;
    const variables = extractPlaceholders(`${nextSubject}\n${nextBody}`);

    const updated = await prisma.emailTemplate.update({
      where: { id: req.params.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.description !== undefined ? { description: data.description || null } : {}),
        ...(data.subject !== undefined ? { subject: data.subject } : {}),
        ...(data.body !== undefined ? { body: data.body } : {}),
        ...(data.isFavorite !== undefined ? { isFavorite: data.isFavorite } : {}),
        ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
        variables: variables.length > 0 ? JSON.stringify(variables) : null,
      },
    });
    res.json(updated);
  })
);

// DELETE /api/templates/:id
templatesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await prisma.emailTemplate.delete({ where: { id: req.params.id } });
    res.status(204).send();
  })
);
