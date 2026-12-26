import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';

export const companiesRouter = Router();

const companySchema = z.object({
  name: z.string().trim().min(1, 'Company name is required'),
  domain: z.string().trim().optional().nullable(),
  website: z.string().trim().url('Must be a valid URL').optional().nullable().or(z.literal('')),
  industry: z.string().trim().optional().nullable(),
  size: z.string().trim().optional().nullable(),
  location: z.string().trim().optional().nullable(),
  linkedinUrl: z.string().trim().url('Must be a valid URL').optional().nullable().or(z.literal('')),
  notes: z.string().trim().optional().nullable(),
});

async function assertUniqueCompanyName(name: string, excludeId?: string) {
  const trimmed = name.trim();
  const normalized = trimmed.toLowerCase();
  const candidates = await prisma.company.findMany({
    where: {
      name: { contains: trimmed },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true, name: true },
  });
  const dup = candidates.find((c) => c.name.trim().toLowerCase() === normalized);
  if (dup) {
    throw new HttpError(409, `A company named "${dup.name}" already exists.`);
  }
}

companiesRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const companies = await prisma.company.findMany({
      where: q
        ? {
            OR: [
              { name: { contains: q } },
              { domain: { contains: q } },
              { industry: { contains: q } },
            ],
          }
        : undefined,
      include: {
        _count: { select: { contacts: true, outreaches: true } },
      },
      orderBy: { name: 'asc' },
    });
    res.json(companies);
  })
);

companiesRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const company = await prisma.company.findUnique({
      where: { id: req.params.id },
      include: {
        contacts: { orderBy: { createdAt: 'desc' } },
        outreaches: { orderBy: { lastActivityAt: 'desc' } },
      },
    });
    if (!company) throw new HttpError(404, 'Company not found.');
    res.json(company);
  })
);

companiesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = companySchema.parse(req.body);
    await assertUniqueCompanyName(data.name);
    const created = await prisma.company.create({
      data: {
        name: data.name,
        domain: data.domain ? data.domain.toLowerCase() : null,
        website: data.website || null,
        industry: data.industry || null,
        size: data.size || null,
        location: data.location || null,
        linkedinUrl: data.linkedinUrl || null,
        notes: data.notes || null,
      },
      include: {
        _count: { select: { contacts: true, outreaches: true } },
      },
    });
    res.status(201).json(created);
  })
);

companiesRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const data = companySchema.partial().parse(req.body);
    if (data.name !== undefined) {
      await assertUniqueCompanyName(data.name, req.params.id);
    }
    const updated = await prisma.company.update({
      where: { id: req.params.id },
      data: {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.domain !== undefined ? { domain: data.domain ? data.domain.toLowerCase() : null } : {}),
        ...(data.website !== undefined ? { website: data.website || null } : {}),
        ...(data.industry !== undefined ? { industry: data.industry || null } : {}),
        ...(data.size !== undefined ? { size: data.size || null } : {}),
        ...(data.location !== undefined ? { location: data.location || null } : {}),
        ...(data.linkedinUrl !== undefined ? { linkedinUrl: data.linkedinUrl || null } : {}),
        ...(data.notes !== undefined ? { notes: data.notes || null } : {}),
      },
    });
    res.json(updated);
  })
);

companiesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await prisma.company.delete({ where: { id: req.params.id } });
    res.status(204).send();
  })
);
