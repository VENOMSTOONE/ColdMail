import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Search, Send } from 'lucide-react';
import { api } from '../lib/api';
import type { PaginatedSentEmailsResponse, SentEmailRecord } from '../types';
import { formatDateTime, formatFullName } from '../lib/utils';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/StatusBadge';

interface SentEmailsProps {
  onOpenOutreach: (outreachId: string) => void;
}

export function SentEmails({ onOpenOutreach }: SentEmailsProps) {
  const [items, setItems] = useState<SentEmailRecord[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '20',
      });
      if (query.trim()) params.set('q', query.trim());
      if (statusFilter) params.set('status', statusFilter);

      const res = await api.get<PaginatedSentEmailsResponse>(`/gmail/sent?${params.toString()}`);
      setItems(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sent emails.');
    } finally {
      setLoading(false);
    }
  }, [page, query, statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 150);
    return () => window.clearTimeout(timer);
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Sent Emails
            </h2>
            <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {total} records
            </span>
          </div>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            History of emails submitted via Gmail API or manually confirmed sent.
          </p>
        </div>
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

      <div className="surface rounded-lg p-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
          <div
            className="flex items-center gap-2 rounded-md border px-3 py-1.5 sm:col-span-9"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search recipient, company, subject, or Gmail message ID…"
              className="w-full bg-transparent text-sm outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
          <select
            aria-label="Filter by send status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="input-base py-1.5 text-xs sm:col-span-3"
          >
            <option value="">All statuses</option>
            <option value="SENT">Sent</option>
            <option value="FAILED">Failed</option>
            <option value="AMBIGUOUS">Ambiguous</option>
          </select>
        </div>
      </div>

      <div className="surface rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading sent emails…
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={Send}
            title="No sent emails yet"
            description="Connect Gmail in Settings and send an email from the Email Composer to see confirmed submissions here."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr
                    className="border-b text-xs"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <th className="px-4 py-2.5 font-medium">Recipient</th>
                    <th className="px-4 py-2.5 font-medium">Company</th>
                    <th className="px-4 py-2.5 font-medium">Subject</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 font-medium">Outreach</th>
                    <th className="px-4 py-2.5 font-medium">Gmail ID</th>
                    <th className="px-4 py-2.5 text-right font-medium">Sent</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {items.map((row) => {
                    const companyName = row.outreach?.company?.name ?? row.contact.company?.name ?? '—';
                    return (
                      <tr key={row.id} className="hover:bg-[var(--bg-hover)]">
                        <td className="px-4 py-3">
                          <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
                            {formatFullName(row.contact.firstName, row.contact.lastName)}
                          </div>
                          <div className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                            {row.toEmail}
                          </div>
                        </td>
                        <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>
                          {companyName}
                        </td>
                        <td className="px-4 py-3 max-w-xs truncate" style={{ color: 'var(--text-primary)' }}>
                          {row.subject}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={row.status} />
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {row.outreachId ? (
                            <button
                              type="button"
                              onClick={() => onOpenOutreach(row.outreachId!)}
                              className="inline-flex items-center gap-1 hover:underline cursor-pointer"
                              style={{ color: 'var(--accent-text)' }}
                            >
                              {row.outreach?.roleTitle ?? 'View'}
                              <ExternalLink className="h-3 w-3" />
                            </button>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {row.gmailMessageId ?? '—'}
                        </td>
                        <td
                          className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {formatDateTime(row.sentAt ?? row.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div
              className="flex items-center justify-between border-t px-4 py-2.5 text-xs"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <span className="tabular-nums">Total: {total}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn-secondary inline-flex items-center gap-1 rounded px-2 py-1 text-xs disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="font-mono tabular-nums px-1">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="btn-secondary inline-flex items-center gap-1 rounded px-2 py-1 text-xs disabled:opacity-40 cursor-pointer"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
