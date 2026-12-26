import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Download,
  Lightbulb,
  Search,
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
import type { AnalyticsOverview } from '../types';
import { formatDateTime, formatShortDate, humanizeEnum } from '../lib/utils';
import { EmptyState } from '../components/EmptyState';

type RangeKey =
  | 'last_7'
  | 'last_30'
  | 'last_90'
  | 'this_month'
  | 'prev_month'
  | 'all'
  | 'custom';

const RANGE_OPTIONS: Array<{ key: RangeKey; label: string }> = [
  { key: 'last_7', label: 'Last 7d' },
  { key: 'last_30', label: 'Last 30d' },
  { key: 'last_90', label: 'Last 90d' },
  { key: 'this_month', label: 'This month' },
  { key: 'prev_month', label: 'Previous month' },
  { key: 'all', label: 'All time' },
  { key: 'custom', label: 'Custom' },
];

const EXPORT_TYPES = [
  { type: 'outreach', label: 'Outreach' },
  { type: 'contacts', label: 'Contacts' },
  { type: 'companies', label: 'Companies' },
  { type: 'emails', label: 'Emails' },
  { type: 'followups', label: 'Follow-ups' },
] as const;

export function Analytics() {
  const [rangeKey, setRangeKey] = useState<RangeKey>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Company performance table state
  const [compSearch, setCompSearch] = useState('');
  const [compSort, setCompSort] = useState<'companyName' | 'emailsSent' | 'repliesReceived' | 'responseRate'>('repliesReceived');
  const [compDir, setCompDir] = useState<'asc' | 'desc'>('desc');
  const [compPage, setCompPage] = useState(1);
  const COMP_PAGE_SIZE = 10;

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams({ range: rangeKey });
    if (rangeKey === 'custom') {
      if (customFrom) params.set('from', customFrom);
      if (customTo) params.set('to', customTo);
    }
    return params.toString();
  }, [rangeKey, customFrom, customTo]);

  const load = useCallback(async () => {
    if (rangeKey === 'custom' && !customFrom && !customTo) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<AnalyticsOverview>(`/analytics/overview?${buildQuery()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [rangeKey, customFrom, customTo, buildQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExport = (type: string) => {
    const url = `/api/analytics/export?type=${encodeURIComponent(type)}&${buildQuery()}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const filteredCompanies = useMemo(() => {
    const list = data?.companyPerformance ?? [];
    const q = compSearch.trim().toLowerCase();
    const matched = q ? list.filter((c) => c.companyName.toLowerCase().includes(q)) : list;
    return [...matched].sort((a, b) => {
      const dir = compDir === 'asc' ? 1 : -1;
      if (compSort === 'companyName') return a.companyName.localeCompare(b.companyName) * dir;
      const av = a[compSort] ?? -1;
      const bv = b[compSort] ?? -1;
      return (av - bv) * dir;
    });
  }, [data?.companyPerformance, compSearch, compSort, compDir]);

  const compTotalPages = Math.max(1, Math.ceil(filteredCompanies.length / COMP_PAGE_SIZE));
  const pagedCompanies = filteredCompanies.slice(
    (compPage - 1) * COMP_PAGE_SIZE,
    compPage * COMP_PAGE_SIZE
  );

  const toggleCompSort = (field: typeof compSort) => {
    if (compSort === field) setCompDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setCompSort(field);
      setCompDir(field === 'companyName' ? 'asc' : 'desc');
    }
    setCompPage(1);
  };

  const hasData =
    data &&
    ((data.kpis?.totalOpportunities ?? 0) > 0 ||
      (data.kpis?.emailsSent ?? 0) > 0 ||
      (data.kpis?.completedFollowUps ?? 0) > 0);

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Analytics
          </h2>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Outreach intelligence computed from SQLite using <span className="font-mono text-xs">Asia/Kolkata</span> dates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {EXPORT_TYPES.map((e) => (
            <button
              key={e.type}
              type="button"
              onClick={() => handleExport(e.type)}
              className="btn-secondary inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer"
            >
              <Download className="h-3 w-3" />
              {e.label} CSV
            </button>
          ))}
        </div>
      </div>

      {/* Date Range Filters */}
      <div className="surface rounded-lg p-3 space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {RANGE_OPTIONS.map((opt) => {
            const active = rangeKey === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setRangeKey(opt.key)}
                className="rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-default)',
                  color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {rangeKey === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="input-base py-1 text-xs"
            />
            <span style={{ color: 'var(--text-muted)' }}>to</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="input-base py-1 text-xs"
            />
          </div>
        )}
      </div>

      {error && (
        <div
          className="rounded-md border px-3.5 py-2 text-xs"
          style={{
            backgroundColor: 'var(--danger-bg)',
            color: 'var(--danger-text)',
            borderColor: 'var(--danger-text)',
          }}
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="surface rounded-lg p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Computing analytics from local SQLite…
        </div>
      ) : !data || !hasData ? (
        <div className="surface rounded-lg">
          <EmptyState
            icon={BarChart3}
            title="No outreach data in this period"
            description="Add contacts, create outreach opportunities, or adjust your date filter to see real conversion metrics and insights."
          />
        </div>
      ) : (
        <>
          {/* KPI Strip */}
          {data.kpis && (
            <section
              aria-label="Key analytics metrics"
              className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border lg:grid-cols-5"
              style={{
                backgroundColor: 'var(--border-default)',
                borderColor: 'var(--border-default)',
              }}
            >
              {[
                { label: 'Unique Contacts', value: data.kpis.uniqueContactsApproached, sub: 'Deduplicated by contact' },
                { label: 'Unique Companies', value: data.kpis.uniqueCompaniesApproached, sub: 'Companies approached' },
                { label: 'Opportunities', value: data.kpis.totalOpportunities, sub: 'Outreach records' },
                { label: 'Emails Sent', value: data.kpis.emailsSent, sub: 'Confirmed outbound' },
                { label: 'Replies Received', value: data.kpis.repliesReceived, sub: `${data.totals.replyRate}% email reply rate` },
                { label: 'Interviews', value: data.kpis.interviewsScheduled, sub: 'Opportunity count' },
                { label: 'Rejections', value: data.kpis.rejections, sub: 'Opportunity count' },
                { label: 'Completed Follow-ups', value: data.kpis.completedFollowUps, sub: 'Marked done' },
                { label: 'Pending Responses', value: data.kpis.pendingResponses, sub: 'Sent / Follow-up 1–2' },
                { label: 'Unique Response Rate', value: `${data.totals.uniqueContactResponseRate}%`, sub: 'Per unique contact' },
              ].map((m) => (
                <div key={m.label} className="flex flex-col p-4" style={{ backgroundColor: 'var(--bg-surface)' }}>
                  <div className="min-h-[1.75rem] text-[11px] font-medium leading-snug" style={{ color: 'var(--text-muted)' }}>
                    {m.label}
                  </div>
                  <div
                    className="mt-1.5 font-mono text-xl font-semibold tabular-nums"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {m.value}
                  </div>
                  <div className="mt-auto pt-0.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {m.sub}
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* Conversion Funnel + Activity Chart */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {data.funnel && (
              <section className="surface rounded-lg p-5 space-y-4">
                <div>
                  <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    Conversion funnel (unique contacts)
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Deduplicated by contactId so multiple opportunities per HR contact never inflate percentages.
                  </p>
                </div>
                <div className="space-y-3">
                  {data.funnel.map((step) => {
                    const maxCount = Math.max(1, data.funnel![0]?.count ?? 1);
                    const widthPct = Math.round((step.count / maxCount) * 100);
                    return (
                      <div key={step.stage} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span style={{ color: 'var(--text-secondary)' }}>{step.stage}</span>
                          <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                            <strong>{step.count}</strong>
                            {step.conversionFromPrevious !== null && (
                              <span className="ml-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                ({step.conversionFromPrevious}% of prev)
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded" style={{ backgroundColor: 'var(--bg-subtle)' }}>
                          <div
                            className="h-full rounded transition-all"
                            style={{ width: `${widthPct}%`, backgroundColor: 'var(--accent)' }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="surface rounded-lg p-5">
              <h3 className="mb-3 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Daily send & reply activity
              </h3>
              {(data.activitySeries?.length ?? 0) === 0 ? (
                <p className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  No sent emails or replies recorded in this date range.
                </p>
              ) : (
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.activitySeries} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={(v: string) => formatShortDate(v)}
                        tick={{ fontSize: 10, fill: 'var(--text-muted)' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} axisLine={false} tickLine={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-default)',
                          borderRadius: '6px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="sent" name="Sent" fill="var(--accent)" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="replies" name="Replies" fill="#10b981" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
          </div>

          {/* Actionable Insights */}
          {data.insights && data.insights.length > 0 && (
            <section className="surface rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Lightbulb className="h-4 w-4" style={{ color: 'var(--warning-text)' }} />
                <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  Deterministic insights
                </h3>
              </div>
              <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {data.insights.map((ins) => (
                  <li key={ins.id} className="py-2.5 space-y-0.5">
                    <div className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {ins.title}
                    </div>
                    <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {ins.detail}
                    </div>
                    <div className="font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Basis: {ins.basis}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Company Performance Table */}
          <section className="surface rounded-lg overflow-hidden">
            <div
              className="flex flex-col gap-2 border-b px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Company performance ({filteredCompanies.length})
              </h3>
              <div
                className="flex items-center gap-2 rounded-md border px-2.5 py-1 sm:w-60"
                style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}
              >
                <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={compSearch}
                  onChange={(e) => {
                    setCompSearch(e.target.value);
                    setCompPage(1);
                  }}
                  placeholder="Search companies…"
                  className="w-full bg-transparent text-xs outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>
            </div>

            {pagedCompanies.length === 0 ? (
              <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No company activity in this range.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr
                        className="border-b"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <th className="px-4 py-2.5 font-medium">
                          <button type="button" onClick={() => toggleCompSort('companyName')} className="inline-flex items-center gap-1 cursor-pointer">
                            Company <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                        <th className="px-4 py-2.5 font-medium">
                          <button type="button" onClick={() => toggleCompSort('emailsSent')} className="inline-flex items-center gap-1 cursor-pointer">
                            Sent <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                        <th className="px-4 py-2.5 font-medium">
                          <button type="button" onClick={() => toggleCompSort('repliesReceived')} className="inline-flex items-center gap-1 cursor-pointer">
                            Replies <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                        <th className="px-4 py-2.5 font-medium">
                          <button type="button" onClick={() => toggleCompSort('responseRate')} className="inline-flex items-center gap-1 cursor-pointer">
                            Response Rate <ArrowUpDown className="h-3 w-3 opacity-60" />
                          </button>
                        </th>
                        <th className="px-4 py-2.5 font-medium">Interviews</th>
                        <th className="px-4 py-2.5 font-medium">Interview Rate</th>
                        <th className="px-4 py-2.5 text-right font-medium">Last Interaction</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                      {pagedCompanies.map((c) => (
                        <tr key={c.companyId}>
                          <td className="px-4 py-2.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                            {c.companyName}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            {c.emailsSent}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            {c.repliesReceived}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                            {c.responseRate !== null ? `${c.responseRate}%` : '—'}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            {c.interviews}
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            {c.interviewConversionRate}%
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono" style={{ color: 'var(--text-muted)' }}>
                            {c.lastInteraction ? formatDateTime(c.lastInteraction) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {compTotalPages > 1 && (
                  <div className="flex items-center justify-end gap-2 border-t px-4 py-2 text-xs" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                    <button
                      type="button"
                      disabled={compPage <= 1}
                      onClick={() => setCompPage((p) => Math.max(1, p - 1))}
                      className="btn-secondary rounded px-2 py-0.5 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span className="font-mono">{compPage} / {compTotalPages}</span>
                    <button
                      type="button"
                      disabled={compPage >= compTotalPages}
                      onClick={() => setCompPage((p) => Math.min(compTotalPages, p + 1))}
                      className="btn-secondary rounded px-2 py-0.5 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Template Performance + Follow-up Effectiveness */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="surface rounded-lg overflow-hidden lg:col-span-2">
              <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  Template performance
                </h3>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Attributed strictly via <code className="font-mono">EmailMessage.templateId</code>. Unattributed historical sends show —.
                </p>
              </div>
              {(data.templatePerformance?.length ?? 0) === 0 ? (
                <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  No templates created yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}>
                        <th className="px-4 py-2 font-medium">Template</th>
                        <th className="px-4 py-2 font-medium">Usage</th>
                        <th className="px-4 py-2 font-medium">Sent</th>
                        <th className="px-4 py-2 font-medium">Replies</th>
                        <th className="px-4 py-2 font-medium">Rate</th>
                        <th className="px-4 py-2 text-right font-medium">Avg Reply Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                      {data.templatePerformance!.map((t) => (
                        <tr key={t.templateId}>
                          <td className="px-4 py-2.5">
                            <div className="font-medium" style={{ color: 'var(--text-primary)' }}>{t.templateName}</div>
                            <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>{humanizeEnum(t.category)}</div>
                          </td>
                          <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>{t.usageCount}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>{t.emailsSent}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>{t.repliesAssociated}</td>
                          <td className="px-4 py-2.5 font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                            {t.responseRate !== null ? `${t.responseRate}%` : 'Unavailable'}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {t.avgHoursToFirstReply !== null ? `${t.avgHoursToFirstReply}h` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {data.followUpEffectiveness && (
              <section className="surface rounded-lg p-5 space-y-3">
                <div>
                  <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                    Follow-up effectiveness
                  </h3>
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Temporal association only — does not imply causation.
                  </p>
                </div>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <dt style={{ color: 'var(--text-muted)' }}>Scheduled</dt>
                    <dd className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>{data.followUpEffectiveness.scheduled}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt style={{ color: 'var(--text-muted)' }}>Completed</dt>
                    <dd className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>{data.followUpEffectiveness.completed}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt style={{ color: 'var(--text-muted)' }}>Overdue</dt>
                    <dd className="font-mono font-medium" style={{ color: data.followUpEffectiveness.overdue > 0 ? 'var(--danger-text)' : 'var(--text-primary)' }}>
                      {data.followUpEffectiveness.overdue}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt style={{ color: 'var(--text-muted)' }}>Replies after follow-up</dt>
                    <dd className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>{data.followUpEffectiveness.repliesAfterFollowUp}</dd>
                  </div>
                  <div className="flex justify-between border-t pt-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                    <dt style={{ color: 'var(--text-muted)' }}>Avg time to reply</dt>
                    <dd className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>
                      {data.followUpEffectiveness.avgHoursFollowUpToReply !== null
                        ? `${data.followUpEffectiveness.avgHoursFollowUpToReply}h`
                        : '—'}
                    </dd>
                  </div>
                </dl>
              </section>
            )}
          </div>
        </>
      )}
    </div>
  );
}
