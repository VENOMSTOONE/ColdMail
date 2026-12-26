import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { asyncHandler, HttpError } from '../middleware/errorHandler.js';
import { classifyFollowUp, DEFAULT_TIMEZONE, getDateKeyInTz } from '../lib/followUpRules.js';

export const analyticsRouter = Router();

const ACTIVE_STATUSES = new Set([
  'READY_TO_SEND',
  'SENT',
  'FOLLOW_UP_1',
  'FOLLOW_UP_2',
  'REPLIED',
  'INTERVIEW',
]);

const SENT_OR_BEYOND_STATUSES = new Set([
  'SENT',
  'FOLLOW_UP_1',
  'FOLLOW_UP_2',
  'REPLIED',
  'INTERVIEW',
  'REJECTED',
  'NO_RESPONSE',
  'CLOSED',
]);

const PENDING_RESPONSE_STATUSES = new Set(['SENT', 'FOLLOW_UP_1', 'FOLLOW_UP_2']);
const REPLIED_STATUSES = new Set(['REPLIED', 'INTERVIEW']);

interface DateRange {
  key: string;
  label: string;
  from: Date | null;
  to: Date | null;
  timezone: string;
}

function startOfIstDay(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000+05:30`);
}

function endOfIstDay(dateKey: string): Date {
  return new Date(`${dateKey}T23:59:59.999+05:30`);
}

function addDaysToKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function resolveDateRange(
  rangeParam?: string,
  fromParam?: string,
  toParam?: string,
  now = new Date()
): DateRange {
  const key = (rangeParam || 'all').trim();
  const todayKey = getDateKeyInTz(now, DEFAULT_TIMEZONE);
  const [ty, tm] = todayKey.split('-').map(Number);

  if (key === 'last_7') {
    const startKey = addDaysToKey(todayKey, -6);
    return { key, label: 'Last 7 days', from: startOfIstDay(startKey), to: endOfIstDay(todayKey), timezone: DEFAULT_TIMEZONE };
  }
  if (key === 'last_30') {
    const startKey = addDaysToKey(todayKey, -29);
    return { key, label: 'Last 30 days', from: startOfIstDay(startKey), to: endOfIstDay(todayKey), timezone: DEFAULT_TIMEZONE };
  }
  if (key === 'last_90') {
    const startKey = addDaysToKey(todayKey, -89);
    return { key, label: 'Last 90 days', from: startOfIstDay(startKey), to: endOfIstDay(todayKey), timezone: DEFAULT_TIMEZONE };
  }
  if (key === 'this_month') {
    const startKey = `${String(ty).padStart(4, '0')}-${String(tm).padStart(2, '0')}-01`;
    return { key, label: 'This month', from: startOfIstDay(startKey), to: endOfIstDay(todayKey), timezone: DEFAULT_TIMEZONE };
  }
  if (key === 'prev_month') {
    const prevDate = new Date(Date.UTC(ty, tm - 2, 1));
    const py = prevDate.getUTCFullYear();
    const pm = prevDate.getUTCMonth() + 1;
    const lastDay = new Date(Date.UTC(ty, tm - 1, 0)).getUTCDate();
    const startKey = `${String(py).padStart(4, '0')}-${String(pm).padStart(2, '0')}-01`;
    const endKey = `${String(py).padStart(4, '0')}-${String(pm).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return { key, label: 'Previous month', from: startOfIstDay(startKey), to: endOfIstDay(endKey), timezone: DEFAULT_TIMEZONE };
  }
  if (key === 'custom' && (fromParam || toParam)) {
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    const from = fromParam && dateRe.test(fromParam) ? startOfIstDay(fromParam) : null;
    const to = toParam && dateRe.test(toParam) ? endOfIstDay(toParam) : null;
    if (from && to && from > to) {
      throw new HttpError(400, 'Start date must be before or equal to end date.');
    }
    return {
      key: 'custom',
      label: `${fromParam || 'Start'} to ${toParam || 'Now'}`,
      from,
      to,
      timezone: DEFAULT_TIMEZONE,
    };
  }

  return { key: 'all', label: 'All time', from: null, to: null, timezone: DEFAULT_TIMEZONE };
}

function inRange(date: Date | null | undefined, range: DateRange): boolean {
  if (!range.from && !range.to) return true;
  if (!date) return false;
  if (range.from && date < range.from) return false;
  if (range.to && date > range.to) return false;
  return true;
}

function pct(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  return [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))].join('\r\n');
}

// GET /api/analytics/overview — full Phase 8 analytics + backward-compatible totals
analyticsRouter.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const range = resolveDateRange(
      typeof req.query.range === 'string' ? req.query.range : undefined,
      typeof req.query.from === 'string' ? req.query.from : undefined,
      typeof req.query.to === 'string' ? req.query.to : undefined
    );
    const now = new Date();

    const [
      allOutreaches,
      allMessages,
      allFollowUps,
      allTemplates,
      allCompanies,
      totalResumes,
    ] = await Promise.all([
      prisma.outreach.findMany({
        include: {
          company: { select: { id: true, name: true } },
          contact: { select: { id: true, firstName: true, lastName: true, email: true, companyId: true } },
        },
      }),
      prisma.emailMessage.findMany({
        select: {
          id: true,
          outreachId: true,
          contactId: true,
          templateId: true,
          gmailThreadId: true,
          direction: true,
          status: true,
          sentAt: true,
          receivedAt: true,
          createdAt: true,
        },
      }),
      prisma.followUp.findMany({
        select: {
          id: true,
          contactId: true,
          outreachId: true,
          status: true,
          dueAt: true,
          completedAt: true,
          createdAt: true,
        },
      }),
      prisma.emailTemplate.findMany({
        select: { id: true, name: true, category: true, usageCount: true },
      }),
      prisma.company.findMany({
        select: { id: true, name: true },
      }),
      prisma.resume.count(),
    ]);

    const companyNameMap = new Map(allCompanies.map((c) => [c.id, c.name]));

    // Filter records by selected date range (IST boundaries)
    const outreaches = allOutreaches.filter((o) =>
      inRange(o.sentAt ?? o.outreachDate ?? o.createdAt, range)
    );
    const sentMessages = allMessages.filter(
      (m) => m.direction === 'OUTBOUND' && m.status === 'SENT' && inRange(m.sentAt ?? m.createdAt, range)
    );
    const inboundReplies = allMessages.filter(
      (m) => m.direction === 'INBOUND' && m.status === 'RECEIVED' && inRange(m.receivedAt ?? m.createdAt, range)
    );
    const followUps = allFollowUps.filter((f) => inRange(f.createdAt, range));

    // Unique contact & company tracking
    const uniqueContactsApproached = new Set<string>();
    const uniqueCompaniesApproached = new Set<string>();
    const uniqueContactsSent = new Set<string>();
    const uniqueContactsReplied = new Set<string>();
    const uniqueContactsInterview = new Set<string>();

    const statusCounts = new Map<string, number>();
    const channelCounts = new Map<string, number>();
    const followUpStatusCounts = new Map<string, number>();

    let activeOutreach = 0;
    let outreachesSent = 0;
    let repliedOutreaches = 0;
    let pendingResponses = 0;
    let interviews = 0;
    let rejections = 0;

    for (const o of outreaches) {
      uniqueContactsApproached.add(o.contactId);
      const cid = o.companyId ?? o.contact.companyId;
      if (cid) uniqueCompaniesApproached.add(cid);

      statusCounts.set(o.status, (statusCounts.get(o.status) ?? 0) + 1);
      channelCounts.set(o.channel, (channelCounts.get(o.channel) ?? 0) + 1);

      if (ACTIVE_STATUSES.has(o.status)) activeOutreach += 1;
      if (PENDING_RESPONSE_STATUSES.has(o.status)) pendingResponses += 1;

      const isSent = Boolean(o.sentAt) || SENT_OR_BEYOND_STATUSES.has(o.status);
      if (isSent) {
        outreachesSent += 1;
        uniqueContactsSent.add(o.contactId);
      }

      const isReplied = Boolean(o.repliedAt) || REPLIED_STATUSES.has(o.status);
      if (isReplied) {
        repliedOutreaches += 1;
        uniqueContactsReplied.add(o.contactId);
      }

      if (o.status === 'INTERVIEW') {
        interviews += 1;
        uniqueContactsInterview.add(o.contactId);
      }
      if (o.status === 'REJECTED') rejections += 1;
    }

    // Also include contacts from sent/inbound messages in funnel counts
    for (const m of sentMessages) uniqueContactsSent.add(m.contactId);
    for (const m of inboundReplies) uniqueContactsReplied.add(m.contactId);

    const funnel = [
      {
        stage: 'Contacts Approached',
        count: uniqueContactsApproached.size,
        conversionFromPrevious: null as number | null,
      },
      {
        stage: 'Emails Sent',
        count: uniqueContactsSent.size,
        conversionFromPrevious: pct(uniqueContactsSent.size, uniqueContactsApproached.size),
      },
      {
        stage: 'Replies Received',
        count: uniqueContactsReplied.size,
        conversionFromPrevious: pct(uniqueContactsReplied.size, uniqueContactsSent.size),
      },
      {
        stage: 'Interviews Scheduled',
        count: uniqueContactsInterview.size,
        conversionFromPrevious: pct(uniqueContactsInterview.size, uniqueContactsReplied.size),
      },
    ];

    // Company performance
    const compStats = new Map<
      string,
      {
        companyId: string;
        companyName: string;
        opportunities: number;
        emailsSent: number;
        repliesReceived: number;
        interviews: number;
        lastInteraction: Date | null;
      }
    >();

    const outreachById = new Map(allOutreaches.map((o) => [o.id, o]));

    for (const o of outreaches) {
      const cid = o.companyId ?? o.contact.companyId;
      if (!cid) continue;
      const name = o.company?.name ?? companyNameMap.get(cid) ?? 'Unknown';
      const entry = compStats.get(cid) ?? {
        companyId: cid,
        companyName: name,
        opportunities: 0,
        emailsSent: 0,
        repliesReceived: 0,
        interviews: 0,
        lastInteraction: null,
      };
      entry.opportunities += 1;
      if (o.status === 'INTERVIEW') entry.interviews += 1;
      if (!entry.lastInteraction || o.lastActivityAt > entry.lastInteraction) {
        entry.lastInteraction = o.lastActivityAt;
      }
      compStats.set(cid, entry);
    }

    for (const m of sentMessages) {
      const o = m.outreachId ? outreachById.get(m.outreachId) : undefined;
      const cid = o?.companyId ?? o?.contact.companyId;
      if (!cid) continue;
      const entry = compStats.get(cid);
      if (entry) {
        entry.emailsSent += 1;
        const ts = m.sentAt ?? m.createdAt;
        if (!entry.lastInteraction || ts > entry.lastInteraction) entry.lastInteraction = ts;
      }
    }

    for (const m of inboundReplies) {
      const o = m.outreachId ? outreachById.get(m.outreachId) : undefined;
      const cid = o?.companyId ?? o?.contact.companyId;
      if (!cid) continue;
      const entry = compStats.get(cid);
      if (entry) {
        entry.repliesReceived += 1;
        const ts = m.receivedAt ?? m.createdAt;
        if (!entry.lastInteraction || ts > entry.lastInteraction) entry.lastInteraction = ts;
      }
    }

    const companyPerformance = Array.from(compStats.values()).map((c) => ({
      companyId: c.companyId,
      companyName: c.companyName,
      opportunities: c.opportunities,
      emailsSent: c.emailsSent,
      repliesReceived: c.repliesReceived,
      responseRate: c.emailsSent > 0 ? pct(c.repliesReceived, c.emailsSent) : null,
      interviews: c.interviews,
      interviewConversionRate: c.opportunities > 0 ? pct(c.interviews, c.opportunities) : 0,
      lastInteraction: c.lastInteraction ? c.lastInteraction.toISOString() : null,
    }));

    // Template performance (strict attribution via EmailMessage.templateId)
    const threadReplies = new Map<string, Date[]>();
    for (const r of allMessages) {
      if (r.direction === 'INBOUND' && r.status === 'RECEIVED' && r.gmailThreadId) {
        const list = threadReplies.get(r.gmailThreadId) ?? [];
        list.push(r.receivedAt ?? r.createdAt);
        threadReplies.set(r.gmailThreadId, list);
      }
    }

    const templatePerformance = allTemplates.map((tpl) => {
      const sentWithTpl = sentMessages.filter((m) => m.templateId === tpl.id);
      let repliesAssociated = 0;
      const replyHours: number[] = [];

      for (const sm of sentWithTpl) {
        const sentTime = sm.sentAt ?? sm.createdAt;
        if (sm.gmailThreadId && threadReplies.has(sm.gmailThreadId)) {
          const afterReplies = (threadReplies.get(sm.gmailThreadId) ?? [])
            .filter((rt) => rt >= sentTime)
            .sort((a, b) => a.getTime() - b.getTime());
          if (afterReplies.length > 0) {
            repliesAssociated += 1;
            replyHours.push((afterReplies[0].getTime() - sentTime.getTime()) / (1000 * 60 * 60));
          }
        }
      }

      const avgHoursToFirstReply =
        replyHours.length > 0
          ? Math.round((replyHours.reduce((a, b) => a + b, 0) / replyHours.length) * 10) / 10
          : null;

      return {
        templateId: tpl.id,
        templateName: tpl.name,
        category: tpl.category,
        usageCount: tpl.usageCount,
        emailsSent: sentWithTpl.length,
        repliesAssociated,
        responseRate: sentWithTpl.length > 0 ? pct(repliesAssociated, sentWithTpl.length) : null,
        avgHoursToFirstReply,
      };
    });

    // Follow-up effectiveness (temporal association only — no causal claims)
    let followUpsCompleted = 0;
    let followUpsOverdue = 0;
    let repliesAfterFollowUp = 0;
    const followUpReplyHours: number[] = [];

    for (const f of followUps) {
      followUpStatusCounts.set(f.status, (followUpStatusCounts.get(f.status) ?? 0) + 1);
      const bucket = classifyFollowUp(f, now, DEFAULT_TIMEZONE);
      if (bucket === 'COMPLETED') followUpsCompleted += 1;
      if (bucket === 'OVERDUE') followUpsOverdue += 1;

      if (f.status === 'COMPLETED' && f.completedAt && f.outreachId) {
        const matchingReply = allMessages
          .filter(
            (m) =>
              m.direction === 'INBOUND' &&
              m.status === 'RECEIVED' &&
              m.outreachId === f.outreachId &&
              (m.receivedAt ?? m.createdAt) >= f.completedAt!
          )
          .sort(
            (a, b) =>
              (a.receivedAt ?? a.createdAt).getTime() - (b.receivedAt ?? b.createdAt).getTime()
          )[0];
        if (matchingReply) {
          repliesAfterFollowUp += 1;
          const rt = matchingReply.receivedAt ?? matchingReply.createdAt;
          followUpReplyHours.push((rt.getTime() - f.completedAt.getTime()) / (1000 * 60 * 60));
        }
      }
    }

    const avgHoursFollowUpToReply =
      followUpReplyHours.length > 0
        ? Math.round(
            (followUpReplyHours.reduce((a, b) => a + b, 0) / followUpReplyHours.length) * 10
          ) / 10
        : null;

    // Activity series (IST dates)
    const seriesMap = new Map<string, { date: string; sent: number; replies: number }>();
    for (const m of sentMessages) {
      const k = getDateKeyInTz(m.sentAt ?? m.createdAt, DEFAULT_TIMEZONE);
      const b = seriesMap.get(k) ?? { date: k, sent: 0, replies: 0 };
      b.sent += 1;
      seriesMap.set(k, b);
    }
    for (const m of inboundReplies) {
      const k = getDateKeyInTz(m.receivedAt ?? m.createdAt, DEFAULT_TIMEZONE);
      const b = seriesMap.get(k) ?? { date: k, sent: 0, replies: 0 };
      b.replies += 1;
      seriesMap.set(k, b);
    }
    const activitySeries = Array.from(seriesMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );

    // Deterministic actionable insights (never generated without sufficient data)
    const insights: Array<{ id: string; title: string; detail: string; basis: string }> = [];

    if (outreaches.length > 0) {
      insights.push({
        id: 'period-summary',
        title: `${range.label} outreach summary`,
        detail: `${outreaches.length} outreach opportunit${outreaches.length === 1 ? 'y' : 'ies'} across ${uniqueContactsApproached.size} unique contact${uniqueContactsApproached.size === 1 ? '' : 's'} and ${sentMessages.length} sent email${sentMessages.length === 1 ? '' : 's'}.`,
        basis: `Outreach records=${outreaches.length}, unique contactIds=${uniqueContactsApproached.size}`,
      });
    }

    if (followUpsOverdue > 0) {
      insights.push({
        id: 'overdue-followups',
        title: `${followUpsOverdue} overdue follow-up${followUpsOverdue === 1 ? '' : 's'} need attention`,
        detail: 'Check the Follow-ups queue to review, snooze, or complete overdue reminders.',
        basis: `FollowUps with status PENDING/SNOOZED and dueAt < today (${DEFAULT_TIMEZONE})`,
      });
    }

    if (pendingResponses >= 3) {
      insights.push({
        id: 'pending-responses',
        title: `${pendingResponses} sent opportunities awaiting reply`,
        detail: 'Consider reviewing whether any threads are ready for a scheduled follow-up.',
        basis: 'Outreach status in SENT, FOLLOW_UP_1, FOLLOW_UP_2',
      });
    }

    const bestTemplate = templatePerformance
      .filter((t) => t.emailsSent >= 2 && t.responseRate !== null)
      .sort((a, b) => (b.responseRate ?? 0) - (a.responseRate ?? 0))[0];
    if (bestTemplate) {
      insights.push({
        id: 'best-template',
        title: `Top template: ${bestTemplate.templateName} (${bestTemplate.responseRate}%)`,
        detail: `${bestTemplate.repliesAssociated} replies associated across ${bestTemplate.emailsSent} sent emails.`,
        basis: `Attributed via EmailMessage.templateId (n=${bestTemplate.emailsSent})`,
      });
    }

    const topCompany = companyPerformance
      .filter((c) => c.repliesReceived > 0)
      .sort((a, b) => b.repliesReceived - a.repliesReceived)[0];
    if (topCompany) {
      insights.push({
        id: 'top-company',
        title: `Most responsive company: ${topCompany.companyName}`,
        detail: `${topCompany.repliesReceived} repl${topCompany.repliesReceived === 1 ? 'y' : 'ies'} recorded across ${topCompany.opportunities} opportunit${topCompany.opportunities === 1 ? 'y' : 'ies'}.`,
        basis: `Inbound EmailMessage count grouped by company (${topCompany.companyId})`,
      });
    }

    const responseRate = pct(repliedOutreaches, outreachesSent);
    const uniqueContactResponseRate = pct(uniqueContactsReplied.size, uniqueContactsSent.size);
    const emailReplyRate = pct(inboundReplies.length, sentMessages.length);

    res.json({
      range,
      kpis: {
        uniqueContactsApproached: uniqueContactsApproached.size,
        uniqueCompaniesApproached: uniqueCompaniesApproached.size,
        totalOpportunities: outreaches.length,
        emailsSent: sentMessages.length,
        repliesReceived: inboundReplies.length,
        interviewsScheduled: interviews,
        rejections,
        completedFollowUps: followUpsCompleted,
        pendingResponses,
      },
      // Preserved Phase 3 fields
      totals: {
        totalOpportunities: outreaches.length,
        uniqueContactsInPipeline: uniqueContactsApproached.size,
        activeOutreach,
        outreachesSent,
        uniqueContactsSent: uniqueContactsSent.size,
        repliedOutreaches,
        uniqueContactsReplied: uniqueContactsReplied.size,
        interviews,
        rejections,
        emailsSent: sentMessages.length,
        repliesReceived: inboundReplies.length,
        responseRate,
        uniqueContactResponseRate,
        replyRate: emailReplyRate,
        templates: allTemplates.length,
        resumes: totalResumes,
      },
      funnel,
      companyPerformance,
      templatePerformance,
      followUpEffectiveness: {
        scheduled: followUps.length,
        completed: followUpsCompleted,
        overdue: followUpsOverdue,
        repliesAfterFollowUp,
        avgHoursFollowUpToReply,
      },
      insights,
      activitySeries,
      byStatus: Array.from(statusCounts.entries()).map(([status, count]) => ({ status, count })),
      byChannel: Array.from(channelCounts.entries()).map(([channel, count]) => ({ channel, count })),
      followUpsByStatus: Array.from(followUpStatusCounts.entries()).map(([status, count]) => ({
        status,
        count,
      })),
    });
  })
);

// GET /api/analytics/export?type=outreach|contacts|companies|emails|followups&range=...
analyticsRouter.get(
  '/export',
  asyncHandler(async (req, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type.trim() : 'outreach';
    const range = resolveDateRange(
      typeof req.query.range === 'string' ? req.query.range : undefined,
      typeof req.query.from === 'string' ? req.query.from : undefined,
      typeof req.query.to === 'string' ? req.query.to : undefined
    );

    let csv = '';

    if (type === 'outreach') {
      const rows = await prisma.outreach.findMany({
        include: {
          contact: { select: { firstName: true, lastName: true, email: true } },
          company: { select: { name: true } },
          resume: { select: { name: true, version: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
      const filtered = rows.filter((o) => inRange(o.sentAt ?? o.outreachDate ?? o.createdAt, range));
      csv = buildCsv(
        ['ID', 'Contact Name', 'Email', 'Company', 'Position', 'Status', 'Channel', 'Resume', 'Sent At', 'Replied At', 'Created At'],
        filtered.map((o) => [
          o.id,
          `${o.contact.firstName} ${o.contact.lastName ?? ''}`.trim(),
          o.contact.email,
          o.company?.name ?? '',
          o.roleTitle ?? '',
          o.status,
          o.channel,
          o.resume ? `${o.resume.name}${o.resume.version ? ` (${o.resume.version})` : ''}` : '',
          o.sentAt?.toISOString() ?? '',
          o.repliedAt?.toISOString() ?? '',
          o.createdAt.toISOString(),
        ])
      );
    } else if (type === 'contacts') {
      const contacts = await prisma.contact.findMany({
        include: {
          company: { select: { name: true } },
          outreaches: true,
          emailMessages: true,
        },
      });
      csv = buildCsv(
        ['Name', 'Email', 'Company', 'Designation', 'Location', 'Opportunities', 'Emails Sent', 'Replies Received'],
        contacts.map((c) => {
          const sent = c.emailMessages.filter(
            (m) => m.direction === 'OUTBOUND' && m.status === 'SENT' && inRange(m.sentAt ?? m.createdAt, range)
          ).length;
          const replies = c.emailMessages.filter(
            (m) => m.direction === 'INBOUND' && m.status === 'RECEIVED' && inRange(m.receivedAt ?? m.createdAt, range)
          ).length;
          return [
            `${c.firstName} ${c.lastName ?? ''}`.trim(),
            c.email,
            c.company?.name ?? '',
            c.title ?? '',
            c.location ?? '',
            c.outreaches.filter((o) => inRange(o.sentAt ?? o.outreachDate ?? o.createdAt, range)).length,
            sent,
            replies,
          ];
        })
      );
    } else if (type === 'companies') {
      const companies = await prisma.company.findMany({
        include: {
          contacts: { select: { id: true } },
          outreaches: { include: { emailMessages: true } },
        },
      });
      csv = buildCsv(
        ['Company', 'Domain', 'Industry', 'Contacts', 'Opportunities', 'Emails Sent', 'Replies Received', 'Interviews'],
        companies.map((comp) => {
          const filteredO = comp.outreaches.filter((o) => inRange(o.sentAt ?? o.outreachDate ?? o.createdAt, range));
          const sent = filteredO.reduce(
            (acc, o) => acc + o.emailMessages.filter((m) => m.direction === 'OUTBOUND' && m.status === 'SENT').length,
            0
          );
          const replies = filteredO.reduce(
            (acc, o) => acc + o.emailMessages.filter((m) => m.direction === 'INBOUND' && m.status === 'RECEIVED').length,
            0
          );
          const interviews = filteredO.filter((o) => o.status === 'INTERVIEW').length;
          return [
            comp.name,
            comp.domain ?? '',
            comp.industry ?? '',
            comp.contacts.length,
            filteredO.length,
            sent,
            replies,
            interviews,
          ];
        })
      );
    } else if (type === 'emails') {
      const msgs = await prisma.emailMessage.findMany({
        where: { status: { in: ['SENT', 'RECEIVED'] } },
        orderBy: { createdAt: 'desc' },
      });
      const filtered = msgs.filter((m) =>
        inRange(m.direction === 'OUTBOUND' ? (m.sentAt ?? m.createdAt) : (m.receivedAt ?? m.createdAt), range)
      );
      csv = buildCsv(
        ['Direction', 'Status', 'From', 'To', 'Subject', 'Gmail Message ID', 'Gmail Thread ID', 'Timestamp'],
        filtered.map((m) => [
          m.direction,
          m.status,
          m.fromEmail,
          m.toEmail,
          m.subject,
          m.gmailMessageId ?? '',
          m.gmailThreadId ?? '',
          (m.sentAt ?? m.receivedAt ?? m.createdAt).toISOString(),
        ])
      );
    } else if (type === 'followups') {
      const fus = await prisma.followUp.findMany({
        include: {
          contact: { select: { firstName: true, lastName: true, email: true } },
          outreach: { select: { roleTitle: true, status: true } },
        },
        orderBy: { dueAt: 'asc' },
      });
      const filtered = fus.filter((f) => inRange(f.createdAt, range));
      csv = buildCsv(
        ['Sequence', 'Contact', 'Email', 'Position', 'Status', 'Due At', 'Completed At', 'Notes'],
        filtered.map((f) => [
          f.sequenceNumber,
          `${f.contact.firstName} ${f.contact.lastName ?? ''}`.trim(),
          f.contact.email,
          f.outreach?.roleTitle ?? '',
          f.status,
          f.dueAt.toISOString(),
          f.completedAt?.toISOString() ?? '',
          f.note ?? '',
        ])
      );
    } else {
      throw new HttpError(400, `Unsupported export type: ${type}`);
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="coldmail-${type}-report.csv"`);
    res.send(csv);
  })
);
