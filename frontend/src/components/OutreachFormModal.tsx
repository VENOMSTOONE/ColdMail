import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api } from '../lib/api';
import type { Company, Contact, Outreach, OutreachStatus, Resume } from '../types';
import { formatFullName } from '../lib/utils';
import { formatOutreachStatus } from './StatusBadge';

export const PIPELINE_STATUSES: OutreachStatus[] = [
  'DRAFT',
  'READY_TO_SEND',
  'SENT',
  'FOLLOW_UP_1',
  'FOLLOW_UP_2',
  'REPLIED',
  'INTERVIEW',
  'REJECTED',
  'NO_RESPONSE',
  'CLOSED',
];

interface OutreachFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (outreach: Outreach, isEdit: boolean) => void;
  contacts: Contact[];
  companies: Company[];
  resumes: Resume[];
  initialOutreach?: Outreach | null;
}

export function OutreachFormModal({
  open,
  onClose,
  onSaved,
  contacts,
  companies,
  resumes,
  initialOutreach,
}: OutreachFormModalProps) {
  const isEdit = Boolean(initialOutreach);

  const [contactId, setContactId] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [jobUrl, setJobUrl] = useState('');
  const [outreachDate, setOutreachDate] = useState('');
  const [status, setStatus] = useState<OutreachStatus>('DRAFT');
  const [channel, setChannel] = useState<'EMAIL' | 'LINKEDIN' | 'REFERRAL' | 'PORTAL'>('EMAIL');
  const [priority, setPriority] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');
  const [resumeId, setResumeId] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [notes, setNotes] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialOutreach) {
      setContactId(initialOutreach.contactId);
      setCompanyId(initialOutreach.companyId ?? '');
      setRoleTitle(initialOutreach.roleTitle ?? '');
      setJobUrl(initialOutreach.jobUrl ?? '');
      setOutreachDate(initialOutreach.outreachDate ? initialOutreach.outreachDate.slice(0, 10) : '');
      setStatus(initialOutreach.status);
      setChannel(initialOutreach.channel);
      setPriority(initialOutreach.priority);
      setResumeId(initialOutreach.resumeId ?? '');
      setEmailSubject(initialOutreach.emailSubject ?? '');
      setEmailBody(initialOutreach.emailBody ?? '');
      setNotes(initialOutreach.notes ?? '');
    } else {
      setContactId('');
      setCompanyId('');
      setRoleTitle('');
      setJobUrl('');
      setOutreachDate('');
      setStatus('DRAFT');
      setChannel('EMAIL');
      setPriority('MEDIUM');
      setResumeId(resumes.find((r) => r.isDefault)?.id ?? '');
      setEmailSubject('');
      setEmailBody('');
      setNotes('');
    }
  }, [open, initialOutreach, resumes]);

  if (!open) return null;

  const handleContactSelect = (nextContactId: string) => {
    setContactId(nextContactId);
    const chosen = contacts.find((c) => c.id === nextContactId);
    if (chosen && chosen.companyId) {
      setCompanyId(chosen.companyId);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!contactId) {
      setError('Please select an HR contact.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        contactId,
        companyId: companyId || null,
        resumeId: resumeId || null,
        roleTitle: roleTitle.trim() || null,
        jobUrl: jobUrl.trim() || null,
        status,
        channel,
        priority,
        outreachDate: outreachDate ? new Date(`${outreachDate}T09:00:00`).toISOString() : null,
        emailSubject: emailSubject.trim() || null,
        emailBody: emailBody.trim() || null,
        notes: notes.trim() || null,
      };

      const saved = isEdit
        ? await api.patch<Outreach>(`/outreach/${initialOutreach!.id}`, payload)
        : await api.post<Outreach>('/outreach', payload);

      onSaved(saved, isEdit);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save outreach.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="outreach-modal-title"
        className="surface relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg shadow-xl"
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <h3 id="outreach-modal-title" className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {isEdit ? 'Edit outreach' : 'Create outreach'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1 hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto p-5 space-y-4">
          {error && (
            <div
              className="rounded-md border px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--danger-bg)',
                color: 'var(--danger-text)',
                borderColor: 'var(--danger-text)',
              }}
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                HR Contact <span style={{ color: 'var(--danger-text)' }}>*</span>
              </label>
              <select
                required
                value={contactId}
                onChange={(e) => handleContactSelect(e.target.value)}
                className="input-base w-full"
              >
                <option value="">Select contact…</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatFullName(c.firstName, c.lastName)} — {c.email}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Company
              </label>
              <select
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
                className="input-base w-full"
              >
                <option value="">No company linked</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Job position
              </label>
              <input
                type="text"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="Software Engineer (Frontend)"
                className="input-base w-full"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Job description URL
              </label>
              <input
                type="text"
                value={jobUrl}
                onChange={(e) => setJobUrl(e.target.value)}
                placeholder="https://careers.company.com/..."
                className="input-base w-full"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Pipeline status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as OutreachStatus)}
                className="input-base w-full"
              >
                {PIPELINE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {formatOutreachStatus(s)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Outreach date
              </label>
              <input
                type="date"
                value={outreachDate}
                onChange={(e) => setOutreachDate(e.target.value)}
                className="input-base w-full"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Resume version
              </label>
              <select
                value={resumeId}
                onChange={(e) => setResumeId(e.target.value)}
                className="input-base w-full"
              >
                <option value="">No resume selected</option>
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}{r.version ? ` (${r.version})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Channel
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as typeof channel)}
                  className="input-base w-full"
                >
                  <option value="EMAIL">Email</option>
                  <option value="LINKEDIN">LinkedIn</option>
                  <option value="REFERRAL">Referral</option>
                  <option value="PORTAL">Portal</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as typeof priority)}
                  className="input-base w-full"
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                </select>
              </div>
            </div>
          </div>

          <div
            className="border-t pt-4 space-y-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
              Email draft (saved locally — not sent automatically)
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Subject
              </label>
              <input
                type="text"
                value={emailSubject}
                onChange={(e) => setEmailSubject(e.target.value)}
                placeholder="Application for Frontend Engineer — Your Name"
                className="input-base w-full"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Body
              </label>
              <textarea
                rows={4}
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                placeholder="Write your outreach email draft here…"
                className="input-base w-full resize-y"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Personal notes
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any context about this application or recruiter…"
              className="input-base w-full resize-y"
            />
          </div>

          <div
            className="flex items-center justify-end gap-2 border-t pt-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary rounded-md px-3.5 py-1.5 text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-primary rounded-md px-4 py-1.5 text-sm font-medium cursor-pointer"
            >
              {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Save outreach'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
