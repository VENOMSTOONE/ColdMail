import { prisma } from '../lib/prisma.js';
import { cancelActiveFollowUpsForOutreach } from '../lib/followUpRules.js';
import {
  getGmailMessage,
  getGmailProfile,
  hasTestTransport,
  listGmailHistory,
  listGmailMessages,
} from './client.js';
import { parseGmailMessage } from './messageParser.js';
import { getGmailConnectionStatus } from './oauth.js';

const DEFAULT_SYNC_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes
const MAX_MESSAGES_PER_PASS = 50;
const FALLBACK_QUERY = 'in:inbox -in:spam -in:trash newer_than:7d';
const PROTECTED_REPLY_STATUSES = new Set(['INTERVIEW', 'REJECTED', 'CLOSED']);

// Backoff state for quota/rate-limit errors (ms)
const INITIAL_BACKOFF_MS = 60 * 1000;
const MAX_BACKOFF_MS = 5 * 60 * 1000;

let isSyncRunning = false;
let workerTimer: NodeJS.Timeout | null = null;
let quotaBackoffUntil = 0;
let consecutiveQuotaErrors = 0;

export function resetQuotaBackoffForTests(): void {
  quotaBackoffUntil = 0;
  consecutiveQuotaErrors = 0;
}

export interface SyncRunResult {
  skipped: boolean;
  reason?: string;
  initialCheckpointOnly?: boolean;
  messagesProcessed: number;
  repliesDetected: number;
  usedFallback: boolean;
  truncated?: boolean;
  historyId: string | null;
}

function isInvalidHistoryError(err: unknown): boolean {
  const e = err as { code?: number; response?: { status?: number }; message?: string };
  return (
    e?.code === 404 ||
    e?.response?.status === 404 ||
    (typeof e?.message === 'string' && /historyId|notFound|404/i.test(e.message))
  );
}

export function isQuotaError(err: unknown): boolean {
  const e = err as { code?: number; response?: { status?: number }; message?: string };
  return (
    e?.code === 429 ||
    e?.response?.status === 429 ||
    (typeof e?.message === 'string' && /quota exceeded|rate limit|units per minute|too many requests/i.test(e.message))
  );
}

/**
 * Matches an incoming message to an existing outbound EmailMessage strictly via:
 *  1. Gmail threadId
 *  2. In-Reply-To / References headers matching known gmailMessageId
 * Validates the actual sender email against the associated HR contact.
 * Never matches by subject similarity.
 */
async function matchIncomingReply(parsed: {
  threadId: string;
  inReplyTo: string | null;
  references: string[];
  fromEmail: string;
}) {
  // 1. Primary: exact Gmail thread ID match
  let outbound = await prisma.emailMessage.findFirst({
    where: {
      direction: 'OUTBOUND',
      gmailThreadId: parsed.threadId,
    },
    include: {
      contact: { select: { id: true, email: true } },
      outreach: { select: { id: true, status: true, repliedAt: true } },
    },
    orderBy: { sentAt: 'desc' },
  });

  // 2. Secondary: In-Reply-To / References matching stored gmailMessageId
  if (!outbound) {
    const refIds = [parsed.inReplyTo, ...parsed.references].filter(
      (id): id is string => Boolean(id)
    );
    if (refIds.length > 0) {
      outbound = await prisma.emailMessage.findFirst({
        where: {
          direction: 'OUTBOUND',
          gmailMessageId: { in: refIds },
        },
        include: {
          contact: { select: { id: true, email: true } },
          outreach: { select: { id: true, status: true, repliedAt: true } },
        },
        orderBy: { sentAt: 'desc' },
      });
    }
  }

  if (!outbound) return null;

  // Sender validation: sender must match associated HR contact email
  const expectedSender = outbound.contact.email.trim().toLowerCase();
  if (parsed.fromEmail !== expectedSender) {
    return null;
  }

  return outbound;
}

async function listRecentMessageIds(maxToCollect: number): Promise<{
  ids: string[];
  truncated: boolean;
}> {
  const collected = new Set<string>();
  let pageToken: string | undefined;
  let truncated = false;

  do {
    const remaining = maxToCollect - collected.size;
    if (remaining <= 0) {
      truncated = true;
      break;
    }

    const page = await listGmailMessages({
      q: FALLBACK_QUERY,
      pageToken,
      maxResults: Math.min(remaining, MAX_MESSAGES_PER_PASS),
    });

    for (const id of page.messageIds) {
      if (collected.size >= maxToCollect) {
        truncated = true;
        break;
      }
      collected.add(id);
    }

    pageToken = page.nextPageToken ?? undefined;
    if (pageToken && collected.size >= maxToCollect) {
      truncated = true;
      break;
    }
  } while (pageToken);

  return { ids: Array.from(collected), truncated };
}

export async function runGmailSync(): Promise<SyncRunResult> {
  if (isSyncRunning) {
    return {
      skipped: true,
      reason: 'Sync already in progress.',
      messagesProcessed: 0,
      repliesDetected: 0,
      usedFallback: false,
      historyId: null,
    };
  }

  if (Date.now() < quotaBackoffUntil) {
    const waitSec = Math.ceil((quotaBackoffUntil - Date.now()) / 1000);
    return {
      skipped: true,
      reason: `Gmail API quota backoff active. Retrying in ${waitSec}s.`,
      messagesProcessed: 0,
      repliesDetected: 0,
      usedFallback: false,
      historyId: null,
    };
  }

  const testing = hasTestTransport();
  if (!testing) {
    const status = await getGmailConnectionStatus();
    if (!status.connected) {
      return {
        skipped: true,
        reason: 'Gmail account is not connected.',
        messagesProcessed: 0,
        repliesDetected: 0,
        usedFallback: false,
        historyId: null,
      };
    }
    if (!status.hasReadPermission) {
      return {
        skipped: true,
        reason: 'Gmail read permission (gmail.readonly) is required. Reconnect Gmail in Settings.',
        messagesProcessed: 0,
        repliesDetected: 0,
        usedFallback: false,
        historyId: null,
      };
    }
  }

  isSyncRunning = true;
  const attemptAt = new Date();
  let syncAccountEmail: string | null = null;
  let usedFallback = false;
  let truncated = false;
  let messagesProcessed = 0;
  let repliesDetected = 0;

  try {
    const profile = await getGmailProfile();
    syncAccountEmail = profile.emailAddress.toLowerCase();

    const syncRecord = await prisma.gmailSync.upsert({
      where: { accountEmail: syncAccountEmail },
      create: {
        accountEmail: syncAccountEmail,
        syncStatus: 'SYNCING',
        isEnabled: true,
        lastAttemptAt: attemptAt,
      },
      update: {
        syncStatus: 'SYNCING',
        lastAttemptAt: attemptAt,
        lastError: null,
      },
    });

    // 1. Initial sync with no checkpoint and zero tracked outbound threads:
    //    Record baseline historyId and finish as IDLE without scanning the inbox.
    if (!syncRecord.historyId) {
      const trackedOutboundCount = await prisma.emailMessage.count({
        where: {
          direction: 'OUTBOUND',
          gmailThreadId: { not: null },
        },
      });

      if (trackedOutboundCount === 0) {
        quotaBackoffUntil = 0;
        consecutiveQuotaErrors = 0;

        await prisma.gmailSync.update({
          where: { accountEmail: syncAccountEmail },
          data: {
            syncStatus: 'IDLE',
            historyId: profile.historyId,
            lastSyncAt: new Date(),
            lastAttemptAt: attemptAt,
            lastError: null,
          },
        });

        return {
          skipped: false,
          initialCheckpointOnly: true,
          messagesProcessed: 0,
          repliesDetected: 0,
          usedFallback: false,
          truncated: false,
          historyId: profile.historyId,
        };
      }
    }

    const messageIds = new Set<string>();
    let candidateHistoryId: string | null = profile.historyId;

    if (syncRecord.historyId) {
      try {
        let pageToken: string | undefined;
        do {
          const page = await listGmailHistory({
            startHistoryId: syncRecord.historyId,
            pageToken,
          });
          for (const id of page.messageIds) {
            if (messageIds.size >= MAX_MESSAGES_PER_PASS) {
              truncated = true;
              break;
            }
            messageIds.add(id);
          }
          if (page.historyId) candidateHistoryId = page.historyId;
          pageToken = page.nextPageToken ?? undefined;
          if (pageToken && messageIds.size >= MAX_MESSAGES_PER_PASS) {
            truncated = true;
            break;
          }
        } while (pageToken);
      } catch (err) {
        if (isInvalidHistoryError(err)) {
          usedFallback = true;
          const recent = await listRecentMessageIds(MAX_MESSAGES_PER_PASS);
          for (const id of recent.ids) messageIds.add(id);
          truncated = recent.truncated;
        } else {
          throw err;
        }
      }
    } else {
      usedFallback = true;
      const recent = await listRecentMessageIds(MAX_MESSAGES_PER_PASS);
      for (const id of recent.ids) messageIds.add(id);
      truncated = recent.truncated;
    }

    // Track already-seen IDs before calling messages.get
    const idList = Array.from(messageIds);
    const existingRows =
      idList.length > 0
        ? await prisma.emailMessage.findMany({
            where: { gmailMessageId: { in: idList } },
            select: { gmailMessageId: true },
          })
        : [];
    const existingIds = new Set(
      existingRows.map((r) => r.gmailMessageId).filter((id): id is string => Boolean(id))
    );

    let processedUpToCap = 0;

    for (const msgId of idList) {
      if (existingIds.has(msgId)) continue;
      if (processedUpToCap >= MAX_MESSAGES_PER_PASS) {
        truncated = true;
        break;
      }

      const rawMsg = await getGmailMessage(msgId);
      messagesProcessed += 1;
      processedUpToCap += 1;

      const parsed = parseGmailMessage(rawMsg);
      if (!parsed) continue;

      // Ignore spam/trash & messages sent by the connected account itself
      if (parsed.isSpamOrTrash) continue;
      if (parsed.fromEmail === syncAccountEmail) continue;

      const matched = await matchIncomingReply(parsed);
      if (!matched) continue;

      // Transactional, idempotent reply persistence + outreach update + follow-up cancel
      await prisma.$transaction(async (tx) => {
        const dupInside = await tx.emailMessage.findUnique({
          where: { gmailMessageId: parsed.id },
          select: { id: true },
        });
        if (dupInside) return;

        await tx.emailMessage.create({
          data: {
            contactId: matched.contactId,
            outreachId: matched.outreachId,
            gmailMessageId: parsed.id,
            gmailThreadId: parsed.threadId,
            direction: 'INBOUND',
            status: 'RECEIVED',
            fromEmail: parsed.fromEmail,
            toEmail: parsed.toEmail || syncAccountEmail!,
            subject: parsed.subject,
            bodyText: parsed.bodyText,
            snippet: parsed.snippet,
            receivedAt: parsed.receivedAt,
            isRead: false,
            hasAttachments: false,
          },
        });

        if (matched.outreach) {
          const prevStatus = matched.outreach.status;
          const isProtected = PROTECTED_REPLY_STATUSES.has(prevStatus);
          const nextStatus = isProtected ? prevStatus : 'REPLIED';

          await tx.outreach.update({
            where: { id: matched.outreach.id },
            data: {
              status: nextStatus,
              repliedAt: matched.outreach.repliedAt ?? parsed.receivedAt,
              lastActivityAt: parsed.receivedAt,
            },
          });

          await tx.outreachActivity.create({
            data: {
              outreachId: matched.outreach.id,
              contactId: matched.contactId,
              type: 'INBOUND_REPLY_RECEIVED',
              source: 'GMAIL_SYNC',
              fromStatus: prevStatus,
              toStatus: nextStatus,
              title: 'Reply received from HR contact',
              description: `Received "${parsed.subject}" from ${parsed.fromEmail}`,
              externalRef: parsed.id,
            },
          });

          if (!isProtected && prevStatus !== 'REPLIED') {
            await tx.outreachActivity.create({
              data: {
                outreachId: matched.outreach.id,
                contactId: matched.contactId,
                type: 'STATUS_CHANGED',
                source: 'GMAIL_SYNC',
                fromStatus: prevStatus,
                toStatus: nextStatus,
                title: 'Status changed to Replied',
                description: 'Automatically updated after verified inbound Gmail reply.',
              },
            });
          }

          await cancelActiveFollowUpsForOutreach(
            tx,
            matched.outreach.id,
            matched.contactId,
            nextStatus === 'REPLIED' ? 'REPLIED' : prevStatus
          );
        }

        repliesDetected += 1;
      });
    }

    // Never advance checkpoint past unprocessed messages when truncated.
    const nextHistoryId = truncated
      ? syncRecord.historyId
      : (candidateHistoryId ?? syncRecord.historyId);

    quotaBackoffUntil = 0;
    consecutiveQuotaErrors = 0;

    await prisma.gmailSync.update({
      where: { accountEmail: syncAccountEmail },
      data: {
        syncStatus: 'IDLE',
        historyId: nextHistoryId,
        lastSyncAt: new Date(),
        lastAttemptAt: attemptAt,
        messagesSynced: { increment: messagesProcessed },
        lastError: null,
      },
    });

    return {
      skipped: false,
      messagesProcessed,
      repliesDetected,
      usedFallback,
      truncated,
      historyId: nextHistoryId,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Gmail sync failed.';

    if (isQuotaError(err)) {
      consecutiveQuotaErrors += 1;
      const delay = Math.min(
        INITIAL_BACKOFF_MS * Math.pow(2, consecutiveQuotaErrors - 1),
        MAX_BACKOFF_MS
      );
      quotaBackoffUntil = Date.now() + delay;
    }

    if (syncAccountEmail) {
      await prisma.gmailSync
        .update({
          where: { accountEmail: syncAccountEmail },
          data: {
            syncStatus: 'ERROR',
            lastError: message,
            lastAttemptAt: attemptAt,
          },
        })
        .catch(() => null);
    }
    throw err;
  } finally {
    isSyncRunning = false;
  }
}

export function startGmailSyncWorker(intervalMs = DEFAULT_SYNC_INTERVAL_MS): void {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    void runGmailSync().catch((err) => {
      console.warn('[ColdMail Gmail Sync]', err instanceof Error ? err.message : err);
    });
  }, intervalMs);
  workerTimer.unref();
}

export function stopGmailSyncWorker(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}
