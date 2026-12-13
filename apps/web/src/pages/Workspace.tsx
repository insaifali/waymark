import { WorkspaceBanner } from '../components/WorkspaceBanner';
import { Select } from '../components/Select';
import { Reports, Export } from './Reports';
import { upNext } from '@waymark/core';
import { ProjectChat } from './ProjectChat';
import { useProjectLive } from '../lib/live';
import { Board } from './Board';
import { IssueFilters, defaultFilter } from '../components/IssueFilters';
import { filterIssues } from '@waymark/core';
import { Backlog } from './Backlog';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import type { ProjectIssueRow } from '@waymark/shared';
import { IssueView } from './Issues';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import {
  ArrowRight,
  ChartColumn,
  Columns3,
  ListTodo,
  Settings2,
  Sparkles,
  History,
  CalendarDays,
  CornerDownRight,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  Inbox,
  MessagesSquare,
  Plus,
  Rocket,
  Search,
} from 'lucide-react';
import type { WorkspaceProject as Project } from '@waymark/shared';
import { daysLeft } from '@waymark/core';
import { AvatarStack } from '../components/Avatar';
import { IssueCard } from '../components/IssueCard';
import { Button, buttonVariants } from '../components/ui/button';
import { Card, CardDescription, CardTitle } from '../components/ui/card';
import { cn } from '../lib/cn';

type Data = { projects: Project[] };
const title = 'text-xl font-bold';
const link = 'inline-flex min-h-11 items-center gap-1 font-bold text-primary hover:underline';
const board = (p: Project) => '/projects/' + p.key + '/board';
const issues = ({ projects }: Data) =>
  projects.flatMap((p) => p.issues).sort((a, b) => b.updated.localeCompare(a.updated));
const date = (day: Date) => day.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const shift = (day: Date, n: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate() + n);
const accents = {
  bug: 'pink',
  story: 'green',
  task: 'blue',
  epic: 'orange',
  subtask: 'ink',
} as const;
function Empty({ heading, detail }: { heading: string; detail: string }) {
  return (
    <Card className="flex-row items-center gap-4 border border-dashed border-muted/40 bg-transparent shadow-none">
      <Inbox className="shrink-0 text-muted" size={22} />
      <div>
        <CardTitle>{heading}</CardTitle>
        <CardDescription className="mt-1">{detail}</CardDescription>
      </div>
    </Card>
  );
}
export function NotFound() {
  return (
    <Card className="mx-auto mt-10 max-w-lg p-7">
      <p className="font-bold text-primary">404</p>
      <h1 className="text-2xl font-bold">Page unavailable</h1>
      <CardDescription>
        Check the address or switch to the company that owns this page.
      </CardDescription>
      <Link className={link} to="/">
        Return home <ArrowRight size={16} />
      </Link>
    </Card>
  );
}

function Rows({
  items,
  panel,
  progress,
}: {
  items: Omit<ProjectIssueRow, 'id' | 'parentId'>[];
  panel?: boolean;
  progress?: string;
}) {
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.key}>
          <div className="flex items-center gap-2">
            {panel && i.type === 'subtask' && (
              <CornerDownRight aria-hidden size={17} className="shrink-0 text-primary" />
            )}
            <Link
              to={panel ? '?issue=' + i.key : '/issues/' + i.key}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-xl bg-surface p-3 shadow-card hover:bg-surface-2"
            >
              <span
                aria-hidden
                className={cn(
                  'w-1 shrink-0 self-stretch rounded-full',
                  i.category === 'done'
                    ? 'bg-green'
                    : i.category === 'in_progress'
                      ? 'bg-orange'
                      : 'bg-blue',
                )}
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-muted">
                  {i.type === 'subtask' && (
                    <span className="mr-2 rounded-md bg-primary-soft px-2 py-0.5 text-primary">
                      Subtask
                    </span>
                  )}
                  {i.key}{' '}
                  <span
                    className={cn(
                      'ml-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold',
                      i.category === 'done'
                        ? 'bg-green/15 text-success'
                        : i.category === 'in_progress'
                          ? 'bg-orange/15 text-amber-ink'
                          : 'bg-blue/10 text-sky-ink',
                    )}
                  >
                    <span className="size-1.5 rounded-full bg-current" />
                    {i.status}
                  </span>
                  {progress && <span className="ml-2 text-primary">{progress}</span>}
                </p>
                <p className="mt-1 break-words font-semibold">{i.title}</p>
              </div>
              {i.due && <span className="text-xs text-muted">{date(new Date(i.due))}</span>}
              {i.assignee && <AvatarStack names={[i.assignee]} />}
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function MyWork(data: Data) {
  const [params, setParams] = useSearchParams();
  const all = issues(data);
  const mine = all.filter((i) => i.assigned);
  const progress = [
    { name: 'To do', count: mine.filter((i) => i.category === 'todo').length, color: 'bg-blue' },
    {
      name: 'In progress',
      count: mine.filter((i) => i.category === 'in_progress').length,
      color: 'bg-orange',
    },
    { name: 'Done', count: mine.filter((i) => i.category === 'done').length, color: 'bg-green' },
  ];
  const tabs = [
    {
      name: 'To do',
      items: mine.filter((i) => i.category !== 'done' && i.status.toLowerCase() !== 'in review'),
    },
    { name: 'In review', items: mine.filter((i) => i.status.toLowerCase() === 'in review') },
    { name: 'Done', items: mine.filter((i) => i.category === 'done') },
    { name: 'Watching', items: all.filter((i) => i.watching) },
  ];
  const tabKey = (name: string) => name.toLowerCase().replace(' ', '-');
  const { name: selected, items } =
    tabs.find((t) => tabKey(t.name) === params.get('tab')) ?? tabs[0]!;
  const setSelected = (name: string) =>
    setParams(name === 'To do' ? {} : { tab: tabKey(name) }, { replace: true });
  return (
    <section>
      <h2 className={title}>My work</h2>
      <div className="my-4 rounded-card bg-surface p-5 shadow-card">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 font-bold">
          <span>Assigned to me</span>
          <span className="text-sm text-muted">
            {mine.length} {mine.length === 1 ? 'issue' : 'issues'}
          </span>
        </div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          {progress.map((item) => (
            <span key={item.name} style={{ flexGrow: item.count }} className={item.color} />
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-muted">
          {progress.map((item) => (
            <span key={item.name} className="flex items-center gap-2">
              <span className={cn('size-2 rounded-full', item.color)} />
              {item.name} <strong className="text-fg">{item.count}</strong>
            </span>
          ))}
        </div>
      </div>
      <div className="my-3 flex flex-wrap gap-1" role="group" aria-label="Filter my work">
        {tabs.map((t) => (
          <Button
            key={t.name}
            variant={t.name === selected ? 'default' : 'ghost'}
            aria-pressed={t.name === selected}
            className="rounded-full px-3 text-[13px]"
            onClick={() => setSelected(t.name)}
          >
            {t.name}
            <span
              className={cn(
                'rounded-full px-2 text-xs',
                t.name === selected ? 'bg-surface text-primary' : 'bg-primary-soft text-primary',
              )}
            >
              {t.items.length}
            </span>
          </Button>
        ))}
      </div>
      {items.length ? (
        <Rows items={items} />
      ) : (
        <Empty
          heading={'Nothing in ' + selected.toLowerCase()}
          detail="Issues in this group will appear here."
        />
      )}
    </section>
  );
}

function SprintHeader({ project, manage }: { project: Project; manage: boolean }) {
  const sprint = project.sprint;
  return (
    <Card className="sprint-overview flex-row flex-wrap items-center gap-4">
      <div className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
        <Rocket size={24} />
      </div>
      <div className="min-w-0 flex-[1_1_180px]">
        <p className="text-xs font-semibold text-muted">
          {project.key} · {sprint?.name ?? 'Project'}
        </p>
        <CardTitle className="mt-1 break-words text-base">{sprint?.goal || project.name}</CardTitle>
        {sprint && (
          <div className="mt-2 flex items-center gap-3 text-xs font-semibold text-primary">
            <progress
              aria-label="Completed sprint issues"
              className="sprint-progress h-2 min-w-0 max-w-40 flex-1"
              value={sprint.done}
              max={sprint.total || 1}
            />
            {sprint.done} of {sprint.total} done
          </div>
        )}
      </div>
      <AvatarStack names={project.members} />
      {manage && (
        <Link
          className={buttonVariants('secondary')}
          to={'/projects/' + project.key + '/settings#team'}
        >
          <Plus size={16} />
          Add member
        </Link>
      )}
    </Card>
  );
}

export function Home({
  projects,
  manage,
  create,
  company,
}: Data & { manage: boolean; create: boolean; company: string }) {
  const current = projects.find((p) => p.sprint) ?? projects[0];
  const all = issues({ projects });
  const next = upNext(all);
  return (
    <div className="workspace-page space-y-6">
      <section>
        <WorkspaceBanner
          company={company}
          projects={projects.length}
          open={all.filter((i) => i.category !== 'done').length}
        />
        {current ? (
          <SprintHeader project={current} manage={manage} />
        ) : (
          <Card className="p-6">
            <FolderKanban className="text-primary" size={28} />
            <CardTitle className={title}>No projects yet</CardTitle>
            <CardDescription>
              Projects you belong to will appear here with their boards, backlogs and team chats.
            </CardDescription>
            <div className="flex flex-wrap gap-4">
              {create && (
                <Link className={buttonVariants()} to="/projects/new">
                  <Plus size={16} />
                  New project
                </Link>
              )}
              <Link className={link} to="/members">
                {manage ? 'Invite teammates' : 'View members'}
                <ArrowRight size={16} />
              </Link>
            </div>
          </Card>
        )}
      </section>
      <section>
        <h2 className={cn(title, 'mb-4 flex items-center gap-2')}>
          <Sparkles size={20} className="text-purple" />
          Up next <span className="text-sm text-muted">({next.length})</span>
        </h2>
        {next.length ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {next.map((i) => (
              <Link key={i.key} to={'/issues/' + i.key}>
                <IssueCard
                  issueKey={i.key}
                  title={i.title}
                  summary={[
                    i.status,
                    i.assignee ?? 'Unassigned',
                    i.due && 'Due ' + date(new Date(i.due)),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  accent={accents[i.type as keyof typeof accents] ?? 'blue'}
                  people={i.assignee ? [i.assignee] : []}

                  watchers={i.watchers}
                  comments={i.comments}
                  attachments={i.attachments}
                />
              </Link>
            ))}
          </div>
        ) : (
          <Empty
            heading="No upcoming work"
            detail="Open issues from your projects will appear here."
          />
        )}
      </section>
      {!!all.length && (
        <section>
          <div className="mb-4 flex items-center justify-between">
            <h2 className={cn(title, 'flex items-center gap-2')}>
              <History size={19} className="text-sky-ink" />
              Recently updated
            </h2>
            <Link to="/search" className={link}>
              All issues <ArrowRight size={16} />
            </Link>
          </div>
          <Rows items={all.slice(0, 5)} />
        </section>
      )}
      {!!projects.length && (
        <section>
          <h2 className={cn(title, 'mb-4')}>Projects</h2>
          <ProjectList projects={projects} />
        </section>
      )}
      <MyWork projects={projects} />
    </div>
  );
}
function ProjectList({ projects }: Data) {
  return (
    <ul className="project-directory">
      {projects.map((p) => (
        <li key={p.key}>
          <Link
            className="flex min-h-16 items-center gap-3 rounded-card bg-surface p-4 shadow-card hover:bg-surface-2"
            to={board(p)}
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue/15 text-sky-ink">
              <FolderKanban size={19} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{p.name}</p>
              <p className="text-xs text-muted">{p.key} · Board</p>
            </div>
            <AvatarStack names={p.members} max={2} size={24} />
            <ArrowRight size={16} className="shrink-0 text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
export function Chats({ projects }: Data) {
  const channels = projects
    .filter((p) => p.chat)
    .sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0));
  const unread = channels.reduce((n, p) => n + p.unread, 0);
  const [search, setSearch] = useState('');
  const visible = channels.filter((p) =>
    (p.key + ' ' + p.name).toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <section className="space-y-5">
      <header className="workspace-banner flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 sm:p-7">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold">
            <MessagesSquare size={25} /> Chats
          </h1>
          <p className="mt-1 text-sm font-semibold">
            {channels.length} project {channels.length === 1 ? 'chat' : 'chats'} ·{' '}
            {unread ? unread + ' unread' : 'All caught up'}
          </p>
        </div>
        {channels.length > 0 && (
          <label className="relative w-full sm:w-72">
            <Search size={17} className="absolute left-3 top-3.5 text-muted" />
            <input
              type="search"
              aria-label="Find a project chat"
              placeholder="Find a project chat"
              className="h-11 w-full rounded-xl bg-surface pl-10 pr-3 text-base text-fg placeholder:text-muted sm:text-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        )}
      </header>
      {visible.length ? (
        <ul className="project-directory project-cards">
          {visible.map((p) => (
            <li key={p.key}>
              <Link
                to={'/projects/' + p.key + '/chat'}
                className="block rounded-card bg-surface p-5 shadow-card"
              >
                <div className="flex items-center gap-3">
                  <span className="chat-mark grid size-11 shrink-0 place-items-center rounded-2xl text-sm font-extrabold text-white">
                    {p.key.slice(0, 3)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-base font-extrabold">{p.name}</h2>
                    <p className="text-xs text-muted">{p.key} · Team chat</p>
                  </div>
                  {p.unread > 0 && (
                    <span className="rounded-full bg-primary px-2 py-1 text-xs font-bold text-primary-fg">
                      {p.unread} unread
                    </span>
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
                  <AvatarStack names={p.members} max={4} size={28} />
                  <span className="flex items-center gap-2 text-sm font-bold text-primary">
                    Open chat <ArrowRight size={16} />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Empty
          heading={channels.length ? 'No matching chats' : 'No project chats'}
          detail={
            channels.length
              ? 'Try a project name or key.'
              : 'Your project channels will appear here when you join a team.'
          }
        />
      )}
    </section>
  );
}
function ProjectIssues({
  project,
  membershipId,
  create,
}: {
  project: string;
  membershipId: string;
  create: boolean;
}) {
  const [filter, setFilter] = useState(defaultFilter);
  const url = '/api/issues/' + membershipId + '/' + project;
  const { data, isError, refetch } = useQuery({
    queryKey: ['issue', url],
    queryFn: () => api<ProjectIssueRow[]>(url),
  });
  if (!data)
    return isError ? (
      <Button onClick={() => void refetch()}>Couldn’t load issues. Try again</Button>
    ) : (
      <p>Loading issues…</p>
    );
  const parents = new Map(data.map((row) => [row.id, row]));
  const groups = new Map<string, ProjectIssueRow[]>();
  const { visible, counts } = filterIssues(data, filter);
  for (const row of data) {
    const id = row.parentId && parents.has(row.parentId) ? row.parentId : row.id;
    const children = groups.get(id) ?? [];
    if (id !== row.id) children.push(row);
    groups.set(id, children);
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <IssueFilters counts={counts} value={filter} onChange={setFilter} />
        {create && (
          <Link className={buttonVariants()} to="?issue=new">
            <Plus size={17} />
            Add issue
          </Link>
        )}
      </div>
      {data.length > 0 && !visible.size ? (
        <Empty
          heading="No matching issues"
          detail="Choose All or turn off Subtasks only to see more issues."
        />
      ) : !data.length ? (
        <Empty heading="No issues yet" detail="New issues will appear here." />
      ) : (
        <div className="space-y-3">
          {Array.from(groups, ([id, children]) => {
            const parent = parents.get(id)!;
            const matches = children.filter((c) => visible.has(c.id));
            if (!visible.has(id) && !matches.length) return null;
            return (
              <div key={id} className="space-y-2">
                {!visible.has(id) ? (
                  <Link
                    className="block break-words font-semibold text-primary hover:underline"
                    to={'?issue=' + parent.key}
                  >
                    Parent · {parent.key} · {parent.title}
                  </Link>
                ) : (
                  <Rows
                    items={[parent]}
                    panel
                    progress={
                      children.length
                        ? children.filter((c) => c.category === 'done').length +
                          ' of ' +
                          children.length +
                          ' subtasks done'
                        : undefined
                    }
                  />
                )}
                {!!matches.length && (
                  <div className="ml-2 border-l border-line pl-2 sm:ml-5 sm:pl-4">
                    <Rows items={matches} panel />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function Presence({ id }: { id: string }) {
  const { online, names } = useProjectLive(id);
  return (
    <div
      className="flex items-center gap-2 text-xs font-semibold text-muted"
      role="status"
      title={names.join(', ')}
    >
      <span className={'size-2 rounded-full ' + (online ? 'bg-green' : 'bg-orange')} />
      {online ? names.length + ' online' : 'Connecting…'}
      {online && <AvatarStack names={names} max={4} size={26} />}
    </div>
  );
}
export function ProjectPage({
  projects,
  manage,
  membershipId,
  create,
}: Data & { manage: boolean; membershipId: string; create: boolean }) {
  const { key, view } = useParams();
  const [list, setList] = useState(false);
  const p = projects.find((item) => item.key === key);
  if (
    !p ||
    !['board', 'backlog', 'chat', 'reports'].includes(view ?? '') ||
    (view === 'chat' && !p.chat)
  )
    return <NotFound />;
  if (view === 'chat' && p.channelId)
    return (
      <ProjectChat
        key={membershipId + p.channelId}
        project={p}
        channelId={p.channelId}
        membership={membershipId}
      />
    );
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="min-w-0 break-words text-2xl font-bold">{p.name}</h1>
          {view !== 'chat' && <Presence key={p.id} id={p.id} />}
        </div>
        {view === 'board' && (
          <div className="flex rounded-xl bg-surface p-1 shadow-card">
            <Button
              variant={list ? 'ghost' : 'secondary'}
              aria-pressed={!list}
              onClick={() => setList(false)}
            >
              Kanban
            </Button>
            <Button
              variant={list ? 'secondary' : 'ghost'}
              aria-pressed={list}
              onClick={() => setList(true)}
            >
              List
            </Button>
          </div>
        )}
      </div>
      <div className="project-tabs flex flex-wrap gap-1">
        {['board', 'backlog', ...(p.chat ? ['chat'] : []), 'reports', 'settings'].map((tab) => (
          <Link
            key={tab}
            aria-current={tab === view ? 'page' : undefined}
            className={cn(buttonVariants(tab === view ? 'default' : 'ghost'), 'capitalize')}
            to={'/projects/' + p.key + '/' + tab}
          >
            {tab === 'board' ? (
              <Columns3 size={16} />
            ) : tab === 'backlog' ? (
              <ListTodo size={16} />
            ) : tab === 'chat' ? (
              <MessagesSquare size={16} />
            ) : tab === 'reports' ? (
              <ChartColumn size={16} />
            ) : (
              <Settings2 size={16} />
            )}
            {tab}
            {tab === 'chat' && p.unread > 0 && (
              <span className="rounded-full bg-primary px-2 text-xs text-primary-fg">
                {p.unread}
              </span>
            )}
          </Link>
        ))}
      </div>
      {view === 'reports' ? (
        <Reports key={p.id} project={p} membershipId={membershipId} />
      ) : view === 'chat' ? (
        <NotFound />
      ) : (
        <>
          {view === 'backlog' ? (
            <Backlog
              key={membershipId + p.key}
              project={p.key}
              membershipId={membershipId}
              create={create}
            />
          ) : (
            <>
              <SprintHeader project={p} manage={manage} />
              {list ? (
                <ProjectIssues
                  key={p.key}
                  project={p.key}
                  membershipId={membershipId}
                  create={create}
                />
              ) : (
                <Board
                  project={p.key}
                  key={membershipId + p.key}
                  membershipId={membershipId}
                  create={create}
                />
              )}
            </>
          )}
          <IssueView project={p.key} membershipId={membershipId} />
        </>
      )}
    </section>
  );
}
export function QuickFind({ projects }: Data) {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const term = query.trim().toLowerCase();
  const project = params.get('project') ?? '';
  const pool = projects.filter((p) => !project || p.key === project);
  const all = issues({ projects: pool });
  const filters = [
    ['project', 'Project', projects.map((p) => p.key)],
    ['status', 'Status', Array.from(new Set(all.map((i) => i.status))).sort()],
    ['type', 'Issue type', Array.from(new Set(all.map((i) => i.type))).sort()],
    ['priority', 'Priority', ['highest', 'high', 'medium', 'low', 'lowest']],
    ['owner', 'Assignment', ['Assigned to me', 'Unassigned', 'Watching']],
  ] as const;
  const filtered = filters.some(([k]) => params.get(k));
  const matches =
    term && !filtered
      ? projects.filter((p) => (p.key + ' ' + p.name).toLowerCase().includes(term))
      : [];
  const items = all.filter(
    (i) =>
      [i.key, i.title, i.assignee, i.status].join(' ').toLowerCase().includes(term) &&
      filters.every(([key]) => {
        const value = params.get(key);
        if (!value || key === 'project') return true;
        if (key === 'owner')
          return value === 'Assigned to me'
            ? i.assigned
            : value === 'Unassigned'
              ? !i.assignee
              : i.watching;
        return i[key] === value;
      }),
  );
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (key === 'project') {
      next.delete('status');
      next.delete('type');
    }
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className={title}>Search</h1>
        <Export
          name="waymark-issues"
          rows={[
            [
              'Issue',
              'Title',
              'Type',
              'Status',
              'Priority',
              'Assignee',
              'Due date',
              'Story points',
              'Updated',
            ],
            ...items.map((i) => [
              i.key,
              i.title,
              i.type,
              i.status,
              i.priority,
              i.assignee,
              i.due?.slice(0, 10) ?? null,
              i.points,
              i.updated,
            ]),
          ]}
        />
      </div>
      <label className="flex min-h-11 items-center gap-3 rounded-xl bg-surface px-4 shadow-card">
        <Search size={18} />
        <input
          type="search"
          className="min-w-0 flex-1 bg-transparent py-3"
          aria-label="Search projects, issues and assignees"
          placeholder="Projects, issue keys, titles or assignees"
          maxLength={100}
          value={query}
          onChange={(e) => update('q', e.target.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {filters.map(([key, label, choices]) => (
          <label key={key} className="text-xs font-semibold text-muted">
            {label}
            <Select
              wrapperClassName="mt-1"
              className="block min-h-11 rounded-xl border border-border bg-surface px-3 text-sm text-fg"
              value={params.get(key) ?? ''}
              onChange={(e) => update(key, e.target.value)}
            >
              <option value="">All</option>
              {choices.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </Select>
          </label>
        ))}
      </div>
      {!!matches.length && <ProjectList projects={matches} />}
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Issues ({items.length})</h2>
        {(filtered || query) && (
          <Button variant="ghost" onClick={() => setParams({})}>
            Clear filters
          </Button>
        )}
      </div>
      {items.length ? (
        <Rows items={items} />
      ) : (
        !matches.length && (
          <Empty heading="No matches" detail="Try a different project name or issue key." />
        )
      )}
    </section>
  );
}

export function WeekRail({ projects }: Data) {
  const [offset, setOffset] = useState(0);
  const today = new Date();
  const selected = shift(today, offset);
  const weekday = (selected.getDay() + 6) % 7;
  const week = Array.from({ length: 7 }, (_, i) => shift(selected, i - weekday));
  const day = selected.toDateString();
  const due = issues({ projects }).filter((i) => i.due && new Date(i.due).toDateString() === day);
  const active = projects.filter((p) => p.sprint);
  return (
    <section className="flex min-h-full flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between">
        <h2 className="text-base font-extrabold">
          {selected.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </h2>
        <div className="flex items-center text-muted">
          {[-1, 0, 1].map((dir) => (
            <Button
              key={dir}
              variant="ghost"
              className="px-1 text-xs min-w-11"
              aria-label={dir < 0 ? 'Previous week' : dir ? 'Next week' : 'Today'}
              onClick={() => setOffset(dir ? offset + 7 * dir : 0)}
            >
              {dir < 0 ? <ChevronLeft size={16} /> : dir ? <ChevronRight size={16} /> : 'Today'}
            </Button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-7 gap-y-1 max-[372px]:grid-cols-4">
        {week.map((d, index) => (
          <button
            key={d.toDateString()}
            aria-label={d.toDateString()}
            aria-pressed={day === d.toDateString()}
            className="rounded-xl py-2 hover:bg-surface-2 aria-pressed:bg-primary aria-pressed:text-primary-fg"
            onClick={() => setOffset(offset + index - weekday)}
          >
            <span className="block text-xs">
              {d.toLocaleDateString(undefined, { weekday: 'short' })}
            </span>
            <span className="text-lg font-bold">{d.getDate()}</span>
          </button>
        ))}
      </div>
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 font-bold">
          <CalendarDays size={17} />
          {date(selected)}
        </h3>
        {due.length ? (
          due.map((i) => (
            <p key={i.key} className="rounded-xl border-l-4 border-pink bg-pink/10 p-3">
              {i.key} · {i.title}
            </p>
          ))
        ) : (
          <p className="text-sm text-muted">No issues due on this day.</p>
        )}
      </div>
      {active.map((p) => {
        const s = p.sprint!;
        if (
          !s.start ||
          !s.end ||
          new Date(s.start) >= shift(week[6]!, 1) ||
          new Date(s.end) < week[0]!
        )
          return null;
        return (
          <Link
            key={p.key}
            to={board(p)}
            className="flex items-center gap-3 rounded-card border-l-4 border-green bg-green/10 p-3"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-full border-2 border-green text-xs font-bold">
              {Math.round((100 * s.done) / (s.total || 1))}%
            </span>
            <div className="min-w-0">
              <p className="truncate font-bold">
                {p.key} · {s.name}
              </p>
              <p className="text-xs text-muted">
                {date(new Date(s.start))} – {date(new Date(s.end))}
              </p>
            </div>
          </Link>
        );
      })}
      {active[0] && <SprintCard project={active[0]} />}
    </section>
  );
}
function SprintCard({ project }: { project: Project }) {
  const s = project.sprint!;
  const left = s.end ? daysLeft(s.end.slice(0, 10), new Date().toISOString().slice(0, 10)) : null;
  return (
    <div className="sprint-card mt-auto rounded-[20px] p-5">
      <svg
        className="sprint-art"
        viewBox="0 0 280 90"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <circle cx="223" cy="62" r="39" fill="var(--wm-flag)" />
        <path fill="var(--wm-summit)" d="M0 58 48 30 104 66 147 42 205 71 255 42 280 53V90H0Z" />
        <path fill="var(--wm-sprint)" d="M0 78 55 54 91 72 169 23 233 75 280 55V90H0Z" />
        <path fill="currentColor" d="M146 38 169 23 191 41 174 34 169 39 163 33Z" />
        <path stroke="currentColor" strokeWidth="2" d="M169 24V6" />
        <path fill="var(--wm-trail)" d="M170 6 188 11 170 16Z" />
        <path
          d="M19 88C50 64 111 93 124 70S147 59 164 40"
          fill="none"
          stroke="var(--wm-trail)"
          strokeDasharray="3 5"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <g fill="currentColor">
          <path d="M86 11l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" />
          <circle cx="117" cy="31" r="1.6" />
          <circle cx="32" cy="16" r="1.5" />
        </g>
      </svg>
      <p className="mt-2 text-lg font-extrabold">
        {s.name}
        {left !== null &&
          ' · ' + (left ? left + ' day' + (left === 1 ? '' : 's') + ' left' : 'End date passed')}
      </p>
      <p className="mt-1 text-sm">
        {project.name} · {s.done} of {s.total} issues done
      </p>
      <Link
        className="mt-5 flex min-h-11 items-center justify-center rounded-xl bg-[var(--wm-sprint-fg)] font-bold text-[var(--wm-sprint)]"
        to={board(project)}
      >
        Open sprint board
      </Link>
    </div>
  );
}
