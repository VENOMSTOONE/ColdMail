import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { classifyFollowUp, getOrCreateAppSettings } from '../lib/followUpRules.js';

export const dashboardRouter = Router();

dashboardRouter.get(
  '/summary',
  asyncHandler(async (_req, res) => {
    const now = new Date();

    const [
      totalContacts,
      totalCompanies,
      emailsSent,
      repliesReceived,
      pendingResponses,
      allFollowUps,
      settings,
      statusGroups,
      recentOutreaches,
      upcomingFollowUps,
    ] = await Promise.all([
      prisma.contact.count(),
      prisma.company.count(),
      prisma.emailMessage.count({
        where: { direction: 'OUTBOUND', status: 'SENT' },
      }),
      prisma.emailMessage.count({
        where: { direction: 'INBOUND', status: 'RECEIVED' },
      }),
      prisma.outreach.count({
        where: { status: { in: ['SENT', 'FOLLOW_UP_1', 'FOLLOW_UP_2'] } },
      }),
      prisma.followUp.findMany({
        select: { status: true, dueAt: true },
      }),
      getOrCreateAppSettings(),
      prisma.outreach.groupBy({
        by: ['status'],
        _count: { status: true },
      }),
      prisma.outreach.findMany({
        take: 10,
        orderBy: { lastActivityAt: 'desc' },
        include: {
          contact: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              title: true,
            },
          },
          company: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      }),
      prisma.followUp.findMany({
        where: { status: { in: ['PENDING', 'SNOOZED'] } },
        take: 6,
        orderBy: { dueAt: 'asc' },
        include: {
          contact: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              company: { select: { name: true } },
            },
          },
          outreach: {
            select: { id: true, roleTitle: true, status: true },
          },
        },
      }),
    ]);

    let followUpsDueToday = 0;
    let overdueFollowUps = 0;
    let upcomingFollowUpsCount = 0;
    let completedFollowUpsCount = 0;

    for (const f of allFollowUps) {
      const bucket = classifyFollowUp(f, now, settings.timezone);
      if (bucket === 'DUE_TODAY') followUpsDueToday += 1;
      else if (bucket === 'OVERDUE') overdueFollowUps += 1;
      else if (bucket === 'UPCOMING') upcomingFollowUpsCount += 1;
      else if (bucket === 'COMPLETED') completedFollowUpsCount += 1;
    }

    const followUpsDue = followUpsDueToday + overdueFollowUps;

    const pipelineBreakdown = statusGroups.map((group) => ({
      status: group.status,
      count: group._count.status,
    }));

    const fourteenDaysAgo = new Date(now);
    fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 13);
    fourteenDaysAgo.setHours(0, 0, 0, 0);

    const recentMessages = await prisma.emailMessage.findMany({
      where: {
        createdAt: { gte: fourteenDaysAgo },
        status: { in: ['SENT', 'RECEIVED'] },
      },
      select: { direction: true, sentAt: true, receivedAt: true, createdAt: true },
    });

    const dayBuckets = new Map<string, { date: string; sent: number; replies: number }>();
    for (let i = 0; i < 14; i++) {
      const d = new Date(fourteenDaysAgo);
      d.setDate(d.getDate() + i);
      const key = d.toISOString().slice(0, 10);
      dayBuckets.set(key, { date: key, sent: 0, replies: 0 });
    }

    for (const msg of recentMessages) {
      const ts =
        msg.direction === 'OUTBOUND'
          ? (msg.sentAt ?? msg.createdAt)
          : (msg.receivedAt ?? msg.createdAt);
      const key = ts.toISOString().slice(0, 10);
      const bucket = dayBuckets.get(key);
      if (bucket) {
        if (msg.direction === 'OUTBOUND') bucket.sent += 1;
        else bucket.replies += 1;
      }
    }

    res.json({
      metrics: {
        totalContacts,
        totalCompanies,
        emailsSent,
        repliesReceived,
        pendingResponses,
        followUpsDue,
        followUpsDueToday,
        overdueFollowUps,
        upcomingFollowUpsCount,
        completedFollowUpsCount,
      },
      timezone: settings.timezone,
      pipelineBreakdown,
      activitySeries: Array.from(dayBuckets.values()),
      recentActivity: recentOutreaches,
      upcomingFollowUps,
    });
  })
);
