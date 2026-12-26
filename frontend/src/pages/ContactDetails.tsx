import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CalendarClock,
  Edit2,
  ExternalLink,
  GitPullRequest,
  Mail,
  MapPin,
  Phone,
  Trash2,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Company, Contact, ContactDetail } from '../types';
import {
  formatDateTime,
  formatFullName,
  formatRelativeDay,
  formatShortDate,
  humanizeEnum,
} from '../lib/utils';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/StatusBadge';
import { ContactFormModal } from '../components/ContactFormModal';
import { EmailComposerModal } from '../components/EmailComposerModal';

interface ContactDetailsProps {
  contactId: string;
  onBack: () => void;
  onDeleted: () => void;
  onOpenCompanies?: (companyId: string) => void;
}

export function ContactDetails({
  contactId,
  onBack,
  onDeleted,
  onOpenCompanies,
}: ContactDetailsProps) {
  const [contact, setContact] = useState<ContactDetail | null>(null);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [changingCompany, setChangingCompany] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, compList] = await Promise.all([
        api.get<ContactDetail>(`/contacts/${contactId}`),
        api.get<Company[]>('/companies'),
      ]);
      setContact(detail);
      setCompanies(compList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load contact details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [contactId]);

  const handleCompanyChange = async (newCompanyId: string) => {
    if (!contact) return;
    setChangingCompany(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await api.patch<ContactDetail>(`/contacts/${contact.id}`, {
        companyId: newCompanyId || null,
      });
      setContact(updated);
      setFeedback('Company association updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update company.');
    } finally {
      setChangingCompany(false);
    }
  };

  const handleDelete = async () => {
    if (!contact) return;
    try {
      await api.del(`/contacts/${contact.id}`);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete contact.');
      setConfirmDelete(false);
    }
  };

  const handleSaved = (_saved: Contact) => {
    setFeedback('Contact updated.');
    void load();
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
          Back to contacts
        </button>
        <div className="surface h-48 animate-pulse rounded-lg" />
      </div>
    );
  }

  if (error && !contact) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to contacts
        </button>
        <div className="surface rounded-lg p-6 text-sm" style={{ color: 'var(--danger-text)' }}>
          {error}
        </div>
      </div>
    );
  }

  if (!contact) return null;

  const fullName = formatFullName(contact.firstName, contact.lastName);

  return (
    <div className="space-y-6">
      {/* Top navigation & actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline cursor-pointer self-start"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to contacts
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <Mail className="h-3.5 w-3.5" />
            Compose email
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

      {/* Profile Header */}
      <section className="surface rounded-lg p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {fullName}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
              {contact.title && <span>{contact.title}</span>}
              {contact.company && (
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
                  {onOpenCompanies ? (
                    <button
                      type="button"
                      onClick={() => onOpenCompanies(contact.company!.id)}
                      className="hover:underline cursor-pointer"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      {contact.company.name}
                    </button>
                  ) : (
                    contact.company.name
                  )}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
            <Calendar className="h-3.5 w-3.5" />
            Added {formatDateTime(contact.createdAt)}
          </div>
        </div>

        <div
          className="mt-5 grid grid-cols-1 gap-4 border-t pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Email
            </div>
            <div className="mt-1 flex items-center gap-1.5 font-mono text-xs truncate" style={{ color: 'var(--text-primary)' }}>
              <Mail className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <span className="truncate">{contact.email}</span>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Phone
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-primary)' }}>
              <Phone className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              {contact.phone ?? '—'}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Location
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-primary)' }}>
              <MapPin className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              {contact.location ?? '—'}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              LinkedIn
            </div>
            <div className="mt-1 text-xs">
              {contact.linkedinUrl ? (
                <a
                  href={contact.linkedinUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:underline"
                  style={{ color: 'var(--accent-text)' }}
                >
                  Open profile
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>—</span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Two-column layout: Company + Notes */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="surface rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Company association
            </h3>
            {contact.company && onOpenCompanies && (
              <button
                type="button"
                onClick={() => onOpenCompanies(contact.company!.id)}
                className="text-xs font-medium hover:underline cursor-pointer"
                style={{ color: 'var(--accent-text)' }}
              >
                View all contacts
              </button>
            )}
          </div>
          <select
            disabled={changingCompany}
            value={contact.companyId ?? ''}
            onChange={(e) => handleCompanyChange(e.target.value)}
            className="input-base w-full"
          >
            <option value="">No company linked</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          {contact.company && (
            <dl className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Domain</dt>
                <dd className="font-mono mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {contact.company.domain ?? '—'}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Industry</dt>
                <dd className="mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {contact.company.industry ?? '—'}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Location</dt>
                <dd className="mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {contact.company.location ?? '—'}
                </dd>
              </div>
              <div>
                <dt style={{ color: 'var(--text-muted)' }}>Source</dt>
                <dd className="mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {contact.source ? humanizeEnum(contact.source) : 'Manual'}
                </dd>
              </div>
            </dl>
          )}
        </section>

        <section className="surface rounded-lg p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Personal notes
            </h3>
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="text-xs font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--accent-text)' }}
            >
              Edit notes
            </button>
          </div>
          {contact.notes ? (
            <p className="whitespace-pre-wrap text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {contact.notes}
            </p>
          ) : (
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              No notes recorded for this contact yet.
            </p>
          )}
        </section>
      </div>

      {/* Outreach History */}
      <section className="surface rounded-lg overflow-hidden">
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            Outreach history ({contact.outreaches.length})
          </h3>
        </div>
        {contact.outreaches.length === 0 ? (
          <EmptyState
            compact
            icon={GitPullRequest}
            title="No outreach history yet"
            description="When you start outreach for this contact in the Pipeline, every status change will appear here."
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
                  <th className="px-5 py-2 font-medium">Role</th>
                  <th className="px-5 py-2 font-medium">Channel</th>
                  <th className="px-5 py-2 font-medium">Status</th>
                  <th className="px-5 py-2 text-right font-medium">Last Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {contact.outreaches.map((o) => (
                  <tr key={o.id}>
                    <td className="px-5 py-2.5" style={{ color: 'var(--text-primary)' }}>
                      {o.roleTitle ?? 'General outreach'}
                    </td>
                    <td className="px-5 py-2.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {humanizeEnum(o.channel)}
                    </td>
                    <td className="px-5 py-2.5">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                      {formatShortDate(o.lastActivityAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Email & Follow-up history */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="surface rounded-lg overflow-hidden">
          <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Email history ({contact.emailMessages.length})
            </h3>
          </div>
          {contact.emailMessages.length === 0 ? (
            <EmptyState
              compact
              icon={Mail}
              title="No email history yet"
              description="Email conversations will appear here once logged or synced via Gmail in a later phase."
            />
          ) : (
            <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {contact.emailMessages.map((msg) => (
                <li key={msg.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                      {msg.subject}
                    </span>
                    <StatusBadge status={msg.status} />
                  </div>
                  <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                    {humanizeEnum(msg.direction)} · {formatDateTime(msg.sentAt ?? msg.receivedAt ?? msg.createdAt)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="surface rounded-lg overflow-hidden">
          <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--border-subtle)' }}>
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Follow-up history ({contact.followUps.length})
            </h3>
          </div>
          {contact.followUps.length === 0 ? (
            <EmptyState
              compact
              icon={CalendarClock}
              title="No follow-ups yet"
              description="Schedule reminders for this contact from the Follow-ups page."
            />
          ) : (
            <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {contact.followUps.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                      {f.title}
                    </div>
                    <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {formatDateTime(f.dueAt)} · {formatRelativeDay(f.dueAt)}
                    </div>
                  </div>
                  <StatusBadge status={f.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ContactFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        onSaved={handleSaved}
        companies={companies}
        initialContact={contact}
      />

      <EmailComposerModal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        onDraftSaved={() => {
          setFeedback('Email draft saved.');
          void load();
        }}
        initialContactId={contact.id}
      />

      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setConfirmDelete(false)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-sm rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Delete contact?
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                This permanently removes <strong>{fullName}</strong> along with their associated outreach and follow-up
                records from your local database.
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
                Delete contact
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
