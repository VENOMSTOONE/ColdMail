import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpDown,
  Building2,
  ChevronLeft,
  ChevronRight,
  Edit2,
  Eye,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type {
  Company,
  Contact,
  CsvImportResult,
  PaginatedContactsResponse,
} from '../types';
import { formatFullName } from '../lib/utils';
import { EmptyState } from '../components/EmptyState';
import { ContactFormModal } from '../components/ContactFormModal';
import { CsvImportModal } from '../components/CsvImportModal';

interface ContactsProps {
  onOpenContact: (contactId: string) => void;
}

type SortField = 'name' | 'company' | 'createdAt';

export function Contacts({ onOpenContact }: ContactsProps) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [designations, setDesignations] = useState<string[]>([]);
  const [locations, setLocations] = useState<string[]>([]);

  const [query, setQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [titleFilter, setTitleFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showAddEdit, setShowAddEdit] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [showCsvModal, setShowCsvModal] = useState(false);

  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);
  const [showBulkCompany, setShowBulkCompany] = useState(false);
  const [bulkCompanyId, setBulkCompanyId] = useState('');
  const [bulkNewCompany, setBulkNewCompany] = useState('');

  const loadCompanies = useCallback(async () => {
    const list = await api.get<Company[]>('/companies');
    setCompanies(list);
  }, []);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('pageSize', String(pageSize));
      params.set('sortBy', sortBy);
      params.set('sortDir', sortDir);
      if (query.trim()) params.set('q', query.trim());
      if (companyFilter) params.set('companyId', companyFilter);
      if (titleFilter) params.set('title', titleFilter);
      if (locationFilter) params.set('location', locationFilter);

      const res = await api.get<PaginatedContactsResponse>(`/contacts?${params.toString()}`);
      setContacts(res.items);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setDesignations(res.filterOptions.designations);
      setLocations(res.filterOptions.locations);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load contacts.');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, sortBy, sortDir, query, companyFilter, titleFilter, locationFilter]);

  useEffect(() => {
    void loadCompanies();
  }, [loadCompanies]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadContacts();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadContacts]);

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'createdAt' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const clearFilters = () => {
    setQuery('');
    setCompanyFilter('');
    setTitleFilter('');
    setLocationFilter('');
    setPage(1);
  };

  const hasActiveFilters = Boolean(query.trim() || companyFilter || titleFilter || locationFilter);

  const allOnPageSelected =
    contacts.length > 0 && contacts.every((c) => selectedIds.has(c.id));

  const toggleSelectAll = () => {
    const next = new Set(selectedIds);
    if (allOnPageSelected) {
      for (const c of contacts) next.delete(c.id);
    } else {
      for (const c of contacts) next.add(c.id);
    }
    setSelectedIds(next);
  };

  const toggleSelectOne = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const confirmDelete = async () => {
    if (!deleteTargetIds || deleteTargetIds.length === 0) return;
    setError(null);
    setFeedback(null);
    try {
      if (deleteTargetIds.length === 1) {
        await api.del(`/contacts/${deleteTargetIds[0]}`);
        setFeedback('Contact deleted.');
      } else {
        const res = await api.post<{ deletedCount: number }>('/contacts/bulk-delete', {
          ids: deleteTargetIds,
        });
        setFeedback(`Deleted ${res.deletedCount} contact${res.deletedCount === 1 ? '' : 's'}.`);
      }
      setSelectedIds(new Set());
      setDeleteTargetIds(null);
      await loadContacts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete contact(s).');
      setDeleteTargetIds(null);
    }
  };

  const handleBulkAssignCompany = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setError(null);
    setFeedback(null);
    try {
      const res = await api.post<{ updatedCount: number; company: { id: string; name: string } | null }>(
        '/contacts/bulk-assign-company',
        {
          ids,
          companyId: bulkNewCompany.trim() ? null : bulkCompanyId || null,
          newCompanyName: bulkNewCompany.trim() || null,
        }
      );
      setFeedback(
        res.company
          ? `Assigned ${res.updatedCount} contact(s) to ${res.company.name}.`
          : `Removed company from ${res.updatedCount} contact(s).`
      );
      setShowBulkCompany(false);
      setBulkCompanyId('');
      setBulkNewCompany('');
      setSelectedIds(new Set());
      await Promise.all([loadCompanies(), loadContacts()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign company.');
    }
  };

  const handleSaved = (_saved: Contact, isEdit: boolean) => {
    setFeedback(isEdit ? 'Contact updated.' : 'Contact created.');
    setEditingContact(null);
    void Promise.all([loadCompanies(), loadContacts()]);
  };

  const handleImported = (result: CsvImportResult) => {
    setFeedback(
      `Imported ${result.importedCount} contact(s)` +
        (result.skippedDuplicatesCount > 0 ? `, skipped ${result.skippedDuplicatesCount} duplicate(s)` : '') +
        (result.failedCount > 0 ? `, ${result.failedCount} failed` : '') +
        '.'
    );
    setPage(1);
    void Promise.all([loadCompanies(), loadContacts()]);
  };

  const startIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(page * pageSize, total);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Contacts
            </h2>
            <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {total} total
            </span>
          </div>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Manage recruiters, hiring managers, and referral contacts locally.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCsvModal(true)}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingContact(null);
              setShowAddEdit(true);
            }}
            className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add contact
          </button>
        </div>
      </div>

      {/* Feedback banners */}
      {feedback && (
        <div
          className="flex items-center justify-between rounded-md border px-3.5 py-2 text-xs"
          style={{
            backgroundColor: 'var(--success-bg)',
            color: 'var(--success-text)',
            borderColor: 'var(--success-text)',
          }}
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div
          className="flex items-center justify-between rounded-md border px-3.5 py-2 text-xs"
          style={{
            backgroundColor: 'var(--danger-bg)',
            color: 'var(--danger-text)',
            borderColor: 'var(--danger-text)',
          }}
        >
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Search & Filters Toolbar */}
      <div className="surface rounded-lg p-3 space-y-2.5">
        <div
          className="flex items-center gap-2 rounded-md border px-3 py-1.5"
          style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, email, company, designation…"
            className="w-full bg-transparent text-sm outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <select
            aria-label="Filter by company"
            value={companyFilter}
            onChange={(e) => {
              setCompanyFilter(e.target.value);
              setPage(1);
            }}
            className="input-base w-full py-1.5 text-xs"
          >
            <option value="">All companies</option>
            <option value="__none__">No company</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by designation"
            value={titleFilter}
            onChange={(e) => {
              setTitleFilter(e.target.value);
              setPage(1);
            }}
            className="input-base w-full py-1.5 text-xs"
          >
            <option value="">All designations</option>
            {designations.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by location"
            value={locationFilter}
            onChange={(e) => {
              setLocationFilter(e.target.value);
              setPage(1);
            }}
            className="input-base w-full py-1.5 text-xs"
          >
            <option value="">All locations</option>
            {locations.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort contacts"
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [field, dir] = e.target.value.split(':') as [SortField, 'asc' | 'desc'];
              setSortBy(field);
              setSortDir(dir);
              setPage(1);
            }}
            className="input-base w-full py-1.5 text-xs"
          >
            <option value="createdAt:desc">Newest first</option>
            <option value="createdAt:asc">Oldest first</option>
            <option value="name:asc">Name A–Z</option>
            <option value="name:desc">Name Z–A</option>
            <option value="company:asc">Company A–Z</option>
          </select>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Showing {total} filtered result{total === 1 ? '' : 's'}</span>
            <button
              type="button"
              onClick={clearFilters}
              className="font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--accent-text)' }}
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Bulk actions bar */}
      {selectedIds.size > 0 && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent)',
            color: 'var(--text-primary)',
          }}
        >
          <span className="font-medium tabular-nums">
            {selectedIds.size} contact{selectedIds.size === 1 ? '' : 's'} selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBulkCompany(true)}
              className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer"
            >
              <Building2 className="h-3.5 w-3.5" />
              Assign company
            </button>
            <button
              type="button"
              onClick={() => setDeleteTargetIds(Array.from(selectedIds))}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-white cursor-pointer"
              style={{ backgroundColor: '#dc2626' }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete selected
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2 py-1 text-xs font-medium cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="surface rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            Loading contacts…
          </div>
        ) : contacts.length === 0 ? (
          <EmptyState
            icon={Users}
            title={hasActiveFilters ? 'No contacts match your filters' : 'No contacts yet'}
            description={
              hasActiveFilters
                ? 'Try adjusting your search query or clearing the active filters.'
                : 'Add recruiters manually or import them in bulk from a CSV file. All data stays local.'
            }
            actionLabel={hasActiveFilters ? 'Clear filters' : 'Add first contact'}
            onAction={
              hasActiveFilters
                ? clearFilters
                : () => {
                    setEditingContact(null);
                    setShowAddEdit(true);
                  }
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr
                    className="border-b text-xs"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <th className="w-10 px-4 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all contacts on this page"
                        checked={allOnPageSelected}
                        onChange={toggleSelectAll}
                        className="cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-2.5 font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('name')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Name
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-4 py-2.5 font-medium">Email</th>
                    <th className="px-4 py-2.5 font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('company')}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        Company
                        <ArrowUpDown className="h-3 w-3 opacity-60" />
                      </button>
                    </th>
                    <th className="px-4 py-2.5 font-medium">Designation</th>
                    <th className="px-4 py-2.5 font-medium">Location</th>
                    <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                  {contacts.map((contact) => {
                    const name = formatFullName(contact.firstName, contact.lastName);
                    const checked = selectedIds.has(contact.id);
                    return (
                      <tr
                        key={contact.id}
                        className="transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: checked ? 'var(--accent-soft)' : undefined,
                        }}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${name}`}
                            checked={checked}
                            onChange={() => toggleSelectOne(contact.id)}
                            className="cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => onOpenContact(contact.id)}
                            className="font-medium hover:underline text-left cursor-pointer"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {name}
                          </button>
                        </td>
                        <td
                          className="px-4 py-3 font-mono text-xs"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {contact.email}
                        </td>
                        <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>
                          {contact.company?.name ?? '—'}
                        </td>
                        <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>
                          {contact.title ?? '—'}
                        </td>
                        <td className="px-4 py-3" style={{ color: 'var(--text-secondary)' }}>
                          {contact.location ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenContact(contact.id)}
                              aria-label={`View ${name}`}
                              title="View details"
                              className="rounded p-1.5 opacity-65 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingContact(contact);
                                setShowAddEdit(true);
                              }}
                              aria-label={`Edit ${name}`}
                              title="Edit"
                              className="rounded p-1.5 opacity-65 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTargetIds([contact.id])}
                              aria-label={`Delete ${name}`}
                              title="Delete"
                              className="rounded p-1.5 opacity-65 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
                              style={{ color: 'var(--danger-text)' }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination footer */}
            <div
              className="flex flex-col gap-2 border-t px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
            >
              <div className="flex items-center gap-3">
                <span className="tabular-nums">
                  Showing {startIdx}–{endIdx} of {total}
                </span>
                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded border bg-transparent px-1.5 py-0.5 text-xs outline-none cursor-pointer"
                  style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
                >
                  {[10, 15, 25, 50].map((sz) => (
                    <option key={sz} value={sz}>
                      {sz} / page
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn-secondary inline-flex items-center gap-1 rounded px-2 py-1 text-xs disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="font-mono tabular-nums px-1">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="btn-secondary inline-flex items-center gap-1 rounded px-2 py-1 text-xs disabled:opacity-40 cursor-pointer"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Modals */}
      <ContactFormModal
        open={showAddEdit}
        onClose={() => {
          setShowAddEdit(false);
          setEditingContact(null);
        }}
        onSaved={handleSaved}
        companies={companies}
        initialContact={editingContact}
      />

      <CsvImportModal
        open={showCsvModal}
        onClose={() => setShowCsvModal(false)}
        onImported={handleImported}
      />

      {/* Delete confirmation modal */}
      {deleteTargetIds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setDeleteTargetIds(null)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-sm rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {deleteTargetIds.length === 1
                  ? 'Delete contact?'
                  : `Delete ${deleteTargetIds.length} contacts?`}
              </h3>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                This action cannot be undone. Associated outreach and follow-up records will also be removed.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetIds(null)}
                className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: '#dc2626' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk assign company modal */}
      {showBulkCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setShowBulkCompany(false)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-md rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Assign company to {selectedIds.size} contact{selectedIds.size === 1 ? '' : 's'}
              </h3>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                Choose an existing company or enter a new one (duplicates are reused automatically).
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Existing company
                </label>
                <select
                  value={bulkCompanyId}
                  onChange={(e) => {
                    setBulkCompanyId(e.target.value);
                    if (e.target.value) setBulkNewCompany('');
                  }}
                  className="input-base w-full"
                >
                  <option value="">No company (unassign)</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Or create new company
                </label>
                <input
                  type="text"
                  value={bulkNewCompany}
                  onChange={(e) => setBulkNewCompany(e.target.value)}
                  placeholder="New company name"
                  className="input-base w-full"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkCompany(false)}
                className="btn-secondary rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBulkAssignCompany}
                className="btn-primary rounded-md px-3.5 py-1.5 text-xs font-medium cursor-pointer"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
