import { useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Database, Mail, ShieldCheck, User } from 'lucide-react';
import { api } from '../lib/api';
import type {
  FollowUpRulesConfig,
  GmailSyncStatus,
  PersonalizationConfig,
  Resume,
  SettingsInfo,
} from '../types';
import { formatDateTime } from '../lib/utils';
import { useTheme } from '../lib/theme';

export function Settings() {
  const [backups, setBackups] = useState<
    Array<{ fileName: string; sizeBytes: number; createdAt: string; verified: boolean }>
  >([]);
  const [backupDir, setBackupDir] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<string | null>(null);

  const [info, setInfo] = useState<SettingsInfo | null>(null);
  const [gmailStatus, setGmailStatus] = useState<GmailSyncStatus | null>(null);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [syncingNow, setSyncingNow] = useState(false);
  const [gmailFeedback, setGmailFeedback] = useState<string | null>(null);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const { theme, setTheme } = useTheme();

  const [rules, setRules] = useState<FollowUpRulesConfig>({
    followUpFirstDays: 4,
    followUpSecondDays: 5,
    followUpThirdDays: 7,
    timezone: 'Asia/Kolkata',
  });
  const [savingRules, setSavingRules] = useState(false);
  const [rulesFeedback, setRulesFeedback] = useState<string | null>(null);
  const [rulesError, setRulesError] = useState<string | null>(null);

  const [person, setPerson] = useState<PersonalizationConfig>({
    senderFullName: '',
    senderEmail: '',
    defaultSignature: '',
    defaultResumeId: '',
  });
  const [savingPerson, setSavingPerson] = useState(false);
  const [personFeedback, setPersonFeedback] = useState<string | null>(null);
  const [personError, setPersonError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.get<SettingsInfo>('/settings'),
      api.get<Resume[]>('/resumes'),
      api.get<GmailSyncStatus>('/gmail/sync-status'),
      api.get<{
        backupDir: string;
        backups: Array<{ fileName: string; sizeBytes: number; createdAt: string; verified: boolean }>;
      }>('/settings/backups'),
    ])
      .then(([res, rList, gStatus, bInfo]) => {
        setInfo(res);
        setResumes(rList);
        setGmailStatus(gStatus);
        setBackupDir(bInfo.backupDir);
        setBackups(bInfo.backups);
        if (res.followUpRules) setRules(res.followUpRules);
        if (res.personalization) {
          setPerson({
            senderFullName: res.personalization.senderFullName ?? '',
            senderEmail: res.personalization.senderEmail ?? '',
            defaultSignature: res.personalization.defaultSignature ?? '',
            defaultResumeId: res.personalization.defaultResumeId ?? '',
          });
        }
      })
      .catch(() => setInfo(null));
  }, []);

  const handleCreateBackup = async () => {
    setBackupBusy(true);
    setBackupError(null);
    setBackupFeedback(null);
    try {
      const entry = await api.post<{ fileName: string }>('/settings/backups', {});
      const listRes = await api.get<{
        backupDir: string;
        backups: Array<{ fileName: string; sizeBytes: number; createdAt: string; verified: boolean }>;
      }>('/settings/backups');
      setBackupDir(listRes.backupDir);
      setBackups(listRes.backups);
      setBackupFeedback(`Backup created: ${entry.fileName}`);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (!restoreTarget) return;
    setBackupBusy(true);
    setBackupError(null);
    setBackupFeedback(null);
    try {
      const res = await api.post<{ restoredFrom: string; safetyBackup: string }>(
        '/settings/backups/restore',
        { fileName: restoreTarget }
      );
      setRestoreTarget(null);
      setBackupFeedback(
        `Restored ${res.restoredFrom}. Safety snapshot saved as ${res.safetyBackup}.`
      );
      const [refreshedInfo, listRes] = await Promise.all([
        api.get<SettingsInfo>('/settings'),
        api.get<{
          backupDir: string;
          backups: Array<{ fileName: string; sizeBytes: number; createdAt: string; verified: boolean }>;
        }>('/settings/backups'),
      ]);
      setInfo(refreshedInfo);
      setBackups(listRes.backups);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Restore failed.');
      setRestoreTarget(null);
    } finally {
      setBackupBusy(false);
    }
  };

  const handleConnectGmail = async () => {
    setGmailBusy(true);
    setGmailError(null);
    setGmailFeedback(null);
    try {
      const { url } = await api.get<{ url: string }>('/gmail/auth-url');
      window.location.href = url;
    } catch (err) {
      setGmailError(err instanceof Error ? err.message : 'Unable to start Gmail OAuth.');
      setGmailBusy(false);
    }
  };

  const handleDisconnectGmail = async () => {
    setGmailBusy(true);
    setGmailError(null);
    setGmailFeedback(null);
    try {
      await api.post('/gmail/disconnect', {});
      const status = await api.get<GmailSyncStatus>('/gmail/sync-status');
      setGmailStatus(status);
      setGmailFeedback('Gmail disconnected and local tokens removed.');
    } catch (err) {
      setGmailError(err instanceof Error ? err.message : 'Failed to disconnect Gmail.');
    } finally {
      setGmailBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncingNow(true);
    setGmailError(null);
    setGmailFeedback(null);
    try {
      const res = await api.post<{
        skipped: boolean;
        reason?: string;
        messagesProcessed: number;
        repliesDetected: number;
      }>('/gmail/sync', {});
      const status = await api.get<GmailSyncStatus>('/gmail/sync-status');
      setGmailStatus(status);
      setGmailFeedback(
        res.skipped
          ? (res.reason ?? 'Sync skipped.')
          : `Synced: ${res.messagesProcessed} checked, ${res.repliesDetected} new replies.`
      );
    } catch (err) {
      setGmailError(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncingNow(false);
    }
  };

  const handleSavePerson = async (e: FormEvent) => {
    e.preventDefault();
    setPersonError(null);
    setPersonFeedback(null);
    setSavingPerson(true);
    try {
      await api.patch('/settings/personalization', {
        senderFullName: person.senderFullName?.trim() || null,
        senderEmail: person.senderEmail?.trim() || null,
        defaultSignature: person.defaultSignature || null,
        defaultResumeId: person.defaultResumeId || null,
      });
      setPersonFeedback('Personalization settings saved locally.');
    } catch (err) {
      setPersonError(err instanceof Error ? err.message : 'Failed to save personalization.');
    } finally {
      setSavingPerson(false);
    }
  };

  const handleSaveRules = async (e: FormEvent) => {
    e.preventDefault();
    setRulesError(null);
    setRulesFeedback(null);

    if (
      rules.followUpFirstDays < 1 ||
      rules.followUpSecondDays < 1 ||
      rules.followUpThirdDays < 1
    ) {
      setRulesError('All intervals must be at least 1 day.');
      return;
    }

    setSavingRules(true);
    try {
      const updated = await api.patch<FollowUpRulesConfig>('/settings/follow-up-rules', {
        followUpFirstDays: Number(rules.followUpFirstDays),
        followUpSecondDays: Number(rules.followUpSecondDays),
        followUpThirdDays: Number(rules.followUpThirdDays),
        timezone: rules.timezone.trim() || 'Asia/Kolkata',
      });
      setRules(updated);
      setRulesFeedback('Follow-up schedule rules saved.');
    } catch (err) {
      setRulesError(err instanceof Error ? err.message : 'Failed to save rules.');
    } finally {
      setSavingRules(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          Settings
        </h2>
        <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
          Appearance, follow-up schedule intervals, local SQLite storage details, and integration status.
        </p>
      </div>

      {/* Appearance */}
      <section className="surface rounded-lg p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Theme
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Switch between light and dark interface themes.
            </p>
          </div>
          <div className="flex gap-2">
            {(['light', 'dark'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTheme(mode)}
                className="rounded-md border px-3 py-1.5 text-xs font-medium capitalize cursor-pointer"
                style={{
                  backgroundColor: theme === mode ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: theme === mode ? 'var(--accent)' : 'var(--border-default)',
                  color: theme === mode ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Personalization */}
      <section className="surface rounded-lg p-5 space-y-4">
        <div className="flex items-start gap-2">
          <User className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <div>
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Personalization defaults
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Used to resolve {'{{YOUR_NAME}}'}, {'{{YOUR_EMAIL}}'}, signature, and default resume in the Email Composer.
            </p>
          </div>
        </div>

        {personFeedback && (
          <div
            className="rounded-md border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--success-bg)',
              color: 'var(--success-text)',
              borderColor: 'var(--success-text)',
            }}
          >
            {personFeedback}
          </div>
        )}
        {personError && (
          <div
            className="rounded-md border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--danger-bg)',
              color: 'var(--danger-text)',
              borderColor: 'var(--danger-text)',
            }}
          >
            {personError}
          </div>
        )}

        <form onSubmit={handleSavePerson} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Your full name
              </label>
              <input
                type="text"
                className="input-base w-full"
                placeholder="Not set"
                value={person.senderFullName ?? ''}
                onChange={(e) => setPerson({ ...person, senderFullName: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Your email address
              </label>
              <input
                type="email"
                className="input-base w-full"
                placeholder="Not set"
                value={person.senderEmail ?? ''}
                onChange={(e) => setPerson({ ...person, senderEmail: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Default resume
            </label>
            <select
              className="input-base w-full"
              value={person.defaultResumeId ?? ''}
              onChange={(e) => setPerson({ ...person, defaultResumeId: e.target.value })}
            >
              <option value="">None selected</option>
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}{r.version ? ` (${r.version})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Default email signature
            </label>
            <textarea
              rows={3}
              className="input-base w-full resize-y"
              placeholder="Best regards,&#10;Your Name"
              value={person.defaultSignature ?? ''}
              onChange={(e) => setPerson({ ...person, defaultSignature: e.target.value })}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPerson}
              className="btn-primary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              {savingPerson ? 'Saving…' : 'Save personalization'}
            </button>
          </div>
        </form>
      </section>

      {/* Follow-up Rules */}
      <section className="surface rounded-lg p-5 space-y-4">
        <div className="flex items-start gap-2">
          <CalendarClock className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <div>
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Follow-up intervals & timezone
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Used to suggest dates for new follow-ups. Existing manually edited dates are never overwritten.
            </p>
          </div>
        </div>

        {rulesFeedback && (
          <div
            className="rounded-md border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--success-bg)',
              color: 'var(--success-text)',
              borderColor: 'var(--success-text)',
            }}
          >
            {rulesFeedback}
          </div>
        )}
        {rulesError && (
          <div
            className="rounded-md border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--danger-bg)',
              color: 'var(--danger-text)',
              borderColor: 'var(--danger-text)',
            }}
          >
            {rulesError}
          </div>
        )}

        <form onSubmit={handleSaveRules} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                1st follow-up (days)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                className="input-base w-full font-mono"
                value={rules.followUpFirstDays}
                onChange={(e) =>
                  setRules({ ...rules, followUpFirstDays: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                2nd follow-up (days)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                className="input-base w-full font-mono"
                value={rules.followUpSecondDays}
                onChange={(e) =>
                  setRules({ ...rules, followUpSecondDays: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                3rd follow-up (days)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                className="input-base w-full font-mono"
                value={rules.followUpThirdDays}
                onChange={(e) =>
                  setRules({ ...rules, followUpThirdDays: Number(e.target.value) })
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                Display timezone
              </label>
              <input
                type="text"
                className="input-base w-full font-mono text-xs"
                value={rules.timezone}
                onChange={(e) => setRules({ ...rules, timezone: e.target.value })}
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingRules}
              className="btn-primary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              {savingRules ? 'Saving…' : 'Save rules'}
            </button>
          </div>
        </form>
      </section>

      {/* Local Storage */}
      <section className="surface rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4" style={{ color: 'var(--text-muted)' }} />
          <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            Local database
          </h3>
        </div>
        {info ? (
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>Engine</dt>
              <dd className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>{info.storage.engine}</dd>
            </div>
            <div>
              <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>Database URL</dt>
              <dd className="mt-0.5 font-mono text-xs" style={{ color: 'var(--text-secondary)' }}>
                {info.storage.databaseUrl}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs" style={{ color: 'var(--text-muted)' }}>Local resume directory</dt>
              <dd className="mt-0.5 font-mono text-xs break-all" style={{ color: 'var(--text-secondary)' }}>
                {info.storage.resumeStorageDir}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Unable to read backend settings right now.
          </p>
        )}

        {info && (
          <div
            className="grid grid-cols-2 gap-2 border-t pt-4 sm:grid-cols-4"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {Object.entries(info.databaseCounts).map(([key, val]) => (
              <div key={key} className="text-xs">
                <span style={{ color: 'var(--text-muted)' }}>{key}: </span>
                <span className="font-mono font-medium tabular-nums" style={{ color: 'var(--text-primary)' }}>
                  {val}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Gmail Connection */}
      <section className="surface rounded-lg p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2">
            <Mail className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <div>
              <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                Gmail API connection
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                OAuth 2.0 sending with local encrypted token storage. No passwords stored.
              </p>
            </div>
          </div>
          <span
            className="rounded-md px-2 py-0.5 text-[11px] font-medium self-start sm:self-auto"
            style={{
              backgroundColor: gmailStatus?.connected ? 'var(--success-bg)' : 'var(--bg-subtle)',
              color: gmailStatus?.connected ? 'var(--success-text)' : 'var(--text-muted)',
            }}
          >
            {gmailStatus?.connected ? 'Connected' : gmailStatus?.configured ? 'Disconnected' : 'Not configured'}
          </span>
        </div>

        {gmailFeedback && (
          <div
            className="rounded-md border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--success-bg)',
              color: 'var(--success-text)',
              borderColor: 'var(--success-text)',
            }}
          >
            {gmailFeedback}
          </div>
        )}
        {gmailError && (
          <div
            className="rounded-md border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--danger-bg)',
              color: 'var(--danger-text)',
              borderColor: 'var(--danger-text)',
            }}
          >
            {gmailError}
          </div>
        )}

        {gmailStatus && (
          <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div>
              <dt style={{ color: 'var(--text-muted)' }}>Connected account</dt>
              <dd className="mt-0.5 font-mono" style={{ color: 'var(--text-primary)' }}>
                {gmailStatus.accountEmail ?? 'None'}
              </dd>
            </div>
            <div>
              <dt style={{ color: 'var(--text-muted)' }}>Sync status</dt>
              <dd className="mt-0.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                {gmailStatus.syncEnabled ? 'Enabled (every 2 min)' : 'Disabled'}
              </dd>
            </div>
            <div>
              <dt style={{ color: 'var(--text-muted)' }}>Last successful sync</dt>
              <dd className="mt-0.5 font-mono" style={{ color: 'var(--text-secondary)' }}>
                {gmailStatus.lastSyncAt ? formatDateTime(gmailStatus.lastSyncAt) : '—'}
              </dd>
            </div>
            <div>
              <dt style={{ color: 'var(--text-muted)' }}>Last attempted sync</dt>
              <dd className="mt-0.5 font-mono" style={{ color: 'var(--text-secondary)' }}>
                {gmailStatus.lastAttemptAt ? formatDateTime(gmailStatus.lastAttemptAt) : '—'}
              </dd>
            </div>
            <div>
              <dt style={{ color: 'var(--text-muted)' }}>Messages processed / Replies</dt>
              <dd className="mt-0.5 font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                {gmailStatus.messagesSynced} / {gmailStatus.repliesDetected}
              </dd>
            </div>
            {gmailStatus.needsScopeUpgrade && (
              <div className="sm:col-span-2 rounded-md border px-3 py-2" style={{ backgroundColor: 'var(--warning-bg)', borderColor: 'var(--warning-text)', color: 'var(--warning-text)' }}>
                Read permission (<code className="font-mono">gmail.readonly</code>) is not granted yet. Click <strong>Reconnect Gmail</strong> to upgrade scopes for reply detection.
              </div>
            )}
            {gmailStatus.lastError && (
              <div className="sm:col-span-2">
                <dt style={{ color: 'var(--danger-text)' }}>Last error</dt>
                <dd className="mt-0.5" style={{ color: 'var(--danger-text)' }}>
                  {gmailStatus.lastError}
                </dd>
              </div>
            )}
          </dl>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {gmailStatus?.connected ? (
            <>
              <button
                type="button"
                disabled={syncingNow}
                onClick={handleSyncNow}
                className="btn-secondary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                {syncingNow ? 'Syncing…' : 'Sync now'}
              </button>
              {gmailStatus.needsScopeUpgrade && (
                <button
                  type="button"
                  disabled={gmailBusy}
                  onClick={handleConnectGmail}
                  className="btn-primary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Reconnect Gmail
                </button>
              )}
              <button
                type="button"
                disabled={gmailBusy}
                onClick={handleDisconnectGmail}
                className="btn-secondary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                style={{ color: 'var(--danger-text)' }}
              >
                {gmailBusy ? 'Disconnecting…' : 'Disconnect Gmail'}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={gmailBusy || !gmailStatus?.configured}
              onClick={handleConnectGmail}
              className="btn-primary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              {gmailBusy ? 'Redirecting…' : 'Connect Gmail'}
            </button>
          )}
        </div>

        {!gmailStatus?.configured && (
          <div
            className="rounded-md border p-3 text-xs space-y-1 leading-relaxed"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
          >
            <div className="font-medium" style={{ color: 'var(--text-secondary)' }}>
              Google Cloud OAuth setup required
            </div>
            <p>
              1. Create a project in Google Cloud Console and enable the <strong>Gmail API</strong>.
            </p>
            <p>
              2. Create an OAuth 2.0 Web Client with redirect URI{' '}
              <code className="font-mono">{gmailStatus?.redirectUri ?? 'http://localhost:3001/api/gmail/callback'}</code>.
            </p>
            <p>
              3. Set <code className="font-mono">GOOGLE_CLIENT_ID</code> and{' '}
              <code className="font-mono">GOOGLE_CLIENT_SECRET</code> in <code className="font-mono">backend/.env</code> and restart the API.
            </p>
          </div>
        )}
      </section>

      {/* Backup & Restore */}
      <section className="surface rounded-lg p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Database backup & restore
            </h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Creates verified SQLite snapshots. Gmail tokens and secrets are never included in backups.
            </p>
          </div>
          <button
            type="button"
            disabled={backupBusy}
            onClick={handleCreateBackup}
            className="btn-secondary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer self-start sm:self-auto"
          >
            {backupBusy ? 'Working…' : 'Create backup'}
          </button>
        </div>

        {backupDir && (
          <div className="font-mono text-[11px] break-all" style={{ color: 'var(--text-muted)' }}>
            Location: {backupDir}
          </div>
        )}

        {backupFeedback && (
          <div
            className="rounded-md border px-3 py-2 text-xs"
            style={{ backgroundColor: 'var(--success-bg)', color: 'var(--success-text)', borderColor: 'var(--success-text)' }}
          >
            {backupFeedback}
          </div>
        )}
        {backupError && (
          <div
            className="rounded-md border px-3 py-2 text-xs"
            style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger-text)', borderColor: 'var(--danger-text)' }}
          >
            {backupError}
          </div>
        )}

        {backups.length === 0 ? (
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            No local backups created yet.
          </p>
        ) : (
          <ul className="divide-y border rounded-md" style={{ borderColor: 'var(--border-subtle)' }}>
            {backups.map((b) => (
              <li key={b.fileName} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                <div className="min-w-0">
                  <div className="font-mono truncate" style={{ color: 'var(--text-primary)' }}>
                    {b.fileName}
                  </div>
                  <div style={{ color: 'var(--text-muted)' }}>
                    {(b.sizeBytes / 1024).toFixed(1)} KB · {formatDateTime(b.createdAt)} ·{' '}
                    {b.verified ? 'Checksum verified' : 'Unverified'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={backupBusy || !b.verified}
                  onClick={() => setRestoreTarget(b.fileName)}
                  className="btn-secondary shrink-0 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {restoreTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setRestoreTarget(null)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-sm rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Restore database backup?
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                A pre-restore safety snapshot of your current database will be saved automatically before restoring{' '}
                <code className="font-mono">{restoreTarget}</code>.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRestoreBackup}
                className="btn-primary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                Restore now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Privacy note */}
      <section className="surface rounded-lg p-5 flex items-start gap-3">
        <ShieldCheck className="h-4 w-4 mt-0.5 shrink-0" style={{ color: 'var(--success-text)' }} />
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          All contacts, companies, templates, outreach records, and follow-up schedules are stored exclusively in your
          local SQLite file. No cloud database, telemetry, or account registration is required.
        </p>
      </section>
    </div>
  );
}
