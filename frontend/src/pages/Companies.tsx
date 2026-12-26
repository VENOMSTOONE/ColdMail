import { useEffect, useState, type FormEvent } from 'react';
import { Building2, ChevronDown, ChevronRight, Plus, Trash2, Users } from 'lucide-react';
import { api } from '../lib/api';
import type { Company, CompanyDetail } from '../types';
import { formatFullName } from '../lib/utils';
import { EmptyState } from '../components/EmptyState';

interface CompaniesProps {
  initialCompanyId?: string | null;
  onOpenContact?: (contactId: string) => void;
}

export function Companies({ initialCompanyId, onOpenContact }: CompaniesProps) {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', domain: '', industry: '', location: '' });
  const [expandedId, setExpandedId] = useState<string | null>(initialCompanyId ?? null);
  const [expandedDetail, setExpandedDetail] = useState<CompanyDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Company | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      setCompanies(await api.get<Company[]>('/companies'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load companies');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    if (!expandedId) {
      setExpandedDetail(null);
      return;
    }
    setLoadingDetail(true);
    api
      .get<CompanyDetail>(`/companies/${expandedId}`)
      .then(setExpandedDetail)
      .catch(() => setExpandedDetail(null))
      .finally(() => setLoadingDetail(false));
  }, [expandedId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/companies', {
        name: form.name,
        domain: form.domain || null,
        industry: form.industry || null,
        location: form.location || null,
      });
      setForm({ name: '', domain: '', industry: '', location: '' });
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create company');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.del(`/companies/${id}`);
      if (expandedId === id) setExpandedId(null);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete company');
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Companies
          </h2>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Target organizations linked to your recruiter contacts. Click a row to view its contacts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer self-start"
        >
          <Plus className="h-3.5 w-3.5" />
          {showForm ? 'Cancel' : 'Add company'}
        </button>
      </div>

      {error && (
        <div
          className="rounded-md border px-3.5 py-2.5 text-xs"
          style={{
            backgroundColor: 'var(--danger-bg)',
            color: 'var(--danger-text)',
            borderColor: 'var(--danger-text)',
          }}
        >
          {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="surface rounded-lg p-5 space-y-4">
          <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            New company
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              required
              placeholder="Company name *"
              className="input-base"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <input
              placeholder="Domain (e.g. acme.com)"
              className="input-base"
              value={form.domain}
              onChange={(e) => setForm({ ...form, domain: e.target.value })}
            />
            <input
              placeholder="Industry"
              className="input-base"
              value={form.industry}
              onChange={(e) => setForm({ ...form, industry: e.target.value })}
            />
            <input
              placeholder="Location"
              className="input-base"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="btn-secondary rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary rounded-md px-3.5 py-1.5 text-sm font-medium cursor-pointer">
              Save company
            </button>
          </div>
        </form>
      )}

      <div className="surface rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading companies…
          </div>
        ) : companies.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No companies added yet"
            description="Track target companies to group recruiters, outreach threads, and job applications together."
            actionLabel="Add first company"
            onAction={() => setShowForm(true)}
          />
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {companies.map((company) => {
              const isExpanded = expandedId === company.id;
              return (
                <div key={company.id}>
                  <div className="flex items-center justify-between gap-2 px-4 py-3 hover:bg-[var(--bg-hover)]">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedId(isExpanded ? null : company.id)}
                      className="flex flex-1 items-center gap-3 min-w-0 text-left cursor-pointer"
                    >
                      <span style={{ color: 'var(--text-muted)' }}>
                        {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                          {company.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                          {company.domain && <span className="font-mono">{company.domain}</span>}
                          {company.industry && <span>{company.industry}</span>}
                          {company.location && <span>{company.location}</span>}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-4 shrink-0">
                      <span
                        className="inline-flex items-center gap-1 font-mono text-xs tabular-nums"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <Users className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
                        {company._count?.contacts ?? 0}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(company)}
                        aria-label={`Delete ${company.name}`}
                        className="rounded p-1 opacity-60 hover:opacity-100 cursor-pointer"
                        style={{ color: 'var(--danger-text)' }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div
                      className="border-t px-11 py-3"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-subtle)',
                      }}
                    >
                      {loadingDetail ? (
                        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          Loading contacts…
                        </div>
                      ) : !expandedDetail || expandedDetail.contacts.length === 0 ? (
                        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                          No contacts linked to {company.name} yet.
                        </div>
                      ) : (
                        <ul className="divide-y" style={{ borderColor: 'var(--border-default)' }}>
                          {expandedDetail.contacts.map((contact) => (
                            <li key={contact.id} className="flex items-center justify-between py-2 text-xs">
                              <div>
                                <button
                                  type="button"
                                  onClick={() => onOpenContact?.(contact.id)}
                                  className="font-medium hover:underline cursor-pointer"
                                  style={{ color: 'var(--accent-text)' }}
                                >
                                  {formatFullName(contact.firstName, contact.lastName)}
                                </button>
                                <span className="ml-2 font-mono" style={{ color: 'var(--text-muted)' }}>
                                  {contact.email}
                                </span>
                              </div>
                              <span style={{ color: 'var(--text-secondary)' }}>
                                {contact.title ?? '—'}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setDeleteTarget(null)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-sm rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Delete company?
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Delete <strong>{deleteTarget.name}</strong>? Linked contacts will remain but will no longer be associated
                with this company.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(deleteTarget.id)}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: '#dc2626' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
