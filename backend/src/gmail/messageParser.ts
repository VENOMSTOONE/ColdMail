import type { gmail_v1 } from 'googleapis';

export interface ParsedGmailMessage {
  id: string;
  threadId: string;
  labelIds: string[];
  fromEmail: string;
  fromRaw: string;
  toEmail: string;
  subject: string;
  inReplyTo: string | null;
  references: string[];
  rfcMessageId: string | null;
  receivedAt: Date;
  bodyText: string;
  snippet: string;
  isSpamOrTrash: boolean;
}

export function extractEmailAddress(raw: string): string {
  const angleMatch = raw.match(/<([^>]+)>/);
  const candidate = angleMatch ? angleMatch[1] : raw;
  return candidate.trim().toLowerCase();
}

function getHeader(
  headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
  name: string
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  return headers.find((h) => h.name?.toLowerCase() === target)?.value?.trim() ?? '';
}

function decodeBase64Url(data: string): string {
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf8');
}

function htmlToPlainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractBodyFromPart(part: gmail_v1.Schema$MessagePart | undefined): {
  plain: string | null;
  html: string | null;
} {
  if (!part) return { plain: null, html: null };

  // Never download attachment payloads
  if (part.filename && part.filename.length > 0 && part.body?.attachmentId) {
    return { plain: null, html: null };
  }

  let plain: string | null = null;
  let html: string | null = null;

  if (part.mimeType === 'text/plain' && part.body?.data) {
    plain = decodeBase64Url(part.body.data).trim();
  } else if (part.mimeType === 'text/html' && part.body?.data) {
    html = decodeBase64Url(part.body.data);
  }

  if (part.parts && part.parts.length > 0) {
    for (const child of part.parts) {
      const extracted = extractBodyFromPart(child);
      if (!plain && extracted.plain) plain = extracted.plain;
      if (!html && extracted.html) html = extracted.html;
    }
  }

  return { plain, html };
}

export function parseGmailMessage(msg: gmail_v1.Schema$Message): ParsedGmailMessage | null {
  if (!msg.id || !msg.threadId) return null;

  const headers = msg.payload?.headers;
  const labelIds = msg.labelIds ?? [];
  const isSpamOrTrash = labelIds.includes('SPAM') || labelIds.includes('TRASH');

  const fromRaw = getHeader(headers, 'From');
  const fromEmail = extractEmailAddress(fromRaw);
  const toRaw = getHeader(headers, 'To');
  const toEmail = extractEmailAddress(toRaw);
  const subject = getHeader(headers, 'Subject') || '(No subject)';
  const inReplyToRaw = getHeader(headers, 'In-Reply-To');
  const inReplyTo = inReplyToRaw ? inReplyToRaw.replace(/[<>]/g, '').trim() : null;
  const refsRaw = getHeader(headers, 'References');
  const references = refsRaw
    ? refsRaw
        .split(/\s+/)
        .map((r) => r.replace(/[<>]/g, '').trim())
        .filter(Boolean)
    : [];
  const rfcMessageIdRaw = getHeader(headers, 'Message-ID');
  const rfcMessageId = rfcMessageIdRaw ? rfcMessageIdRaw.replace(/[<>]/g, '').trim() : null;

  const internalDateMs = msg.internalDate ? Number(msg.internalDate) : NaN;
  const headerDate = getHeader(headers, 'Date');
  const receivedAt = Number.isFinite(internalDateMs)
    ? new Date(internalDateMs)
    : headerDate
      ? new Date(headerDate)
      : new Date();

  const { plain, html } = extractBodyFromPart(msg.payload);
  const bodyText = plain ?? (html ? htmlToPlainText(html) : (msg.snippet ?? '').trim());
  const snippet = (msg.snippet ?? bodyText.slice(0, 140)).trim();

  return {
    id: msg.id,
    threadId: msg.threadId,
    labelIds,
    fromEmail,
    fromRaw,
    toEmail,
    subject,
    inReplyTo,
    references,
    rfcMessageId,
    receivedAt: Number.isNaN(receivedAt.getTime()) ? new Date() : receivedAt,
    bodyText,
    snippet,
    isSpamOrTrash,
  };
}
