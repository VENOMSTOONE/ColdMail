import crypto from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/errorHandler.js';
import { computeFollowUpSuggestion } from '../lib/followUpRules.js';
import { buildMimeMessage } from './mime.js';
import { sendRawViaGmail } from './client.js';
import { getGmailConnectionStatus } from './oauth.js';

const PROTECTED_OUTREACH_STATUSES = new Set(['REPLIED', 'INTERVIEW', 'REJECTED', 'CLOSED']);

export interface SendEmailInput {
  contactId: string;
  outreachId?: string | null;
  templateId?: string | null;
  resumeIds?: string[];
  toEmail: string;
  subject: string;
  bodyText: string;
  bodyHtml?: string | null;
  clientRequestId?: string;
  confirmed: boolean;
}

function classifySendError(err: unknown): {
  ambiguous: boolean;
  statusCode: number;
  message: string;
} {
  const anyErr = err as { code?: number | string; response?: { status?: number }; message?: string };
  const status = typeof anyErr?.response?.status === 'number'
    ? anyErr.response.status
    : typeof anyErr?.code === 'number'
      ? anyErr.code
      : 0;
  const rawMessage = anyErr?.message ?? 'Unknown Gmail API error.';

  if (status === 429) {
    return {
      ambiguous: false,
      statusCode: 429,
      message: 'Gmail API rate limit exceeded. Please wait before retrying.',
    };
  }
  if (status === 401 || status === 403 || rawMessage.includes('invalid_grant')) {
    return {
      ambiguous: false,
      statusCode: 401,
      message: 'Gmail credentials expired or revoked. Please reconnect Gmail in Settings.',
    };
  }
  if (status >= 400 && status < 500) {
    return {
      ambiguous: false,
      statusCode: status,
      message: `Gmail rejected the email: ${rawMessage}`,
    };
  }

  // Network timeout, socket hangup, ECONNRESET, 5xx -> ambiguous!
  return {
    ambiguous: true,
    statusCode: 502,
    message:
      'Sending outcome is ambiguous due to a network or server error. Verify your Gmail Sent folder before retrying to avoid duplicates.',
  };
}

export async function sendEmailWithGmail(input: SendEmailInput) {
  if (!input.confirmed) {
    throw new HttpError(400, 'Explicit user confirmation is required before sending an email.');
  }

  const emailTrim = input.toEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
    throw new HttpError(400, 'A valid recipient email address is required.');
  }
  if (!input.subject.trim()) {
    throw new HttpError(400, 'Email subject is required.');
  }
  if (!input.bodyText.trim()) {
    throw new HttpError(400, 'Email body cannot be empty.');
  }

  const requestId = input.clientRequestId?.trim() || crypto.randomUUID();

  // Duplicate-send protection via idempotency key
  const existingByReq = await prisma.emailMessage.findUnique({
    where: { clientRequestId: requestId },
  });
  if (existingByReq) {
    if (existingByReq.status === 'SENT') {
      return {
        message: existingByReq,
        duplicatePrevented: true,
        followUpSuggestion: existingByReq.outreachId
          ? await computeFollowUpSuggestion(existingByReq.outreachId)
          : null,
      };
    }
    if (existingByReq.status === 'SENDING' || existingByReq.status === 'AMBIGUOUS') {
      throw new HttpError(
        409,
        'This email send request is already in progress or has an ambiguous status. Reconcile before retrying.'
      );
    }
  }

  const contact = await prisma.contact.findUnique({ where: { id: input.contactId } });
  if (!contact) throw new HttpError(404, 'Selected contact not found.');

  let resumes: Array<{ id: string; fileName: string; filePath: string; mimeType: string }> = [];
  if (input.resumeIds && input.resumeIds.length > 0) {
    resumes = await prisma.resume.findMany({
      where: { id: { in: input.resumeIds } },
      select: { id: true, fileName: true, filePath: true, mimeType: true },
    });
    if (resumes.length !== input.resumeIds.length) {
      throw new HttpError(404, 'One or more selected resume records were not found.');
    }
  }

  const statusInfo = await getGmailConnectionStatus();
  const senderAddress = statusInfo.accountEmail ?? 'me';

  // Validate and build MIME before marking SENDING
  const mime = buildMimeMessage({
    from: senderAddress,
    to: emailTrim,
    subject: input.subject.trim(),
    bodyText: input.bodyText,
    bodyHtml: input.bodyHtml ?? null,
    attachments: resumes.map((r) => ({
      fileName: r.fileName,
      filePath: r.filePath,
      mimeType: r.mimeType,
    })),
  });

  // Persist SENDING state prior to submitting to Gmail
  const pendingMsg = await prisma.emailMessage.upsert({
    where: { clientRequestId: requestId },
    create: {
      clientRequestId: requestId,
      contactId: contact.id,
      outreachId: input.outreachId || null,
      templateId: input.templateId || null,
      direction: 'OUTBOUND',
      status: 'SENDING',
      fromEmail: senderAddress,
      toEmail: emailTrim,
      subject: input.subject.trim(),
      bodyText: input.bodyText,
      bodyHtml: input.bodyHtml ?? null,
      snippet: input.bodyText.slice(0, 140),
      hasAttachments: mime.attachmentCount > 0,
    },
    update: {
      status: 'SENDING',
      errorMessage: null,
    },
  });

  try {
    const sent = await sendRawViaGmail(mime.raw);
    const sentAt = new Date();

    const finalized = await prisma.$transaction(async (tx) => {
      const updatedMsg = await tx.emailMessage.update({
        where: { id: pendingMsg.id },
        data: {
          status: 'SENT',
          fromEmail: sent.fromEmail || senderAddress,
          gmailMessageId: sent.id,
          gmailThreadId: sent.threadId,
          sentAt,
          errorMessage: null,
        },
      });

      if (input.outreachId) {
        const outreach = await tx.outreach.findUnique({ where: { id: input.outreachId } });
        if (outreach) {
          const shouldAdvance =
            !PROTECTED_OUTREACH_STATUSES.has(outreach.status) &&
            (outreach.status === 'DRAFT' || outreach.status === 'READY_TO_SEND');
          const nextStatus = shouldAdvance ? 'SENT' : outreach.status;

          await tx.outreach.update({
            where: { id: outreach.id },
            data: {
              status: nextStatus,
              sentAt: outreach.sentAt ?? sentAt,
              outreachDate: outreach.outreachDate ?? sentAt,
              emailSubject: input.subject.trim(),
              emailBody: input.bodyText,
              lastActivityAt: sentAt,
            },
          });

          await tx.outreachActivity.create({
            data: {
              outreachId: outreach.id,
              contactId: contact.id,
              type: 'EMAIL_SENT',
              source: 'GMAIL',
              fromStatus: outreach.status,
              toStatus: nextStatus,
              title: 'Email sent via Gmail API',
              description: `Sent "${input.subject.trim()}" to ${emailTrim}`,
              externalRef: sent.id,
            },
          });

          if (shouldAdvance) {
            await tx.outreachActivity.create({
              data: {
                outreachId: outreach.id,
                contactId: contact.id,
                type: 'STATUS_CHANGED',
                source: 'SYSTEM',
                fromStatus: outreach.status,
                toStatus: nextStatus,
                title: 'Status changed to Sent',
                description: 'Updated after confirmed Gmail API submission.',
              },
            });
          }
        }
      }

      if (input.templateId) {
        await tx.emailTemplate
          .update({
            where: { id: input.templateId },
            data: { usageCount: { increment: 1 } },
          })
          .catch(() => null);
      }

      return updatedMsg;
    });

    const followUpSuggestion = input.outreachId
      ? await computeFollowUpSuggestion(input.outreachId)
      : null;

    return {
      message: finalized,
      duplicatePrevented: false,
      followUpSuggestion,
    };
  } catch (err) {
    const classified = classifySendError(err);
    await prisma.emailMessage.update({
      where: { id: pendingMsg.id },
      data: {
        status: classified.ambiguous ? 'AMBIGUOUS' : 'FAILED',
        errorMessage: classified.message,
      },
    });
    throw new HttpError(classified.statusCode, classified.message);
  }
}
