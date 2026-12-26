import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Inbox, RefreshCw, Search } from 'lucide-react';
import { api } from '../lib/api';
import type { Company, PaginatedRepliesResponse, ReplyRecord } from '../types';
import { formatDateTime, formatFullName } from '../lib/utils';
import { EmptyState } from '../components/EmptyState';
import { ConversationView } from '../components/ConversationView';

interface RepliesProps {
  onOpenOutreach: (outreachId: string) => void;
}

export function Replies({ onOpenOutreach }: RepliesProps) {
  const [items, setItems] = useState<ReplyRecord[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [query, setQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [readFilter, setReadFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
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
      if (companyFilter) params.set('companyId', companyFilter);
      if (readFilter) params.set('read', readFilter);

      const [res, compList] = await Promise.all([
        api.get<PaginatedRepliesResponse>(`/gmail/replies?${params.toString()}`),
        api.get<Company[]>('/companies'),
      ]);
      setItems(res.items);
      setTotal(res.total);
      setUnreadCount(res.unreadCount);
      setTotalPages(res.totalPages);
      setCompanies(compList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load replies.');
    } finally {
      setLoading(false);
    }
  }, [page, query, companyFilter, readFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 150);
    return () => window.clearTimeout(timer);
  }, [load]);

  const handleSyncNow = async () => {
    setSyncing(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await api.post<{
        skipped: boolean;
        reason?: string;
        messagesProcessed: number;
        repliesDetected: number;
      }>('/gmail/sync', {});
      if (res.skipped) {
        setFeedback(res.reason ?? 'Sync skipped.');
      } else {
        setFeedback(
          `Sync complete: ${res.messagesProcessed} checked, ${res.repliesDetected} new repl${
            res.repliesDetected === 1 ? 'y' : 'ies'
          } detected.`
        );
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenReply = async (reply: ReplyRecord) => {
    if (!reply.isRead) {
      await api.patch(`/gmail/replies/${reply.id}/read`, { isRead: true }).catch(() => null);
      setItems((prev) => prev.map((r) => (r.id === reply.id ? { ...r, isRead: true } : r)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    if (reply.gmailThreadId) {
      setSelectedThreadId(reply.gmailThreadId);
    }
  };

  if (selectedThreadId) {
    return (
      <ConversationView
        threadId={selectedThreadId}
        onBack={() => setSelectedThreadId(null)}
        onOpenOutreach={onOpenOutreach}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Replies
            </h2>
            <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {unreadCount} unread · {total} total
            </span>
          </div>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Verified HR replies matched automatically to your outreach threads.
          </p>
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={handleSyncNow}
          className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer self-start"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing…' : 'Sync now'}
        </button>
      </div>

      {feedback && (
        <div
          className="rounded-md border px-3.5 py-2 text-xs"
          style={{
            backgroundColor: 'var(--success-bg)',
            color: 'var(--success-text)',
            borderColor: 'var(--success-text)',
          }}
        >
          {feedback}
        </div>
      )}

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
            className="flex items-center gap-2 rounded-md border px-3 py-1.5 sm:col-span-6"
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
              placeholder="Search HR name, company, or subject…"
              className="w-full bg-transparent text-sm outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>

          <select
            aria-label="Filter by company"
            value={companyFilter}
            onChange={(e) => {
              setCompanyFilter(e.target.value);
              setPage(1);
            }}
            className="input-base py-1.5 text-xs sm:col-span-3"
          >
            <option value="">All companies</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by read state"
            value={readFilter}
            onChange={(e) => {
              setReadFilter(e.target.value);
              setPage(1);
            }}
            className="input-base py-1.5 text-xs sm:col-span-3"
          >
            <option value="">All messages</option>
            <option value="unread">Unread only</option>
            <option value="read">Read only</option>
          </select>
        </div>
      </div>

      <div className="surface rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading replies…
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No replies detected yet"
            description="When HR contacts reply to your sent Gmail threads, background sync (every 2 min) will detect and display them here."
          />
        ) : (
          <>
            <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {items.map((reply) => {
                const name = formatFullName(reply.contact.firstName, reply.contact.lastName);
                const companyName = reply.outreach?.company?.name ?? reply.contact.company?.name ?? '';
                return (
                  <li key={reply.id}>
                    <button
                      type="button"
                      onClick={() => void handleOpenReply(reply)}
                      className="flex w-full items-start justify-between gap-4 px-5 py-3.5 text-left hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className="mt-2 h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: reply.isRead ? 'transparent' : 'var(--accent)',
                          }}
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 text-sm">
                            <span
                              className={reply.isRead ? 'font-medium' : 'font-semibold'}
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {name}
                            </span>
                            {companyName && (
                              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                                {companyName}
                              </span>
                            )}
                            {reply.outreach?.roleTitle && (
                              <span className="text-xs" style={{ color: 'var(--accent-text)' }}>
                                · {reply.outreach.roleTitle}
                              </span>
                            )}
                          </div>
                          <div
                            className={`mt-0.5 truncate text-sm ${reply.isRead ? '' : 'font-medium'}`}
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {reply.subject}
                          </div>
                          {reply.snippet && (
                            <p className="mt-0.5 truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                              {reply.snippet}
                            </p>
                          )}
                        </div>
                      </div>

                      <span
                        className="shrink-0 font-mono text-[11px] whitespace-nowrap"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {formatDateTime(reply.receivedAt ?? reply.createdAt)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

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
