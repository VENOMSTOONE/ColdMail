import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Copy,
  Edit2,
  FileText,
  Mail,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { SUPPORTED_PLACEHOLDERS } from '../lib/placeholders';
import type { EmailTemplate, TemplateCategory } from '../types';
import { humanizeEnum } from '../lib/utils';
import { EmptyState } from '../components/EmptyState';
import { EmailComposerModal } from '../components/EmailComposerModal';

const CATEGORIES: TemplateCategory[] = [
  'JOB_INQUIRY',
  'INTERNSHIP',
  'REFERRAL',
  'APPLICATION_FOLLOW_UP',
  'RECRUITER_FOLLOW_UP',
  'THANK_YOU',
  'CUSTOM',
];

export function EmailTemplates() {
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);

  // Create / Edit modal
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<EmailTemplate | null>(null);
  const [form, setForm] = useState({
    name: '',
    category: 'JOB_INQUIRY' as TemplateCategory,
    description: '',
    subject: '',
    body: '',
    isFavorite: false,
  });
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<EmailTemplate | null>(null);

  // Composer modal
  const [composerTemplateId, setComposerTemplateId] = useState<string | undefined>(undefined);
  const [showComposer, setShowComposer] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (categoryFilter) params.set('category', categoryFilter);
      if (favoritesOnly) params.set('favorite', 'true');
      const qs = params.toString();
      setTemplates(await api.get<EmailTemplate[]>(qs ? `/templates?${qs}` : '/templates'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load templates.');
    } finally {
      setLoading(false);
    }
  }, [query, categoryFilter, favoritesOnly]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 150);
    return () => window.clearTimeout(timer);
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      category: 'JOB_INQUIRY',
      description: '',
      subject: '',
      body: '',
      isFavorite: false,
    });
    setShowModal(true);
  };

  const openEdit = (tpl: EmailTemplate) => {
    setEditing(tpl);
    setForm({
      name: tpl.name,
      category: tpl.category,
      description: tpl.description ?? '',
      subject: tpl.subject,
      body: tpl.body,
      isFavorite: tpl.isFavorite,
    });
    setShowModal(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      if (editing) {
        await api.patch(`/templates/${editing.id}`, form);
        setFeedback('Template updated.');
      } else {
        await api.post('/templates', form);
        setFeedback('Template created.');
      }
      setShowModal(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save template.');
    } finally {
      setSaving(false);
    }
  };

  const toggleFavorite = async (tpl: EmailTemplate) => {
    try {
      await api.patch(`/templates/${tpl.id}`, { isFavorite: !tpl.isFavorite });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update favorite.');
    }
  };

  const handleDuplicate = async (tpl: EmailTemplate) => {
    setError(null);
    setFeedback(null);
    try {
      await api.post(`/templates/${tpl.id}/duplicate`, {});
      setFeedback(`Duplicated "${tpl.name}".`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not duplicate template.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setError(null);
    setFeedback(null);
    try {
      await api.del(`/templates/${deleteTarget.id}`);
      setDeleteTarget(null);
      setFeedback('Template deleted.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete template.');
      setDeleteTarget(null);
    }
  };

  const openComposer = (tplId?: string) => {
    setComposerTemplateId(tplId);
    setShowComposer(true);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Email Templates
          </h2>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Manage reusable outreach templates and compose personalized local drafts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openComposer(undefined)}
            className="btn-secondary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer"
          >
            <Mail className="h-3.5 w-3.5" />
            Compose email
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="btn-primary inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            New template
          </button>
        </div>
      </div>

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

      {/* Search & Filters */}
      <div className="surface rounded-lg p-3 space-y-3">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div
            className="flex flex-1 items-center gap-2 rounded-md border px-3 py-1.5"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search templates by name, description, subject, or body…"
              className="w-full bg-transparent text-sm outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>

          <button
            type="button"
            onClick={() => setFavoritesOnly((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer self-start sm:self-auto"
            style={{
              backgroundColor: favoritesOnly ? 'var(--warning-bg)' : 'var(--bg-surface)',
              borderColor: favoritesOnly ? 'var(--warning-text)' : 'var(--border-default)',
              color: favoritesOnly ? 'var(--warning-text)' : 'var(--text-secondary)',
            }}
          >
            <Star className="h-3.5 w-3.5" fill={favoritesOnly ? 'currentColor' : 'none'} />
            Favorites
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['', ...CATEGORIES].map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat || 'ALL'}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className="rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-default)',
                  color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
                }}
              >
                {cat ? humanizeEnum(cat) : 'All categories'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Template grid */}
      {loading ? (
        <div className="surface rounded-lg p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Loading templates…
        </div>
      ) : templates.length === 0 ? (
        <div className="surface rounded-lg">
          <EmptyState
            icon={FileText}
            title="No templates found"
            description={
              query || categoryFilter || favoritesOnly
                ? 'Try clearing your search or category filter.'
                : 'Create reusable templates with dynamic placeholders like {{HR_NAME}} and {{COMPANY_NAME}}.'
            }
            actionLabel="Create template"
            onAction={openCreate}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {templates.map((tpl) => (
            <article key={tpl.id} className="surface rounded-lg p-5 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {tpl.name}
                    </h3>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    <span
                      className="rounded px-1.5 py-0.5 font-medium"
                      style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-secondary)' }}
                    >
                      {humanizeEnum(tpl.category)}
                    </span>
                    <span className="font-mono tabular-nums">Used {tpl.usageCount}×</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void toggleFavorite(tpl)}
                  aria-label={tpl.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                  className="rounded p-1 hover:bg-[var(--bg-subtle)] cursor-pointer"
                  style={{ color: tpl.isFavorite ? '#d97706' : 'var(--text-muted)' }}
                >
                  <Star className="h-4 w-4" fill={tpl.isFavorite ? 'currentColor' : 'none'} />
                </button>
              </div>

              {tpl.description && (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {tpl.description}
                </p>
              )}

              <div className="text-xs font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
                Subject: {tpl.subject}
              </div>
              <p
                className="line-clamp-3 whitespace-pre-wrap text-xs leading-relaxed flex-1"
                style={{ color: 'var(--text-muted)' }}
              >
                {tpl.body}
              </p>

              <div
                className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <button
                  type="button"
                  onClick={() => openComposer(tpl.id)}
                  className="btn-secondary inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium cursor-pointer"
                >
                  <Mail className="h-3 w-3" />
                  Use in composer
                </button>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(tpl)}
                    title="Edit"
                    className="rounded p-1.5 opacity-70 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDuplicate(tpl)}
                    title="Duplicate"
                    className="rounded p-1.5 opacity-70 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(tpl)}
                    title="Delete"
                    className="rounded p-1.5 opacity-70 hover:opacity-100 hover:bg-[var(--bg-subtle)] cursor-pointer"
                    style={{ color: 'var(--danger-text)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setShowModal(false)} />
          <div
            role="dialog"
            aria-modal="true"
            className="surface relative z-10 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg shadow-xl"
          >
            <div
              className="flex items-center justify-between border-b px-5 py-3.5"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {editing ? 'Edit template' : 'New template'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="cursor-pointer" style={{ color: 'var(--text-muted)' }}>
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Template name *
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Frontend Cold Outreach"
                    className="input-base w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Category
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as TemplateCategory })}
                    className="input-base w-full"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {humanizeEnum(c)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Description (optional)
                </label>
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="When to use this template…"
                  className="input-base w-full"
                />
              </div>

              <div className="flex flex-wrap gap-1 pt-1">
                {SUPPORTED_PLACEHOLDERS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setForm({ ...form, body: `${form.body}${form.body ? ' ' : ''}{{${key}}}` })}
                    className="rounded border px-1.5 py-0.5 font-mono text-[10px] hover:bg-[var(--bg-hover)] cursor-pointer"
                    style={{
                      borderColor: 'var(--border-default)',
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {`{{${key}}}`}
                  </button>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Subject line *
                </label>
                <input
                  required
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="Inquiry about {{JOB_POSITION}} at {{COMPANY_NAME}}"
                  className="input-base w-full"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Body *
                </label>
                <textarea
                  required
                  rows={7}
                  value={form.body}
                  onChange={(e) => setForm({ ...form, body: e.target.value })}
                  placeholder="Hi {{HR_NAME}}, …"
                  className="input-base w-full resize-y"
                />
              </div>

              <label className="flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={form.isFavorite}
                  onChange={(e) => setForm({ ...form, isFavorite: e.target.checked })}
                />
                Mark as favorite
              </label>

              <div className="flex justify-end gap-2 border-t pt-4" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="btn-secondary rounded-md px-3.5 py-1.5 text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary rounded-md px-4 py-1.5 text-sm font-medium cursor-pointer"
                >
                  {saving ? 'Saving…' : editing ? 'Save changes' : 'Create template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setDeleteTarget(null)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-sm rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Delete template?
              </h3>
              <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                This permanently removes <strong>{deleteTarget.name}</strong> from your template library.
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
                onClick={handleDelete}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-white cursor-pointer"
                style={{ backgroundColor: '#dc2626' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Composer */}
      <EmailComposerModal
        open={showComposer}
        onClose={() => setShowComposer(false)}
        onDraftSaved={() => {
          setFeedback('Draft saved to outreach/contact.');
          void load();
        }}
        initialTemplateId={composerTemplateId}
      />
    </div>
  );
}
