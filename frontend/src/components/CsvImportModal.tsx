import { useMemo, useRef, useState } from 'react';
import { Upload, X, AlertCircle, CheckCircle2, Download, FileSpreadsheet } from 'lucide-react';
import { api } from '../lib/api';
import { downloadErrorReportCsv, parseCsv } from '../lib/csv';
import type { CsvImportResult } from '../types';

type TargetField =
  | 'fullName'
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'phone'
  | 'title'
  | 'department'
  | 'company'
  | 'industry'
  | 'website'
  | 'linkedinUrl'
  | 'location'
  | 'notes';

const FIELD_OPTIONS: Array<{ key: TargetField; label: string; required?: boolean }> = [
  { key: 'fullName', label: 'Full Name' },
  { key: 'firstName', label: 'First Name' },
  { key: 'lastName', label: 'Last Name' },
  { key: 'email', label: 'Email Address', required: true },
  { key: 'company', label: 'Company' },
  { key: 'title', label: 'Designation / Job Title' },
  { key: 'department', label: 'Department' },
  { key: 'industry', label: 'Industry' },
  { key: 'website', label: 'Website' },
  { key: 'phone', label: 'Phone Number' },
  { key: 'location', label: 'Location' },
  { key: 'linkedinUrl', label: 'LinkedIn URL' },
  { key: 'notes', label: 'Notes' },
];

const AUTO_MATCH_RULES: Record<TargetField, RegExp> = {
  fullName: /^(full\s*name|name|contact\s*name|recruiter)$/i,
  firstName: /^(first\s*name|fname|given\s*name)$/i,
  lastName: /^(last\s*name|lname|surname|family\s*name)$/i,
  email: /^(e-?mail|email\s*address|work\s*email)$/i,
  company: /^(company|company\s*name|organization|org|employer)$/i,
  title: /^(title|designation|role|job\s*title|position)$/i,
  department: /^(department|dept|team|function)$/i,
  industry: /^(industry|sector|domain)$/i,
  website: /^(website|url|company\s*website|site)$/i,
  phone: /^(phone|phone\s*number|mobile|tel|contact\s*number)$/i,
  location: /^(location|city|region|country|address)$/i,
  linkedinUrl: /^(linkedin|linkedin\s*url|linkedin\s*profile)$/i,
  notes: /^(notes|note|comments|comment|description)$/i,
};

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface CsvImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (result: CsvImportResult) => void;
}

export function CsvImportModal({ open, onClose, onImported }: CsvImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<'upload' | 'map' | 'result'>('upload');
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<TargetField, string>>({
    fullName: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    title: '',
    department: '',
    company: '',
    industry: '',
    website: '',
    linkedinUrl: '',
    location: '',
    notes: '',
  });
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CsvImportResult | null>(null);

  const reset = () => {
    setStep('upload');
    setFileName('');
    setHeaders([]);
    setRawRows([]);
    setError(null);
    setResult(null);
    setImporting(false);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleFile = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.csv') && file.type && !file.type.includes('csv')) {
      setError('Please upload a .csv file.');
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseCsv(text);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setError('The uploaded CSV file appears to be empty or has no data rows.');
        return;
      }

      const nextMapping: Record<TargetField, string> = {
        fullName: '',
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        title: '',
        department: '',
        company: '',
        industry: '',
        website: '',
        linkedinUrl: '',
        location: '',
        notes: '',
      };

      for (const field of Object.keys(AUTO_MATCH_RULES) as TargetField[]) {
        const matched = parsed.headers.find((h) => AUTO_MATCH_RULES[field].test(h.trim()));
        if (matched) nextMapping[field] = matched;
      }

      setFileName(file.name);
      setHeaders(parsed.headers);
      setRawRows(parsed.rows);
      setMapping(nextMapping);
      setStep('map');
    } catch {
      setError('Failed to read the CSV file. Ensure it is valid UTF-8 text.');
    }
  };

  const mappedRows = useMemo(() => {
    const headerIdx = new Map(headers.map((h, i) => [h, i]));
    const getCell = (row: string[], field: TargetField): string => {
      const header = mapping[field];
      if (!header) return '';
      const idx = headerIdx.get(header);
      if (idx === undefined) return '';
      return (row[idx] ?? '').trim();
    };

    const seenEmails = new Set<string>();

    return rawRows.map((row, idx) => {
      const fullName = getCell(row, 'fullName');
      const firstName = getCell(row, 'firstName');
      const lastName = getCell(row, 'lastName');
      const email = getCell(row, 'email');
      const emailLower = email.toLowerCase();
      const resolvedName = fullName || [firstName, lastName].filter(Boolean).join(' ');

      let status: 'valid' | 'invalid_email' | 'missing_name' | 'duplicate_in_file' = 'valid';
      if (!resolvedName) status = 'missing_name';
      else if (!emailLower || !emailRegex.test(emailLower)) status = 'invalid_email';
      else if (seenEmails.has(emailLower)) status = 'duplicate_in_file';

      if (emailLower && emailRegex.test(emailLower)) {
        seenEmails.add(emailLower);
      }

      return {
        rowNumber: idx + 2, // 1-indexed including header row
        fullName,
        firstName,
        lastName,
        email,
        phone: getCell(row, 'phone'),
        title: getCell(row, 'title'),
        department: getCell(row, 'department'),
        company: getCell(row, 'company'),
        industry: getCell(row, 'industry'),
        website: getCell(row, 'website'),
        linkedinUrl: getCell(row, 'linkedinUrl'),
        location: getCell(row, 'location'),
        notes: getCell(row, 'notes'),
        displayName: resolvedName || '(no name)',
        previewStatus: status,
      };
    });
  }, [headers, rawRows, mapping]);

  const previewStats = useMemo(() => {
    let valid = 0;
    let invalid = 0;
    let dupInFile = 0;
    for (const r of mappedRows) {
      if (r.previewStatus === 'valid') valid++;
      else if (r.previewStatus === 'duplicate_in_file') dupInFile++;
      else invalid++;
    }
    return { valid, invalid, dupInFile };
  }, [mappedRows]);

  const canImport = Boolean(mapping.email && (mapping.fullName || mapping.firstName));

  const handleImport = async () => {
    setError(null);
    setImporting(true);
    try {
      const payload = {
        skipDuplicates,
        rows: mappedRows.map((r) => ({
          rowNumber: r.rowNumber,
          fullName: r.fullName || null,
          firstName: r.firstName || null,
          lastName: r.lastName || null,
          email: r.email || null,
          phone: r.phone || null,
          title: r.title || null,
          department: r.department || null,
          company: r.company || null,
          industry: r.industry || null,
          website: r.website || null,
          linkedinUrl: r.linkedinUrl || null,
          location: r.location || null,
          notes: r.notes || null,
        })),
      };
      const res = await api.post<CsvImportResult>('/contacts/import', payload);
      setResult(res);
      setStep('result');
      onImported(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45" onClick={handleClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="csv-modal-title"
        className="surface relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg shadow-xl"
      >
        <div
          className="flex items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4" style={{ color: 'var(--accent-text)' }} />
            <h3 id="csv-modal-title" className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Import contacts from CSV
            </h3>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="rounded-md p-1 hover:bg-[var(--bg-hover)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div
              className="flex items-start gap-2 rounded-md border px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--danger-bg)',
                color: 'var(--danger-text)',
                borderColor: 'var(--danger-text)',
              }}
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {step === 'upload' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files[0];
                  if (file) void handleFile(file);
                }}
                className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center"
                style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-subtle)' }}
              >
                <Upload className="mb-3 h-7 w-7" style={{ color: 'var(--text-muted)' }} />
                <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  Drop a CSV file here, or choose from your computer
                </p>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Supports up to 2,000 rows per import. Existing contacts are never overwritten.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFile(file);
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-primary mt-4 rounded-md px-4 py-1.5 text-sm font-medium cursor-pointer"
                >
                  Select CSV file
                </button>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Expected columns (any order, mapped in the next step):{' '}
                <code className="font-mono">Full Name, Email, Company, Designation, Phone, Location, LinkedIn, Notes</code>
              </p>
            </div>
          )}

          {step === 'map' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>
                  File: <strong style={{ color: 'var(--text-primary)' }}>{fileName}</strong> ({rawRows.length} rows)
                </span>
                <button
                  type="button"
                  onClick={reset}
                  className="font-medium cursor-pointer"
                  style={{ color: 'var(--accent-text)' }}
                >
                  Choose another file
                </button>
              </div>

              {/* Column mapping grid */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                  1. Map columns
                </h4>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {FIELD_OPTIONS.map((f) => (
                    <div key={f.key} className="flex items-center justify-between gap-3">
                      <label className="text-xs font-medium shrink-0" style={{ color: 'var(--text-secondary)' }}>
                        {f.label}
                        {f.required && <span style={{ color: 'var(--danger-text)' }}> *</span>}
                      </label>
                      <select
                        value={mapping[f.key]}
                        onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}
                        className="input-base w-44 py-1 text-xs"
                      >
                        <option value="">— Ignore —</option>
                        {headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                {!canImport && (
                  <p className="text-xs" style={{ color: 'var(--warning-text)' }}>
                    Map at least <strong>Email Address</strong> and either <strong>Full Name</strong> or{' '}
                    <strong>First Name</strong> to continue.
                  </p>
                )}
              </div>

              {/* Preview */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    2. Preview (first 8 rows)
                  </h4>
                  <div className="flex items-center gap-3 text-xs tabular-nums">
                    <span style={{ color: 'var(--success-text)' }}>{previewStats.valid} ready</span>
                    {previewStats.dupInFile > 0 && (
                      <span style={{ color: 'var(--warning-text)' }}>{previewStats.dupInFile} dup in file</span>
                    )}
                    {previewStats.invalid > 0 && (
                      <span style={{ color: 'var(--danger-text)' }}>{previewStats.invalid} invalid</span>
                    )}
                  </div>
                </div>
                <div className="overflow-x-auto rounded-md border" style={{ borderColor: 'var(--border-default)' }}>
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr
                        className="border-b"
                        style={{
                          borderColor: 'var(--border-subtle)',
                          backgroundColor: 'var(--bg-subtle)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        <th className="px-3 py-2 font-medium">Row</th>
                        <th className="px-3 py-2 font-medium">Name</th>
                        <th className="px-3 py-2 font-medium">Email</th>
                        <th className="px-3 py-2 font-medium">Company</th>
                        <th className="px-3 py-2 font-medium">Check</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                      {mappedRows.slice(0, 8).map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="px-3 py-2 font-mono" style={{ color: 'var(--text-muted)' }}>
                            {row.rowNumber}
                          </td>
                          <td className="px-3 py-2" style={{ color: 'var(--text-primary)' }}>
                            {row.displayName}
                          </td>
                          <td className="px-3 py-2 font-mono" style={{ color: 'var(--text-secondary)' }}>
                            {row.email || '—'}
                          </td>
                          <td className="px-3 py-2" style={{ color: 'var(--text-secondary)' }}>
                            {row.company || '—'}
                          </td>
                          <td className="px-3 py-2">
                            {row.previewStatus === 'valid' && (
                              <span style={{ color: 'var(--success-text)' }}>Valid</span>
                            )}
                            {row.previewStatus === 'duplicate_in_file' && (
                              <span style={{ color: 'var(--warning-text)' }}>Duplicate in file</span>
                            )}
                            {row.previewStatus === 'invalid_email' && (
                              <span style={{ color: 'var(--danger-text)' }}>Invalid email</span>
                            )}
                            {row.previewStatus === 'missing_name' && (
                              <span style={{ color: 'var(--danger-text)' }}>Missing name</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={skipDuplicates}
                  onChange={(e) => setSkipDuplicates(e.target.checked)}
                />
                Skip duplicate emails (existing contacts are never overwritten)
              </label>
            </div>
          )}

          {step === 'result' && result && (
            <div className="space-y-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" style={{ color: 'var(--success-text)' }} />
                <div>
                  <h4 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Import complete
                  </h4>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                    Processed {result.totalRows} rows from {fileName}.
                  </p>
                </div>
              </div>

              <div
                className="grid grid-cols-3 gap-px overflow-hidden rounded-md border"
                style={{ backgroundColor: 'var(--border-default)', borderColor: 'var(--border-default)' }}
              >
                <div className="p-3" style={{ backgroundColor: 'var(--bg-surface)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Imported</div>
                  <div className="mt-1 font-mono text-xl font-semibold" style={{ color: 'var(--success-text)' }}>
                    {result.importedCount}
                  </div>
                </div>
                <div className="p-3" style={{ backgroundColor: 'var(--bg-surface)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Skipped duplicates</div>
                  <div className="mt-1 font-mono text-xl font-semibold" style={{ color: 'var(--warning-text)' }}>
                    {result.skippedDuplicatesCount}
                  </div>
                </div>
                <div className="p-3" style={{ backgroundColor: 'var(--bg-surface)' }}>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Failed rows</div>
                  <div className="mt-1 font-mono text-xl font-semibold" style={{ color: 'var(--danger-text)' }}>
                    {result.failedCount}
                  </div>
                </div>
              </div>

              {result.errors.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Skipped & failed rows ({result.errors.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => downloadErrorReportCsv(result.errors)}
                      className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download error report (.csv)
                    </button>
                  </div>
                  <div className="max-h-52 overflow-y-auto rounded-md border" style={{ borderColor: 'var(--border-default)' }}>
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr
                          className="border-b sticky top-0"
                          style={{
                            borderColor: 'var(--border-subtle)',
                            backgroundColor: 'var(--bg-subtle)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <th className="px-3 py-2 font-medium">Row</th>
                          <th className="px-3 py-2 font-medium">Email</th>
                          <th className="px-3 py-2 font-medium">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                        {result.errors.map((e, i) => (
                          <tr key={`${e.rowNumber}-${i}`}>
                            <td className="px-3 py-1.5 font-mono" style={{ color: 'var(--text-muted)' }}>
                              {e.rowNumber}
                            </td>
                            <td className="px-3 py-1.5 font-mono" style={{ color: 'var(--text-secondary)' }}>
                              {e.email || '—'}
                            </td>
                            <td className="px-3 py-1.5" style={{ color: 'var(--text-secondary)' }}>
                              {e.reason}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          className="flex items-center justify-end gap-2 border-t px-5 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {step === 'map' && (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="btn-secondary rounded-md px-3.5 py-1.5 text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canImport || importing}
                onClick={handleImport}
                className="btn-primary rounded-md px-4 py-1.5 text-sm font-medium cursor-pointer"
              >
                {importing ? 'Importing…' : `Import ${mappedRows.length} rows`}
              </button>
            </>
          )}
          {step !== 'map' && (
            <button
              type="button"
              onClick={handleClose}
              className="btn-primary rounded-md px-4 py-1.5 text-sm font-medium cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
