import { useEffect, useState, type FormEvent } from 'react';
import { Building2, X } from 'lucide-react';
import { api } from '../lib/api';
import type { Company, Contact } from '../types';
import { formatFullName } from '../lib/utils';

interface ContactFormModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (contact: Contact, isEdit: boolean) => void;
  companies: Company[];
  initialContact?: Contact | null;
}

export function ContactFormModal({
  open,
  onClose,
  onSaved,
  companies,
  initialContact,
}: ContactFormModalProps) {
  const isEdit = Boolean(initialContact);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [title, setTitle] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [companyMode, setCompanyMode] = useState<'existing' | 'new'>('existing');
  const [companyId, setCompanyId] = useState('');
  const [newCompanyName, setNewCompanyName] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setServerError(null);
    setCompanyMode('existing');
    setNewCompanyName('');

    if (initialContact) {
      setFullName(formatFullName(initialContact.firstName, initialContact.lastName));
      setEmail(initialContact.email);
      setPhone(initialContact.phone ?? '');
      setTitle(initialContact.title ?? '');
      setLinkedinUrl(initialContact.linkedinUrl ?? '');
      setLocation(initialContact.location ?? '');
      setNotes(initialContact.notes ?? '');
      setCompanyId(initialContact.companyId ?? '');
    } else {
      setFullName('');
      setEmail('');
      setPhone('');
      setTitle('');
      setLinkedinUrl('');
      setLocation('');
      setNotes('');
      setCompanyId('');
    }
  }, [open, initialContact]);

  if (!open) return null;

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!fullName.trim()) {
      errs.fullName = 'Full name is required.';
    }
    const emailTrim = email.trim();
    if (!emailTrim) {
      errs.email = 'Email address is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      errs.email = 'Enter a valid email address.';
    }
    if (linkedinUrl.trim()) {
      const candidate = /^https?:\/\//i.test(linkedinUrl.trim())
        ? linkedinUrl.trim()
        : `https://${linkedinUrl.trim()}`;
      try {
        new URL(candidate);
      } catch {
        errs.linkedinUrl = 'Enter a valid URL.';
      }
    }
    if (companyMode === 'new' && !newCompanyName.trim()) {
      errs.newCompanyName = 'Enter a company name or switch to existing.';
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      const payload = {
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        title: title.trim() || null,
        linkedinUrl: linkedinUrl.trim() || null,
        location: location.trim() || null,
        notes: notes.trim() || null,
        companyId: companyMode === 'existing' ? companyId || null : null,
        newCompanyName: companyMode === 'new' ? newCompanyName.trim() : null,
      };

      const saved = isEdit
        ? await api.patch<Contact>(`/contacts/${initialContact!.id}`, payload)
        : await api.post<Contact>('/contacts', payload);

      onSaved(saved, isEdit);
      onClose();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Failed to save contact.');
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
        aria-labelledby="contact-modal-title"
        className="surface relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-lg shadow-xl"
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <h3 id="contact-modal-title" className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {isEdit ? 'Edit contact' : 'Add contact'}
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
          {serverError && (
            <div
              className="rounded-md border px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--danger-bg)',
                color: 'var(--danger-text)',
                borderColor: 'var(--danger-text)',
              }}
            >
              {serverError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Full name <span style={{ color: 'var(--danger-text)' }}>*</span>
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: '' }));
                }}
                placeholder="Priya Sharma"
                className="input-base w-full"
                autoFocus
              />
              {fieldErrors.fullName && (
                <p className="mt-1 text-[11px]" style={{ color: 'var(--danger-text)' }}>
                  {fieldErrors.fullName}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Email address <span style={{ color: 'var(--danger-text)' }}>*</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
                }}
                placeholder="priya@company.com"
                className="input-base w-full"
              />
              {fieldErrors.email && (
                <p className="mt-1 text-[11px]" style={{ color: 'var(--danger-text)' }}>
                  {fieldErrors.email}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Designation
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Technical Recruiter"
                className="input-base w-full"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Phone number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 415 555 0198"
                className="input-base w-full"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Bengaluru / Remote"
                className="input-base w-full"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                LinkedIn URL
              </label>
              <input
                type="text"
                value={linkedinUrl}
                onChange={(e) => {
                  setLinkedinUrl(e.target.value);
                  if (fieldErrors.linkedinUrl) setFieldErrors((p) => ({ ...p, linkedinUrl: '' }));
                }}
                placeholder="https://linkedin.com/in/..."
                className="input-base w-full"
              />
              {fieldErrors.linkedinUrl && (
                <p className="mt-1 text-[11px]" style={{ color: 'var(--danger-text)' }}>
                  {fieldErrors.linkedinUrl}
                </p>
              )}
            </div>
          </div>

          {/* Company association: existing or inline create */}
          <div
            className="rounded-md border p-3.5 space-y-2.5"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                <Building2 className="h-3.5 w-3.5" />
                Company
              </div>
              <div className="flex gap-1 text-[11px]">
                <button
                  type="button"
                  onClick={() => setCompanyMode('existing')}
                  className="rounded px-2 py-0.5 font-medium cursor-pointer"
                  style={{
                    backgroundColor: companyMode === 'existing' ? 'var(--bg-surface)' : 'transparent',
                    color: companyMode === 'existing' ? 'var(--text-primary)' : 'var(--text-muted)',
                    border: companyMode === 'existing' ? '1px solid var(--border-default)' : '1px solid transparent',
                  }}
                >
                  Select existing
                </button>
                <button
                  type="button"
                  onClick={() => setCompanyMode('new')}
                  className="rounded px-2 py-0.5 font-medium cursor-pointer"
                  style={{
                    backgroundColor: companyMode === 'new' ? 'var(--bg-surface)' : 'transparent',
                    color: companyMode === 'new' ? 'var(--text-primary)' : 'var(--text-muted)',
                    border: companyMode === 'new' ? '1px solid var(--border-default)' : '1px solid transparent',
                  }}
                >
                  + Create new
                </button>
              </div>
            </div>

            {companyMode === 'existing' ? (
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
            ) : (
              <div>
                <input
                  type="text"
                  value={newCompanyName}
                  onChange={(e) => {
                    setNewCompanyName(e.target.value);
                    if (fieldErrors.newCompanyName) setFieldErrors((p) => ({ ...p, newCompanyName: '' }));
                  }}
                  placeholder="Enter new company name (reuses if already exists)"
                  className="input-base w-full"
                />
                {fieldErrors.newCompanyName && (
                  <p className="mt-1 text-[11px]" style={{ color: 'var(--danger-text)' }}>
                    {fieldErrors.newCompanyName}
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Role context, referral note, or best time to follow up…"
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
              {submitting ? 'Saving…' : isEdit ? 'Save changes' : 'Create contact'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
