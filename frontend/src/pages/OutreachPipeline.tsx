import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react';
import {
  Building2,
  GitPullRequest,
  LayoutGrid,
  List,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Company, Contact, Outreach, OutreachStatus, Resume } from '../types';
import { formatFullName, formatShortDate, humanizeEnum } from '../lib/utils';
import { EmptyState } from '../components/EmptyState';
import { formatOutreachStatus, StatusBadge } from '../components/StatusBadge';
import { OutreachFormModal, PIPELINE_STATUSES } from '../components/OutreachFormModal';

interface OutreachPipelineProps {
  onOpenOutreach: (outreachId: string) => void;
}

export function OutreachPipeline({ onOpenOutreach }: OutreachPipelineProps) {
  const [items, setItems] = useState<Outreach[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [resumes, setResumes] = useState<Resume[]>([]);

  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [query, setQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<OutreachStatus | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [outList, contactList, companyList, resumeList] = await Promise.all([
        api.get<Outreach[]>('/outreach'),
        api.get<Contact[]>('/contacts'),
        api.get<Company[]>('/companies'),
        api.get<Resume[]>('/resumes'),
      ]);
      setItems(outList);
      setContacts(contactList);
      setCompanies(companyList);
      setResumes(resumeList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pipeline.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (companyFilter && item.companyId !== companyFilter) return false;
      if (channelFilter && item.channel !== channelFilter) return false;
      if (!q) return true;
      const name = formatFullName(item.contact.firstName, item.contact.lastName).toLowerCase();
      return (
        name.includes(q) ||
        item.contact.email.toLowerCase().includes(q) ||
        (item.company?.name ?? '').toLowerCase().includes(q) ||
        (item.roleTitle ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, query, companyFilter, channelFilter]);

  const groupedByStatus = useMemo(() => {
    const map = new Map<OutreachStatus, Outreach[]>();
    for (const s of PIPELINE_STATUSES) map.set(s, []);
    for (const item of filtered) {
      const bucket = map.get(item.status) ?? map.get('DRAFT')!;
      bucket.push(item);
    }
    return map;
  }, [filtered]);

  const handleStatusChange = async (id: string, nextStatus: OutreachStatus) => {
    const prev = items.find((i) => i.id === id);
    if (!prev || prev.status === nextStatus) return;

    // Optimistic update for responsive Kanban feel
    setItems((curr) =>
      curr.map((i) =>
        i.id === id ? { ...i, status: nextStatus, lastActivityAt: new Date().toISOString() } : i
      )
    );
    setError(null);
    setFeedback(null);

    try {
      const updated = await api.patch<Outreach>(`/outreach/${id}/status`, { status: nextStatus });
      setItems((curr) => curr.map((i) => (i.id === id ? updated : i)));
      setFeedback(`Moved to ${formatOutreachStatus(nextStatus)}.`);
    } catch (err) {
      // Revert on error
      setItems((curr) => curr.map((i) => (i.id === id ? prev : i)));
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleDragStart = (e: DragEvent, id: string) => {
    setDraggedId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleDragOver = (e: DragEvent, status: OutreachStatus) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverStatus !== status) setDragOverStatus(status);
  };

  const handleDrop = (e: DragEvent, status: OutreachStatus) => {
    e.preventDefault();
    const id = draggedId || e.dataTransfer.getData('text/plain');
    setDraggedId(null);
    setDragOverStatus(null);
    if (id) void handleStatusChange(id, status);
  };

  const handleSaved = () => {
    setFeedback('Outreach opportunity created.');
    void load();
  };

  const hasFilters = Boolean(query.trim() || companyFilter || channelFilter);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Outreach Pipeline
            </h2>
            <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {items.length} {items.length === 1 ? 'opportunity' : 'opportunities'}
            </span>
          </div>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Drag cards across stages or use the quick status menu to persist changes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="inline-flex rounded-md border p-0.5"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}
          >
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              aria-label="Kanban view"
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: viewMode === 'kanban' ? 'var(--accent-soft)' : 'transparent',
                color: viewMode === 'kanban' ? 'var(--accent-text)' : 'var(--text-muted)',
              }}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Board
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: viewMode === 'list' ? 'var(--accent-soft)' : 'transparent',
                color: viewMode === 'list' ? 'var(--accent-text)' : 'var(--text-muted)',
              }}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCreate(true)}
            disabled={contacts.length === 0}
            title={contacts.length === 0 ? 'Add at least one contact first' : undefined}
            className="btn-primary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New outreach
          </button>
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className="flex items-center justify-between rounded-md border px-3.5 py-2 text-xs"
          style={{
            backgroundColor: 'var(--success-bg)',
            color: 'var(--success-text)',
            borderColor: 'var(--success-text)',
          }}
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div
          className="flex items-center justify-between rounded-md border px-3.5 py-2 text-xs"
          style={{
            backgroundColor: 'var(--danger-bg)',
            color: 'var(--danger-text)',
            borderColor: 'var(--danger-text)',
          }}
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Search & filters */}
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
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search contact, company, or role…"
              className="w-full bg-transparent text-sm outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>

          <select
            aria-label="Filter by company"
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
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
            aria-label="Filter by channel"
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="input-base py-1.5 text-xs sm:col-span-3"
          >
            <option value="">All channels</option>
            <option value="EMAIL">Email</option>
            <option value="LINKEDIN">LinkedIn</option>
            <option value="REFERRAL">Referral</option>
            <option value="PORTAL">Portal</option>
          </select>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="surface rounded-lg p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Loading outreach pipeline…
        </div>
      ) : items.length === 0 ? (
        <div className="surface rounded-lg">
          <EmptyState
            icon={GitPullRequest}
            title={contacts.length === 0 ? 'Add contacts to start outreach' : 'No outreach opportunities yet'}
            description={
              contacts.length === 0
                ? 'Create at least one HR/recruiter contact in Contacts before creating outreach records.'
                : 'Create your first outreach opportunity to start tracking stages on the Kanban board.'
            }
            actionLabel={contacts.length > 0 ? 'Create outreach' : undefined}
            onAction={contacts.length > 0 ? () => setShowCreate(true) : undefined}
          />
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="overflow-x-auto pb-4 -mx-1 px-1">
          <div className="flex gap-3 min-w-max">
            {PIPELINE_STATUSES.map((stage) => {
              const cards = groupedByStatus.get(stage) ?? [];
              const isDropTarget = dragOverStatus === stage;
              return (
                <section
                  key={stage}
                  aria-label={formatOutreachStatus(stage)}
                  onDragOver={(e) => handleDragOver(e, stage)}
                  onDragLeave={() => {
                    if (dragOverStatus === stage) setDragOverStatus(null);
                  }}
                  onDrop={(e) => handleDrop(e, stage)}
                  className="flex w-[264px] shrink-0 flex-col rounded-lg border transition-colors"
                  style={{
                    backgroundColor: isDropTarget ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                    borderColor: isDropTarget ? 'var(--accent)' : 'var(--border-default)',
                  }}
                >
                  <header
                    className="flex items-center justify-between border-b px-3 py-2.5"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <h3
                      className="text-xs font-semibold tracking-tight"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {formatOutreachStatus(stage)}
                    </h3>
                    <span
                      className="rounded px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      {cards.length}
                    </span>
                  </header>

                  <div className="flex-1 space-y-2 p-2 min-h-[140px]">
                    {cards.length === 0 ? (
                      <div
                        className="flex h-20 items-center justify-center rounded-md border border-dashed text-[11px]"
                        style={{
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        Drop here
                      </div>
                    ) : (
                      cards.map((card) => {
                        const contactName = formatFullName(
                          card.contact.firstName,
                          card.contact.lastName
                        );
                        return (
                          <article
                            key={card.id}
                            draggable
                            onDragStart={(e) => handleDragStart(e, card.id)}
                            onDragEnd={() => {
                              setDraggedId(null);
                              setDragOverStatus(null);
                            }}
                            className="surface rounded-md p-3 space-y-2 transition-opacity cursor-grab active:cursor-grabbing"
                            style={{
                              opacity: draggedId === card.id ? 0.5 : 1,
                            }}
                          >
                            <div className="space-y-0.5">
                              <button
                                type="button"
                                onClick={() => onOpenOutreach(card.id)}
                                className="block w-full truncate text-left text-sm font-medium hover:underline cursor-pointer"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                {contactName}
                              </button>
                              {card.company && (
                                <div
                                  className="flex items-center gap-1 truncate text-xs"
                                  style={{ color: 'var(--text-secondary)' }}
                                >
                                  <Building2 className="h-3 w-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
                                  <span className="truncate">{card.company.name}</span>
                                </div>
                              )}
                              {card.roleTitle && (
                                <div className="truncate text-xs" style={{ color: 'var(--text-muted)' }}>
                                  {card.roleTitle}
                                </div>
                              )}
                            </div>

                            <div
                              className="flex items-center justify-between gap-2 border-t pt-2"
                              style={{ borderColor: 'var(--border-subtle)' }}
                            >
                              <span
                                className="font-mono text-[10px] tabular-nums"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {formatShortDate(card.lastActivityAt)}
                              </span>
                              <select
                                aria-label={`Move ${contactName} to stage`}
                                value={card.status}
                                onChange={(e) =>
                                  void handleStatusChange(card.id, e.target.value as OutreachStatus)
                                }
                                onClick={(e) => e.stopPropagation()}
                                className="rounded border bg-transparent px-1 py-0.5 text-[10px] outline-none cursor-pointer"
                                style={{
                                  borderColor: 'var(--border-default)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {PIPELINE_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {formatOutreachStatus(s)}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="surface rounded-lg overflow-hidden">
          {filtered.length === 0 ? (
            <EmptyState
              compact
              icon={GitPullRequest}
              title="No matching outreach records"
              description={hasFilters ? 'Clear filters to view all opportunities.' : 'Create an outreach entry.'}
            />
          ) : (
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
                    <th className="px-4 py-2.5 font-medium">Contact</th>
                    <th className="px-4 py-2.5 font-medium">Company</th>
                    <th className="px-4 py-2.5 font-medium">Position</th>
                    <th className="px-4 py-2.5 font-medium">Channel</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">Last Activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {filtered.map((row) => {
                    const name = formatFullName(row.contact.firstName, row.contact.lastName);
                    return (
                      <tr key={row.id} className="hover:bg-[var(--bg-hover)]">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => onOpenOutreach(row.id)}
                            className="font-medium hover:underline cursor-pointer"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {name}
                          </button>
                        </td>
                        <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>
                          {row.company?.name ?? '—'}
                        </td>
                        <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>
                          {row.roleTitle ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                          {humanizeEnum(row.channel)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <StatusBadge status={row.status} />
                            <select
                              aria-label={`Change status for ${name}`}
                              value={row.status}
                              onChange={(e) =>
                                void handleStatusChange(row.id, e.target.value as OutreachStatus)
                              }
                              className="rounded border bg-transparent px-1.5 py-0.5 text-xs outline-none cursor-pointer"
                              style={{
                                borderColor: 'var(--border-default)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              {PIPELINE_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {formatOutreachStatus(s)}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td
                          className="px-4 py-3 text-right font-mono text-xs tabular-nums"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {formatShortDate(row.lastActivityAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <OutreachFormModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onSaved={handleSaved}
        contacts={contacts}
        companies={companies}
        resumes={resumes}
      />
    </div>
  );
}
