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

export const PLACEHOLDER_LABELS: Record<PlaceholderKey, string> = {
  HR_NAME: 'HR Name',
  COMPANY_NAME: 'Company',
  JOB_POSITION: 'Job Position',
  HR_DESIGNATION: 'HR Designation',
  YOUR_NAME: 'Your Name',
  YOUR_EMAIL: 'Your Email',
  RESUME_NAME: 'Resume Name',
  CURRENT_DATE: 'Current Date',
};
