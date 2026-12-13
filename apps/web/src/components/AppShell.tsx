import { listenForAudioGesture, playNotification, previewSound } from '../lib/notificationSound';
import { useInbox } from '../pages/Notifications';
import { io, type Socket } from 'socket.io-client';
import { rooms, type ServerToClientEvents, type ClientToServerEvents } from '@waymark/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { Button, buttonVariants } from './ui/button';
import type { CompanyChoice, WorkspaceProject } from '@waymark/shared';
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
import { api, API_URL } from '../lib/api';

const mainNav = [
  { label: 'Home', icon: Home, to: '/' },
  { label: 'My work', icon: ListChecks, to: '/my-work' },
  { label: 'Chats', icon: MessagesSquare, to: '/chats' },
  { label: 'Calendar', icon: CalendarDays, to: '/calendar' },
  { label: 'Members', icon: UsersRound, to: '/members' },
  { label: 'Notifications', icon: Bell, to: '/notifications' },
  { label: 'Settings / Mail', icon: Settings, to: '/settings/mail' },
  { label: 'Search', icon: Search, to: '/search' },
];
interface Navigation {
  projects: WorkspaceProject[];
  manageMail: boolean;
  create: boolean;
  onNavigate?: () => void;
}
function ProjectLink({
  project,
  onNavigate,
}: {
  project: WorkspaceProject;
  onNavigate?: () => void;
}) {
  const base = '/projects/' + project.key + '/';
  const active = useLocation().pathname.startsWith(base);
  return (
    <li>
      <NavLink
        to={base + 'board'}
        onClick={onNavigate}
        className={cn(
          'flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold',
          active ? 'bg-primary-soft text-primary' : 'hover:bg-surface-2',
        )}
      >
        <FolderKanban size={17} className="shrink-0 text-sky-ink" aria-hidden />
        <span className="truncate">{project.name}</span>
      </NavLink>
    </li>
  );
}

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

function Sidebar({ onNavigate, manageMail, projects, create }: Navigation) {
  const unread = projects.reduce((n, p) => n + p.unread, 0);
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
          'sidebar-links min-h-0 flex-1 scroll-pb-20 overflow-y-auto overscroll-y-none',
          moreBelow && 'sidebar-fade',
        )}
      >
        <div className="relative flex flex-col gap-6 px-4 pb-20 pt-4 md:pt-6">
          <ul className="space-y-1">
            {mainNav
              .filter((item) => manageMail || item.icon !== Settings)
              .map(({ label, icon: Icon, to }) => (
                <li key={to} className={Icon === Search ? 'xl:hidden' : undefined}>
                  <NavLink
                    end
                    to={to}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        'flex h-11 items-center gap-3 rounded-xl px-3 font-semibold',
                        isActive ? 'bg-ink text-ink-fg' : 'hover:bg-surface-2',
                      )
                    }
                  >
                    <Icon
                      size={18}
                      aria-hidden
                      className={cn(
                        Icon === MessagesSquare && 'text-success',
                        Icon === ListChecks && 'text-sky-ink',
                        Icon === CalendarDays && 'text-rose-ink',
                        Icon === UsersRound && 'text-primary',
                        Icon === Bell && 'text-amber-ink',
                      )}
                    />
                    {label}
                    {to === '/chats' && unread > 0 && (
                      <span className="ml-auto rounded-full bg-primary px-2 text-xs text-primary-fg">
                        {unread}
                      </span>
                    )}
                  </NavLink>
                </li>
              ))}
          </ul>
          <section>
            <div className="flex min-h-11 items-center justify-between pl-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
                <NavLink
                  onClick={onNavigate}
                  to="/projects"
                  end
                  className="inline-flex min-h-11 items-center gap-2 hover:text-primary aria-[current=page]:text-primary"
                >
                  Projects <ChevronDown className="-rotate-90" size={14} />
                </NavLink>
              </h2>
              {create && (
                <Link
                  onClick={onNavigate}
                  to="/projects/new"
                  aria-label="New project"
                  className="grid size-11 place-items-center rounded-xl hover:bg-surface-2"
                >
                  <Plus size={18} />
                </Link>
              )}
            </div>
            {projects.length ? (
              <ul>
                {projects.map((project) => (
                  <ProjectLink project={project} key={project.key} onNavigate={onNavigate} />
                ))}
              </ul>
            ) : (
              <p className="px-3 text-sm text-muted">No projects yet</p>
            )}
          </section>
          <span ref={end} aria-hidden className="absolute bottom-0 left-0 size-px" />
        </div>
      </div>

      {create && (
        <Link
          onClick={onNavigate}
          to="/projects/new"
          className={cn(buttonVariants(), 'absolute inset-x-4 bottom-4')}
        >
          <Plus size={18} aria-hidden />
          New project
        </Link>
      )}
    </nav>
  );
}

export interface Profile {
  userId: string;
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
  projects,
  children,
  rail,
  profile,
  companies,
}: {
  projects: WorkspaceProject[];
  children: ReactNode;
  rail?: ReactNode;
  profile: Profile;
  companies: CompanyChoice[];
}) {
  const [audioBlocked, setAudioBlocked] = useState(false);
  const manageMail = can(profile.orgRole, 'org.mail.manage');
  const active = companies.some((c) => c.active);
  const unread = useInbox(companies.find((c) => c.active)?.membershipId ?? '').data?.unread ?? 0;
  const cache = useQueryClient();
  useEffect(() => {
    if (!active) return;
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(API_URL, {
      withCredentials: true,
      forceNew: true,
      transports: ['websocket'],
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refresh() {
      if (!timer)
        timer = setTimeout(() => {
          timer = undefined;
          void cache.invalidateQueries({ queryKey: ['session'] });
        }, 180);
    }
    socket.on('connect', () =>
      socket.emit('room.join', { room: rooms.user(profile.userId) }, (ack) => {
        if (ack.ok) refresh();
      }),
    );
    function refreshInbox() {
      void cache.invalidateQueries({ queryKey: ['notifications'] });
    }
    socket.on('chat.changed', () => {
      refresh();
      refreshInbox();
    });
    const stopListening = listenForAudioGesture(profile.userId, () => setAudioBlocked(false));
    socket.on('notification.new', ({ id }) => {
      refreshInbox();
      void playNotification(profile.userId, id, () => setAudioBlocked(true));
    });
    socket.on('connect', refreshInbox);
    return () => {
      stopListening();
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [active, profile.userId, cache]);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const navigation = { projects, manageMail, create: can(profile.orgRole, 'project.create') };
  useEffect(() => {
    const desktop = matchMedia('(min-width: 1280px)');
    const close = () => {
      if (desktop.matches) menu.current?.close();
    };
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, []);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg">
      <header className="flex h-16 shrink-0 items-center gap-1 border-b border-border bg-surface px-2 md:gap-3 md:px-6">
        {active && (
          <Button
            variant="ghost"
            className="size-11 p-0 xl:hidden"
            aria-label="Open menu"
            aria-haspopup="dialog"
            onClick={() => menu.current?.showModal()}
          >
            <Menu size={20} aria-hidden />
          </Button>
        )}
        <div className={companies.length ? 'hidden shrink-0 sm:block xl:w-[208px]' : 'shrink-0'}>
          <Logo />
        </div>
        {companies.length > 0 && (
          <div className="min-w-0 flex-1 sm:max-w-60">
            <CompanySwitcher companies={companies} />
          </div>
        )}
        {active && (
          <form
            role="search"
            className="relative hidden max-w-md min-w-0 flex-1 xl:block"
            onSubmit={(e) => {
              e.preventDefault();
              const q = new FormData(e.currentTarget).get('q');
              navigate('/search?q=' + encodeURIComponent(String(q).trim()));
            }}
          >
            <label>
              <span className="sr-only">Search</span>
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle"
                aria-hidden
              />
              <input
                type="search"
                placeholder="Find projects and issues"
                name="q"
                maxLength={100}
                key={search}
                defaultValue={new URLSearchParams(search).get('q') ?? ''}
                className="h-10 w-full rounded-xl bg-surface-2 pl-9 pr-3 text-sm placeholder:text-subtle"
              />
            </label>
          </form>
        )}
        <div className="ml-auto flex items-center gap-2 md:gap-3">
          <ThemeToggle />
          {manageMail && (
            <Link
              to="/settings/mail"
              aria-label="Settings"
              className="hidden size-11 items-center justify-center rounded-lg hover:bg-surface-2 sm:inline-flex"
            >
              <Settings size={19} aria-hidden />
            </Link>
          )}
          <Link
            to={active ? '/notifications' : '/settings/notifications'}
            aria-label={'Notifications, ' + unread + ' unread'}
            className="relative inline-flex size-11 items-center justify-center rounded-lg hover:bg-surface-2"
          >
            <Bell size={19} aria-hidden />
            {unread > 0 && (
              <span className="absolute right-0 top-0 min-w-5 rounded-full bg-primary px-1 text-center text-xs font-bold leading-5 text-primary-fg">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </Link>
          <div className="hidden max-w-44 border-l border-border pl-4 xl:block">
            <UserIdentity profile={profile} />
          </div>
          <button
            type="button"
            className="min-h-11 shrink-0 rounded-xl px-2 text-sm font-semibold hover:bg-surface-2"
            onClick={async () => {
              try {
                await api('/api/auth/sign-out', { method: 'POST', body: '{}' });
                try {
                  for (const key of Object.keys(sessionStorage)) {
                    if (key.startsWith('waymark-chat:')) sessionStorage.removeItem(key);
                  }
                } catch {
                  // Storage may be disabled in this browser.
                }
                location.replace('/sign-in');
              } catch {
                setSignOutFailed(true);
              }
            }}
          >
            Sign out
          </button>
          {active && (
            <Link
              to="/calendar"
              className="hidden h-11 items-center rounded-xl bg-ink px-4 font-semibold text-ink-fg xl:inline-flex"
            >
              Calendar
            </Link>
          )}
        </div>
      </header>
      {audioBlocked && (
        <div
          role="status"
          className="fixed inset-x-3 top-16 z-[60] mx-auto flex w-fit max-w-full items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1 text-sm shadow-lg"
        >
          <span>Notification sound is paused.</span>
          <button
            className="min-h-11 font-semibold text-primary"
            onClick={async () => setAudioBlocked(!(await previewSound()))}
          >
            Enable sound
          </button>
          <button
            className="grid size-11 place-items-center"
            aria-label="Dismiss sound reminder"
            onClick={() => setAudioBlocked(false)}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {signOutFailed && (
        <p role="alert" className="bg-surface p-2">
          Could not sign out. Please try again later.
        </p>
      )}

      <div className="flex min-h-0 flex-1">
        {active && (
          <aside className="hidden w-[256px] shrink-0 border-r border-border bg-surface xl:block">
            <Sidebar {...navigation} />
          </aside>
        )}

        {active && (
          <dialog
            ref={menu}
            aria-label="Menu"
            className="workspace-menu m-0 h-dvh max-h-none w-full max-w-none bg-transparent text-fg backdrop:bg-ink/30"
            onClick={(e) => {
              if (e.target === e.currentTarget) menu.current?.close();
            }}
          >
            <aside className="flex h-full w-[min(310px,90vw)] flex-col bg-surface shadow-card">
              <div className="flex items-center justify-between border-b border-border p-4">
                <UserIdentity profile={profile} />
                <Button
                  variant="ghost"
                  className="size-11 p-0"
                  aria-label="Close menu"
                  onClick={() => menu.current?.close()}
                >
                  <X size={18} />
                </Button>
              </div>
              <Sidebar {...navigation} onNavigate={() => menu.current?.close()} />
            </aside>
          </dialog>
        )}
        <main
          key={pathname}
          id="main"
          className={cn(
            'relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-none [overflow-wrap:anywhere]',
            !pathname.startsWith('/issues/') && !pathname.endsWith('/chat') && 'p-4 md:p-6',
          )}
        >
          {children}
          {rail && (
            <div className="mt-8 rounded-card bg-surface p-4 shadow-card xl:hidden">{rail}</div>
          )}
        </main>
        {rail && (
          <aside className="hidden w-[320px] shrink-0 overflow-y-auto overscroll-y-none border-l border-border bg-surface p-5 xl:block">
            {rail}
          </aside>
        )}
      </div>
    </div>
  );
}
