import type { CsvImportErrorRow } from '../types';

/**
 * Lightweight RFC 4180 CSV parser supporting quoted fields, escaped quotes,
 * commas/newlines inside quotes, and CRLF/LF line endings.
 */
export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const cleaned = text.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      records.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  // Flush final cell/row
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    records.push(row);
  }

  const nonEmpty = records.filter((r) => r.some((cell) => cell.trim().length > 0));
  if (nonEmpty.length === 0) {
    return { headers: [], rows: [] };
  }

  const headers = nonEmpty[0].map((h, idx) => h || `Column ${idx + 1}`);
  const rows = nonEmpty.slice(1);
  return { headers, rows };
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadErrorReportCsv(errors: CsvImportErrorRow[], fileName = 'coldmail-import-errors.csv'): void {
  const header = ['Row Number', 'Name', 'Email', 'Type', 'Reason'].join(',');
  const lines = errors.map((e) =>
    [e.rowNumber, e.name, e.email, e.type, e.reason].map(escapeCsvCell).join(',')
  );
  const csvContent = [header, ...lines].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
