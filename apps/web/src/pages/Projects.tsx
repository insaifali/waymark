import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowLeft,
  Check,
  Ellipsis,
  FolderKanban,
  GitBranch,
  MessagesSquare,
  Plus,
  UsersRound,
  Settings2,
  Search,
  RotateCcw,
  UserMinus,
} from 'lucide-react';
import { DEFAULT_STATUSES, suggestProjectKey } from '@waymark/core';
import {
  createProjectSchema,
  projectSettingsSchema,
  type MemberView,
  type ProjectDirectoryEntry as Project,
} from '@waymark/shared';
import { api } from '../lib/api';
import { Avatar, AvatarStack } from '../components/Avatar';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Select } from '../components/Select';
import { Button, buttonVariants } from '../components/ui/button';
import { Card, CardTitle, CardDescription } from '../components/ui/card';
import { NotFound } from './Workspace';

const field =
  'mt-2 w-full min-w-0 rounded-xl border border-muted/40 bg-surface px-3 py-3 text-base font-medium sm:text-sm';
const back = 'inline-flex min-h-11 items-center gap-2 font-semibold text-primary hover:underline';
const heading = 'text-2xl font-extrabold';
const section = 'gap-5 p-5 sm:p-6';
type Props = {
  membershipId: string;
  manage: boolean;
  create: boolean;
  mode: 'list' | 'new' | 'settings';
};
function useProjectAction(membershipId: string) {
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(
    method: string,
    suffix: string,
    data: object,
    success: (result: { key?: string }) => void,
  ) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<{ key?: string }>('/api/projects/' + membershipId + suffix, {
        method,
        body: JSON.stringify(data),
      });
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['projects', membershipId] }),
        cache.invalidateQueries({ queryKey: ['session'] }),
      ]);
      success(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save changes. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return { run, busy, error };
}
export function Projects({ membershipId, manage, create, mode }: Props) {
  const { key } = useParams();
  const [search, setSearch] = useState('');
  const archived = new URLSearchParams(useLocation().search).get('view') === 'archived' && manage;
  const query = useQuery({
    queryKey: ['projects', membershipId],
    queryFn: () => api<Project[]>('/api/projects/' + membershipId),
    staleTime: 0,
    retry: false,
  });
  if (query.isError)
    return (
      <p role="alert">
        Unable to load projects.{' '}
        <button className={back} onClick={() => query.refetch()}>
          Try again
        </button>
      </p>
    );
  if (!query.data) return <p role="status">Loading projects…</p>;
  const projects = query.data;
  if (mode === 'new')
    return create ? (
      <ProjectForm membershipId={membershipId} taken={projects.map((p) => p.key)} />
    ) : (
      <NotFound />
    );
  const p = projects.find((item) => item.key === key);
  if (mode === 'settings')
    return p ? (
      <ProjectSettings key={p.id} project={p} membershipId={membershipId} manage={manage} />
    ) : (
      <NotFound />
    );
  const directory = projects.filter((item) => item.archived === archived);
  const term = search.trim().toLowerCase();
  const rows = directory.filter(
    (item) => item.name.toLowerCase().includes(term) || item.key.toLowerCase().includes(term),
  );
  return (
    <section className="page-content space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={heading}>{archived ? 'Archived projects' : 'Projects'}</h1>
        {archived ? (
          <Link to="/projects" className={back}>
            <ArrowLeft size={17} />
            Active projects
          </Link>
        ) : (
          <div className="flex items-center gap-2">
            {create && (
              <Link to="/projects/new" className={buttonVariants()}>
                <Plus size={17} />
                New project
              </Link>
            )}
            {manage && <ProjectOptions />}
          </div>
        )}
      </div>
      {directory.length > 0 && (
        <label className="flex min-h-11 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-muted">
          <Search size={18} aria-hidden />
          <input
            type="search"
            aria-label="Search projects by name or key"
            placeholder="Search projects by name or key"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="min-w-0 flex-1 bg-transparent py-3 text-sm text-fg outline-none"
          />
        </label>
      )}
      {directory.length > 0 && !rows.length && (
        <p role="status" className="text-sm text-muted">
          No matching projects.{' '}
          <button className="font-semibold text-primary" onClick={() => setSearch('')}>
            Clear search
          </button>
        </p>
      )}
      {directory.length === 0 &&
        (archived ? (
          <Card className={section}>
            <Archive className="text-primary" />
            <CardTitle>No archived projects</CardTitle>
            <CardDescription>Projects you archive will appear here.</CardDescription>
          </Card>
        ) : (
          <Card className={section}>
            <FolderKanban className="text-primary" />
            <CardTitle>{projects.length ? 'No active projects' : 'No projects yet'}</CardTitle>
            <CardDescription>
              {projects.length && manage ? (
                <Link className={back} to="?view=archived">
                  View archived projects
                </Link>
              ) : create ? (
                'Create a project to start organizing work with your team.'
              ) : (
                'Ask a company admin to add you to a project.'
              )}
            </CardDescription>
          </Card>
        ))}
      {rows.length > 0 && (
        <section>
          <h2 className="mb-3 font-bold text-muted">
            {archived ? 'Archived' : 'Active'} ({rows.length})
          </h2>
          <ul className="project-directory project-cards">
            {rows.map((project) => {
              const canOpen = !archived && project.members.some((m) => m.memberId === membershipId);
              const settings = '/projects/' + project.key + '/settings';
              return (
                <li key={project.id} className="relative">
                  <Link
                    className="flex h-full flex-wrap items-center gap-3 rounded-card bg-surface p-5 shadow-card hover:bg-surface-2"
                    to={canOpen ? '/projects/' + project.key + '/board' : settings}
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                      {archived ? <Archive size={20} /> : <FolderKanban size={20} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-bold">{project.name}</h3>
                      <p className="text-sm text-muted">
                        {project.key} · {project.members.length}{' '}
                        {project.members.length === 1 ? 'member' : 'members'}
                      </p>
                    </div>
                    <div
                      className={
                        'flex w-full flex-wrap items-center justify-between gap-2 border-t border-border pt-3' +
                        (canOpen ? ' pr-10' : '')
                      }
                    >
                      <AvatarStack names={project.members.map((m) => m.name)} max={4} size={29} />
                      {canOpen && (
                        <span className="text-xs font-bold text-primary">Open board</span>
                      )}
                      {!canOpen && (
                        <span className="inline-flex items-center gap-2 text-xs font-bold text-primary">
                          <Settings2 size={16} />
                          {manage ? 'Project settings' : 'Project details'}
                        </span>
                      )}
                    </div>
                  </Link>
                  {canOpen && (
                    <Link
                      to={settings}
                      aria-label={
                        (manage ? 'Project settings for ' : 'Project details for ') + project.name
                      }
                      title={manage ? 'Project settings' : 'Project details'}
                      className="absolute bottom-3 right-3 grid size-11 place-items-center rounded-xl text-muted hover:bg-primary-soft hover:text-primary"
                    >
                      <Settings2 size={17} />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </section>
  );
}

function ProjectOptions() {
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  return (
    <div
      ref={container}
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <Button
        ref={trigger}
        variant="ghost"
        className="w-11 border border-border bg-surface px-0 shadow-card"
        aria-label="Project options"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Ellipsis size={20} />
      </Button>
      {open && (
        <div className="project-options absolute right-0 top-full z-10 mt-2 w-56 rounded-xl border border-border bg-surface p-1 shadow-card">
          <Link
            to="?view=archived"
            className="flex min-h-11 items-center gap-3 rounded-lg px-3 font-semibold hover:bg-primary-soft focus-visible:bg-primary-soft"
          >
            <Archive size={17} className="text-primary" />
            Archived projects
          </Link>
        </div>
      )}
    </div>
  );
}

function ProjectForm({
  project,
  membershipId,
  taken = [],
}: {
  project?: Project;
  membershipId: string;
  taken?: string[];
}) {
  const navigate = useNavigate();
  const { run, busy, error } = useProjectAction(membershipId);
  const [name, setName] = useState(project?.name ?? '');
  const [manual, setManual] = useState<string | null>(null);
  const [description, setDescription] = useState(project?.description ?? '');
  const [feedback, setFeedback] = useState('');
  const suggested = name.trim() ? suggestProjectKey(name, taken) : '';
  const key = project?.key ?? manual ?? suggested;
  const duplicate = taken.includes(key);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = project
      ? projectSettingsSchema.safeParse({ name, description })
      : createProjectSchema.safeParse({ name, key, description });
    if (!input.success) {
      setFeedback('Check the name and project key.');
      return;
    }
    setFeedback('');
    void run(project ? 'PATCH' : 'POST', project ? '/' + project.id : '', input.data, (result) => {
      if (project) {
        setFeedback('Changes saved.');
        setName(name.trim());
        setDescription(description.trim());
      } else navigate('/projects/' + result.key + '/board', { replace: true });
    });
  }
  return (
    <div className="page-content space-y-4">
      {!project && (
        <>
          <Link to="/projects" className={back}>
            <ArrowLeft size={16} />
            Projects
          </Link>
          <div>
            <h1 className={heading}>New project</h1>
            <p className="mt-2 text-muted">
              Give your team a place to track work and talk about it.
            </p>
          </div>
        </>
      )}
      <Card className={section}>
        <CardTitle className="flex items-center gap-2 text-lg">
          <FolderKanban className="text-primary" size={21} />
          Project details
        </CardTitle>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <label className="min-w-0 font-bold">
              Project name
              <input
                name="name"
                required
                minLength={2}
                maxLength={80}
                placeholder="Customer support"
                className={field}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="font-bold">
              Project key
              <input
                name="key"
                className={field + ' uppercase read-only:bg-surface-2'}
                required
                readOnly={!!project}
                maxLength={10}
                pattern="[A-Z][A-Z0-9]{1,9}"
                placeholder="CS"
                value={key}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setManual(e.target.value.toUpperCase())}
              />
            </label>
          </div>
          <p className="text-sm text-muted">
            {project
              ? 'The key stays fixed to preserve issue links.'
              : 'Use 2–10 letters or digits, starting with a letter. The key becomes permanent.'}{' '}
            {key && (
              <>
                Example issue <strong className="text-primary">{key}-1</strong>
              </>
            )}
          </p>
          {!project && manual !== null && suggested && manual !== suggested && (
            <button type="button" className={back} onClick={() => setManual(null)}>
              Use suggested key {suggested}
            </button>
          )}
          {duplicate && (
            <p role="alert" className="text-danger">
              This key is taken. Choose another key.
            </p>
          )}
          <label className="block font-bold">
            Description <span className="font-normal text-muted">(optional)</span>
            <textarea
              name="description"
              rows={3}
              className={field}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What will your team work on?"
            />
          </label>
          {!project && (
            <div className="space-y-3 rounded-xl bg-surface-2 p-4">
              <h3 className="flex items-center gap-2 font-bold">
                <Check size={17} className="text-success" />
                Starting workflow
              </h3>
              <div className="flex flex-wrap gap-2">
                {DEFAULT_STATUSES.map((s, i) => (
                  <span
                    key={s.name}
                    className="inline-flex items-center gap-2 rounded-full bg-surface px-3 py-1 text-xs font-semibold"
                  >
                    <span
                      className={
                        'size-2 rounded-full ' +
                        ['bg-blue', 'bg-orange', 'bg-purple', 'bg-green'][i]
                      }
                    />
                    {s.name}
                  </span>
                ))}
              </div>
              <p className="flex items-center gap-2 text-sm text-muted">
                <MessagesSquare size={17} className="shrink-0 text-primary" />
                You’ll join as project lead with a team chat ready.
              </p>
            </div>
          )}
          {(error || feedback) && (
            <p role="status" className={error ? 'text-danger' : 'text-muted'}>
              {error || feedback}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-end gap-4">
            {!project && (
              <Link to="/projects" className={back}>
                Cancel
              </Link>
            )}
            <Button type="submit" disabled={busy || duplicate}>
              {busy ? 'Saving…' : project ? 'Save changes' : 'Create project'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

type Confirmation = { title: string; message: string; action: string; proceed: () => void };
function ProjectSettings({
  project: p,
  membershipId,
  manage,
}: {
  project: Project;
  membershipId: string;
  manage: boolean;
}) {
  const { run, busy, error } = useProjectAction(membershipId);
  const [pending, setPending] = useState<Confirmation | null>(null);
  const [notice, setNotice] = useState('');
  const members = useQuery({
    queryKey: ['members', membershipId],
    queryFn: () => api<MemberView[]>('/api/members'),
    enabled: manage && !p.archived,
    staleTime: 0,
  });
  const choices =
    members.data?.filter((m) => !p.members.some((person) => person.memberId === m.id)) ?? [];
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === '#team' && !members.isLoading)
      document.getElementById('team')?.scrollIntoView({ block: 'start' });
  }, [hash, members.isLoading]);
  const joined = p.members.some((m) => m.memberId === membershipId);
  const path = '/' + p.id;
  function changeMember(method: 'POST' | 'DELETE', memberId: string) {
    setNotice('');
    void run(method, path + '/members', { memberId }, () =>
      setNotice(
        method === 'POST'
          ? 'Added to the project and its chat.'
          : 'Removed from the project and its chat.',
      ),
    );
  }
  function archive() {
    setNotice('');
    void run('PATCH', path + '/archive', { archived: !p.archived }, () =>
      setNotice(p.archived ? 'Project restored.' : 'Project archived.'),
    );
  }
  return (
    <section className="project-settings space-y-5">
      <Link className={back} to="/projects">
        <ArrowLeft size={16} />
        All projects
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">
            {p.key} · {p.archived ? 'Archived' : manage ? 'Project settings' : 'Project details'}
          </p>
          <h1 className={heading}>{p.name}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {manage && !p.archived && (
            <Link className={buttonVariants()} to={'/projects/' + p.key + '/workflow'}>
              <GitBranch size={16} />
              Workflow
            </Link>
          )}
          {joined && !p.archived && (
            <Link className={buttonVariants('secondary')} to={'/projects/' + p.key + '/board'}>
              Open board
            </Link>
          )}
        </div>
      </div>
      <div className="grid items-start gap-5 min-[1100px]:grid-cols-2">
        {manage && !p.archived ? (
          <ProjectForm project={p} membershipId={membershipId} />
        ) : (
          p.description && <p className="whitespace-pre-wrap">{p.description}</p>
        )}
        <Card className={section + ' scroll-mt-4'} id="team">
          <CardTitle className="flex items-center gap-2 text-lg">
            <UsersRound size={21} className="text-primary" />
            Project members ({p.members.length})
          </CardTitle>
          {manage && !p.archived && (
            <>
              <CardDescription>
                Adding a company member also gives them access to the project chat.
              </CardDescription>
              {members.isError ? (
                <p role="alert">Unable to load company members. Refresh to try again.</p>
              ) : members.isPending ? (
                <p role="status">Loading company members…</p>
              ) : choices.length ? (
                <form
                  className="flex flex-wrap gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    changeMember('POST', String(new FormData(e.currentTarget).get('memberId')));
                  }}
                >
                  <Select
                    name="memberId"
                    required
                    defaultValue=""
                    aria-label="Company member"
                    wrapperClassName="min-w-0 flex-[1_1_210px]"
                    className="h-11 rounded-xl border border-border bg-surface-2 px-3 font-semibold"
                  >
                    <option value="" disabled>
                      Choose a teammate
                    </option>
                    {choices.map((m) => (
                      <option value={m.id} key={m.id}>
                        {m.name}
                        {m.self ? ' (You)' : ''}
                      </option>
                    ))}
                  </Select>
                  <Button type="submit" disabled={busy}>
                    <Plus size={17} />
                    Add member
                  </Button>
                </form>
              ) : (
                <p className="text-muted">Everyone in the company is on this project.</p>
              )}
              <Link
                to="/members#invite"
                className="self-start font-semibold text-primary hover:underline"
              >
                Invite someone to the company
              </Link>
            </>
          )}
          {(error || notice) && (
            <p role="status" className={error ? 'text-danger' : 'text-success'}>
              {error || notice}
            </p>
          )}
          <ul className="divide-y divide-border">
            {p.members.map((m) => (
              <li key={m.memberId} className="flex items-center gap-3 py-3">
                <Avatar name={m.name} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    {m.name}
                    {m.memberId === membershipId ? ' (You)' : ''}
                  </p>
                  <p className="text-sm capitalize text-muted">{m.role}</p>
                </div>
                {manage && !p.archived && (
                  <Button
                    variant="ghost"
                    className="px-2 text-danger"
                    aria-label={'Remove ' + m.name}
                    disabled={busy}
                    onClick={() =>
                      setPending({
                        title: 'Remove project member?',
                        action: 'Remove member',
                        message:
                          m.name +
                          ' will leave the project team and its chat. Their company role and membership will stay the same.',
                        proceed: () => changeMember('DELETE', m.memberId),
                      })
                    }
                  >
                    <UserMinus size={17} />
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {manage && (
        <Card className={section}>
          <CardTitle>{p.archived ? 'Restore project' : 'Archive project'}</CardTitle>
          <CardDescription>
            {p.archived
              ? 'Restore this project to reopen it for its members.'
              : 'Hide this project and its chat from active workspaces. Its workflow, issues and team will be kept.'}
          </CardDescription>
          <Button
            disabled={busy}
            variant="secondary"
            className="self-start"
            onClick={() =>
              setPending({
                title: p.archived ? 'Restore project?' : 'Archive project?',
                message: p.archived
                  ? 'This project and chat will return to the team’s workspace.'
                  : 'This project and chat will disappear from the team’s workspace. You can restore them from Projects.',
                action: p.archived ? 'Restore' : 'Archive',
                proceed: archive,
              })
            }
          >
            {p.archived ? <RotateCcw size={17} /> : <Archive size={17} />}
            {p.archived ? 'Restore project' : 'Archive project'}
          </Button>
        </Card>
      )}
      {pending && (
        <ConfirmDialog
          title={pending.title}
          action={pending.action}
          destructive={pending.action !== 'Restore'}
          onCancel={() => setPending(null)}
          onConfirm={() => {
            setPending(null);
            pending.proceed();
          }}
        >
          {pending.message}
        </ConfirmDialog>
      )}
    </section>
  );
}
