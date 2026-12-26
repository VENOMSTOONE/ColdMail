export const SUPPORTED_PLACEHOLDERS = [
  'HR_NAME',
  'COMPANY_NAME',
  'JOB_POSITION',
  'HR_DESIGNATION',
  'YOUR_NAME',
  'YOUR_EMAIL',
  'RESUME_NAME',
  'CURRENT_DATE',
] as const;

export type PlaceholderKey = (typeof SUPPORTED_PLACEHOLDERS)[number];

const SUPPORTED_SET = new Set<string>(SUPPORTED_PLACEHOLDERS);
const TOKEN_REGEX = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;

export type PlaceholderValues = Partial<Record<PlaceholderKey, string | null | undefined>>;

export interface PlaceholderResolutionResult {
  resolved: string;
  replaced: string[];
  unresolvedKnown: string[];
  unknown: string[];
}

export function extractPlaceholders(text: string): string[] {
  const found = new Set<string>();
  const matches = text.matchAll(TOKEN_REGEX);
  for (const match of matches) {
    if (match[1]) found.add(match[1]);
  }
  return Array.from(found);
}

/**
 * Replaces known placeholders only when a non-empty value is supplied.
 * Leaves missing known placeholders and unknown placeholders visible so nothing
 * is silently fabricated or blanked out.
 */
export function resolvePlaceholders(
  text: string,
  values: PlaceholderValues
): PlaceholderResolutionResult {
  const replaced = new Set<string>();
  const unresolvedKnown = new Set<string>();
  const unknown = new Set<string>();

  const resolved = text.replace(TOKEN_REGEX, (fullMatch, rawKey: string) => {
    const key = rawKey.trim();
    if (!SUPPORTED_SET.has(key)) {
      unknown.add(key);
      return fullMatch;
    }

    const value = values[key as PlaceholderKey];
    if (typeof value === 'string' && value.trim().length > 0) {
      replaced.add(key);
      return value.trim();
    }

    unresolvedKnown.add(key);
    return fullMatch;
  });

  return {
    resolved,
    replaced: Array.from(replaced),
    unresolvedKnown: Array.from(unresolvedKnown),
    unknown: Array.from(unknown),
  };
}
