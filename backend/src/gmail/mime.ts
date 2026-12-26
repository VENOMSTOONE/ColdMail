import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { HttpError } from '../middleware/errorHandler.js';

export const MAX_TOTAL_ATTACHMENT_BYTES = 18 * 1024 * 1024; // Safety ceiling below Gmail's 25 MB raw limit

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.doc', '.docx']);
const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export interface AttachmentInput {
  fileName: string;
  filePath: string;
  mimeType?: string | null;
}

export interface MimeEmailInput {
  from: string;
  to: string;
  subject: string;
  bodyText: string;
  bodyHtml?: string | null;
  attachments?: AttachmentInput[];
}

function sanitizeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToSafeHtml(text: string): string {
  const escaped = escapeHtml(text);
  const paragraphs = escaped
    .split(/\r?\n\r?\n/)
    .map((p) => `<p>${p.replace(/\r?\n/g, '<br>')}</p>`)
    .join('\n');
  return `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size: 14px; line-height: 1.5; color: #18181b;">${paragraphs}</div>`;
}

/**
 * Validates that an attachment resides strictly within the configured local
 * resume storage directory (prevents path traversal) and has an allowed type.
 */
export function validateAndReadAttachment(att: AttachmentInput): {
  fileName: string;
  mimeType: string;
  content: Buffer;
} {
  const storageRoot = path.resolve(config.resumeStorageDir);
  const resolvedPath = path.resolve(att.filePath);

  const relative = path.relative(storageRoot, resolvedPath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new HttpError(
      400,
      `Attachment path "${att.fileName}" is outside the allowed local resume storage directory.`
    );
  }

  const ext = path.extname(att.fileName || resolvedPath).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new HttpError(
      400,
      `Unsupported attachment type "${ext}". Only PDF, DOC, and DOCX files are allowed.`
    );
  }

  if (!fs.existsSync(resolvedPath)) {
    throw new HttpError(404, `Attachment file not found locally: ${att.fileName}`);
  }

  const content = fs.readFileSync(resolvedPath);
  const mimeType = MIME_BY_EXT[ext] ?? att.mimeType ?? 'application/octet-stream';
  const safeName = sanitizeHeader(path.basename(att.fileName || resolvedPath)).replace(/"/g, '');

  return { fileName: safeName, mimeType, content };
}

function encodeSubjectHeader(subject: string): string {
  const clean = sanitizeHeader(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function wrapBase64(b64: string): string {
  return b64.replace(/(.{76})/g, '$1\r\n');
}

export function buildMimeMessage(input: MimeEmailInput): {
  raw: string;
  attachmentCount: number;
  totalAttachmentBytes: number;
} {
  const from = sanitizeHeader(input.from);
  const to = sanitizeHeader(input.to);
  const subject = encodeSubjectHeader(input.subject);

  const loadedAttachments = (input.attachments ?? []).map(validateAndReadAttachment);
  const totalAttachmentBytes = loadedAttachments.reduce((acc, a) => acc + a.content.length, 0);
  if (totalAttachmentBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
    throw new HttpError(
      400,
      'Total attachment size exceeds the Gmail safety limit (18 MB decoded).'
    );
  }

  const htmlContent = input.bodyHtml
    ? input.bodyHtml
    : plainTextToSafeHtml(input.bodyText);

  const altBoundary = `----=_ColdMail_Alt_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const mixedBoundary = `----=_ColdMail_Mix_${Date.now()}_${Math.random().toString(16).slice(2)}`;

  const altParts = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(Buffer.from(input.bodyText, 'utf8').toString('base64')),
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(Buffer.from(htmlContent, 'utf8').toString('base64')),
    `--${altBoundary}--`,
  ];

  let mimeLines: string[];

  if (loadedAttachments.length === 0) {
    mimeLines = [
      `From: ${from}`,
      `To: ${to}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      '',
      ...altParts,
    ];
  } else {
    mimeLines = [
      `From: ${from}`,
      `To: ${to}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
      '',
      `--${mixedBoundary}`,
      `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      '',
      ...altParts,
    ];

    for (const att of loadedAttachments) {
      mimeLines.push(
        `--${mixedBoundary}`,
        `Content-Type: ${att.mimeType}; name="${att.fileName}"`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: attachment; filename="${att.fileName}"`,
        '',
        wrapBase64(att.content.toString('base64'))
      );
    }

    mimeLines.push(`--${mixedBoundary}--`);
  }

  const rawBuffer = Buffer.from(mimeLines.join('\r\n'), 'utf8');
  const raw = rawBuffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  return {
    raw,
    attachmentCount: loadedAttachments.length,
    totalAttachmentBytes,
  };
}
