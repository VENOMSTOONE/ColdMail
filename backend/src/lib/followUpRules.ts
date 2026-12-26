import { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

export const DEFAULT_TIMEZONE = 'Asia/Kolkata';
export const DEFAULT_INTERVALS = {
  followUpFirstDays: 4,
  followUpSecondDays: 5,
  followUpThirdDays: 7,
  timezone: DEFAULT_TIMEZONE,
};

export const TERMINAL_FOLLOW_UP_OUTREACH_STATUSES = new Set([
  'REPLIED',
  'INTERVIEW',
  'REJECTED',
  'CLOSED',
]);

export const DRAFT_OUTREACH_STATUSES = new Set(['DRAFT', 'READY_TO_SEND']);

export function getDateKeyInTz(date: Date, timeZone = DEFAULT_TIMEZONE): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: DEFAULT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  }
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export type FollowUpBucket = 'DUE_TODAY' | 'OVERDUE' | 'UPCOMING' | 'COMPLETED' | 'CANCELLED';

export function classifyFollowUp(
  followUp: { status: string; dueAt: Date },
  now: Date,
  timeZone = DEFAULT_TIMEZONE
): FollowUpBucket {
  if (followUp.status === 'COMPLETED') return 'COMPLETED';
  if (followUp.status === 'CANCELLED') return 'CANCELLED';

  const dueKey = getDateKeyInTz(followUp.dueAt, timeZone);
  const todayKey = getDateKeyInTz(now, timeZone);

  if (dueKey < todayKey) return 'OVERDUE';
  if (dueKey === todayKey) return 'DUE_TODAY';
  return 'UPCOMING';
}

export async function getOrCreateAppSettings(
  client: Prisma.TransactionClient | typeof prisma = prisma
) {
  const existing = await client.appSettings.findUnique({ where: { id: 'default' } });
  if (existing) return existing;
  return client.appSettings.create({
    data: {
      id: 'default',
      ...DEFAULT_INTERVALS,
    },
  });
}

export function getIntervalDaysForSequence(
  sequenceNumber: number,
  settings: { followUpFirstDays: number; followUpSecondDays: number; followUpThirdDays: number }
): number {
  if (sequenceNumber <= 1) return settings.followUpFirstDays;
  if (sequenceNumber === 2) return settings.followUpSecondDays;
  return settings.followUpThirdDays;
}

/**
 * Computes the next follow-up sequence and suggested date for an outreach.
 * Returns isAllowed=false when outreach is draft, terminal, or already has an active follow-up.
 */
export async function computeFollowUpSuggestion(
  outreachId: string,
  client: Prisma.TransactionClient | typeof prisma = prisma
) {
  const [outreach, settings] = await Promise.all([
    client.outreach.findUnique({
      where: { id: outreachId },
      include: {
        emailMessages: {
          where: { direction: 'OUTBOUND', status: 'SENT' },
          orderBy: { sentAt: 'desc' },
          take: 1,
        },
        followUps: {
          orderBy: [{ sequenceNumber: 'desc' }, { dueAt: 'desc' }],
        },
      },
    }),
    getOrCreateAppSettings(client),
  ]);

  if (!outreach) {
    return {
      isAllowed: false,
      reason: 'Outreach record not found.',
      sequenceNumber: 1,
      suggestedDueAt: null,
      lastEmailDate: null,
      timezone: settings.timezone,
    };
  }

  const lastSentMessageDate = outreach.emailMessages[0]?.sentAt ?? null;
  const lastEmailDate = outreach.sentAt ?? lastSentMessageDate;

  if (TERMINAL_FOLLOW_UP_OUTREACH_STATUSES.has(outreach.status)) {
    return {
      isAllowed: false,
      reason: `Cannot schedule follow-ups for ${outreach.status.toLowerCase()} outreach.`,
      sequenceNumber: (outreach.followUps[0]?.sequenceNumber ?? 0) + 1,
      suggestedDueAt: null,
      lastEmailDate,
      timezone: settings.timezone,
    };
  }

  if (DRAFT_OUTREACH_STATUSES.has(outreach.status) || !lastEmailDate) {
    return {
      isAllowed: false,
      reason: 'Follow-ups can only be scheduled after an email is genuinely confirmed as sent.',
      sequenceNumber: 1,
      suggestedDueAt: null,
      lastEmailDate,
      timezone: settings.timezone,
    };
  }

  const activeFollowUp = outreach.followUps.find(
    (f) => f.status === 'PENDING' || f.status === 'SNOOZED'
  );
  if (activeFollowUp) {
    return {
      isAllowed: false,
      reason: `An active follow-up (#${activeFollowUp.sequenceNumber}) is already scheduled for this outreach.`,
      sequenceNumber: activeFollowUp.sequenceNumber,
      suggestedDueAt: activeFollowUp.dueAt,
      lastEmailDate,
      timezone: settings.timezone,
      activeFollowUpId: activeFollowUp.id,
    };
  }

  const completedFollowUps = outreach.followUps.filter((f) => f.status === 'COMPLETED');
  const lastCompleted = completedFollowUps[0] ?? null;
  const nextSeq = (lastCompleted?.sequenceNumber ?? 0) + 1;
  const anchorDate = lastCompleted?.completedAt ?? lastCompleted?.dueAt ?? lastEmailDate;
  const intervalDays = getIntervalDaysForSequence(nextSeq, settings);
  const suggestedDueAt = addDays(anchorDate, intervalDays);

  return {
    isAllowed: true,
    reason: null,
    sequenceNumber: nextSeq,
    intervalDays,
    suggestedDueAt,
    lastEmailDate,
    timezone: settings.timezone,
  };
}

/**
 * Cancels all PENDING and SNOOZED follow-ups for an outreach when it reaches a
 * terminal status (REPLIED, INTERVIEW, REJECTED, CLOSED) and logs an activity.
 */
export async function cancelActiveFollowUpsForOutreach(
  tx: Prisma.TransactionClient,
  outreachId: string,
  contactId: string,
  newStatus: string
): Promise<number> {
  if (!TERMINAL_FOLLOW_UP_OUTREACH_STATUSES.has(newStatus)) return 0;

  const active = await tx.followUp.findMany({
    where: {
      outreachId,
      status: { in: ['PENDING', 'SNOOZED'] },
    },
    select: { id: true, sequenceNumber: true },
  });

  if (active.length === 0) return 0;

  await tx.followUp.updateMany({
    where: { id: { in: active.map((f) => f.id) } },
    data: { status: 'CANCELLED' },
  });

  await tx.outreachActivity.create({
    data: {
      outreachId,
      contactId,
      type: 'FOLLOW_UP_CANCELLED',
      source: 'SYSTEM',
      toStatus: newStatus,
      title: `Cancelled ${active.length} pending follow-up${active.length === 1 ? '' : 's'}`,
      description: `Automatically cancelled after outreach status changed to ${newStatus}.`,
    },
  });

  return active.length;
}
