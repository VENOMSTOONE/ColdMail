import { Router } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';

export const contactsRouter = Router();

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function splitFullName(fullName?: string | null, firstName?: string | null, lastName?: string | null): {
  firstName: string;
  lastName: string | null;
} {
  if (fullName && fullName.trim().length > 0) {
    const parts = fullName.trim().split(/\s+/);
    const first = parts[0] ?? '';
    const last = parts.slice(1).join(' ').trim();
    return { firstName: first, lastName: last.length > 0 ? last : null };
  }
  return {
    firstName: (firstName ?? '').trim(),
    lastName: lastName && lastName.trim().length > 0 ? lastName.trim() : null,
  };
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

async function findOrCreateCompanyByName(
  client: Prisma.TransactionClient | typeof prisma,
  rawName: string
): Promise<{ id: string; name: string }> {
  const trimmed = rawName.trim();
  const normalized = trimmed.toLowerCase();

  // SQLite LIKE is ASCII case-insensitive, verify exact match in JS to avoid false positives
  const existingCandidates = await client.company.findMany({
    where: { name: { contains: trimmed } },
    select: { id: true, name: true },
  });
  const exact = existingCandidates.find((c) => c.name.trim().toLowerCase() === normalized);
  if (exact) return exact;

  return client.company.create({
    data: { name: trimmed },
    select: { id: true, name: true },
  });
}

const createContactSchema = z
  .object({
    fullName: z.string().trim().optional().nullable(),
    firstName: z.string().trim().optional().nullable(),
    lastName: z.string().trim().optional().nullable(),
    email: z.string().trim().email('Valid email address is required'),
    title: z.string().trim().optional().nullable(),
    phone: z.string().trim().optional().nullable(),
    linkedinUrl: z.string().trim().optional().nullable(),
    location: z.string().trim().optional().nullable(),
    source: z.string().trim().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
    companyId: z.string().trim().optional().nullable(),
    newCompanyName: z.string().trim().optional().nullable(),
  })
  .superRefine((val, ctx) => {
    const { firstName } = splitFullName(val.fullName, val.firstName, val.lastName);
    if (!firstName) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fullName'],
        message: 'Full name is required',
      });
    }
    if (val.linkedinUrl && !isValidUrl(val.linkedinUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['linkedinUrl'],
        message: 'LinkedIn URL must be a valid URL',
      });
    }
  });

const updateContactSchema = z
  .object({
    fullName: z.string().trim().optional().nullable(),
    firstName: z.string().trim().optional().nullable(),
    lastName: z.string().trim().optional().nullable(),
    email: z.string().trim().email('Valid email address is required').optional(),
    title: z.string().trim().optional().nullable(),
    phone: z.string().trim().optional().nullable(),
    linkedinUrl: z.string().trim().optional().nullable(),
    location: z.string().trim().optional().nullable(),
    source: z.string().trim().optional().nullable(),
    notes: z.string().trim().optional().nullable(),
    companyId: z.string().trim().optional().nullable(),
    newCompanyName: z.string().trim().optional().nullable(),
  })
  .superRefine((val, ctx) => {
    if (val.linkedinUrl && !isValidUrl(val.linkedinUrl)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['linkedinUrl'],
        message: 'LinkedIn URL must be a valid URL',
      });
    }
  });

const bulkDeleteSchema = z.object({
  ids: z.array(z.string().min(1)).min(1, 'Select at least one contact'),
});

const bulkAssignCompanySchema = z.object({
  ids: z.array(z.string().min(1)).min(1, 'Select at least one contact'),
  companyId: z.string().trim().optional().nullable(),
  newCompanyName: z.string().trim().optional().nullable(),
});

const importContactsSchema = z.object({
  rows: z
    .array(
      z.object({
        rowNumber: z.number().int().positive(),
        fullName: z.string().optional().nullable(),
        firstName: z.string().optional().nullable(),
        lastName: z.string().optional().nullable(),
        email: z.string().optional().nullable(),
        phone: z.string().optional().nullable(),
        title: z.string().optional().nullable(),
        company: z.string().optional().nullable(),
        linkedinUrl: z.string().optional().nullable(),
        website: z.string().optional().nullable(),
        department: z.string().optional().nullable(),
        industry: z.string().optional().nullable(),
        location: z.string().optional().nullable(),
        notes: z.string().optional().nullable(),
      })
    )
    .min(1, 'No rows provided for import')
    .max(10000, 'Maximum 10000 rows per import batch'),
  skipDuplicates: z.boolean().default(true),
});

// GET /api/contacts — search, filter, sort, paginate
contactsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const companyId = typeof req.query.companyId === 'string' ? req.query.companyId.trim() : '';
    const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
    const location = typeof req.query.location === 'string' ? req.query.location.trim() : '';
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'createdAt';
    const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';

    const rawPage = Number(req.query.page ?? 1);
    const rawPageSize = Number(req.query.pageSize ?? 20);
    const paginate = req.query.page !== undefined || req.query.pageSize !== undefined;
    const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
    const pageSize =
      Number.isFinite(rawPageSize) && rawPageSize > 0 ? Math.min(Math.floor(rawPageSize), 100) : 20;

    const whereConditions: Prisma.ContactWhereInput[] = [];

    if (q) {
      whereConditions.push({
        OR: [
          { firstName: { contains: q } },
          { lastName: { contains: q } },
          { email: { contains: q } },
          { title: { contains: q } },
          { location: { contains: q } },
          { company: { name: { contains: q } } },
        ],
      });
    }

    if (companyId === '__none__') {
      whereConditions.push({ companyId: null });
    } else if (companyId) {
      whereConditions.push({ companyId });
    }

    if (title) {
      whereConditions.push({ title: { equals: title } });
    }

    if (location) {
      whereConditions.push({ location: { equals: location } });
    }

    const where: Prisma.ContactWhereInput =
      whereConditions.length > 0 ? { AND: whereConditions } : {};

    let orderBy: Prisma.ContactOrderByWithRelationInput[];
    if (sortBy === 'name') {
      orderBy = [{ firstName: sortDir }, { lastName: sortDir }];
    } else if (sortBy === 'company') {
      orderBy = [{ company: { name: sortDir } }, { firstName: 'asc' }];
    } else {
      orderBy = [{ createdAt: sortDir }];
    }

    const [total, items, allMeta] = await Promise.all([
      prisma.contact.count({ where }),
      prisma.contact.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          _count: { select: { outreaches: true, followUps: true, emailMessages: true } },
        },
        orderBy,
        ...(paginate ? { skip: (page - 1) * pageSize, take: pageSize } : {}),
      }),
      paginate
        ? prisma.contact.findMany({
            select: { title: true, location: true },
          })
        : Promise.resolve([]),
    ]);

    if (!paginate) {
      // Preserve backward compatibility for callers expecting a plain array (e.g., dropdowns)
      res.json(items);
      return;
    }

    const designations = Array.from(
      new Set(allMeta.map((c) => c.title?.trim()).filter((v): v is string => Boolean(v)))
    ).sort((a, b) => a.localeCompare(b));

    const locations = Array.from(
      new Set(allMeta.map((c) => c.location?.trim()).filter((v): v is string => Boolean(v)))
    ).sort((a, b) => a.localeCompare(b));

    res.json({
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      filterOptions: {
        designations,
        locations,
      },
    });
  })
);

// POST /api/contacts/bulk-delete
contactsRouter.post(
  '/bulk-delete',
  asyncHandler(async (req, res) => {
    const { ids } = bulkDeleteSchema.parse(req.body);
    const result = await prisma.contact.deleteMany({
      where: { id: { in: ids } },
    });
    res.json({ deletedCount: result.count });
  })
);

// POST /api/contacts/bulk-assign-company
contactsRouter.post(
  '/bulk-assign-company',
  asyncHandler(async (req, res) => {
    const { ids, companyId, newCompanyName } = bulkAssignCompanySchema.parse(req.body);

    const outcome = await prisma.$transaction(async (tx) => {
      let resolvedCompany: { id: string; name: string } | null = null;
      if (newCompanyName && newCompanyName.trim().length > 0) {
        resolvedCompany = await findOrCreateCompanyByName(tx, newCompanyName);
      } else if (companyId) {
        const existing = await tx.company.findUnique({
          where: { id: companyId },
          select: { id: true, name: true },
        });
        if (!existing) throw new HttpError(404, 'Selected company not found.');
        resolvedCompany = existing;
      }

      const result = await tx.contact.updateMany({
        where: { id: { in: ids } },
        data: { companyId: resolvedCompany?.id ?? null },
      });

      return { updatedCount: result.count, company: resolvedCompany };
    });

    res.json(outcome);
  })
);

// POST /api/contacts/import — bulk CSV import with validation & duplicate detection
contactsRouter.post(
  '/import',
  asyncHandler(async (req, res) => {
    const { rows, skipDuplicates } = importContactsSchema.parse(req.body);

    const existingContacts = await prisma.contact.findMany({
      select: { email: true },
    });
    const existingEmails = new Set(existingContacts.map((c) => c.email.trim().toLowerCase()));
    const seenInFile = new Set<string>();

    const errors: Array<{
      rowNumber: number;
      email: string;
      name: string;
      reason: string;
      type: 'validation' | 'duplicate_in_file' | 'duplicate_existing' | 'error';
    }> = [];

    let importedCount = 0;
    let skippedDuplicatesCount = 0;
    const importedIds: string[] = [];

    const companyCache = new Map<string, string>();
    const existingCompanies = await prisma.company.findMany({
      select: { id: true, name: true },
    });
    for (const c of existingCompanies) {
      companyCache.set(c.name.trim().toLowerCase(), c.id);
    }

    for (const row of rows) {
      const { firstName, lastName } = splitFullName(row.fullName, row.firstName, row.lastName);
      const displayName = [firstName, lastName].filter(Boolean).join(' ') || '(no name)';
      const emailRaw = (row.email ?? '').trim();
      const emailLower = emailRaw.toLowerCase();

      if (!firstName) {
        errors.push({
          rowNumber: row.rowNumber,
          email: emailRaw,
          name: displayName,
          reason: 'Name is required.',
          type: 'validation',
        });
        continue;
      }

      if (!emailLower || !emailRegex.test(emailLower)) {
        errors.push({
          rowNumber: row.rowNumber,
          email: emailRaw,
          name: displayName,
          reason: 'Invalid or missing email address.',
          type: 'validation',
        });
        continue;
      }

      if (row.linkedinUrl && !isValidUrl(row.linkedinUrl)) {
        errors.push({
          rowNumber: row.rowNumber,
          email: emailRaw,
          name: displayName,
          reason: 'Invalid LinkedIn URL format.',
          type: 'validation',
        });
        continue;
      }

      if (seenInFile.has(emailLower)) {
        if (skipDuplicates) {
          skippedDuplicatesCount += 1;
        }
        errors.push({
          rowNumber: row.rowNumber,
          email: emailRaw,
          name: displayName,
          reason: 'Duplicate email within uploaded CSV file.',
          type: 'duplicate_in_file',
        });
        continue;
      }
      seenInFile.add(emailLower);

      if (existingEmails.has(emailLower)) {
        if (skipDuplicates) {
          skippedDuplicatesCount += 1;
        }
        errors.push({
          rowNumber: row.rowNumber,
          email: emailRaw,
          name: displayName,
          reason: 'Contact with this email already exists in database (not overwritten).',
          type: 'duplicate_existing',
        });
        continue;
      }

      try {
        let resolvedCompanyId: string | null = null;
        const companyName = row.company?.trim();
        if (companyName) {
          const key = companyName.toLowerCase();
          if (companyCache.has(key)) {
            resolvedCompanyId = companyCache.get(key) ?? null;
          } else {
            const createdComp = await prisma.company.create({
              data: { name: companyName },
              select: { id: true, name: true },
            });
            companyCache.set(key, createdComp.id);
            resolvedCompanyId = createdComp.id;
          }
        }

        const created = await prisma.contact.create({
          data: {
            firstName,
            lastName,
            email: emailLower,
            phone: row.phone?.trim() || null,
            title: row.title?.trim() || null,
            linkedinUrl: normalizeUrl(row.linkedinUrl),
            website: normalizeUrl(row.website),
            department: row.department?.trim() || null,
            industry: row.industry?.trim() || null,
            location: row.location?.trim() || null,
            notes: row.notes?.trim() || null,
            source: 'CSV_IMPORT',
            companyId: resolvedCompanyId,
          },
          select: { id: true },
        });
        existingEmails.add(emailLower);
        importedIds.push(created.id);
        importedCount += 1;
      } catch (err) {
        errors.push({
          rowNumber: row.rowNumber,
          email: emailRaw,
          name: displayName,
          reason: err instanceof Error ? err.message : 'Database insert failed.',
          type: 'error',
        });
      }
    }

    res.status(200).json({
      totalRows: rows.length,
      importedCount,
      skippedDuplicatesCount,
      failedCount: errors.filter((e) => e.type === 'validation' || e.type === 'error').length,
      importedIds,
      errors,
    });
  })
);

// GET /api/contacts/:id — full contact profile with history
contactsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const contact = await prisma.contact.findUnique({
      where: { id: req.params.id },
      include: {
        company: true,
        outreaches: {
          include: { company: { select: { id: true, name: true } } },
          orderBy: { lastActivityAt: 'desc' },
        },
        emailMessages: { orderBy: { createdAt: 'desc' } },
        followUps: { orderBy: { dueAt: 'asc' } },
      },
    });
    if (!contact) throw new HttpError(404, 'Contact not found.');
    res.json(contact);
  })
);

// POST /api/contacts
contactsRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = createContactSchema.parse(req.body);
    const { firstName, lastName } = splitFullName(data.fullName, data.firstName, data.lastName);
    const emailLower = data.email.toLowerCase();

    const existingEmail = await prisma.contact.findUnique({
      where: { email: emailLower },
      select: { id: true },
    });
    if (existingEmail) {
      throw new HttpError(409, 'A contact with this email address already exists.');
    }

    const created = await prisma.$transaction(async (tx) => {
      let resolvedCompanyId: string | null = data.companyId || null;
      if (data.newCompanyName && data.newCompanyName.trim().length > 0) {
        const company = await findOrCreateCompanyByName(tx, data.newCompanyName);
        resolvedCompanyId = company.id;
      }

      return tx.contact.create({
        data: {
          firstName,
          lastName,
          email: emailLower,
          title: data.title || null,
          phone: data.phone || null,
          linkedinUrl: normalizeUrl(data.linkedinUrl),
          location: data.location || null,
          source: data.source || 'MANUAL',
          notes: data.notes || null,
          companyId: resolvedCompanyId,
        },
        include: {
          company: { select: { id: true, name: true } },
          _count: { select: { outreaches: true, followUps: true, emailMessages: true } },
        },
      });
    });

    res.status(201).json(created);
  })
);

// PATCH /api/contacts/:id
contactsRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const data = updateContactSchema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.contact.findUnique({ where: { id: req.params.id } });
      if (!existing) throw new HttpError(404, 'Contact not found.');

      const updateData: Prisma.ContactUpdateInput = {};

      if (data.fullName !== undefined || data.firstName !== undefined || data.lastName !== undefined) {
        const { firstName, lastName } = splitFullName(
          data.fullName,
          data.firstName ?? existing.firstName,
          data.lastName !== undefined ? data.lastName : existing.lastName
        );
        if (!firstName) throw new HttpError(400, 'Full name is required.');
        updateData.firstName = firstName;
        updateData.lastName = lastName;
      }

      if (data.email !== undefined) {
        const emailLower = data.email.toLowerCase();
        if (emailLower !== existing.email) {
          const dup = await tx.contact.findUnique({ where: { email: emailLower }, select: { id: true } });
          if (dup) throw new HttpError(409, 'A contact with this email address already exists.');
        }
        updateData.email = emailLower;
      }

      if (data.title !== undefined) updateData.title = data.title || null;
      if (data.phone !== undefined) updateData.phone = data.phone || null;
      if (data.linkedinUrl !== undefined) updateData.linkedinUrl = normalizeUrl(data.linkedinUrl);
      if (data.location !== undefined) updateData.location = data.location || null;
      if (data.source !== undefined) updateData.source = data.source || null;
      if (data.notes !== undefined) updateData.notes = data.notes || null;

      if (data.newCompanyName && data.newCompanyName.trim().length > 0) {
        const company = await findOrCreateCompanyByName(tx, data.newCompanyName);
        updateData.company = { connect: { id: company.id } };
      } else if (data.companyId !== undefined) {
        updateData.company = data.companyId ? { connect: { id: data.companyId } } : { disconnect: true };
      }

      return tx.contact.update({
        where: { id: req.params.id },
        data: updateData,
        include: {
          company: true,
          outreaches: {
            include: { company: { select: { id: true, name: true } } },
            orderBy: { lastActivityAt: 'desc' },
          },
          emailMessages: { orderBy: { createdAt: 'desc' } },
          followUps: { orderBy: { dueAt: 'asc' } },
        },
      });
    });

    res.json(updated);
  })
);

// DELETE /api/contacts/:id
contactsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    await prisma.contact.delete({ where: { id: req.params.id } });
    res.status(204).send();
  })
);
