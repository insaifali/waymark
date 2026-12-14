import { ConfirmDialog } from './ConfirmDialog';
import { SidebarHint } from './SidebarHint';
import { useProfileSettings } from '../pages/Privacy';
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
  PanelLeftClose,
  PanelLeftOpen,
  CircleHelp,
  UsersRound,
  Bell,
  CalendarDays,
  ChevronDown,
  FolderKanban,
  Home,
  ListChecks,
  LogOut,
  Menu,
  MessagesSquare,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react';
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
  { label: 'Settings', icon: Settings, to: '/settings' },
  { label: 'Help', icon: CircleHelp, to: '/help' },
  { label: 'Search', icon: Search, to: '/search' },
];
const projectLimit = 5;

function useProjectShortcuts(projects: WorkspaceProject[], membership: string, pathname: string) {
  const storageKey = 'waymark-recent-projects:' + membership;
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
      return Array.isArray(ids)
        ? ids.filter((id) => typeof id === 'string').slice(0, projectLimit)
        : [];
    } catch {
      return [];
    }
  });
  const key = /^\/projects\/([^/]+)\//.exec(pathname)?.[1];
  const current = projects.find((project) => project.key === key)?.id;
  if (current && recent[0] !== current) {
    setRecent([current, ...recent.filter((id) => id !== current)].slice(0, projectLimit));
  }
  useEffect(() => {
    if (!recent.length) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(recent));
    } catch {
      // Keep recent projects available for this session when storage is disabled.
    }
  }, [recent, storageKey]);

  if (projects.length <= projectLimit) return projects;
  const available = new Map(projects.map((project) => [project.id, project]));
  const shortcuts = new Set<WorkspaceProject>();
  for (const id of recent) {
    const project = available.get(id);
    if (project) shortcuts.add(project);
  }
  for (const project of projects) {
    if (shortcuts.size >= projectLimit) break;
    shortcuts.add(project);
  }
  return Array.from(shortcuts);
}

interface Navigation {
  shortcuts: WorkspaceProject[];
  compact?: boolean;
  projects: WorkspaceProject[];
  create: boolean;
  onNavigate?: () => void;
}
function ProjectLink({
  compact,
  project,
  onNavigate,
}: {
  compact: boolean;
  project: WorkspaceProject;
  onNavigate?: () => void;
}) {
  const base = '/projects/' + project.key + '/';
  const active = useLocation().pathname.startsWith(base);
  return (
    <li>
      <NavLink
        to={base + 'board'}
        aria-label={project.name}
        onClick={onNavigate}
        className={cn(
          'flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold',
          active ? 'bg-primary-soft text-primary' : 'hover:bg-surface-2',
        )}
      >
        {compact ? (
          <span className="w-full truncate text-center text-xs font-extrabold text-primary">
            {project.key.slice(0, 3)}
          </span>
        ) : (
          <>
            <FolderKanban size={17} className="shrink-0 text-sky-ink" aria-hidden />
            <span className="truncate">{project.name}</span>
          </>
        )}
      </NavLink>
    </li>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/favicon.svg" width="38" height="38" alt="" />
      <span className="text-[17px] font-extrabold tracking-tight">Waymark</span>
    </div>
  );
}

function Sidebar({ compact = false, onNavigate, projects, shortcuts, create }: Navigation) {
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
        <div className="relative flex flex-col gap-4 px-3 pb-20 pt-4">
          <ul className="space-y-1">
            {mainNav.map(({ label, icon: Icon, to }) => (
              <li key={to} className={Icon === Search ? 'xl:hidden' : undefined}>
                <NavLink
                  end={to !== '/settings'}
                  to={to}
                  data-nav={to.slice(1) || 'home'}
                  aria-label={compact ? label : undefined}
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
                      Icon === CircleHelp && 'text-success',
                      Icon === Bell && 'text-amber-ink',
                    )}
                  />
                  {!compact && label}
                  {to === '/chats' && unread > 0 && (
                    <span
                      className={cn(
                        'rounded-full bg-primary px-2 text-xs text-primary-fg',
                        compact ? 'absolute right-0 top-0' : 'ml-auto',
                      )}
                    >
                      {unread}
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
          <section>
            {compact ? (
              <Link
                to="/projects"
                aria-label={projects.length > projectLimit ? 'View all projects' : 'Projects'}
                className="grid h-11 w-full place-items-center rounded-xl hover:bg-surface-2"
              >
                <FolderKanban size={18} />
              </Link>
            ) : (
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
            )}
            {projects.length ? (
              <ul>
                {shortcuts.map((project) => (
                  <ProjectLink
                    compact={compact}
                    project={project}
                    key={project.key}
                    onNavigate={onNavigate}
                  />
                ))}
              </ul>
            ) : compact ? null : (
              <p className="px-3 text-sm text-muted">No projects yet</p>
            )}
            {!compact && projects.length > projectLimit && (
              <Link
                to="/projects"
                onClick={onNavigate}
                className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-primary hover:bg-primary-soft"
              >
                <Search size={16} aria-hidden />
                View all projects
                <span className="ml-auto rounded-full bg-primary-soft px-2 py-0.5 text-xs">
                  {projects.length}
                </span>
              </Link>
            )}
          </section>
          <span ref={end} aria-hidden className="absolute bottom-0 left-0 size-px" />
        </div>
      </div>

      {create && (
        <Link
          onClick={onNavigate}
          to="/projects/new"
          aria-label="New project"
          className={cn(
            buttonVariants(),
            'absolute bottom-4',
            compact ? 'inset-x-3 px-0' : 'inset-x-4',
          )}
        >
          <Plus size={18} aria-hidden />
          {!compact && 'New project'}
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
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem('waymark-sidebar') === 'compact';
    } catch {
      return false;
    }
  });
  function toggleSidebar() {
    setCompact(!compact);
    try {
      localStorage.setItem('waymark-sidebar', compact ? 'expanded' : 'compact');
    } catch {
      /* Storage may be disabled. */
    }
  }
  const [audioBlocked, setAudioBlocked] = useState(false);
  const membership = companies.find((c) => c.active)?.membershipId ?? '';
  useProfileSettings(profile.userId, membership);
  const active = companies.some((c) => c.active);
  const unread = useInbox(membership).data?.unread ?? 0;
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
  const [signOut, setSignOut] = useState<'idle' | 'confirm' | 'pending' | 'failed'>('idle');
  async function confirmSignOut() {
    setSignOut('pending');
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
      setSignOut('failed');
    }
  }
  const menu = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const shortcuts = useProjectShortcuts(projects, membership, pathname);
  const navigation = { projects, shortcuts, create: can(profile.orgRole, 'project.create') };
  useEffect(() => {
    const desktop = matchMedia('(min-width: 1280px)');
    const close = () => {
      if (desktop.matches) menu.current?.close();
    };
    desktop.addEventListener('change', close);
    return () => desktop.removeEventListener('change', close);
  }, []);

  return (
    <div className="workspace-frame flex h-dvh overflow-hidden bg-bg">
      {active && (
        <aside
          className={cn(
            'desktop-nav hidden shrink-0 flex-col border-r border-border bg-surface xl:flex',
            compact ? 'w-[72px]' : 'w-[232px]',
          )}
          data-compact={compact}
        >
          <div
            className={cn(
              'flex shrink-0 items-center border-b border-border',
              compact ? 'h-16 justify-center' : 'h-16 justify-between px-4',
            )}
          >
            {!compact && (
              <Link to="/" aria-label="Waymark home">
                <Logo />
              </Link>
            )}
            <button
              type="button"
              aria-label={compact ? 'Expand sidebar' : 'Collapse sidebar'}
              title={compact ? undefined : 'Collapse sidebar'}
              aria-expanded={!compact}
              onClick={toggleSidebar}
              className="sidebar-toggle relative grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-primary"
            >
              {compact ? (
                <>
                  <img src="/favicon.svg" width="38" height="38" alt="" />
                  <PanelLeftOpen size={22} className="absolute text-primary" />
                </>
              ) : (
                <PanelLeftClose size={19} />
              )}
            </button>
          </div>
          <Sidebar {...navigation} compact={compact} />
          {compact && <SidebarHint key={pathname} />}
        </aside>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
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
            {!active && (
              <Link aria-label="Help" to="/help" className="grid size-11 place-items-center">
                <CircleHelp size={18} />
              </Link>
            )}
            {!active && (
              <Link
                to="/settings"
                aria-label="Settings"
                className="grid size-11 place-items-center"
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
                <span
                  key={unread}
                  className="notification-count absolute right-0 top-0 min-w-5 rounded-full bg-primary px-1 text-center text-xs font-bold leading-5 text-primary-fg"
                >
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </Link>
            <div className="hidden max-w-44 border-l border-border pl-4 xl:block">
              <UserIdentity profile={profile} />
            </div>
            <Button
              variant="ghost"
              aria-label="Sign out"
              aria-haspopup="dialog"
              title="Sign out"
              className="size-11 px-0 text-muted hover:bg-danger/10 hover:text-danger"
              disabled={signOut === 'pending'}
              onClick={() => setSignOut('confirm')}
            >
              <LogOut size={19} aria-hidden />
            </Button>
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
        {signOut === 'confirm' && (
          <ConfirmDialog
            title="Sign out of Waymark?"
            icon={LogOut}
            action="Sign out"
            onCancel={() => setSignOut('idle')}
            onConfirm={confirmSignOut}
          >
            You’ll need to sign in again to access your workspace.
          </ConfirmDialog>
        )}
        {signOut === 'failed' && (
          <p role="alert" className="bg-surface p-2">
            Could not sign out. Please try again later.
          </p>
        )}

        <div className="flex min-h-0 flex-1">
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
                  <Link to="/" onClick={() => menu.current?.close()}>
                    <Logo />
                  </Link>
                  <Button
                    variant="ghost"
                    className="size-11 p-0"
                    aria-label="Close menu"
                    onClick={() => menu.current?.close()}
                  >
                    <X size={18} />
                  </Button>
                </div>
                <div className="px-5 pt-3">
                  <UserIdentity profile={profile} />
                </div>
                <Sidebar {...navigation} onNavigate={() => menu.current?.close()} />
              </aside>
            </dialog>
          )}
          <main
            key={pathname}
            id="main"
            data-view={pathname.split('/').pop() || 'home'}
            className={cn(
              'relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-none [overflow-wrap:anywhere]',
              pathname !== '/calendar' &&
                !pathname.startsWith('/issues/') &&
                !pathname.endsWith('/chat') &&
                'p-4 md:p-6',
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
    </div>
  );
}
