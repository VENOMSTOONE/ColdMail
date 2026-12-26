import { useEffect, useState } from 'react';
import {
  Users,
  Send,
  Inbox,
  Clock,
  CalendarClock,
  ArrowUpRight,
  GitPullRequest,
  Plus,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { api } from '../lib/api';
import type { DashboardSummary, NavRoute } from '../types';
import { formatFullName, formatRelativeDay, formatShortDate, humanizeEnum } from '../lib/utils';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/StatusBadge';

interface DashboardProps {
  onNavigate: (route: NavRoute) => void;
}

export function Dashboard({ onNavigate }: DashboardProps) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<DashboardSummary>('/dashboard/summary');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border sm:grid-cols-3 lg:grid-cols-5" style={{ backgroundColor: 'var(--border-default)', borderColor: 'var(--border-default)' }}>
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse p-4" style={{ backgroundColor: 'var(--bg-surface)' }} />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-lg border" style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-default)' }} />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="surface rounded-lg p-6">
        <p className="text-sm font-medium" style={{ color: 'var(--danger-text)' }}>
          {error ?? 'Unable to load dashboard data.'}
        </p>
        <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
          Ensure the backend API server is running on port 3001 and SQLite is migrated.
        </p>
        <button
          type="button"
          onClick={load}
          className="btn-secondary mt-4 rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const { metrics, activitySeries, recentActivity, upcomingFollowUps, pipelineBreakdown } = data;
  const hasAnyEmails = activitySeries.some((d) => d.sent > 0 || d.replies > 0);
  const replyRate =
    metrics.emailsSent > 0
      ? `${((metrics.repliesReceived / metrics.emailsSent) * 100).toFixed(1)}%`
      : '—';

  const statItems = [
    {
      label: 'Total Contacts',
      value: metrics.totalContacts,
      sub: `${metrics.totalCompanies} ${metrics.totalCompanies === 1 ? 'company' : 'companies'}`,
      icon: Users,
      route: 'contacts' as NavRoute,
    },
    {
      label: 'Emails Sent',
      value: metrics.emailsSent,
      sub: 'Logged outbound',
      icon: Send,
      route: 'pipeline' as NavRoute,
    },
    {
      label: 'Replies Received',
      value: metrics.repliesReceived,
      sub: `Reply rate: ${replyRate}`,
      icon: Inbox,
      route: 'pipeline' as NavRoute,
    },
    {
      label: 'Pending Responses',
      value: metrics.pendingResponses,
      sub: 'Awaiting reply',
      icon: Clock,
      route: 'pipeline' as NavRoute,
    },
    {
      label: 'Follow-ups Due',
      value: metrics.followUpsDueToday,
      sub: `${metrics.overdueFollowUps} overdue · ${metrics.upcomingFollowUpsCount} upcoming · ${metrics.completedFollowUpsCount} done`,
      icon: CalendarClock,
      route: 'follow-ups' as NavRoute,
      highlight: metrics.overdueFollowUps > 0,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2
            className="text-xl font-semibold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            Overview
          </h2>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Live summary of your local outreach workspace.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('contacts')}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add contact
          </button>
          <button
            type="button"
            onClick={() => onNavigate('pipeline')}
            className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer"
          >
            New outreach
          </button>
        </div>
      </div>

      {/* 7-Step Guided Outreach Workflow */}
      <section className="surface rounded-lg p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
            Job Outreach Workflow
          </h3>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Upload CSV → Resume → Match Top 100 → Generate & Send
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { step: '1', label: 'Import Contacts', done: metrics.totalContacts > 0, route: 'contacts' as NavRoute },
            { step: '2', label: 'Upload Resume', done: false, route: 'resumes' as NavRoute },
            { step: '3', label: 'Analyze & Match', done: false, route: 'top-matches' as NavRoute },
            { step: '4', label: 'Review Top 100', done: false, route: 'top-matches' as NavRoute },
            { step: '5', label: 'Generate Emails', done: recentActivity.length > 0, route: 'top-matches' as NavRoute },
            { step: '6', label: 'Review & Send', done: metrics.emailsSent > 0, route: 'pipeline' as NavRoute },
            { step: '7', label: 'Track Replies', done: metrics.repliesReceived > 0, route: 'replies' as NavRoute },
          ].map((s) => (
            <button
              key={s.step}
              type="button"
              onClick={() => onNavigate(s.route)}
              className="flex flex-col items-start rounded-md border px-2.5 py-2 text-left transition-colors hover:bg-[var(--bg-hover)] cursor-pointer"
              style={{
                borderColor: s.done ? 'var(--success-text)' : 'var(--border-default)',
                backgroundColor: s.done ? 'var(--success-bg)' : 'var(--bg-canvas)',
              }}
            >
              <span
                className="font-mono text-[10px] font-semibold"
                style={{ color: s.done ? 'var(--success-text)' : 'var(--text-muted)' }}
              >
                STEP {s.step} {s.done ? '✓' : ''}
              </span>
              <span className="mt-0.5 text-xs font-medium leading-tight" style={{ color: 'var(--text-primary)' }}>
                {s.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Hairline-divided KPI strip (single clean surface, no bloated cards) */}
      <section
        aria-label="Key metrics"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border sm:grid-cols-3 lg:grid-cols-5"
        style={{
          backgroundColor: 'var(--border-default)',
          borderColor: 'var(--border-default)',
        }}
      >
        {statItems.map((item, idx) => {
          const Icon = item.icon;
          const isLast = idx === statItems.length - 1;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.route)}
              className={`group flex flex-col p-4 text-left transition-colors cursor-pointer ${
                isLast ? 'col-span-2 sm:col-span-2 lg:col-span-1' : ''
              }`}
              style={{ backgroundColor: 'var(--bg-surface)' }}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium leading-snug" style={{ color: 'var(--text-muted)' }}>
                  {item.label}
                </span>
                <Icon
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-60 transition-opacity group-hover:opacity-100"
                  style={{ color: 'var(--text-muted)' }}
                />
              </div>
              <div className="mt-auto pt-3">
                <div
                  className="font-mono text-2xl font-semibold tracking-tight tabular-nums"
                  style={{
                    color: item.highlight ? 'var(--danger-text)' : 'var(--text-primary)',
                  }}
                >
                  {item.value}
                </div>
                <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {item.sub}
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Main grid: Activity chart + Upcoming follow-ups */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="surface rounded-lg lg:col-span-2">
          <div
            className="flex items-center justify-between gap-3 border-b px-5 py-3.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="min-w-0">
              <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Outreach activity
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Sent messages and replies over the last 14 days
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-medium cursor-pointer"
              style={{ color: 'var(--accent-text)' }}
            >
              Analytics
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="p-5">
            {hasAnyEmails ? (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activitySeries} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v: string) => formatShortDate(v)}
                      tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-default)',
                        borderRadius: '6px',
                        fontSize: '12px',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <Bar dataKey="sent" name="Sent" fill="var(--accent)" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="replies" name="Replies" fill="#10b981" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                compact
                icon={Send}
                title="No email activity recorded yet"
                description="Once you log or send outbound emails via Gmail, daily send and reply volume will appear here."
                actionLabel="Open outreach pipeline"
                onAction={() => onNavigate('pipeline')}
              />
            )}
          </div>
        </section>

        {/* Upcoming follow-ups */}
        <section className="surface rounded-lg">
          <div
            className="flex items-center justify-between gap-3 border-b px-5 py-3.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <h3 className="text-sm font-medium whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
              Upcoming follow-ups
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('follow-ups')}
              className="shrink-0 whitespace-nowrap text-xs font-medium cursor-pointer"
              style={{ color: 'var(--accent-text)' }}
            >
              View all
            </button>
          </div>
          {upcomingFollowUps.length === 0 ? (
            <EmptyState
              compact
              icon={CalendarClock}
              title="No follow-ups scheduled"
              description="Schedule reminders after sending outreach so no recruiter thread slips through."
              actionLabel="Schedule follow-up"
              onAction={() => onNavigate('follow-ups')}
            />
          ) : (
            <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {upcomingFollowUps.map((item) => {
                const isOverdue = new Date(item.dueAt).getTime() < Date.now();
                return (
                  <li
                    key={item.id}
                    className="flex items-start justify-between gap-3 px-5 py-3"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="min-w-0">
                      <div
                        className="truncate text-sm font-medium"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.title}
                      </div>
                      <div className="mt-0.5 truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                        {formatFullName(item.contact.firstName, item.contact.lastName)}
                        {item.contact.company ? ` · ${item.contact.company.name}` : ''}
                      </div>
                    </div>
                    <span
                      className="shrink-0 font-mono text-[11px] font-medium"
                      style={{
                        color: isOverdue ? 'var(--danger-text)' : 'var(--text-muted)',
                      }}
                    >
                      {formatRelativeDay(item.dueAt)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Recent outreach activity table */}
      <section className="surface rounded-lg overflow-hidden">
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Recent outreach activity
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Latest updates across your HR and recruiter contacts
            </p>
          </div>
          {pipelineBreakdown.length > 0 && (
            <div className="hidden items-center gap-3 text-xs sm:flex" style={{ color: 'var(--text-muted)' }}>
              {pipelineBreakdown.slice(0, 4).map((p) => (
                <span key={p.status} className="tabular-nums">
                  {humanizeEnum(p.status)}: <strong style={{ color: 'var(--text-primary)' }}>{p.count}</strong>
                </span>
              ))}
            </div>
          )}
        </div>

        {recentActivity.length === 0 ? (
          <EmptyState
            icon={GitPullRequest}
            title="No outreach activity yet"
            description="Add your first recruiter contact and create an outreach entry to start tracking conversations and status changes."
            actionLabel="Add first contact"
            onAction={() => onNavigate('contacts')}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr
                  className="border-b text-xs font-medium"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                    backgroundColor: 'var(--bg-subtle)',
                  }}
                >
                  <th className="px-5 py-2.5 font-medium">Contact</th>
                  <th className="px-5 py-2.5 font-medium">Company</th>
                  <th className="px-5 py-2.5 font-medium">Role</th>
                  <th className="px-5 py-2.5 font-medium">Channel</th>
                  <th className="px-5 py-2.5 font-medium">Status</th>
                  <th className="px-5 py-2.5 text-right font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {recentActivity.map((row) => (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <td className="px-5 py-3">
                      <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                        {formatFullName(row.contact.firstName, row.contact.lastName)}
                      </div>
                      <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {row.contact.email}
                      </div>
                    </td>
                    <td className="px-5 py-3" style={{ color: 'var(--text-secondary)' }}>
                      {row.company?.name ?? '—'}
                    </td>
                    <td className="px-5 py-3" style={{ color: 'var(--text-secondary)' }}>
                      {row.roleTitle ?? '—'}
                    </td>
                    <td className="px-5 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {humanizeEnum(row.channel)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={row.status} />
                    </td>
                    <td
                      className="px-5 py-3 text-right font-mono text-xs tabular-nums"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {formatShortDate(row.lastActivityAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
