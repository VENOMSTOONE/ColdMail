import type { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'py-10 px-4' : 'py-16 px-6'
      }`}
    >
      <div
        className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-default)',
          color: 'var(--text-muted)',
        }}
      >
        <Icon className="h-4 w-4" strokeWidth={1.75} />
      </div>
      <h3
        className="text-sm font-medium"
        style={{ color: 'var(--text-primary)' }}
      >
        {title}
      </h3>
      <p
        className="mt-1 max-w-sm text-sm leading-relaxed"
        style={{ color: 'var(--text-muted)' }}
      >
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-primary mt-4 inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-medium cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
