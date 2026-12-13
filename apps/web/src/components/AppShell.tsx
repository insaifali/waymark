import type { CompanyChoice } from '@waymark/shared';
import { CompanySwitcher } from '../pages/Companies';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  UsersRound,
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
import { can, type OrgRole } from '@waymark/core';
import { api } from '../lib/api';

const mainNav = [
  { label: 'Home', icon: Home, href: '/', active: location.pathname === '/' },
  {
    label: 'Members',
    icon: UsersRound,
    href: '/members',
    active: location.pathname === '/members',
  },
  { label: 'My work', icon: ListChecks },
  { label: 'Chats', icon: MessagesSquare, badge: 3 },
  { label: 'Calendar', icon: CalendarDays },
  {
    label: 'Notifications',
    icon: Bell,
    href: '/settings/notifications',
    active: location.pathname === '/settings/notifications',
  },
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

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden>
        <rect width="32" height="32" rx="9" fill="var(--wm-primary)" />
        <path
          d="M9 23V9l7 6 7-6v14"
          fill="none"
          stroke="var(--wm-primary-fg)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="text-[15px] font-extrabold tracking-wide">WAYMARK</span>
    </div>
  );
}

function Sidebar({ onNavigate, manageMail }: { onNavigate?: () => void; manageMail: boolean }) {
  const list = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLSpanElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry) setMoreBelow(!entry.isIntersecting);
      },
      { root: list.current },
    );
    observer.observe(end.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <nav aria-label="Main" className="sidebar-panel relative flex h-full min-h-0 flex-col">
      <div
        ref={list}
        className={cn(
          'sidebar-links min-h-0 flex-1 scroll-pb-20 overflow-y-auto overscroll-contain',
          moreBelow && 'sidebar-fade',
        )}
      >
        <div className="relative flex flex-col gap-6 px-4 pb-20 pt-4 md:pt-6">
          <ul className="space-y-1">
            {mainNav.map(({ label, icon: Icon, active, badge, href }) => (
              <li key={label}>
                <a
                  href={href ?? '#'}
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
            {manageMail && (
              <li>
                <a
                  href="/settings/mail"
                  aria-current={location.pathname === '/settings/mail' ? 'page' : undefined}
                  className="flex h-11 items-center gap-3 rounded-xl px-3 font-semibold hover:bg-surface-2 aria-[current=page]:bg-ink aria-[current=page]:text-ink-fg"
                >
                  <Settings size={18} />
                  Settings <span className="text-xs">/ Mail</span>
                </a>
              </li>
            )}
          </ul>

          <div>
            <div className="mb-2 flex items-center justify-between px-3 text-xs font-semibold uppercase tracking-wider text-muted">
              Sample projects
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
          <span ref={end} aria-hidden className="absolute bottom-0 left-0 size-px" />
        </div>
      </div>

      <button
        type="button"
        className="absolute inset-x-4 bottom-4 flex h-11 items-center justify-center gap-2 rounded-xl bg-primary font-semibold text-primary-fg hover:opacity-90"
      >
        <Plus size={18} aria-hidden /> New project
      </button>
    </nav>
  );
}

export interface Profile {
  name: string;
  orgRole: OrgRole | null;
}

function UserIdentity({ profile }: { profile: Profile }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span aria-hidden>
        <Avatar name={profile.name} size={36} className="bg-primary-soft text-primary" />
      </span>
      <div className="min-w-0">
        <p title={profile.name} className="truncate text-sm font-bold">
          <span className="sr-only">Signed in as </span>
          <bdi>{profile.name}</bdi>
        </p>
        {profile.orgRole && (
          <p className="text-xs font-medium text-muted capitalize">{profile.orgRole}</p>
        )}
      </div>
    </div>
  );
}

export function AppShell({
  children,
  rail,
  profile,
  companies,
}: {
  children: ReactNode;
  rail?: ReactNode;
  profile: Profile;
  companies: CompanyChoice[];
}) {
  const manageMail = can(profile.orgRole, 'org.mail.manage');
  const active = companies.some((c) => c.active);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border bg-surface px-4 md:px-6">
        {active && (
          <button
            type="button"
            className="rounded-lg p-2 hover:bg-surface-2 lg:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
          </button>
        )}
        <div className={companies.length ? 'hidden shrink-0 sm:block xl:w-[208px]' : 'shrink-0'}>
          <Logo />
        </div>
        {companies.length > 0 && (
          <div className="min-w-0 flex-1 sm:max-w-60">
            <CompanySwitcher companies={companies} />
          </div>
        )}
        <label className="relative hidden max-w-md min-w-0 flex-1 xl:block">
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
          {manageMail && (
            <a
              href="/settings/mail"
              aria-label="Settings"
              className="hidden rounded-lg p-2 hover:bg-surface-2 sm:inline-flex"
            >
              <Settings size={19} aria-hidden />
            </a>
          )}
          <a
            href="/settings/notifications"
            aria-label="Notification preferences"
            className="hidden rounded-lg p-2 hover:bg-surface-2 sm:block"
          >
            <Bell size={19} aria-hidden />
          </a>
          <div className="hidden max-w-52 border-l border-border pl-4 lg:block">
            <UserIdentity profile={profile} />
          </div>
          <button
            type="button"
            className="min-h-11 shrink-0 rounded-xl px-2 text-sm font-semibold hover:bg-surface-2"
            onClick={async () => {
              try {
                await api('/api/auth/sign-out', { method: 'POST', body: '{}' });
                location.replace('/sign-in');
              } catch {
                setSignOutFailed(true);
              }
            }}
          >
            Sign out
          </button>
          <button
            type="button"
            className="hidden h-10 rounded-xl bg-ink px-4 font-semibold text-ink-fg xl:inline-flex xl:items-center"
          >
            Calendar
          </button>
        </div>
      </header>
      {signOutFailed && (
        <p role="alert" className="bg-surface p-2">
          Could not sign out. Please try again later.
        </p>
      )}

      <div className="flex min-h-0 flex-1">
        {active && (
          <aside className="hidden w-[256px] shrink-0 border-r border-border bg-surface lg:block">
            <Sidebar manageMail={manageMail} />
          </aside>
        )}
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
            <aside className="absolute inset-y-0 left-0 flex w-[280px] flex-col bg-surface shadow-card">
              <div className="border-b border-border p-5">
                <UserIdentity profile={profile} />
              </div>
              <Sidebar manageMail={manageMail} onNavigate={() => setMenuOpen(false)} />
            </aside>
          </div>
        )}
        <main id="main" className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
          {children}
        </main>
        {rail && (
          <aside className="hidden w-[320px] shrink-0 overflow-y-auto border-l border-border bg-surface p-5 xl:block">
            {rail}
          </aside>
        )}
      </div>
    </div>
  );
}
