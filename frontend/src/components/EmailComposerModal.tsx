import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, Mail, Save, Send, X } from 'lucide-react';
import { api } from '../lib/api';
import { resolvePlaceholders, SUPPORTED_PLACEHOLDERS } from '../lib/placeholders';
import type {
  Contact,
  EmailTemplate,
  Outreach,
  PersonalizationConfig,
  Resume,
  SettingsInfo,
} from '../types';
import { formatDateTime, formatFullName } from '../lib/utils';

interface EmailComposerModalProps {
  open: boolean;
  onClose: () => void;
  onDraftSaved?: () => void;
  initialContactId?: string;
  initialOutreachId?: string;
  initialTemplateId?: string;
}

export function EmailComposerModal({
  open,
  onClose,
  onDraftSaved,
  initialContactId,
  initialOutreachId,
  initialTemplateId,
}: EmailComposerModalProps) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [outreaches, setOutreaches] = useState<Outreach[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [personalization, setPersonalization] = useState<PersonalizationConfig>({
    senderFullName: null,
    senderEmail: null,
    defaultSignature: null,
    defaultResumeId: null,
  });

  const [contactId, setContactId] = useState('');
  const [outreachId, setOutreachId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [resumeId, setResumeId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [sendRequestId, setSendRequestId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState<'subject' | 'body' | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setFeedback(null);
    setConfirmSendOpen(false);
    setSendRequestId(
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`
    );

    Promise.all([
      api.get<Contact[]>('/contacts'),
      api.get<Outreach[]>('/outreach'),
      api.get<EmailTemplate[]>('/templates'),
      api.get<Resume[]>('/resumes'),
      api.get<SettingsInfo>('/settings'),
    ])
      .then(([cList, oList, tList, rList, sInfo]) => {
        setContacts(cList);
        setOutreaches(oList);
        setTemplates(tList);
        setResumes(rList);
        setPersonalization(sInfo.personalization);

        const nextContactId = initialContactId || '';
        const nextOutreachId = initialOutreachId || '';
        const nextTemplateId = initialTemplateId || '';

        const outreachObj = oList.find((o) => o.id === nextOutreachId);
        setContactId(nextContactId || outreachObj?.contactId || '');
        setOutreachId(nextOutreachId);
        setTemplateId(nextTemplateId);
        setResumeId(outreachObj?.resumeId ?? sInfo.personalization.defaultResumeId ?? '');

        const tpl = tList.find((t) => t.id === nextTemplateId);
        if (tpl) {
          setSubject(tpl.subject);
          const sig = sInfo.personalization.defaultSignature?.trim();
          setBody(sig ? `${tpl.body}\n\n${sig}` : tpl.body);
        } else if (outreachObj?.emailSubject || outreachObj?.emailBody) {
          setSubject(outreachObj.emailSubject ?? '');
          setBody(outreachObj.emailBody ?? '');
        } else {
          setSubject('');
          setBody('');
        }
      })
      .catch(() => setError('Failed to load composer data.'));
  }, [open, initialContactId, initialOutreachId, initialTemplateId]);

  const selectedContact = contacts.find((c) => c.id === contactId) ?? null;
  const availableOutreaches = useMemo(
    () => (contactId ? outreaches.filter((o) => o.contactId === contactId) : outreaches),
    [contactId, outreaches]
  );
  const selectedOutreach = outreaches.find((o) => o.id === outreachId) ?? null;
  const selectedResume = resumes.find((r) => r.id === resumeId) ?? null;

  const placeholderValues = useMemo(
    () => ({
      HR_NAME: selectedContact
        ? formatFullName(selectedContact.firstName, selectedContact.lastName)
        : null,
      COMPANY_NAME: selectedOutreach?.company?.name ?? selectedContact?.company?.name ?? null,
      JOB_POSITION: selectedOutreach?.roleTitle ?? null,
      HR_DESIGNATION: selectedContact?.title ?? null,
      YOUR_NAME: personalization.senderFullName ?? null,
      YOUR_EMAIL: personalization.senderEmail ?? null,
      RESUME_NAME: selectedResume
        ? `${selectedResume.name}${selectedResume.version ? ` (${selectedResume.version})` : ''}`
        : null,
      CURRENT_DATE: formatDateTime(new Date()),
    }),
    [selectedContact, selectedOutreach, selectedResume, personalization]
  );

  const previewSubject = useMemo(
    () => resolvePlaceholders(subject, placeholderValues),
    [subject, placeholderValues]
  );
  const previewBody = useMemo(
    () => resolvePlaceholders(body, placeholderValues),
    [body, placeholderValues]
  );

  const allUnresolved = Array.from(
    new Set([...previewSubject.unresolvedKnown, ...previewBody.unresolvedKnown])
  );
  const allUnknown = Array.from(new Set([...previewSubject.unknown, ...previewBody.unknown]));

  const applyTemplate = (nextId: string) => {
    setTemplateId(nextId);
    const tpl = templates.find((t) => t.id === nextId);
    if (!tpl) return;
    setSubject(tpl.subject);
    const sig = personalization.defaultSignature?.trim();
    setBody(sig ? `${tpl.body}\n\n${sig}` : tpl.body);
  };

  const insertToken = (token: string, target: 'subject' | 'body') => {
    const tag = `{{${token}}}`;
    if (target === 'subject') setSubject((prev) => `${prev}${prev ? ' ' : ''}${tag}`);
    else setBody((prev) => `${prev}${prev ? ' ' : ''}${tag}`);
  };

  const handleCopy = async (kind: 'subject' | 'body') => {
    const text = kind === 'subject' ? previewSubject.resolved : previewBody.resolved;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      setError('Clipboard permission denied.');
    }
  };

  const handleSaveDraft = async () => {
    setError(null);
    setFeedback(null);
    if (!contactId) {
      setError('Select an HR contact before saving a draft.');
      return;
    }
    if (!subject.trim() || !body.trim()) {
      setError('Subject and body are required to save a draft.');
      return;
    }

    setSaving(true);
    try {
      await api.post('/templates/save-draft', {
        contactId,
        outreachId: outreachId || null,
        templateId: templateId || null,
        resumeId: resumeId || null,
        subject: previewSubject.resolved.trim(),
        body: previewBody.resolved.trim(),
      });
      setFeedback('Draft saved locally (no email sent).');
      onDraftSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save draft.');
    } finally {
      setSaving(false);
    }
  };

  const handleRequestSend = () => {
    setError(null);
    setFeedback(null);
    if (!selectedContact) {
      setError('Select a recipient contact before sending.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(selectedContact.email)) {
      setError('Recipient email address is invalid.');
      return;
    }
    if (!previewSubject.resolved.trim()) {
      setError('Email subject is required before sending.');
      return;
    }
    if (!previewBody.resolved.trim()) {
      setError('Email body cannot be empty.');
      return;
    }
    setConfirmSendOpen(true);
  };

  const handleConfirmSend = async () => {
    if (!selectedContact) return;
    setSending(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await api.post<{
        message: { gmailMessageId: string | null };
        followUpSuggestion?: { isAllowed: boolean; sequenceNumber: number; intervalDays?: number } | null;
      }>('/gmail/send', {
        contactId: selectedContact.id,
        outreachId: outreachId || null,
        templateId: templateId || null,
        resumeIds: resumeId ? [resumeId] : [],
        toEmail: selectedContact.email,
        subject: previewSubject.resolved.trim(),
        bodyText: previewBody.resolved.trim(),
        clientRequestId: sendRequestId || undefined,
        confirmed: true,
      });
      setConfirmSendOpen(false);
      const hint =
        res.followUpSuggestion?.isAllowed && res.followUpSuggestion.intervalDays
          ? ` Suggested next follow-up (#${res.followUpSuggestion.sequenceNumber}) in ${res.followUpSuggestion.intervalDays} days — schedule it in Follow-ups if desired.`
          : '';
      setFeedback(
        `Email sent via Gmail API (ID: ${res.message.gmailMessageId ?? 'confirmed'}).${hint}`
      );
      onDraftSaved?.();
    } catch (err) {
      setConfirmSendOpen(false);
      setError(err instanceof Error ? err.message : 'Failed to send email via Gmail API.');
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="composer-modal-title"
        className="surface relative z-10 flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg shadow-xl"
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4" style={{ color: 'var(--accent-text)' }} />
            <h3 id="composer-modal-title" className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Email Composition Studio
            </h3>
            <span
              className="rounded px-2 py-0.5 text-[10px] font-medium"
              style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              Draft only — no sending
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close composer"
            className="rounded-md p-1 hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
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
          {feedback && (
            <div
              className="rounded-md border px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--success-bg)',
                color: 'var(--success-text)',
                borderColor: 'var(--success-text)',
              }}
            >
              {feedback}
            </div>
          )}

          {/* Selection controls */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                HR Contact *
              </label>
              <select
                value={contactId}
                onChange={(e) => {
                  setContactId(e.target.value);
                  setOutreachId('');
                }}
                className="input-base w-full text-xs"
              >
                <option value="">Select contact…</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {formatFullName(c.firstName, c.lastName)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Outreach
              </label>
              <select
                value={outreachId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setOutreachId(nextId);
                  const found = outreaches.find((o) => o.id === nextId);
                  if (found?.contactId && !contactId) setContactId(found.contactId);
                  if (found?.resumeId) setResumeId(found.resumeId);
                }}
                className="input-base w-full text-xs"
              >
                <option value="">None (contact only)</option>
                {availableOutreaches.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.roleTitle ?? 'Outreach'} {o.company ? `· ${o.company.name}` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Template
              </label>
              <select
                value={templateId}
                onChange={(e) => applyTemplate(e.target.value)}
                className="input-base w-full text-xs"
              >
                <option value="">Blank draft</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.isFavorite ? '★ ' : ''}{t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Resume attachment
              </label>
              <select
                value={resumeId}
                onChange={(e) => setResumeId(e.target.value)}
                className="input-base w-full text-xs"
              >
                <option value="">None</option>
                {resumes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}{r.version ? ` (${r.version})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Editor & Live Preview split */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Left: Editor */}
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1">
                {SUPPORTED_PLACEHOLDERS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => insertToken(key, 'body')}
                    title={`Insert {{${key}}} into body`}
                    className="rounded border px-1.5 py-0.5 font-mono text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: 'var(--border-default)',
                      color: 'var(--text-secondary)',
                      backgroundColor: 'var(--bg-subtle)',
                    }}
                  >
                    {`{{${key}}}`}
                  </button>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Application for {{JOB_POSITION}} at {{COMPANY_NAME}}"
                  className="input-base w-full"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Body
                </label>
                <textarea
                  rows={10}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Hi {{HR_NAME}}, …"
                  className="input-base w-full resize-y font-sans text-sm leading-relaxed"
                />
              </div>
            </div>

            {/* Right: Live personalized preview */}
            <div
              className="flex flex-col rounded-lg border p-4 space-y-3"
              style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                  Live personalized preview
                </h4>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy('subject')}
                    className="btn-secondary inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium cursor-pointer"
                  >
                    {copied === 'subject' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    Copy subject
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy('body')}
                    className="btn-secondary inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium cursor-pointer"
                  >
                    {copied === 'body' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    Copy body
                  </button>
                </div>
              </div>

              {(allUnresolved.length > 0 || allUnknown.length > 0) && (
                <div
                  className="rounded-md border px-3 py-2 text-[11px] space-y-1"
                  style={{
                    backgroundColor: 'var(--warning-bg)',
                    borderColor: 'var(--warning-text)',
                    color: 'var(--warning-text)',
                  }}
                >
                  {allUnresolved.length > 0 && (
                    <div className="flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>
                        Missing values (not replaced):{' '}
                        <span className="font-mono">{allUnresolved.map((k) => `{{${k}}}`).join(', ')}</span>
                      </span>
                    </div>
                  )}
                  {allUnknown.length > 0 && (
                    <div className="flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>
                        Unknown placeholders:{' '}
                        <span className="font-mono">{allUnknown.map((k) => `{{${k}}}`).join(', ')}</span>
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div
                className="rounded-md border px-3 py-2 text-xs"
                style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface)' }}
              >
                <span style={{ color: 'var(--text-muted)' }}>To: </span>
                <span className="font-mono" style={{ color: 'var(--text-secondary)' }}>
                  {selectedContact?.email ?? '—'}
                </span>
                <div className="mt-1">
                  <span style={{ color: 'var(--text-muted)' }}>Subject: </span>
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    {previewSubject.resolved || '—'}
                  </span>
                </div>
              </div>

              <div
                className="flex-1 whitespace-pre-wrap rounded-md border p-3.5 text-sm leading-relaxed overflow-y-auto min-h-[180px]"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-secondary)',
                }}
              >
                {previewBody.resolved || 'Preview will appear here as you compose.'}
              </div>
            </div>
          </div>
        </div>

        <div
          className="flex items-center justify-end gap-2 border-t px-5 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary rounded-md px-3.5 py-1.5 text-sm font-medium cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={saving || sending}
            onClick={handleSaveDraft}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-medium cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving…' : 'Save draft'}
          </button>
          <button
            type="button"
            disabled={saving || sending}
            onClick={handleRequestSend}
            className="btn-primary inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-medium cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            {sending ? 'Sending…' : 'Send email'}
          </button>
        </div>
      </div>

      {confirmSendOpen && selectedContact && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => !sending && setConfirmSendOpen(false)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-md rounded-lg p-5 space-y-4 shadow-2xl">
            <div>
              <h4 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Confirm email send via Gmail
              </h4>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                This will immediately submit an email through your connected Gmail account. Review details before confirming.
              </p>
            </div>
            <dl className="space-y-1.5 rounded-md border p-3 text-xs" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}>
              <div>
                <dt className="inline" style={{ color: 'var(--text-muted)' }}>To: </dt>
                <dd className="inline font-mono" style={{ color: 'var(--text-primary)' }}>{selectedContact.email}</dd>
              </div>
              <div>
                <dt className="inline" style={{ color: 'var(--text-muted)' }}>Subject: </dt>
                <dd className="inline font-medium" style={{ color: 'var(--text-primary)' }}>{previewSubject.resolved.trim()}</dd>
              </div>
              <div>
                <dt className="inline" style={{ color: 'var(--text-muted)' }}>Attachment: </dt>
                <dd className="inline" style={{ color: 'var(--text-secondary)' }}>
                  {selectedResume ? selectedResume.fileName : 'None'}
                </dd>
              </div>
            </dl>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={() => setConfirmSendOpen(false)}
                className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={handleConfirmSend}
                className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                {sending ? 'Sending…' : 'Confirm & send'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
