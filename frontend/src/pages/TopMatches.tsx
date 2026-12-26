import { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Mail,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Company, ContactMatchRow, NavRoute, Resume } from '../types';
import { formatFullName } from '../lib/utils';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/StatusBadge';

interface TopMatchesProps {
  onNavigate: (route: NavRoute) => void;
  onOpenOutreach: (outreachId: string) => void;
}

const SCORE_TONE = (cat: string) => {
  if (cat === 'STRONG') return { bg: 'var(--success-bg)', text: 'var(--success-text)' };
  if (cat === 'GOOD') return { bg: 'var(--accent-soft)', text: 'var(--accent-text)' };
  if (cat === 'MODERATE') return { bg: 'var(--warning-bg)', text: 'var(--warning-text)' };
  return { bg: 'var(--bg-subtle)', text: 'var(--text-muted)' };
};

export function TopMatches({ onNavigate, onOpenOutreach }: TopMatchesProps) {
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [resumeId, setResumeId] = useState('');
  const [items, setItems] = useState<ContactMatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [minScore, setMinScore] = useState('0');
  const [emailStatusFilter, setEmailStatusFilter] = useState('');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadMeta = useCallback(async () => {
    const [rList, cList] = await Promise.all([
      api.get<Resume[]>('/resumes'),
      api.get<Company[]>('/companies'),
    ]);
    setResumes(rList);
    setCompanies(cList);
    if (!resumeId && rList.length > 0) {
      setResumeId(rList.find((r) => r.isDefault)?.id ?? rList[0].id);
    }
  }, [resumeId]);

  const loadMatches = useCallback(async (targetResumeId: string) => {
    if (!targetResumeId) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ resumeId: targetResumeId });
      if (Number(minScore) > 0) params.set('minScore', minScore);
      if (categoryFilter) params.set('category', categoryFilter);
      if (companyFilter) params.set('companyId', companyFilter);
      if (emailStatusFilter) params.set('emailStatus', emailStatusFilter);
      if (query.trim()) params.set('q', query.trim());

      const res = await api.get<{ items: ContactMatchRow[] }>(`/matching/top?${params.toString()}`);
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load matches.');
    } finally {
      setLoading(false);
    }
  }, [minScore, categoryFilter, companyFilter, emailStatusFilter, query]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadMatches(resumeId), 150);
    return () => window.clearTimeout(t);
  }, [resumeId, loadMatches]);

  const handleAnalyze = async () => {
    if (!resumeId) return;
    setAnalyzing(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await api.post<{
        totalAnalyzed: number;
        topCount: number;
        strong: number;
        good: number;
        moderate: number;
        weak: number;
      }>('/matching/analyze', { resumeId });
      setFeedback(
        `Analyzed ${res.totalAnalyzed} contacts → Ranked top ${res.topCount} (${res.strong} Strong, ${res.good} Good, ${res.moderate} Moderate, ${res.weak} Weak).`
      );
      setSelectedIds(new Set());
      await loadMatches(resumeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to analyze contacts.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleExclude = async (match: ContactMatchRow) => {
    setError(null);
    try {
      await api.patch(`/matching/${match.id}/exclude`, { excluded: !match.excluded });
      setFeedback(`Excluded ${formatFullName(match.contact.firstName, match.contact.lastName)} from rankings.`);
      await loadMatches(resumeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to exclude contact.');
    }
  };

  const handleGenerateDrafts = async (contactIds: string[], regenerate = false) => {
    if (!resumeId || contactIds.length === 0) return;
    setGenerating(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await api.post<{ generatedCount: number; skippedCount: number }>(
        '/matching/generate-drafts',
        { resumeId, contactIds, regenerate }
      );
      setFeedback(
        `Generated ${res.generatedCount} personalized draft${res.generatedCount === 1 ? '' : 's'}` +
          (res.skippedCount > 0 ? ` (${res.skippedCount} skipped — already drafted or sent).` : '.') +
          ' Review them before sending via Gmail.'
      );
      setSelectedIds(new Set());
      await loadMatches(resumeId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate drafts.');
    } finally {
      setGenerating(false);
    }
  };

  const handleExportSelected = async () => {
    if (!resumeId) return;
    try {
      const res = await fetch('/api/matching/export-selected', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resumeId,
          contactIds: selectedIds.size > 0 ? Array.from(selectedIds) : undefined,
        }),
      });
      const csv = await res.text();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'coldmail-top-matches.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setError('Failed to export CSV.');
    }
  };

  const allSelected = items.length > 0 && items.every((i) => selectedIds.has(i.contactId));
  const toggleAll = () => {
    if (allSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(items.map((i) => i.contactId)));
  };
  const toggleOne = (cid: string) => {
    const next = new Set(selectedIds);
    if (next.has(cid)) next.delete(cid);
    else next.add(cid);
    setSelectedIds(next);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Top 100 Matches
          </h2>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Explainable 0–100 relevance ranking grounded in your uploaded resume.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select resume"
            value={resumeId}
            onChange={(e) => setResumeId(e.target.value)}
            className="input-base py-1.5 text-xs"
          >
            {resumes.length === 0 && <option value="">No resumes uploaded</option>}
            {resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!resumeId || analyzing}
            onClick={() => void handleAnalyze()}
            className="btn-primary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-1.5 text-sm font-medium cursor-pointer"
          >
            <Sparkles className={`h-3.5 w-3.5 ${analyzing ? 'animate-spin' : ''}`} />
            {analyzing ? 'Analyzing…' : items.length > 0 ? 'Recalculate' : 'Analyze & Match'}
          </button>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center justify-between rounded-md border px-3.5 py-2 text-xs" style={{ backgroundColor: 'var(--success-bg)', color: 'var(--success-text)', borderColor: 'var(--success-text)' }}>
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between rounded-md border px-3.5 py-2 text-xs" style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger-text)', borderColor: 'var(--danger-text)' }}>
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {resumes.length === 0 ? (
        <div className="surface rounded-lg">
          <EmptyState
            icon={Sparkles}
            title="Upload a resume first"
            description="Upload your PDF or DOCX resume in Resume Manager so ColdMail can match and rank your imported contacts."
            actionLabel="Go to Resume Manager"
            onAction={() => onNavigate('resumes')}
          />
        </div>
      ) : (
        <>
          {/* Filters */}
          <div className="surface rounded-lg p-3 space-y-2.5">
            <div className="flex items-center gap-2 rounded-md border px-3 py-1.5" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}>
              <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search ranked contacts by name, email, company, or designation…"
                className="w-full bg-transparent text-sm outline-none"
                style={{ color: 'var(--text-primary)' }}
              />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="input-base py-1.5 text-xs">
                <option value="">All match categories</option>
                <option value="STRONG">Strong match (70+)</option>
                <option value="GOOD">Good match (50–69)</option>
                <option value="MODERATE">Moderate match (30–49)</option>
                <option value="WEAK">Weak match (&lt;30)</option>
              </select>
              <select value={minScore} onChange={(e) => setMinScore(e.target.value)} className="input-base py-1.5 text-xs">
                <option value="0">Any score</option>
                <option value="70">Score ≥ 70</option>
                <option value="50">Score ≥ 50</option>
                <option value="30">Score ≥ 30</option>
              </select>
              <select value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)} className="input-base py-1.5 text-xs">
                <option value="">All companies</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={emailStatusFilter} onChange={(e) => setEmailStatusFilter(e.target.value)} className="input-base py-1.5 text-xs">
                <option value="">All email statuses</option>
                <option value="NOT_DRAFTED">Not drafted</option>
                <option value="DRAFT">Drafted</option>
                <option value="SENT">Sent</option>
                <option value="REPLIED">Replied</option>
              </select>
            </div>
          </div>

          {/* Bulk action bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <button type="button" onClick={toggleAll} className="btn-secondary rounded px-2.5 py-1 font-medium cursor-pointer">
                {allSelected ? 'Clear selection' : `Select all top ${items.length}`}
              </button>
              <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {selectedIds.size} selected
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={selectedIds.size === 0 || generating}
                onClick={() => void handleGenerateDrafts(Array.from(selectedIds), false)}
                className="btn-primary inline-flex items-center gap-1.5 rounded px-3 py-1 font-medium disabled:opacity-50 cursor-pointer"
              >
                <Mail className="h-3.5 w-3.5" />
                {generating ? 'Generating…' : `Generate drafts (${selectedIds.size})`}
              </button>
              <button
                type="button"
                onClick={() => void handleExportSelected()}
                className="btn-secondary inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-medium cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          {/* Ranked list */}
          <div className="surface rounded-lg overflow-hidden">
            {loading ? (
              <div className="p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>Loading ranked contacts…</div>
            ) : items.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title="No rankings generated yet"
                description="Click Analyze & Match above to score all imported contacts against your resume and surface the Top 100."
                actionLabel="Analyze & Match"
                onAction={() => void handleAnalyze()}
              />
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {items.map((row) => {
                  const name = formatFullName(row.contact.firstName, row.contact.lastName);
                  const tone = SCORE_TONE(row.category);
                  const expanded = expandedId === row.id;
                  const checked = selectedIds.has(row.contactId);

                  return (
                    <div key={row.id}>
                      <div
                        className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between hover:bg-[var(--bg-hover)]"
                        style={{ backgroundColor: checked ? 'var(--accent-soft)' : undefined }}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleOne(row.contactId)}
                            className="mt-1 cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={() => setExpandedId(expanded ? null : row.id)}
                            aria-expanded={expanded}
                            className="flex items-start gap-2 min-w-0 text-left cursor-pointer"
                          >
                            <span className="mt-0.5 shrink-0" style={{ color: 'var(--text-muted)' }}>
                              {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--text-muted)' }}>
                                  #{row.rank ?? '—'}
                                </span>
                                <span className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                                  {name}
                                </span>
                                <span className="rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold" style={{ backgroundColor: tone.bg, color: tone.text }}>
                                  {row.score}/100 · {row.category}
                                </span>
                              </div>
                              <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs" style={{ color: 'var(--text-muted)' }}>
                                <span>{row.contact.title ?? 'No designation'}</span>
                                {row.contact.company && <span>· {row.contact.company.name}</span>}
                                <span className="font-mono">· {row.contact.email}</span>
                              </div>
                            </div>
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pl-7 sm:pl-0 shrink-0">
                          {row.emailStatus !== 'NOT_DRAFTED' ? (
                            <StatusBadge status={row.emailStatus} />
                          ) : (
                            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Not drafted</span>
                          )}
                          {row.latestOutreach && (
                            <button
                              type="button"
                              onClick={() => onOpenOutreach(row.latestOutreach!.id)}
                              title="Review & send outreach"
                              className="rounded p-1.5 hover:bg-[var(--bg-subtle)] cursor-pointer"
                              style={{ color: 'var(--accent-text)' }}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleExclude(row)}
                            title="Exclude from rankings"
                            className="rounded p-1.5 opacity-60 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
                            style={{ color: 'var(--danger-text)' }}
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {expanded && (
                        <div className="border-t px-11 py-4 space-y-3 text-xs" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 font-mono">
                            <div>Hiring: <strong>{row.breakdown.hiringResponsibility}/30</strong></div>
                            <div>Role: <strong>{row.breakdown.roleRelevance}/25</strong></div>
                            <div>Skills: <strong>{row.breakdown.skillAlignment}/20</strong></div>
                            <div>Exp: <strong>{row.breakdown.experienceAlignment}/15</strong></div>
                            <div>Industry: <strong>{row.breakdown.industryRelevance}/10</strong></div>
                          </div>

                          {row.reasons.length > 0 && (
                            <div>
                              <div className="font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Why relevant</div>
                              <ul className="list-disc pl-4 space-y-0.5" style={{ color: 'var(--text-secondary)' }}>
                                {row.reasons.map((r, i) => <li key={i}>{r}</li>)}
                              </ul>
                            </div>
                          )}

                          {row.matchedSkills.length > 0 && (
                            <div>
                              <div className="font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Resume skills matched</div>
                              <div className="flex flex-wrap gap-1">
                                {row.matchedSkills.map((s) => (
                                  <span key={s} className="rounded border px-1.5 py-0.5 font-mono text-[10px]" style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-surface)' }}>
                                    {s}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}

                          {row.uncertainties.length > 0 && (
                            <div>
                              <div className="font-semibold mb-1" style={{ color: 'var(--warning-text)' }}>Uncertainties / missing info</div>
                              <ul className="list-disc pl-4 space-y-0.5" style={{ color: 'var(--text-muted)' }}>
                                {row.uncertainties.map((u, i) => <li key={i}>{u}</li>)}
                              </ul>
                            </div>
                          )}

                          <div className="flex gap-2 pt-1">
                            <button
                              type="button"
                              disabled={generating}
                              onClick={() => void handleGenerateDrafts([row.contactId], true)}
                              className="btn-secondary inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium cursor-pointer"
                            >
                              <RefreshCw className="h-3 w-3" />
                              {row.latestOutreach ? 'Regenerate draft' : 'Generate draft'}
                            </button>
                            {row.latestOutreach && (
                              <button
                                type="button"
                                onClick={() => onOpenOutreach(row.latestOutreach!.id)}
                                className="btn-primary rounded px-2.5 py-1 text-xs font-medium cursor-pointer"
                              >
                                Review & send
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
