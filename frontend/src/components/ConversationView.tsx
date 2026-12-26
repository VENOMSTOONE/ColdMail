import { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, ExternalLink } from 'lucide-react';
import { api } from '../lib/api';
import type { ConversationThread } from '../types';
import { formatDateTime } from '../lib/utils';

interface ConversationViewProps {
  threadId: string;
  onBack: () => void;
  onOpenOutreach?: (outreachId: string) => void;
}

export function ConversationView({ threadId, onBack, onOpenOutreach }: ConversationViewProps) {
  const [thread, setThread] = useState<ConversationThread | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    api
      .get<ConversationThread>(`/gmail/threads/${encodeURIComponent(threadId)}`)
      .then(setThread)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load conversation.'))
      .finally(() => setLoading(false));
  }, [threadId]);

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
          Back to replies
        </button>
        <div className="surface h-52 animate-pulse rounded-lg" />
      </div>
    );
  }

  if (error || !thread) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to replies
        </button>
        <div className="surface rounded-lg p-6 text-sm" style={{ color: 'var(--danger-text)' }}>
          {error ?? 'Conversation not found.'}
        </div>
      </div>
    );
  }

  const first = thread.messages[0];
  const outreach = thread.messages.find((m) => m.outreach)?.outreach ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline cursor-pointer self-start"
          style={{ color: 'var(--text-muted)' }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to replies
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {outreach && onOpenOutreach && (
            <button
              type="button"
              onClick={() => onOpenOutreach(outreach.id)}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
            >
              View outreach
            </button>
          )}
          <a
            href={thread.gmailUrl}
            target="_blank"
            rel="noreferrer"
            className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium"
          >
            Open in Gmail
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      <div>
        <h2 className="text-lg font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
          {first?.subject ?? 'Conversation'}
        </h2>
        <div className="mt-0.5 font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Thread ID: {thread.threadId} · {thread.messages.length} message
          {thread.messages.length === 1 ? '' : 's'}
        </div>
      </div>

      <div className="space-y-3">
        {thread.messages.map((msg) => {
          const isInbound = msg.direction === 'INBOUND';
          const timestamp = msg.sentAt ?? msg.receivedAt ?? msg.createdAt;
          return (
            <article
              key={msg.id}
              className="surface rounded-lg p-5 space-y-3"
              style={{
                borderLeft: `3px solid ${isInbound ? '#10b981' : 'var(--accent)'}`,
              }}
            >
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium shrink-0"
                    style={{
                      backgroundColor: isInbound ? 'var(--success-bg)' : 'var(--accent-soft)',
                      color: isInbound ? 'var(--success-text)' : 'var(--accent-text)',
                    }}
                  >
                    {isInbound ? (
                      <ArrowDownLeft className="h-3 w-3" />
                    ) : (
                      <ArrowUpRight className="h-3 w-3" />
                    )}
                    {isInbound ? 'Inbound reply' : 'Outbound sent'}
                  </span>
                  <span className="truncate font-mono text-xs" style={{ color: 'var(--text-primary)' }}>
                    {msg.fromEmail}
                  </span>
                </div>
                <span className="font-mono text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                  {formatDateTime(timestamp)}
                </span>
              </div>

              <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                To: <span className="font-mono">{msg.toEmail}</span> · Subject:{' '}
                <span style={{ color: 'var(--text-secondary)' }}>{msg.subject}</span>
              </div>

              <pre
                className="whitespace-pre-wrap font-sans text-sm leading-relaxed border-t pt-3"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {msg.bodyText || '(No message content)'}
              </pre>
            </article>
          );
        })}
      </div>
    </div>
  );
}
