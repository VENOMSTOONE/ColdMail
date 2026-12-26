import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CalendarClock,
  Check,
  Clock,
  Edit2,
  ExternalLink,
  Plus,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type { FollowUp, FollowUpSuggestion, Outreach } from '../types';
import {
  DEFAULT_TIMEZONE,
  formatDateTime,
  formatFullName,
  formatRelativeDay,
  getDateKeyInTz,
} from '../lib/utils';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/StatusBadge';

interface FollowUpsProps {
  onOpenOutreach: (outreachId: string) => void;
}

type SectionKey = 'ALL' | 'DUE_TODAY' | 'OVERDUE' | 'UPCOMING' | 'COMPLETED';

export function FollowUps({ onOpenOutreach }: FollowUpsProps) {
  const [items, setItems] = useState<FollowUp[]>([]);
  const [outreaches, setOutreaches] = useState<Outreach[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [sectionFilter, setSectionFilter] = useState<SectionKey>('ALL');
  const [sortBy, setSortBy] = useState<'dueAt' | 'sequence' | 'createdAt'>('dueAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Schedule modal
  const [showSchedule, setShowSchedule] = useState(false);
  const [selectedOutreachId, setSelectedOutreachId] = useState('');
  const [suggestion, setSuggestion] = useState<FollowUpSuggestion | null>(null);
  const [loadingSuggestion, setLoadingSuggestion] = useState(false);
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTitle, setScheduleTitle] = useState('');
  const [scheduleNote, setScheduleNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Edit / Snooze / Cancel modals
  const [editing, setEditing] = useState<FollowUp | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editNote, setEditNote] = useState('');
  const [snoozing, setSnoozing] = useState<FollowUp | null>(null);
  const [snoozeDays, setSnoozeDays] = useState(2);
  const [cancelTarget, setCancelTarget] = useState<FollowUp | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ sortBy, sortDir });
      if (query.trim()) params.set('q', query.trim());
      const [fList, oList] = await Promise.all([
        api.get<FollowUp[]>(`/follow-ups?${params.toString()}`),
        api.get<Outreach[]>('/outreach'),
      ]);
      setItems(fList);
      setOutreaches(oList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load follow-ups.');
    } finally {
      setLoading(false);
    }
  }, [query, sortBy, sortDir]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 150);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!selectedOutreachId) {
      setSuggestion(null);
      return;
    }
    setLoadingSuggestion(true);
    api
      .get<FollowUpSuggestion>(`/follow-ups/suggest/${selectedOutreachId}`)
      .then((res) => {
        setSuggestion(res);
        if (res.suggestedDueAt) {
          setScheduleDate(getDateKeyInTz(res.suggestedDueAt, res.timezone || DEFAULT_TIMEZONE));
        }
        const target = outreaches.find((o) => o.id === selectedOutreachId);
        if (res.isAllowed) {
          setScheduleTitle(
            target?.roleTitle
              ? `Follow-up #${res.sequenceNumber} — ${target.roleTitle}`
              : `Follow-up #${res.sequenceNumber}`
          );
        }
      })
      .catch(() => setSuggestion(null))
      .finally(() => setLoadingSuggestion(false));
  }, [selectedOutreachId, outreaches]);

  const sections = useMemo(() => {
    const dueToday: FollowUp[] = [];
    const overdue: FollowUp[] = [];
    const upcoming: FollowUp[] = [];
    const completed: FollowUp[] = [];

    for (const item of items) {
      const bucket = item.bucket ?? 'UPCOMING';
      if (bucket === 'DUE_TODAY') dueToday.push(item);
      else if (bucket === 'OVERDUE') overdue.push(item);
      else if (bucket === 'UPCOMING') upcoming.push(item);
      else if (bucket === 'COMPLETED') completed.push(item);
    }
    return { dueToday, overdue, upcoming, completed };
  }, [items]);

  const handleSchedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedOutreachId) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      await api.post('/follow-ups', {
        outreachId: selectedOutreachId,
        title: scheduleTitle.trim() || undefined,
        dueAt: scheduleDate ? new Date(`${scheduleDate}T09:00:00+05:30`).toISOString() : undefined,
        note: scheduleNote.trim() || null,
      });
      setShowSchedule(false);
      setSelectedOutreachId('');
      setScheduleNote('');
      setScheduleTitle('');
      setScheduleDate('');
      setFeedback('Follow-up scheduled.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not schedule follow-up.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleComplete = async (item: FollowUp) => {
    setError(null);
    setFeedback(null);
    try {
      await api.patch(`/follow-ups/${item.id}`, { status: 'COMPLETED' });
      setFeedback(`Follow-up #${item.sequenceNumber} marked completed.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update follow-up.');
    }
  };

  const handleEditSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    setFeedback(null);
    try {
      await api.patch(`/follow-ups/${editing.id}`, {
        dueAt: new Date(`${editDate}T09:00:00+05:30`).toISOString(),
        note: editNote.trim() || null,
        markManual: true,
      });
      setEditing(null);
      setFeedback('Follow-up updated.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to edit follow-up.');
    }
  };

  const handleSnooze = async () => {
    if (!snoozing) return;
    setError(null);
    setFeedback(null);
    try {
      await api.post(`/follow-ups/${snoozing.id}/snooze`, { days: snoozeDays });
      setSnoozing(null);
      setFeedback(`Snoozed by ${snoozeDays} day${snoozeDays === 1 ? '' : 's'}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to snooze follow-up.');
    }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setError(null);
    setFeedback(null);
    try {
      await api.patch(`/follow-ups/${cancelTarget.id}`, { status: 'CANCELLED' });
      setCancelTarget(null);
      setFeedback('Follow-up cancelled.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel follow-up.');
    }
  };

  const renderRow = (item: FollowUp) => {
    const hrName = formatFullName(item.contact.firstName, item.contact.lastName);
    const companyName = item.outreach?.company?.name ?? item.contact.company?.name ?? '—';
    const isCompleted = item.status === 'COMPLETED';
    const isActive = item.status === 'PENDING' || item.status === 'SNOOZED';

    return (
      <li
        key={item.id}
        className="flex flex-col gap-3 px-5 py-3.5 hover:bg-[var(--bg-hover)] sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-3 min-w-0">
          {isActive ? (
            <button
              type="button"
              onClick={() => void handleComplete(item)}
              aria-label={`Mark follow-up for ${hrName} completed`}
              title="Mark completed"
              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border hover:border-[var(--accent)] cursor-pointer"
              style={{ borderColor: 'var(--border-default)' }}
            />
          ) : (
            <div
              className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded"
              style={{
                backgroundColor: isCompleted ? 'var(--accent)' : 'var(--bg-subtle)',
                color: '#ffffff',
              }}
            >
              {isCompleted && <Check className="h-3 w-3" strokeWidth={2.5} />}
            </div>
          )}

          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-sm font-medium ${isCompleted ? 'line-through opacity-65' : ''}`}
                style={{ color: 'var(--text-primary)' }}
              >
                {hrName}
              </span>
              <span
                className="rounded px-1.5 py-0.5 font-mono text-[10px] font-medium"
                style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
              >
                Follow-up #{item.sequenceNumber}
              </span>
              {item.outreach && <StatusBadge status={item.outreach.status} />}
            </div>

            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              <span>{companyName}</span>
              {item.outreach?.roleTitle && <span>· {item.outreach.roleTitle}</span>}
              <span>· Due {formatDateTime(item.dueAt)}</span>
              {item.lastEmailDate && <span>· Last email {formatDateTime(item.lastEmailDate)}</span>}
            </div>
            {item.note && (
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {item.note}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0 pl-8 sm:pl-0">
          <span
            className="mr-1 font-mono text-[11px] font-medium"
            style={{
              color:
                item.bucket === 'OVERDUE'
                  ? 'var(--danger-text)'
                  : item.bucket === 'DUE_TODAY'
                    ? 'var(--warning-text)'
                    : 'var(--text-muted)',
            }}
          >
            {isCompleted && item.completedAt
              ? `Done ${formatDateTime(item.completedAt)}`
              : formatRelativeDay(item.dueAt)}
          </span>

          {item.outreachId && (
            <button
              type="button"
              onClick={() => onOpenOutreach(item.outreachId!)}
              title="View outreach"
              className="rounded p-1.5 opacity-70 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
              style={{ color: 'var(--accent-text)' }}
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </button>
          )}

          {isActive && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditing(item);
                  setEditDate(getDateKeyInTz(item.dueAt));
                  setEditNote(item.note ?? '');
                }}
                title="Edit date or note"
                className="rounded p-1.5 opacity-70 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Edit2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSnoozing(item);
                  setSnoozeDays(2);
                }}
                title="Snooze"
                className="rounded p-1.5 opacity-70 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
                style={{ color: 'var(--warning-text)' }}
              >
                <Clock className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCancelTarget(item)}
                title="Cancel follow-up"
                className="rounded p-1.5 opacity-70 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
                style={{ color: 'var(--danger-text)' }}
              >
                <XCircle className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </li>
    );
  };

  const renderSection = (key: Exclude<SectionKey, 'ALL'>, title: string, list: FollowUp[], tone?: string) => {
    if (sectionFilter !== 'ALL' && sectionFilter !== key) return null;
    if (sectionFilter === 'ALL' && list.length === 0) return null;

    return (
      <section key={key} className="surface rounded-lg overflow-hidden">
        <div
          className="flex items-center justify-between border-b px-5 py-3"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
        >
          <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: tone ?? 'var(--text-primary)' }}>
            {title}
          </h3>
          <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {list.length}
          </span>
        </div>
        {list.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
            No follow-ups in {title.toLowerCase()}.
          </div>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {list.map(renderRow)}
          </ul>
        )}
      </section>
    );
  };

  const totalVisible =
    sections.dueToday.length +
    sections.overdue.length +
    sections.upcoming.length +
    sections.completed.length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Follow-ups
          </h2>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Scheduled nudges grouped by today&apos;s date in <span className="font-mono text-xs">Asia/Kolkata</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowSchedule(true)}
          disabled={outreaches.length === 0}
          className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer self-start"
        >
          <Plus className="h-3.5 w-3.5" />
          Schedule follow-up
        </button>
      </div>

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
      <div className="surface rounded-lg p-3 space-y-3">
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
              placeholder="Search HR name, company, or role…"
              className="w-full bg-transparent text-sm outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>

          <select
            aria-label="Sort follow-ups"
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [field, dir] = e.target.value.split(':') as [typeof sortBy, typeof sortDir];
              setSortBy(field);
              setSortDir(dir);
            }}
            className="input-base py-1.5 text-xs sm:col-span-6"
          >
            <option value="dueAt:asc">Due date (soonest first)</option>
            <option value="dueAt:desc">Due date (latest first)</option>
            <option value="sequence:asc">Sequence (1 → 3)</option>
            <option value="sequence:desc">Sequence (3 → 1)</option>
            <option value="createdAt:desc">Recently created</option>
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ALL', `All (${totalVisible})`],
              ['OVERDUE', `Overdue (${sections.overdue.length})`],
              ['DUE_TODAY', `Due Today (${sections.dueToday.length})`],
              ['UPCOMING', `Upcoming (${sections.upcoming.length})`],
              ['COMPLETED', `Completed (${sections.completed.length})`],
            ] as Array<[SectionKey, string]>
          ).map(([key, label]) => {
            const active = sectionFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSectionFilter(key)}
                className="rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-default)',
                  color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sections */}
      {loading ? (
        <div className="surface rounded-lg p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Loading follow-ups…
        </div>
      ) : totalVisible === 0 && sectionFilter === 'ALL' ? (
        <div className="surface rounded-lg">
          <EmptyState
            icon={CalendarClock}
            title="No follow-ups scheduled"
            description="Follow-ups can be scheduled for genuinely sent outreach emails using your configured intervals (default 4 / 5 / 7 days)."
            actionLabel={outreaches.length > 0 ? 'Schedule follow-up' : undefined}
            onAction={outreaches.length > 0 ? () => setShowSchedule(true) : undefined}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {renderSection('OVERDUE', 'Overdue', sections.overdue, 'var(--danger-text)')}
          {renderSection('DUE_TODAY', 'Due Today', sections.dueToday, 'var(--warning-text)')}
          {renderSection('UPCOMING', 'Upcoming', sections.upcoming)}
          {renderSection('COMPLETED', 'Completed', sections.completed, 'var(--success-text)')}
        </div>
      )}

      {/* Schedule Modal */}
      {showSchedule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setShowSchedule(false)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-md rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Schedule follow-up
              </h3>
              <button type="button" onClick={() => setShowSchedule(false)} className="cursor-pointer" style={{ color: 'var(--text-muted)' }}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSchedule} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Outreach opportunity <span style={{ color: 'var(--danger-text)' }}>*</span>
                </label>
                <select
                  required
                  value={selectedOutreachId}
                  onChange={(e) => setSelectedOutreachId(e.target.value)}
                  className="input-base w-full"
                >
                  <option value="">Select sent outreach…</option>
                  {outreaches.map((o) => (
                    <option key={o.id} value={o.id}>
                      {formatFullName(o.contact.firstName, o.contact.lastName)}
                      {o.company ? ` (${o.company.name})` : ''}
                      {o.roleTitle ? ` — ${o.roleTitle}` : ''} [{o.status}]
                    </option>
                  ))}
                </select>
              </div>

              {loadingSuggestion && (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Checking schedule rules…
                </p>
              )}

              {suggestion && !suggestion.isAllowed && (
                <div
                  className="rounded-md border px-3 py-2 text-xs"
                  style={{
                    backgroundColor: 'var(--warning-bg)',
                    color: 'var(--warning-text)',
                    borderColor: 'var(--warning-text)',
                  }}
                >
                  {suggestion.reason}
                </div>
              )}

              {suggestion && suggestion.isAllowed && (
                <>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Suggested: <strong>Follow-up #{suggestion.sequenceNumber}</strong> (+{suggestion.intervalDays} days)
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Title
                    </label>
                    <input
                      type="text"
                      value={scheduleTitle}
                      onChange={(e) => setScheduleTitle(e.target.value)}
                      className="input-base w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Scheduled date
                    </label>
                    <input
                      required
                      type="date"
                      value={scheduleDate}
                      onChange={(e) => setScheduleDate(e.target.value)}
                      className="input-base w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Notes
                    </label>
                    <textarea
                      rows={2}
                      value={scheduleNote}
                      onChange={(e) => setScheduleNote(e.target.value)}
                      placeholder="Optional context for this follow-up…"
                      className="input-base w-full resize-y"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSchedule(false)}
                  className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!suggestion?.isAllowed || submitting}
                  className="btn-primary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                >
                  {submitting ? 'Scheduling…' : 'Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setEditing(null)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-sm rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Edit follow-up #{editing.sequenceNumber}
            </h3>
            <form onSubmit={handleEditSave} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Scheduled date
                </label>
                <input
                  required
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="input-base w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Notes
                </label>
                <textarea
                  rows={3}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="input-base w-full resize-y"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer">
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Snooze Modal */}
      {snoozing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setSnoozing(null)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-sm rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Snooze follow-up #{snoozing.sequenceNumber}
            </h3>
            <div className="flex gap-2">
              {[1, 2, 3, 7].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSnoozeDays(d)}
                  className="flex-1 rounded-md border py-1.5 text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: snoozeDays === d ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    borderColor: snoozeDays === d ? 'var(--accent)' : 'var(--border-default)',
                    color: snoozeDays === d ? 'var(--accent-text)' : 'var(--text-secondary)',
                  }}
                >
                  +{d}d
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSnoozing(null)}
                className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button type="button" onClick={handleSnooze} className="btn-primary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer">
                Snooze
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Confirmation */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setCancelTarget(null)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-sm rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Cancel follow-up?
              </h3>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                Cancel <strong>Follow-up #{cancelTarget.sequenceNumber}</strong> for{' '}
                {formatFullName(cancelTarget.contact.firstName, cancelTarget.contact.lastName)}?
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Keep
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: '#dc2626' }}
              >
                Cancel follow-up
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
