export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export function formatFullName(firstName: string, lastName?: string | null): string {
  return [firstName, lastName].filter(Boolean).join(' ');
}

export function getDateKeyInTz(date: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: DEFAULT_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  }
}

export function formatShortDate(iso: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  return date.toLocaleDateString('en-IN', {
    timeZone,
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(iso: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  return date.toLocaleDateString('en-IN', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatRelativeDay(iso: string | Date, timeZone = DEFAULT_TIMEZONE): string {
  const targetKey = getDateKeyInTz(iso, timeZone);
  const todayKey = getDateKeyInTz(new Date(), timeZone);

  const [ty, tm, td] = todayKey.split('-').map(Number);
  const [y, m, d] = targetKey.split('-').map(Number);
  const startNow = Date.UTC(ty, tm - 1, td);
  const startTarget = Date.UTC(y, m - 1, d);
  const diffDays = Math.round((startTarget - startNow) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays === -1) return 'Yesterday';
  if (diffDays < -1) return `${Math.abs(diffDays)}d overdue`;
  return `In ${diffDays}d`;
}

export function humanizeEnum(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
