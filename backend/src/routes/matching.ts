import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import {
  isValidContactEmail,
  scoreContactAgainstProfile,
} from '../services/contactMatcher.js';
import { generatePersonalizedDraft } from '../services/emailGenerator.js';
import type { CandidateProfile } from '../services/resumeParser.js';

export const matchingRouter = Router();

function parseProfile(json: string | null): CandidateProfile {
  if (!json) {
    return {
      fullName: null,
      email: null,
      phone: null,
      location: null,
      targetRole: null,
      education: [],
      technicalSkills: [],
      programmingLanguages: [],
      frameworksTools: [],
      experience: [],
      internships: [],
      projects: [],
      certifications: [],
      achievements: [],
      keywords: [],
    };
  }
  return JSON.parse(json) as CandidateProfile;
}

function escapeCsvCell(v: string | number | null | undefined): string {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function recalculateRanksForResume(resumeId: string) {
  const matches = await prisma.contactMatch.findMany({
    where: { resumeId },
    orderBy: [{ excluded: 'asc' }, { score: 'desc' }, { computedAt: 'desc' }],
    select: { id: true, excluded: true },
  });

  let rank = 1;
  const updates = matches.map((m) => {
    const nextRank = !m.excluded && rank <= 100 ? rank++ : null;
    return prisma.contactMatch.update({
      where: { id: m.id },
      data: { rank: nextRank },
    });
  });

  if (updates.length > 0) {
    await prisma.$transaction(updates);
  }
}

// POST /api/matching/analyze — score all eligible contacts against a resume and rank Top 100
matchingRouter.post(
  '/analyze',
  asyncHandler(async (req, res) => {
    const schema = z.object({ resumeId: z.string().min(1, 'Resume ID is required') });
    const { resumeId } = schema.parse(req.body);

    const resume = await prisma.resume.findUnique({ where: { id: resumeId } });
    if (!resume) throw new HttpError(404, 'Resume not found.');

    const profile = parseProfile(resume.extractedProfileJson);
    if (resume.targetRole && !profile.targetRole) {
      profile.targetRole = resume.targetRole;
    }

    const contacts = await prisma.contact.findMany({
      include: {
        company: {
          select: { id: true, name: true, industry: true, notes: true },
        },
      },
    });

    const eligible = contacts.filter((c) => isValidContactEmail(c.email));

    const existingMatches = await prisma.contactMatch.findMany({
      where: { resumeId },
      select: { contactId: true, excluded: true },
    });
    const excludedMap = new Map(existingMatches.map((m) => [m.contactId, m.excluded]));

    const scored = eligible.map((contact) => ({
      result: scoreContactAgainstProfile(contact, profile),
      excluded: excludedMap.get(contact.id) ?? false,
    }));

    const now = new Date();
    const ops = scored.map(({ result, excluded }) =>
      prisma.contactMatch.upsert({
        where: { resumeId_contactId: { resumeId, contactId: result.contactId } },
        create: {
          resumeId,
          contactId: result.contactId,
          score: result.score,
          category: result.category,
          excluded,
          reasonsJson: JSON.stringify(result.reasons),
          matchedSkillsJson: JSON.stringify(result.matchedSkills),
          uncertaintiesJson: JSON.stringify(result.uncertainties),
          breakdownJson: JSON.stringify(result.breakdown),
          computedAt: now,
        },
        update: {
          score: result.score,
          category: result.category,
          reasonsJson: JSON.stringify(result.reasons),
          matchedSkillsJson: JSON.stringify(result.matchedSkills),
          uncertaintiesJson: JSON.stringify(result.uncertainties),
          breakdownJson: JSON.stringify(result.breakdown),
          computedAt: now,
        },
      })
    );

    // Chunk upserts so thousands of contacts execute smoothly on SQLite
    const CHUNK = 100;
    for (let i = 0; i < ops.length; i += CHUNK) {
      await prisma.$transaction(ops.slice(i, i + CHUNK));
    }

    await recalculateRanksForResume(resumeId);

    const summary = { strong: 0, good: 0, moderate: 0, weak: 0 };
    for (const s of scored) {
      if (s.excluded) continue;
      if (s.result.category === 'STRONG') summary.strong += 1;
      else if (s.result.category === 'GOOD') summary.good += 1;
      else if (s.result.category === 'MODERATE') summary.moderate += 1;
      else summary.weak += 1;
    }

    res.json({
      resumeId,
      totalAnalyzed: eligible.length,
      skippedInvalidEmails: contacts.length - eligible.length,
      topCount: Math.min(100, scored.filter((s) => !s.excluded).length),
      ...summary,
    });
  })
);

// GET /api/matching/top — ranked contacts with filters & draft status
matchingRouter.get(
  '/top',
  asyncHandler(async (req, res) => {
    const resumeId = typeof req.query.resumeId === 'string' ? req.query.resumeId.trim() : '';
    const minScore = Number(req.query.minScore ?? 0);
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const companyId = typeof req.query.companyId === 'string' ? req.query.companyId.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const emailStatus = typeof req.query.emailStatus === 'string' ? req.query.emailStatus.trim() : '';
    const includeExcluded = req.query.includeExcluded === 'true';

    let resolvedResumeId = resumeId;
    if (!resolvedResumeId) {
      const def = await prisma.resume.findFirst({ orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }] });
      resolvedResumeId = def?.id ?? '';
    }
    if (!resolvedResumeId) {
      res.json({ resumeId: null, items: [], total: 0 });
      return;
    }

    const rows = await prisma.contactMatch.findMany({
      where: {
        resumeId: resolvedResumeId,
        ...(includeExcluded ? {} : { excluded: false }),
        ...(Number.isFinite(minScore) && minScore > 0 ? { score: { gte: minScore } } : {}),
        ...(category ? { category } : {}),
      },
      include: {
        contact: {
          include: {
            company: { select: { id: true, name: true, industry: true } },
            outreaches: {
              orderBy: { lastActivityAt: 'desc' },
              take: 1,
              select: {
                id: true,
                status: true,
                emailSubject: true,
                emailBody: true,
                sentAt: true,
                repliedAt: true,
              },
            },
          },
        },
      },
      orderBy: [{ excluded: 'asc' }, { score: 'desc' }],
      take: 100,
    });

    const items = rows
      .map((r) => {
        const latestOutreach = r.contact.outreaches[0] ?? null;
        const derivedEmailStatus = latestOutreach
          ? latestOutreach.status
          : 'NOT_DRAFTED';
        return {
          id: r.id,
          resumeId: r.resumeId,
          contactId: r.contactId,
          rank: r.rank,
          score: r.score,
          category: r.category,
          excluded: r.excluded,
          reasons: JSON.parse(r.reasonsJson) as string[],
          matchedSkills: JSON.parse(r.matchedSkillsJson) as string[],
          uncertainties: JSON.parse(r.uncertaintiesJson) as string[],
          breakdown: JSON.parse(r.breakdownJson),
          computedAt: r.computedAt,
          emailStatus: derivedEmailStatus,
          latestOutreach,
          contact: {
            id: r.contact.id,
            firstName: r.contact.firstName,
            lastName: r.contact.lastName,
            email: r.contact.email,
            title: r.contact.title,
            department: r.contact.department,
            industry: r.contact.industry ?? r.contact.company?.industry ?? null,
            company: r.contact.company,
          },
        };
      })
      .filter((item) => {
        if (companyId && item.contact.company?.id !== companyId) return false;
        if (emailStatus && item.emailStatus !== emailStatus) return false;
        if (!q) return true;
        const name = `${item.contact.firstName} ${item.contact.lastName ?? ''}`.toLowerCase();
        return (
          name.includes(q) ||
          item.contact.email.toLowerCase().includes(q) ||
          (item.contact.title ?? '').toLowerCase().includes(q) ||
          (item.contact.company?.name ?? '').toLowerCase().includes(q)
        );
      });

    res.json({
      resumeId: resolvedResumeId,
      items,
      total: items.length,
    });
  })
);

// PATCH /api/matching/:id/exclude
matchingRouter.patch(
  '/:id/exclude',
  asyncHandler(async (req, res) => {
    const schema = z.object({ excluded: z.boolean() });
    const { excluded } = schema.parse(req.body);
    const updated = await prisma.contactMatch.update({
      where: { id: req.params.id },
      data: { excluded },
    });
    await recalculateRanksForResume(updated.resumeId);
    res.json(updated);
  })
);

// POST /api/matching/generate-drafts — generates one unique grounded draft per selected contact
matchingRouter.post(
  '/generate-drafts',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      resumeId: z.string().min(1),
      contactIds: z.array(z.string().min(1)).min(1).max(100),
      regenerate: z.boolean().optional(),
    });
    const { resumeId, contactIds, regenerate } = schema.parse(req.body);

    const [resume, settings] = await Promise.all([
      prisma.resume.findUnique({ where: { id: resumeId } }),
      prisma.appSettings.findUnique({ where: { id: 'default' } }),
    ]);
    if (!resume) throw new HttpError(404, 'Resume not found.');

    const profile = parseProfile(resume.extractedProfileJson);
    if (resume.targetRole && !profile.targetRole) {
      profile.targetRole = resume.targetRole;
    }

    const matches = await prisma.contactMatch.findMany({
      where: { resumeId, contactId: { in: contactIds } },
      include: {
        contact: {
          include: { company: { select: { id: true, name: true } } },
        },
      },
    });

    const drafts: Array<{ contactId: string; outreachId: string; subject: string; skipped?: boolean }> = [];

    for (const m of matches) {
      const existingOutreach = await prisma.outreach.findFirst({
        where: { contactId: m.contactId, resumeId },
        orderBy: { createdAt: 'desc' },
      });

      if (existingOutreach && existingOutreach.status === 'SENT') {
        drafts.push({
          contactId: m.contactId,
          outreachId: existingOutreach.id,
          subject: existingOutreach.emailSubject ?? '',
          skipped: true,
        });
        continue;
      }

      if (existingOutreach && existingOutreach.emailSubject && !regenerate) {
        drafts.push({
          contactId: m.contactId,
          outreachId: existingOutreach.id,
          subject: existingOutreach.emailSubject,
          skipped: true,
        });
        continue;
      }

      const generated = generatePersonalizedDraft({
        profile,
        contact: {
          firstName: m.contact.firstName,
          lastName: m.contact.lastName,
          title: m.contact.title,
          companyName: m.contact.company?.name ?? null,
        },
        matchReasons: JSON.parse(m.reasonsJson) as string[],
        matchedSkills: JSON.parse(m.matchedSkillsJson) as string[],
        resumeName: resume.name,
        senderName: settings?.senderFullName,
        senderEmail: settings?.senderEmail,
        signature: settings?.defaultSignature,
      });

      const saved = await prisma.$transaction(async (tx) => {
        const outreach = existingOutreach
          ? await tx.outreach.update({
              where: { id: existingOutreach.id },
              data: {
                emailSubject: generated.subject,
                emailBody: generated.body,
                lastActivityAt: new Date(),
              },
            })
          : await tx.outreach.create({
              data: {
                contactId: m.contactId,
                companyId: m.contact.companyId,
                resumeId,
                roleTitle: profile.targetRole ?? null,
                status: 'DRAFT',
                channel: 'EMAIL',
                emailSubject: generated.subject,
                emailBody: generated.body,
                notes: `Generated from Top 100 match (score ${m.score}/100, ${m.category}).`,
              },
            });

        await tx.emailMessage.create({
          data: {
            outreachId: outreach.id,
            contactId: m.contactId,
            direction: 'OUTBOUND',
            status: 'DRAFT',
            fromEmail: settings?.senderEmail?.trim() || 'local-user@coldmail.local',
            toEmail: m.contact.email,
            subject: generated.subject,
            bodyText: generated.body,
            snippet: generated.body.slice(0, 140),
          },
        });

        await tx.outreachActivity.create({
          data: {
            outreachId: outreach.id,
            contactId: m.contactId,
            type: 'EMAIL_DRAFTED',
            source: 'MANUAL',
            title: regenerate ? 'Personalized draft regenerated' : 'Personalized draft generated',
            description: `Subject: "${generated.subject}" (${generated.provider})`,
          },
        });

        return outreach;
      });

      drafts.push({
        contactId: m.contactId,
        outreachId: saved.id,
        subject: generated.subject,
      });
    }

    res.status(201).json({
      generatedCount: drafts.filter((d) => !d.skipped).length,
      skippedCount: drafts.filter((d) => d.skipped).length,
      drafts,
    });
  })
);

// POST /api/matching/export-selected — CSV export of selected contacts
matchingRouter.post(
  '/export-selected',
  asyncHandler(async (req, res) => {
    const schema = z.object({
      resumeId: z.string().min(1),
      contactIds: z.array(z.string().min(1)).optional(),
    });
    const { resumeId, contactIds } = schema.parse(req.body);

    const rows = await prisma.contactMatch.findMany({
      where: {
        resumeId,
        excluded: false,
        ...(contactIds && contactIds.length > 0 ? { contactId: { in: contactIds } } : {}),
      },
      include: {
        contact: { include: { company: { select: { name: true, industry: true } } } },
      },
      orderBy: [{ rank: 'asc' }, { score: 'desc' }],
    });

    const header = ['Rank', 'Score', 'Category', 'Name', 'Email', 'Company', 'Designation', 'Industry', 'Reasons'].join(',');
    const lines = rows.map((r) =>
      [
        r.rank ?? '',
        r.score,
        r.category,
        `${r.contact.firstName} ${r.contact.lastName ?? ''}`.trim(),
        r.contact.email,
        r.contact.company?.name ?? '',
        r.contact.title ?? '',
        r.contact.industry ?? r.contact.company?.industry ?? '',
        (JSON.parse(r.reasonsJson) as string[]).join(' | '),
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="coldmail-top-matches.csv"');
    res.send([header, ...lines].join('\r\n'));
  })
);
