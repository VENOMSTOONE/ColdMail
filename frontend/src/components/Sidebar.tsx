import {
  LayoutDashboard,
  Users,
  Building2,
  GitPullRequest,
  CalendarClock,
  FileText,
  FileUp,
  Sparkles,
  Send,
  Inbox,
  BarChart3,
  Settings,
  Mail,
  X,
} from 'lucide-react';
import type { NavRoute } from '../types';

export const NAV_ITEMS: Array<{
  id: NavRoute;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'resumes', label: 'Resume Manager', icon: FileUp },
  { id: 'top-matches', label: 'Top 100 Matches', icon: Sparkles },
  { id: 'companies', label: 'Companies', icon: Building2 },
  { id: 'pipeline', label: 'Outreach Pipeline', icon: GitPullRequest },
  { id: 'follow-ups', label: 'Follow-ups', icon: CalendarClock },
  { id: 'templates', label: 'Email Templates', icon: FileText },
  { id: 'sent', label: 'Sent Emails', icon: Send },
  { id: 'replies', label: 'Replies', icon: Inbox },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface SidebarProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  dbConnected: boolean | null;
}

export function Sidebar({
  activeRoute,
  onNavigate,
  mobileOpen,
  onCloseMobile,
  dbConnected,
}: SidebarProps) {
  const content = (
    <div
      className="flex h-full flex-col border-r"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-default)',
      }}
    >
      {/* Brand */}
      <div
        className="flex h-14 items-center justify-between border-b px-4"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="flex h-7 w-7 items-center justify-center rounded-md"
            style={{ backgroundColor: 'var(--accent)', color: '#ffffff' }}
          >
            <Mail className="h-3.5 w-3.5" strokeWidth={2.2} />
          </div>
          <div className="leading-tight">
            <div
              className="text-sm font-semibold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              ColdMail
            </div>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Local CRM
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="rounded-md p-1 lg:hidden cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2.5 py-3" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeRoute === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              aria-current={active ? 'page' : undefined}
              className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent-text)' : 'var(--text-secondary)',
              }}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2 : 1.75} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Local DB status footer */}
      <div
        className="border-t px-4 py-3"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          <span
            className="h-1.5 w-1.5 rounded-full shrink-0"
            style={{
              backgroundColor:
                dbConnected === true
                  ? '#10b981'
                  : dbConnected === false
                    ? '#ef4444'
                    : '#a1a1aa',
            }}
          />
          <span className="truncate">
            {dbConnected === true
              ? 'SQLite connected'
              : dbConnected === false
                ? 'API unreachable'
                : 'Connecting…'}
          </span>
        </div>
        <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Data stays on this device
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-[228px] shrink-0 lg:block">{content}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="relative z-50 h-full w-[248px]"
          >
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
