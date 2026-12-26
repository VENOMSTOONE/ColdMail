import { humanizeEnum } from '../lib/utils';

const TONE_MAP: Record<string, { bg: string; text: string }> = {
  READY_TO_SEND: { bg: 'var(--warning-bg)', text: 'var(--warning-text)' },
  SENT: { bg: 'var(--accent-soft)', text: 'var(--accent-text)' },
  FOLLOW_UP_1: { bg: 'var(--warning-bg)', text: 'var(--warning-text)' },
  FOLLOW_UP_2: { bg: 'var(--warning-bg)', text: 'var(--warning-text)' },
  REPLIED: { bg: 'var(--success-bg)', text: 'var(--success-text)' },
  INTERVIEW: { bg: 'var(--success-bg)', text: 'var(--success-text)' },
  OFFER: { bg: 'var(--success-bg)', text: 'var(--success-text)' },
  COMPLETED: { bg: 'var(--success-bg)', text: 'var(--success-text)' },
  QUEUED: { bg: 'var(--warning-bg)', text: 'var(--warning-text)' },
  PENDING: { bg: 'var(--warning-bg)', text: 'var(--warning-text)' },
  SNOOZED: { bg: 'var(--warning-bg)', text: 'var(--warning-text)' },
  REJECTED: { bg: 'var(--danger-bg)', text: 'var(--danger-text)' },
  FAILED: { bg: 'var(--danger-bg)', text: 'var(--danger-text)' },
  BOUNCED: { bg: 'var(--danger-bg)', text: 'var(--danger-text)' },
};

const LABEL_OVERRIDE: Record<string, string> = {
  FOLLOW_UP_1: 'Follow-up 1',
  FOLLOW_UP_2: 'Follow-up 2',
  READY_TO_SEND: 'Ready to Send',
  NO_RESPONSE: 'No Response',
};

export function formatOutreachStatus(status: string): string {
  return LABEL_OVERRIDE[status] ?? humanizeEnum(status);
}

export function StatusBadge({ status }: { status: string }) {
  const tone = TONE_MAP[status] ?? {
    bg: 'var(--bg-subtle)',
    text: 'var(--text-secondary)',
  };

  return (
    <span
      className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap"
      style={{
        backgroundColor: tone.bg,
        color: tone.text,
      }}
    >
      {formatOutreachStatus(status)}
    </span>
  );
}
