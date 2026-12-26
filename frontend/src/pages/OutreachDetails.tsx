import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Edit2,
  ExternalLink,
  FileText,
  Mail,
  Send,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Company, Contact, OutreachDetail, OutreachStatus, Resume } from '../types';
import { formatDateTime, formatFullName, humanizeEnum } from '../lib/utils';
import { formatOutreachStatus, StatusBadge } from '../components/StatusBadge';
import { OutreachFormModal, PIPELINE_STATUSES } from '../components/OutreachFormModal';
import { EmailComposerModal } from '../components/EmailComposerModal';

interface OutreachDetailsProps {
  outreachId: string;
  onBack: () => void;
  onDeleted: () => void;
  onOpenContact?: (contactId: string) => void;
}

export function OutreachDetails({
  outreachId,
  onBack,
  onDeleted,
  onOpenContact,
}: OutreachDetailsProps) {
  const [item, setItem] = useState<OutreachDetail | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [resumes, setResumes] = useState<Resume[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmingSent, setConfirmingSent] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, cList, compList, rList] = await Promise.all([
        api.get<OutreachDetail>(`/outreach/${outreachId}`),
        api.get<Contact[]>('/contacts'),
        api.get<Company[]>('/companies'),
        api.get<Resume[]>('/resumes'),
      ]);
      setItem(detail);
      setContacts(cList);
      setCompanies(compList);
      setResumes(rList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load outreach details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [outreachId]);

  const handleStatusChange = async (nextStatus: OutreachStatus) => {
    if (!item || item.status === nextStatus) return;
    setError(null);
    setFeedback(null);
    try {
      await api.patch(`/outreach/${item.id}/status`, { status: nextStatus });
      setFeedback(`Status updated to ${formatOutreachStatus(nextStatus)}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleConfirmSent = async () => {
    if (!item) return;
    setConfirmingSent(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await api.post<OutreachDetail>(`/outreach/${item.id}/confirm-sent`, {});
      setItem(updated);
      setFeedback('Email manually confirmed as sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm sent.');
    } finally {
      setConfirmingSent(false);
    }
  };

  const handleDelete = async () => {
    if (!item) return;
    try {
      await api.del(`/outreach/${item.id}`);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete outreach.');
      setConfirmDelete(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to pipeline
        </button>
        <div className="surface h-52 animate-pulse rounded-lg" />
      </div>
    );
  }

  if (error && !item) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to pipeline
        </button>
        <div className="surface rounded-lg p-6 text-sm" style={{ color: 'var(--danger-text)' }}>
          {error}
        </div>
      </div>
    );
  }

  if (!item) return null;

  const contactName = formatFullName(item.contact.firstName, item.contact.lastName);
  const statusHistory = item.activities.filter((a) => a.type === 'STATUS_CHANGED');

  return (
    <div className="space-y-6">
      {/* Top actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline cursor-pointer self-start"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to pipeline
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {!item.sentAt && (
            <button
              type="button"
              disabled={confirmingSent}
              onClick={handleConfirmSent}
              className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {confirmingSent ? 'Saving…' : 'Mark email sent'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <Mail className="h-3.5 w-3.5" />
            Compose
          </button>
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <Edit2 className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer"
            style={{
              borderColor: 'var(--border-default)',
              color: 'var(--danger-text)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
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

      {/* Header card */}
      <section className="surface rounded-lg p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {item.roleTitle ?? 'Outreach Opportunity'}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
              <span className="inline-flex items-center gap-1">
                {onOpenContact ? (
                  <button
                    type="button"
                    onClick={() => onOpenContact(item.contactId)}
                    className="font-medium hover:underline cursor-pointer"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {contactName}
                  </button>
                ) : (
                  contactName
                )}
                <span className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                  ({item.contact.email})
                </span>
              </span>
              {item.company && (
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
                  {item.company.name}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <StatusBadge status={item.status} />
            <select
              aria-label="Change outreach status"
              value={item.status}
              onChange={(e) => void handleStatusChange(e.target.value as OutreachStatus)}
              className="input-base py-1 text-xs"
            >
              {PIPELINE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {formatOutreachStatus(s)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <dl
          className="grid grid-cols-2 gap-4 border-t pt-4 text-xs sm:grid-cols-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <dt style={{ color: 'var(--text-muted)' }}>Channel / Priority</dt>
            <dd className="mt-1 font-medium" style={{ color: 'var(--text-primary)' }}>
              {humanizeEnum(item.channel)} · {humanizeEnum(item.priority)}
            </dd>
          </div>
          <div>
            <dt style={{ color: 'var(--text-muted)' }}>Outreach Date</dt>
            <dd className="mt-1 inline-flex items-center gap-1 font-mono" style={{ color: 'var(--text-secondary)' }}>
              <Calendar className="h-3 w-3" />
              {item.outreachDate ? formatDateTime(item.outreachDate) : '—'}
            </dd>
          </div>
          <div>
            <dt style={{ color: 'var(--text-muted)' }}>Resume Used</dt>
            <dd className="mt-1 inline-flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
              <FileText className="h-3 w-3" />
              {item.resume
                ? `${item.resume.name}${item.resume.version ? ` (${item.resume.version})` : ''}`
                : 'None linked'}
            </dd>
          </div>
          <div>
            <dt style={{ color: 'var(--text-muted)' }}>Job Description</dt>
            <dd className="mt-1">
              {item.jobUrl ? (
                <a
                  href={item.jobUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:underline"
                  style={{ color: 'var(--accent-text)' }}
                >
                  Open listing
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>—</span>
              )}
            </dd>
          </div>
        </dl>

        {item.sentAt && (
          <div
            className="flex items-center gap-2 rounded-md border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--success-bg)',
              borderColor: 'var(--success-text)',
              color: 'var(--success-text)',
            }}
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>
              Manually confirmed sent on <strong>{formatDateTime(item.sentAt)}</strong>
            </span>
          </div>
        )}
      </section>

      {/* Main grid: Email content + Notes | Activity Timeline */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Email content */}
          <section className="surface rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
                <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  Email content
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="text-xs font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--accent-text)' }}
              >
                Edit draft
              </button>
            </div>

            {item.emailSubject || item.emailBody ? (
              <div className="space-y-2.5">
                <div
                  className="rounded-md border px-3 py-2 text-xs"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
                >
                  <span style={{ color: 'var(--text-muted)' }}>Subject: </span>
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    {item.emailSubject ?? '(No subject)'}
                  </span>
                </div>
                <pre
                  className="whitespace-pre-wrap font-sans text-sm leading-relaxed rounded-md border p-3.5"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                    backgroundColor: 'var(--bg-canvas)',
                  }}
                >
                  {item.emailBody || '(Empty body)'}
                </pre>
              </div>
            ) : (
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                No email draft saved for this outreach yet.
              </p>
            )}
          </section>

          {/* Notes */}
          <section className="surface rounded-lg p-5 space-y-2">
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Personal notes
            </h3>
            {item.notes ? (
              <p className="whitespace-pre-wrap text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {item.notes}
              </p>
            ) : (
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                No notes recorded yet.
              </p>
            )}
          </section>

          {/* Follow-up history */}
          <section className="surface rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Follow-ups ({item.followUps.length})
            </h3>
            {item.followUps.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No follow-ups scheduled for this outreach yet.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {item.followUps.map((f) => (
                  <li
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                    style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-medium" style={{ color: 'var(--text-primary)' }}>
                        #{f.sequenceNumber}
                      </span>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {formatDateTime(f.dueAt)}
                      </span>
                      {f.completedAt && (
                        <span style={{ color: 'var(--text-muted)' }}>
                          · Done {formatDateTime(f.completedAt)}
                        </span>
                      )}
                    </div>
                    <StatusBadge status={f.status} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Status history summary */}
          <section className="surface rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Status change history ({statusHistory.length})
            </h3>
            {statusHistory.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No status transitions recorded yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {statusHistory.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      {h.fromStatus && <StatusBadge status={h.fromStatus} />}
                      {h.fromStatus && <span style={{ color: 'var(--text-muted)' }}>→</span>}
                      {h.toStatus && <StatusBadge status={h.toStatus} />}
                    </div>
                    <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {formatDateTime(h.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Complete activity timeline */}
        <aside className="surface rounded-lg p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Activity timeline ({item.activities.length})
            </h3>
          </div>

          {item.activities.length === 0 ? (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              No activity recorded yet.
            </p>
          ) : (
            <ol className="relative space-y-4 border-l pl-4" style={{ borderColor: 'var(--border-default)' }}>
              {item.activities.map((act) => (
                <li key={act.id} className="relative">
                  <span
                    className="absolute -left-[21px] top-1 h-2 w-2 rounded-full"
                    style={{
                      backgroundColor:
                        act.type === 'EMAIL_SENT'
                          ? '#10b981'
                          : act.type === 'STATUS_CHANGED'
                            ? 'var(--accent)'
                            : 'var(--text-muted)',
                    }}
                  />
                  <div className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                    {act.title}
                  </div>
                  {act.description && (
                    <div className="mt-0.5 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {act.description}
                    </div>
                  )}
                  <div className="mt-1 flex items-center gap-2 font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    <span>{formatDateTime(act.createdAt)}</span>
                    <span>·</span>
                    <span>{humanizeEnum(act.source)}</span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>

      <OutreachFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          setFeedback('Outreach updated.');
          void load();
        }}
        contacts={contacts}
        companies={companies}
        resumes={resumes}
        initialOutreach={item}
      />

      <EmailComposerModal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        onDraftSaved={() => {
          setFeedback('Email draft saved.');
          void load();
        }}
        initialContactId={item.contactId}
        initialOutreachId={item.id}
      />

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setConfirmDelete(false)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-sm rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Delete outreach record?
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                This permanently removes this outreach opportunity and its activity history from your local database.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: '#dc2626' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
