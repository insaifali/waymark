import { useState, type ReactNode } from 'react';
import {
  Bell,
  CalendarDays,
  ChevronDown,
  FolderKanban,
  Home,
  ListChecks,
  Menu,
  MessagesSquare,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { ThemeToggle } from '../theme/ThemeToggle';
import { cn } from '../lib/cn';
import { Avatar } from './Avatar';

const mainNav = [
  { label: 'Home', icon: Home, active: true },
  { label: 'My work', icon: ListChecks },
  { label: 'Chats', icon: MessagesSquare, badge: 3 },
  { label: 'Calendar', icon: CalendarDays },
];

const projects = [
  {
    key: 'LTW',
    name: 'Lanka Trails Website',
    dot: 'bg-pink',
    open: true,
    boards: ['Board', 'Backlog', 'Chat'],
  },
  { key: 'MOB', name: 'Mobile App', dot: 'bg-blue' },
  { key: 'OPS', name: 'Operations', dot: 'bg-green' },
];

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="9" fill="var(--wm-primary)" />
        <path
          d="M9 23V9l7 6 7-6v14"
          fill="none"
          stroke="#fff"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="text-[15px] font-extrabold tracking-wide">WAYMARK</span>
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="flex h-full flex-col gap-6 overflow-y-auto px-4 py-5">
      <ul className="space-y-1">
        {mainNav.map(({ label, icon: Icon, active, badge }) => (
          <li key={label}>
            <a
              href="#"
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex h-11 items-center gap-3 rounded-xl px-3 font-semibold transition-colors',
                active ? 'bg-ink text-ink-fg' : 'text-fg hover:bg-surface-2',
              )}
            >
              <Icon size={18} aria-hidden />
              <span className="flex-1">{label}</span>
              {badge ? (
                <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-fg">
                  {badge}
                </span>
              ) : null}
            </a>
          </li>
        ))}
      </ul>

      <div>
        <div className="mb-2 flex items-center justify-between px-3 text-xs font-semibold uppercase tracking-wider text-muted">
          Projects
          <button
            type="button"
            aria-label="New project"
            className="rounded-md p-1 hover:bg-surface-2"
          >
            <Plus size={16} aria-hidden />
          </button>
        </div>
        <ul className="space-y-1">
          {projects.map((p) => (
            <li key={p.key}>
              <a
                href="#"
                onClick={onNavigate}
                className="flex h-10 items-center gap-3 rounded-xl px-3 font-medium hover:bg-surface-2"
              >
                <FolderKanban size={17} className="text-muted" aria-hidden />
                <span className="flex-1 truncate">{p.name}</span>
                <ChevronDown
                  size={16}
                  className={cn('text-muted', p.open ? '' : '-rotate-90')}
                  aria-hidden
                />
              </a>
              {p.open && (
                <ul className="ml-9 mt-1 space-y-1 border-l border-border pl-3">
                  {p.boards?.map((b) => (
                    <li key={b}>
                      <a
                        href="#"
                        onClick={onNavigate}
                        className="flex h-8 items-center gap-2 rounded-lg px-2 text-[13px] text-muted hover:bg-surface-2 hover:text-fg"
                      >
                        <span className={cn('h-1.5 w-1.5 rounded-full', p.dot)} aria-hidden />
                        {b}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-auto">
        <button
          type="button"
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-fg hover:opacity-90"
        >
          <Plus size={18} aria-hidden /> New project
        </button>
      </div>
    </nav>
  );
}

/** App frame from the reference: rounded frame, white sidebar, top bar, content + right rail. */
export function AppShell({ children, rail }: { children: ReactNode; rail?: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="min-h-full p-0 md:p-6">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-[1440px] flex-col overflow-hidden bg-bg md:rounded-[var(--radius-frame)] md:shadow-card">
        <header className="flex h-16 items-center gap-3 border-b border-border bg-surface px-4 md:px-6">
          <button
            type="button"
            className="rounded-lg p-2 hover:bg-surface-2 lg:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
          </button>
          <div className="w-[208px] shrink-0">
            <Logo />
          </div>
          <label className="relative hidden max-w-md flex-1 md:block">
            <span className="sr-only">Search</span>
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
              aria-hidden
            />
            <input
              type="search"
              placeholder="Search issues, projects, people"
              className="h-10 w-full rounded-xl bg-surface-2 pl-9 pr-3 text-sm placeholder:text-subtle"
            />
          </label>
          <div className="ml-auto flex items-center gap-2 md:gap-3">
            <ThemeToggle />
            <button
              type="button"
              aria-label="Settings"
              className="hidden rounded-lg p-2 hover:bg-surface-2 sm:inline-flex"
            >
              <Settings size={19} aria-hidden />
            </button>
            <button
              type="button"
              aria-label="Notifications, 2 unread"
              className="relative rounded-lg p-2 hover:bg-surface-2"
            >
              <Bell size={19} aria-hidden />
              <span
                className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-danger"
                aria-hidden
              />
            </button>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-sm font-semibold">Saif Ali</span>
              <Avatar name="Saif Ali" size={36} />
            </div>
            <button
              type="button"
              className="hidden h-10 rounded-xl bg-ink px-4 font-semibold text-ink-fg xl:inline-flex xl:items-center"
            >
              Calendar
            </button>
          </div>
        </header>

        <div className="flex flex-1">
          <aside className="hidden w-[256px] shrink-0 border-r border-border bg-surface lg:block">
            <Sidebar />
          </aside>
          {menuOpen && (
            <div
              className="fixed inset-0 z-40 lg:hidden"
              role="dialog"
              aria-modal="true"
              aria-label="Menu"
            >
              <button
                type="button"
                aria-label="Close menu"
                className="absolute inset-0 bg-black/40"
                onClick={() => setMenuOpen(false)}
              />
              <aside className="absolute inset-y-0 left-0 w-[280px] bg-surface shadow-card">
                <Sidebar onNavigate={() => setMenuOpen(false)} />
              </aside>
            </div>
          )}
          <main id="main" className="min-w-0 flex-1 p-4 md:p-6">
            {children}
          </main>
          {rail && (
            <aside className="hidden w-[320px] shrink-0 border-l border-border bg-surface p-5 xl:block">
              {rail}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
