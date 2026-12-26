import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../config.js';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import {
  extractTextFromResumeFile,
  parseCandidateProfile,
  type CandidateProfile,
} from '../services/resumeParser.js';

export const resumesRouter = Router();

const ALLOWED_EXTS = new Set(['.pdf', '.docx']);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(config.resumeStorageDir, { recursive: true });
    cb(null, config.resumeStorageDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeBase = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 50);
    cb(null, `${safeBase || 'resume'}_${Date.now()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      cb(new HttpError(400, 'Only PDF and DOCX resume files are supported.'));
      return;
    }
    cb(null, true);
  },
});

const resumeSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  fileName: z.string().trim().min(1, 'File name is required'),
  filePath: z.string().trim().min(1, 'Local file path is required'),
  mimeType: z.string().trim().optional(),
  sizeBytes: z.number().int().nonnegative().optional().nullable(),
  version: z.string().trim().optional().nullable(),
  targetRole: z.string().trim().optional().nullable(),
  isDefault: z.boolean().optional(),
  notes: z.string().trim().optional().nullable(),
});

const profileUpdateSchema = z.object({
  fullName: z.string().trim().optional().nullable(),
  email: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  location: z.string().trim().optional().nullable(),
  targetRole: z.string().trim().optional().nullable(),
  education: z.array(z.string()).optional(),
  technicalSkills: z.array(z.string()).optional(),
  programmingLanguages: z.array(z.string()).optional(),
  frameworksTools: z.array(z.string()).optional(),
  experience: z.array(z.string()).optional(),
  internships: z.array(z.string()).optional(),
  projects: z.array(z.string()).optional(),
  certifications: z.array(z.string()).optional(),
  achievements: z.array(z.string()).optional(),
  keywords: z.array(z.string()).optional(),
});

const patchResumeSchema = z.object({
  name: z.string().trim().min(1).optional(),
  targetRole: z.string().trim().optional().nullable(),
  version: z.string().trim().optional().nullable(),
  isDefault: z.boolean().optional(),
  notes: z.string().trim().optional().nullable(),
  profile: profileUpdateSchema.optional(),
});

function serializeResume<T extends { extractedProfileJson: string | null }>(row: T) {
  let profile: CandidateProfile | null = null;
  if (row.extractedProfileJson) {
    try {
      profile = JSON.parse(row.extractedProfileJson) as CandidateProfile;
    } catch {
      profile = null;
    }
  }
  return { ...row, profile };
}

resumesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const items = await prisma.resume.findMany({
      include: { _count: { select: { outreaches: true, matches: true } } },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    });
    res.json(items.map(serializeResume));
  })
);

resumesRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const item = await prisma.resume.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { outreaches: true, matches: true } } },
    });
    if (!item) throw new HttpError(404, 'Resume not found.');
    res.json(serializeResume(item));
  })
);

// POST /api/resumes/upload — upload PDF/DOCX, extract & structure profile locally
resumesRouter.post(
  '/upload',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw new HttpError(400, 'Please upload a PDF or DOCX file.');

    const targetRole =
      typeof req.body?.targetRole === 'string' ? req.body.targetRole.trim() || null : null;
    const displayName =
      typeof req.body?.name === 'string' && req.body.name.trim().length > 0
        ? req.body.name.trim()
        : path.basename(file.originalname, path.extname(file.originalname));

    let rawText = '';
    try {
      rawText = await extractTextFromResumeFile(file.path);
    } catch (err) {
      if (fs.existsSync(file.path)) {
        fs.unlinkSync(file.path);
      }
      throw new HttpError(
        400,
        `Failed to parse resume file: ${err instanceof Error ? err.message : 'unreadable document'}`
      );
    }

    if (!rawText || rawText.trim().length === 0) {
      if (fs.existsSync(file.path)) {
        fs.unlinkSync(file.path);
      }
      throw new HttpError(400, 'Failed to parse resume file: no readable text extracted.');
    }

    const parsedProfile = parseCandidateProfile(rawText, displayName);
    if (targetRole) parsedProfile.targetRole = targetRole;

    let created;
    try {
      const existingCount = await prisma.resume.count();
      created = await prisma.resume.create({
        data: {
          name: displayName,
          fileName: path.basename(file.originalname),
          filePath: path.resolve(file.path),
          mimeType:
            path.extname(file.originalname).toLowerCase() === '.docx'
              ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
              : 'application/pdf',
          sizeBytes: file.size,
          targetRole,
          isDefault: existingCount === 0,
          rawText,
          extractedProfileJson: JSON.stringify(parsedProfile),
        },
        include: { _count: { select: { outreaches: true, matches: true } } },
      });
    } catch (err) {
      if (fs.existsSync(file.path)) {
        fs.unlinkSync(file.path);
      }
      throw err;
    }

    res.status(201).json(serializeResume(created));
  })
);

// POST /api/resumes — metadata reference creation (preserved from Phase 1)
resumesRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    const data = resumeSchema.parse(req.body);
    const storageRoot = path.resolve(config.resumeStorageDir);
    const resolvedPath = path.resolve(data.filePath);
    const rel = path.relative(storageRoot, resolvedPath);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new HttpError(
        400,
        'Resume filePath must reside inside the configured local resume storage directory.'
      );
    }
    const created = await prisma.resume.create({
      data: {
        name: data.name,
        fileName: path.basename(data.fileName),
        filePath: resolvedPath,
        mimeType: data.mimeType ?? 'application/pdf',
        sizeBytes: data.sizeBytes ?? null,
        version: data.version ?? null,
        targetRole: data.targetRole ?? null,
        isDefault: data.isDefault ?? false,
        notes: data.notes ?? null,
      },
    });
    res.status(201).json(serializeResume(created));
  })
);

// PATCH /api/resumes/:id — edit metadata and extracted candidate profile
resumesRouter.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const data = patchResumeSchema.parse(req.body);
    const existing = await prisma.resume.findUnique({ where: { id: req.params.id } });
    if (!existing) throw new HttpError(404, 'Resume not found.');

    let nextProfileJson = existing.extractedProfileJson;
    if (data.profile) {
      const current: CandidateProfile = existing.extractedProfileJson
        ? (JSON.parse(existing.extractedProfileJson) as CandidateProfile)
        : {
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
      const merged: CandidateProfile = {
        ...current,
        ...data.profile,
        ...(data.targetRole !== undefined ? { targetRole: data.targetRole } : {}),
      };
      nextProfileJson = JSON.stringify(merged);
    } else if (data.targetRole !== undefined && existing.extractedProfileJson) {
      const current = JSON.parse(existing.extractedProfileJson) as CandidateProfile;
      current.targetRole = data.targetRole;
      nextProfileJson = JSON.stringify(current);
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.resume.updateMany({ data: { isDefault: false } });
      }
      return tx.resume.update({
        where: { id: req.params.id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.targetRole !== undefined ? { targetRole: data.targetRole } : {}),
          ...(data.version !== undefined ? { version: data.version } : {}),
          ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
          extractedProfileJson: nextProfileJson,
        },
        include: { _count: { select: { outreaches: true, matches: true } } },
      });
    });

    res.json(serializeResume(updated));
  })
);

resumesRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const existing = await prisma.resume.findUnique({ where: { id: req.params.id } });
    if (existing) {
      await prisma.resume.delete({ where: { id: req.params.id } });
      try {
        const storageRoot = path.resolve(config.resumeStorageDir);
        const resolved = path.resolve(existing.filePath);
        const rel = path.relative(storageRoot, resolved);
        if (!rel.startsWith('..') && !path.isAbsolute(rel) && fs.existsSync(resolved)) {
          fs.unlinkSync(resolved);
        }
      } catch {
        // Best-effort local file cleanup
      }
    }
    res.status(204).send();
  })
);
