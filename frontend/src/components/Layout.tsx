import { useState, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import type { NavRoute } from '../types';
import { Sidebar, NAV_ITEMS } from './Sidebar';
import { ThemeToggle } from './ThemeToggle';

interface LayoutProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  dbConnected: boolean | null;
  children: ReactNode;
}

export function Layout({ activeRoute, onNavigate, dbConnected, children }: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = NAV_ITEMS.find((i) => i.id === activeRoute);

  return (
    <div
      className="flex h-screen overflow-hidden"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      <Sidebar
        activeRoute={activeRoute}
        onNavigate={onNavigate}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        dbConnected={dbConnected}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header
          className="flex h-14 shrink-0 items-center justify-between border-b px-4 sm:px-6"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-default)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="rounded-md p-1.5 lg:hidden cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1
              className="truncate text-sm font-semibold tracking-tight"
              style={{ color: 'var(--text-primary)' }}
            >
              {current?.label ?? 'Dashboard'}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className="hidden rounded-md border px-2 py-0.5 text-[11px] font-medium sm:inline-block"
              style={{
                borderColor: 'var(--border-default)',
                color: 'var(--text-muted)',
                backgroundColor: 'var(--bg-subtle)',
              }}
            >
              Local-first CRM
            </span>
            <ThemeToggle />
          </div>
        </header>

        {/* Main content */}
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
