import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, FileUp, Save, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { api } from '../lib/api';
import type { CandidateProfile, NavRoute, Resume } from '../types';
import { formatDateTime } from '../lib/utils';
import { EmptyState } from '../components/EmptyState';

interface ResumesProps {
  onNavigate?: (route: NavRoute) => void;
}

const listToText = (arr?: string[]) => (arr ?? []).join(', ');
const linesToText = (arr?: string[]) => (arr ?? []).join('\n');
const splitComma = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
const splitLines = (s: string) =>
  s
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);

export function Resumes({ onNavigate }: ResumesProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [resumes, setResumes] = useState<Resume[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [targetRoleInput, setTargetRoleInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Resume | null>(null);

  const [editForm, setEditForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    location: '',
    targetRole: '',
    programmingLanguages: '',
    frameworksTools: '',
    technicalSkills: '',
    education: '',
    experience: '',
    internships: '',
    projects: '',
    certifications: '',
    achievements: '',
  });

  const load = async (selectId?: string) => {
    setLoading(true);
    try {
      const list = await api.get<Resume[]>('/resumes');
      setResumes(list);
      const nextId = selectId ?? selectedId ?? list[0]?.id ?? null;
      setSelectedId(nextId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load resumes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const selected = resumes.find((r) => r.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected) return;
    const p: Partial<CandidateProfile> = selected.profile ?? {};
    setEditForm({
      fullName: p.fullName ?? '',
      email: p.email ?? '',
      phone: p.phone ?? '',
      location: p.location ?? '',
      targetRole: selected.targetRole ?? p.targetRole ?? '',
      programmingLanguages: listToText(p.programmingLanguages),
      frameworksTools: listToText(p.frameworksTools),
      technicalSkills: listToText(p.technicalSkills),
      education: linesToText(p.education),
      experience: linesToText(p.experience),
      internships: linesToText(p.internships),
      projects: linesToText(p.projects),
      certifications: linesToText(p.certifications),
      achievements: linesToText(p.achievements),
    });
  }, [selected]);

  const handleUpload = async (file: File) => {
    setError(null);
    setFeedback(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (targetRoleInput.trim()) fd.append('targetRole', targetRoleInput.trim());
      const res = await fetch('/api/resumes/upload', { method: 'POST', body: fd });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? 'Upload failed.');
      setFeedback(`Uploaded and parsed "${body.fileName}". Review and edit extracted fields below.`);
      setTargetRoleInput('');
      await load(body.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload resume.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      await api.patch(`/resumes/${selected.id}`, {
        targetRole: editForm.targetRole.trim() || null,
        profile: {
          fullName: editForm.fullName.trim() || null,
          email: editForm.email.trim() || null,
          phone: editForm.phone.trim() || null,
          location: editForm.location.trim() || null,
          targetRole: editForm.targetRole.trim() || null,
          programmingLanguages: splitComma(editForm.programmingLanguages),
          frameworksTools: splitComma(editForm.frameworksTools),
          technicalSkills: splitComma(editForm.technicalSkills),
          education: splitLines(editForm.education),
          experience: splitLines(editForm.experience),
          internships: splitLines(editForm.internships),
          projects: splitLines(editForm.projects),
          certifications: splitLines(editForm.certifications),
          achievements: splitLines(editForm.achievements),
          keywords: Array.from(
            new Set([
              ...splitComma(editForm.programmingLanguages),
              ...splitComma(editForm.frameworksTools),
              ...splitComma(editForm.technicalSkills),
            ])
          ),
        },
      });
      setFeedback('Candidate profile saved.');
      await load(selected.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSetDefault = async (id: string) => {
    try {
      await api.patch(`/resumes/${id}`, { isDefault: true });
      setFeedback('Default resume updated.');
      await load(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set default resume.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.del(`/resumes/${deleteTarget.id}`);
      const next = resumes.find((r) => r.id !== deleteTarget.id)?.id ?? null;
      setDeleteTarget(null);
      setSelectedId(next);
      setFeedback('Resume deleted.');
      await load(next ?? undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete resume.');
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Resume Manager
          </h2>
          <p className="mt-0.5 text-sm" style={{ color: 'var(--text-muted)' }}>
            Upload a PDF or DOCX resume locally to extract your profile for contact matching and personalized drafts.
          </p>
        </div>
        {selected && onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('top-matches')}
            className="btn-primary inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-1.5 text-sm font-medium cursor-pointer self-start"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Analyze & Match
          </button>
        )}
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

      {/* Upload Dropzone */}
      <section
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files[0];
          if (f) void handleUpload(f);
        }}
        className="surface rounded-lg border-2 border-dashed p-6 text-center space-y-3"
        style={{ borderColor: 'var(--border-default)' }}
      >
        <Upload className="mx-auto h-6 w-6" style={{ color: 'var(--text-muted)' }} />
        <div>
          <p className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            Drop your PDF or DOCX resume here
          </p>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            Parsed locally on your device (max 10 MB). Nothing is sent to external AI APIs.
          </p>
        </div>
        <div className="mx-auto flex max-w-md flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={targetRoleInput}
            onChange={(e) => setTargetRoleInput(e.target.value)}
            placeholder="Target role (optional, e.g. Software Engineer)"
            className="input-base flex-1 text-xs"
          />
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.docx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUpload(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="btn-primary whitespace-nowrap rounded-md px-4 py-1.5 text-xs font-medium cursor-pointer"
          >
            {uploading ? 'Parsing…' : 'Choose file'}
          </button>
        </div>
      </section>

      {loading ? (
        <div className="surface rounded-lg p-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Loading resumes…
        </div>
      ) : resumes.length === 0 ? (
        <div className="surface rounded-lg">
          <EmptyState
            icon={FileUp}
            title="No resumes uploaded yet"
            description="Upload a PDF or DOCX resume above so ColdMail can extract your real skills, experience, and projects."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Resume list */}
          <aside className="surface rounded-lg overflow-hidden self-start">
            <div className="border-b px-4 py-2.5 text-xs font-semibold uppercase tracking-wide" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
              Uploaded Resumes ({resumes.length})
            </div>
            <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {resumes.map((r) => {
                const active = r.id === selectedId;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(r.id)}
                      className="flex w-full items-start justify-between gap-2 px-4 py-3 text-left cursor-pointer"
                      style={{ backgroundColor: active ? 'var(--accent-soft)' : 'transparent' }}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium" style={{ color: active ? 'var(--accent-text)' : 'var(--text-primary)' }}>
                          {r.name}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {r.fileName}
                        </div>
                        <div className="mt-1 flex items-center gap-2 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          <span>{formatDateTime(r.updatedAt)}</span>
                          {r.isDefault && (
                            <span className="rounded px-1.5 py-0.5 font-medium" style={{ backgroundColor: 'var(--success-bg)', color: 'var(--success-text)' }}>
                              Default
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* Editable extracted profile */}
          {selected && (
            <form onSubmit={handleSaveProfile} className="surface rounded-lg p-5 space-y-4 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <div>
                  <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Extracted candidate profile
                  </h3>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Review and correct any extracted details. Only real information is used for matching and emails.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {!selected.isDefault && (
                    <button
                      type="button"
                      onClick={() => void handleSetDefault(selected.id)}
                      className="btn-secondary inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium cursor-pointer"
                    >
                      <Check className="h-3 w-3" /> Set default
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(selected)}
                    aria-label="Delete resume"
                    className="rounded border p-1.5 cursor-pointer"
                    style={{ borderColor: 'var(--border-default)', color: 'var(--danger-text)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Full name</label>
                  <input className="input-base w-full" value={editForm.fullName} onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Target role</label>
                  <input className="input-base w-full" placeholder="e.g. Frontend Engineer" value={editForm.targetRole} onChange={(e) => setEditForm({ ...editForm, targetRole: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Email</label>
                  <input className="input-base w-full" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Phone / Location</label>
                  <input className="input-base w-full" value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Programming languages (comma-separated)</label>
                  <input className="input-base w-full text-xs" value={editForm.programmingLanguages} onChange={(e) => setEditForm({ ...editForm, programmingLanguages: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Frameworks & tools (comma-separated)</label>
                  <input className="input-base w-full text-xs" value={editForm.frameworksTools} onChange={(e) => setEditForm({ ...editForm, frameworksTools: e.target.value })} />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Technical skills & keywords (comma-separated)</label>
                <input className="input-base w-full text-xs" value={editForm.technicalSkills} onChange={(e) => setEditForm({ ...editForm, technicalSkills: e.target.value })} />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Education (one per line)</label>
                  <textarea rows={3} className="input-base w-full text-xs resize-y" value={editForm.education} onChange={(e) => setEditForm({ ...editForm, education: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Projects (one per line)</label>
                  <textarea rows={3} className="input-base w-full text-xs resize-y" value={editForm.projects} onChange={(e) => setEditForm({ ...editForm, projects: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Work experience (one per line)</label>
                  <textarea rows={3} className="input-base w-full text-xs resize-y" value={editForm.experience} onChange={(e) => setEditForm({ ...editForm, experience: e.target.value })} />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>Internships (one per line)</label>
                  <textarea rows={3} className="input-base w-full text-xs resize-y" value={editForm.internships} onChange={(e) => setEditForm({ ...editForm, internships: e.target.value })} />
                </div>
              </div>

              <div className="flex justify-end border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <button type="submit" disabled={saving} className="btn-primary inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-medium cursor-pointer">
                  <Save className="h-3.5 w-3.5" />
                  {saving ? 'Saving…' : 'Save profile'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-black/45" onClick={() => setDeleteTarget(null)} />
          <div role="dialog" aria-modal="true" className="surface relative z-10 w-full max-w-sm rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>Delete resume?</h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Remove <strong>{deleteTarget.name}</strong> and its match rankings from ColdMail?
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteTarget(null)} className="btn-secondary rounded px-3 py-1.5 text-xs cursor-pointer">Cancel</button>
              <button type="button" onClick={() => void handleDelete()} className="rounded px-3 py-1.5 text-xs text-white cursor-pointer" style={{ backgroundColor: '#dc2626' }}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
