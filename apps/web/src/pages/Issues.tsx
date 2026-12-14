import { AttachmentPreview } from '../components/AttachmentPreview';
import { useIssueImages } from '../components/IssueImages';
import { useCompletion } from '../components/Completion';
import { watchChanges } from '../lib/live';
import { statusColors } from '../lib/statusColors';
import { CommentBubble, CommentComposer } from '../components/IssueComments';
import { io, type Socket } from 'socket.io-client';
import type { ServerToClientEvents, ClientToServerEvents } from '@waymark/shared';
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  UserRoundCheck,
  CloudUpload,
  Download,
  Trash2,
  ArrowRight,
  ListChecks,
  AlignLeft,
  SquareCheck,
  CalendarDays,
  CheckCircle2,
  Circle,
  Expand,
  Eye,
  Flag,
  History,
  Link2,
  MessageCircle,
  Paperclip,
  Pencil,
  Plus,
  X,
} from 'lucide-react';
import { parseIssueKey } from '@waymark/core';
import {
  handoffNote,
  issueCommand,
  issueTypeSchema,
  prioritySchema,
  type IssuePageData,
} from '@waymark/shared';
import { api, API_URL } from '../lib/api';
import { Avatar, AvatarStack } from '../components/Avatar';
import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Select } from '../components/Select';

type Detail = NonNullable<IssuePageData['issue']>;
const field =
  'min-h-11 w-full min-w-0 rounded-xl border border-border bg-surface px-3 py-2 text-fg';
const pill =
  'inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1.5 text-sm font-semibold text-primary';
const heading = 'flex items-center gap-2 text-base font-bold';
const date = (s: string) =>
  new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const time = (s: string) =>
  new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
type Props = { membershipId: string; project?: string };

async function fileBlob(base: string, id: string) {
  const { url } = await api<{ url: string }>(base + '/file?id=' + id);
  const response = await fetch(API_URL + url, { credentials: 'include' });
  if (!response.ok) throw new Error('File unavailable');
  return response.blob();
}
function Attachment({ base, file }: { base: string; file: Detail['attachments'][number] }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const pdf = file.mimeType === 'application/pdf';
  useEffect(() => {
    let url: string | undefined;
    let disposed = false;
    void fileBlob(base, file.id)
      .then((blob) => {
        if (disposed) return;
        url = URL.createObjectURL(
          blob.slice(0, blob.size, pdf ? 'application/pdf' : file.mimeType),
        );
        setSrc(url);
      })
      .catch(() => {
        if (!disposed) setFailed(true);
      });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [base, file.id, file.mimeType, pdf]);
  if (!src)
    return (
      <span className="min-w-0 flex-1 break-all p-2 text-sm text-muted">
        {file.fileName} · {failed ? 'Preview unavailable' : 'Loading…'}
      </span>
    );
  return (
    <AttachmentPreview
      name={file.fileName}
      src={src}
      pdf={pdf}
      className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left hover:bg-bg"
    >
      {!pdf && <img src={src} alt="" className="size-16 shrink-0 rounded-xl bg-bg object-cover" />}
      <span className="min-w-0 flex-1 break-all font-semibold">
        {file.fileName}
        <small className="block font-normal text-muted">
          {Math.ceil(file.sizeBytes / 1024)} KB
        </small>
      </span>
      <Eye size={17} className="mr-2 shrink-0 text-primary" />
    </AttachmentPreview>
  );
}
export function IssueView({ membershipId, project }: Props) {
  const { issueKey } = useParams();
  const [params, setParams] = useSearchParams();
  const selected = project ? params.get('issue') : issueKey;
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, [selected]);
  if (!selected) return null;
  const parsed = parseIssueKey(selected);
  const key = project ?? parsed?.projectKey;
  const creating = !!project && selected === 'new';
  const valid = key && (creating || parsed?.projectKey === key);
  const content = valid ? (
    <IssueContent
      key={membershipId + ':' + selected}
      membershipId={membershipId}
      projectKey={key}
      number={parsed?.number ?? 0}
      panel={!!project}
    />
  ) : (
    <p>Issue unavailable.</p>
  );
  if (!project) return content;
  const close = () => setParams({}, { replace: true });
  return (
    <dialog
      ref={dialog}
      aria-label={creating ? 'Create issue' : 'Issue details'}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className={
        creating
          ? 'm-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto overscroll-none rounded-[20px] border border-border bg-surface text-fg shadow-card backdrop:bg-black/50 motion-safe:animate-[arrive_180ms_ease-out]'
          : 'm-auto h-dvh max-h-none w-full max-w-6xl overflow-y-auto overscroll-none bg-surface text-fg shadow-card backdrop:bg-black/50 backdrop:backdrop-blur-sm md:my-auto md:h-[calc(100dvh-2rem)] md:w-[calc(100%-2rem)] md:rounded-[22px]'
      }
    >
      <div className="min-h-full [overflow-wrap:anywhere]">
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-surface px-4 py-2">
          <strong className="mr-auto flex items-center gap-3 text-primary">
            {creating ? (
              <>
                <span className="grid size-9 place-items-center rounded-xl bg-primary-soft">
                  <Plus size={19} />
                </span>
                <span className="text-lg font-bold text-fg">Create issue</span>
                <span className="text-xs">{key}</span>
              </>
            ) : (
              <>
                <SquareCheck size={18} />
                {selected}
              </>
            )}
          </strong>
          {parsed && (
            <Link
              to={'/issues/' + selected}
              className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold text-muted hover:text-primary"
            >
              <Expand size={16} />
              Full page
            </Link>
          )}
          <Button variant="ghost" aria-label="Close issue" onClick={close}>
            <X size={18} />
          </Button>
        </div>
        {content}
      </div>
    </dialog>
  );
}

function IssueContent({
  membershipId,
  projectKey,
  number,
  panel,
}: {
  membershipId: string;
  projectKey: string;
  number: number;
  panel: boolean;
}) {
  const base = '/api/issues/' + membershipId + '/' + projectKey + '/' + number;
  const cache = useQueryClient();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ['issue', base],
    queryFn: () => api<IssuePageData>(base),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 0,
  });
  const { celebrate, badge } = useCompletion();
  const viewers = useIssueViewers(query.data?.issue?.id, membershipId);
  const [editing, setEditing] = useState(false);
  const [handingOff, setHandingOff] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [comment, setComment] = useState('');
  const feed = useRef<HTMLDivElement>(null);
  const [deletion, setDeletion] = useState<{ id: string; name: string; version: number } | null>(
    null,
  );
  const [linking, setLinking] = useState(false);
  const [history, setHistory] = useState(false);
  const board = '/projects/' + projectKey + '/board';
  const href = (key: string) => (panel ? '?issue=' + key : '/issues/' + key);
  const label = (n: number) => projectKey + '-' + n;
  async function save(command: unknown) {
    if (busy) return;
    const parsed = issueCommand.safeParse(command);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the fields.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await api<{ key: string }>(base, {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['session'] }),
        cache.invalidateQueries({ queryKey: ['issue'] }),
      ]);
      if (
        parsed.data.action === 'status' &&
        query.data?.issue?.status.category !== 'done' &&
        cache.getQueryData<IssuePageData>(['issue', base])?.issue?.status.category === 'done'
      )
        celebrate(result.key);
      if (parsed.data.action === 'handoff') {
        setHandingOff(false);
        setHistory(false);
      }
      if (parsed.data.action === 'link') setLinking(false);
      if (parsed.data.action === 'comment' || parsed.data.action === 'handoff') {
        if (parsed.data.action === 'comment') setComment('');
        requestAnimationFrame(() => {
          if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
        });
      }
      setEditing(false);
      if (parsed.data.action === 'create') navigate(href(result.key), { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save changes.');
    } finally {
      setBusy(false);
    }
  }
  if (query.isError)
    return (
      <div className="p-6" role="alert">
        Issue unavailable. Check the link and active company.{' '}
        <Button variant="ghost" onClick={() => query.refetch()}>
          Retry
        </Button>
      </div>
    );
  if (!query.data)
    return (
      <p className="p-6" role="status">
        Loading issue…
      </p>
    );
  const data = query.data;
  const i = data.issue;
  const latestStatus = i?.activities.find((a) => a.field === 'status' && a.fromValue && a.toValue);
  const { editable, people, options } = data;
  const assignee = people.find((p) => p.id === i?.assigneeId);
  const parent = options.find((p) => p.id === i?.parentId);
  const other = options.filter((p) => p.id !== i?.id);
  async function download(file: Detail['attachments'][number]) {
    try {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await fileBlob(base, file.id));
      link.download = file.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch {
      setError('Download unavailable. Try again.');
    }
  }
  function upload(file: File) {
    if (!/\.(png|jpe?g|pdf)$/i.test(file.name)) {
      setError('Choose a PNG, JPEG or PDF file.');
      return;
    }
    if (file.size > 2097152 || !file.size) {
      setError('Choose a file up to 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setError('Could not read this file.');
    reader.onload = () =>
      save({
        action: 'attach',
        version: i?.version,
        name: file.name,
        content: String(reader.result).split(',')[1],
      });
    reader.readAsDataURL(file);
  }
  const show = (item: IssuePageData['options'][number]) => (
    <Link
      className="flex min-h-11 items-center gap-2 rounded-xl bg-bg px-3 py-2 hover:text-primary"
      to={href(label(item.number))}
    >
      {item.status.category === 'done' ? (
        <CheckCircle2 size={17} className="shrink-0 text-success" />
      ) : (
        <Circle size={17} className="shrink-0 text-muted" />
      )}
      <span className="shrink-0 text-xs text-muted">{label(item.number)}</span>
      {item.title}
    </Link>
  );
  return (
    <section
      className={
        panel
          ? editing
            ? 'flex min-h-[calc(100dvh-61px)] flex-col md:min-h-[calc(100dvh-93px)]'
            : 'space-y-4'
          : editing
            ? 'flex min-h-full flex-col bg-surface'
            : 'min-h-full bg-surface md:flex md:h-full md:flex-col'
      }
    >
      {badge}
      {!panel && (
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border px-5 text-sm text-muted sm:px-7">
          <Link
            className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary"
            to={board}
          >
            <ArrowLeft size={16} />
            {projectKey} board
          </Link>{' '}
          / {label(number)}
        </div>
      )}
      {error && (
        <div
          className="sticky top-16 z-10 flex items-center justify-between rounded-xl border border-danger bg-surface p-3 text-danger"
          role="alert"
        >
          {error}
          <Button variant="ghost" aria-label="Dismiss error" onClick={() => setError('')}>
            <X size={16} />
          </Button>
        </div>
      )}
      {editing || !i ? (
        editable ? (
          <IssueForm
            data={data}
            busy={busy}
            save={save}
            cancel={() => (i ? setEditing(false) : navigate('.', { replace: true }))}
          />
        ) : (
          <p>You have read-only access.</p>
        )
      ) : (
        <div
          className={`issue-workspace grid md:grid-cols-[minmax(0,1.5fr)_minmax(314px,1fr)] ${panel ? 'md:min-h-[calc(100dvh-93px)]' : 'md:min-h-0 md:flex-1 md:grid-rows-[minmax(0,1fr)]'}`}
        >
          <div
            className={`min-w-0 px-5 sm:px-7 ${panel ? '' : 'md:overflow-y-auto md:overscroll-contain'}`}
          >
            <header
              className={
                panel
                  ? 'space-y-4 border-b border-border py-5'
                  : 'space-y-3 border-b border-border py-3'
              }
            >
              <div className="flex flex-wrap items-center gap-1">
                <Select
                  wrapperClassName="[&>svg]:text-fg"
                  aria-label="Status"
                  className={
                    'min-h-11 rounded-full px-4 font-bold ' +
                    statusColors[data.statuses.find((s) => s.id === i.statusId)?.color ?? 'slate']
                  }
                  value={i.statusId}
                  disabled={!editable || busy}
                  onChange={(e) =>
                    save({ action: 'status', version: i.version, statusId: e.target.value })
                  }
                >
                  {data.statuses.map((s) => (
                    <option
                      key={s.id}
                      value={s.id}
                      disabled={i.handedOff && !i.mine && s.category === 'done'}
                    >
                      {s.name}
                    </option>
                  ))}
                </Select>
                <div className="ml-auto flex items-center gap-1">
                  <IssueViewers names={viewers} />
                  {editable && (
                    <Button
                      variant="ghost"
                      className="bg-primary px-4 text-primary-fg hover:bg-primary/90"
                      onClick={() => {
                        setHandingOff(false);
                        setEditing(true);
                      }}
                    >
                      <Pencil size={15} />
                      Edit
                    </Button>
                  )}
                </div>
              </div>
              {parent && show(parent)}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="min-w-0 flex-1 basis-56 text-2xl font-extrabold tracking-tight sm:text-[28px] sm:leading-9">
                  {i.title}
                </h1>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-2 rounded-md bg-blue/15 px-2.5 py-1 text-xs font-bold capitalize text-sky-ink">
                  <SquareCheck size={15} />
                  {i.type}
                </span>
                {i.storyPoints !== null && <span className={pill}>{i.storyPoints} points</span>}
                {i.labels.map((l) => (
                  <span
                    key={l}
                    className="rounded-full bg-success/10 px-2.5 py-1 font-semibold text-success"
                  >
                    {l}
                  </span>
                ))}
              </div>

              <div
                role="status"
                className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted empty:hidden"
              >
                {latestStatus && (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <History size={15} className="text-primary" />
                    {latestStatus.actor.name} changed status
                    <strong className="text-fg">{latestStatus.fromValue}</strong>
                    <span aria-label="to">→</span>
                    <strong className="text-primary">{latestStatus.toValue}</strong>
                    <time dateTime={latestStatus.createdAt}>· {time(latestStatus.createdAt)}</time>
                  </span>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 pt-1 [&_dt]:text-xs [&_dt]:font-semibold [&_dt]:text-muted [&_dd]:flex [&_dd]:min-h-7 [&_dd]:items-center [&_dd]:gap-2 [&_dd]:font-semibold [&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:gap-x-2 [&_dt]:w-16">
                <div>
                  <dt>Assignee</dt>
                  <dd>
                    {assignee && <Avatar name={assignee.name} size={26} />}
                    {assignee?.name ?? 'Unassigned'}
                    {editable && (i.mine || i.handoffRecipients.length > 0) && (
                      <button
                        type="button"
                        aria-expanded={handingOff}
                        disabled={busy}
                        onClick={() => setHandingOff(!handingOff)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary-soft px-2 text-xs font-bold text-primary hover:underline"
                      >
                        <UserRoundCheck size={15} />
                        Hand off
                      </button>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Priority</dt>
                  <dd className="capitalize">
                    <Flag
                      size={16}
                      className={
                        i.priority.startsWith('high')
                          ? 'text-rose-ink'
                          : i.priority === 'medium'
                            ? 'text-amber-ink'
                            : 'text-sky-ink'
                      }
                    />
                    {i.priority}
                  </dd>
                </div>
                <div>
                  <dt>Due date</dt>
                  <dd>
                    <CalendarDays size={16} className="text-primary" />
                    {i.dueDate ? date(i.dueDate.slice(0, 10) + 'T12:00') : 'No due date'}
                  </dd>
                </div>
                <div>
                  <dt>Reporter</dt>
                  <dd>
                    <Avatar name={i.reporter.name} size={26} />
                    {i.reporter.name}
                  </dd>
                </div>
              </dl>
              {handingOff && editable && (i.mine || i.handoffRecipients.length > 0) ? (
                <Handoff
                  key={i.version}
                  issue={i}
                  statuses={data.statuses}
                  busy={busy}
                  cancel={() => setHandingOff(false)}
                  save={save}
                />
              ) : (
                i.handedOff &&
                i.status.category !== 'done' && (
                  <p
                    role="status"
                    className="rounded-xl bg-primary-soft px-3 py-2 text-sm text-primary"
                  >
                    {i.mine
                      ? 'This issue was handed to you. Complete it when ready or hand it on.'
                      : 'Only ' +
                        (assignee?.name ?? 'the current assignee') +
                        ' can mark this issue as done.'}
                  </p>
                )
              )}
            </header>
            <div className={`divide-y divide-border/70 ${panel ? '[&>div]:py-3' : '[&>div]:py-2'}`}>
              <div>
                <h2 className={heading}>
                  <AlignLeft size={18} className="text-primary" />
                  Description
                </h2>
                <p className="mt-2 whitespace-pre-wrap leading-6 text-muted">
                  {i.description || 'No description yet.'}
                </p>
              </div>

              {i.type !== 'subtask' && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className={heading}>
                      <ListChecks size={18} className="text-success" />
                      Subtasks{' '}
                      {i.children.length > 0 && (
                        <span className="text-xs text-muted">
                          {i.children.filter((c) => c.status.category === 'done').length}/
                          {i.children.length}
                        </span>
                      )}
                    </h2>
                    {editable && (
                      <Link
                        className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-primary hover:underline"
                        to={board + '?issue=new&parent=' + i.id}
                      >
                        <Plus size={16} />
                        Add subtask
                      </Link>
                    )}
                  </div>
                  {i.children.map((c) => (
                    <div key={c.id}>{show(c)}</div>
                  ))}
                </div>
              )}
              {(i.links.length > 0 || (editable && other.length > 0)) && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className={heading}>
                      <Link2 size={18} className="text-sky-ink" />
                      Linked issues
                    </h2>
                    {editable && other.length > 0 && (
                      <Button
                        variant="ghost"
                        aria-expanded={linking}
                        className="px-0 text-primary"
                        onClick={() => setLinking(!linking)}
                      >
                        {linking ? <X size={16} /> : <Plus size={16} />}
                        {linking ? 'Cancel' : 'Link issue'}
                      </Button>
                    )}
                  </div>
                  {!linking && !i.links.length && (
                    <p className="text-sm text-muted">
                      Connect related work, show what’s blocking another issue, or flag a duplicate.
                    </p>
                  )}
                  {i.links.map((l, n) => (
                    <div key={n} className="space-y-1">
                      <p className="text-sm text-muted">
                        <strong>{label(i.number)}</strong>{' '}
                        {l.type === 'blocked by' || l.type === 'duplicated by' ? 'is ' : ''}
                        {l.type} <strong>{label(l.other.number)}</strong>
                      </p>
                      {show(l.other)}
                    </div>
                  ))}
                  {linking && editable && other.length > 0 && (
                    <LinkIssue issue={i} options={other} label={label} busy={busy} save={save} />
                  )}
                </div>
              )}
              <div
                className="space-y-3"
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes('Files')) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = editable && !busy ? 'copy' : 'none';
                  setDragging(editable && !busy);
                }}
                onDragLeave={(event) => {
                  if (
                    event.relatedTarget instanceof Node &&
                    event.currentTarget.contains(event.relatedTarget)
                  )
                    return;
                  setDragging(false);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  if (!editable || busy) return;
                  const files = event.dataTransfer.files;
                  if (files.length !== 1) {
                    setError('Drop one file at a time.');
                    return;
                  }
                  upload(files[0]!);
                }}
              >
                <h2 className={heading}>
                  <Paperclip size={18} className="text-amber-ink" />
                  Attachments
                  {i.attachments.length > 0 && (
                    <span className="rounded-full bg-surface-2 px-2 text-xs text-muted">
                      {i.attachments.length}
                    </span>
                  )}
                </h2>
                {editable && (
                  <label
                    className={`flex cursor-pointer flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-xl border border-dashed px-3 py-3 text-sm transition-colors ${dragging ? 'border-primary bg-primary-soft' : 'border-border bg-bg/50 hover:border-primary'}`}
                  >
                    <CloudUpload size={18} className="text-primary" />
                    <span>
                      {dragging ? (
                        'Drop to upload'
                      ) : (
                        <>
                          Drop a file or <strong className="text-primary">browse</strong>
                        </>
                      )}
                    </span>
                    <span className="text-xs text-muted">PNG, JPEG or PDF · Up to 2 MB</span>
                    <input
                      type="file"
                      disabled={busy}
                      className="sr-only"
                      accept=".png,.jpg,.jpeg,.pdf"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) upload(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
                {deletion && (
                  <ConfirmDialog
                    icon={Trash2}
                    title="Delete attachment?"
                    destructive
                    action="Delete attachment"
                    onCancel={() => setDeletion(null)}
                    onConfirm={() => {
                      setDeletion(null);
                      void save({
                        action: 'deleteAttachment',
                        attachmentId: deletion.id,
                        version: deletion.version,
                      });
                    }}
                  >
                    Permanently delete <strong className="text-fg">{deletion.name}</strong> from{' '}
                    {label(i.number)}? This cannot be undone.
                  </ConfirmDialog>
                )}
                {i.attachments.map((a) => (
                  <div key={a.id} className="flex items-center rounded-xl border border-border p-1">
                    <Attachment base={base} file={a} />
                    <Button
                      variant="ghost"
                      className="size-11 px-0 text-primary"
                      aria-label={'Download ' + a.fileName}
                      title="Download attachment"
                      onClick={() => download(a)}
                    >
                      <Download size={17} />
                    </Button>
                    {a.canDelete && (
                      <Button
                        variant="ghost"
                        disabled={busy}
                        className="size-11 px-0 text-danger hover:bg-danger/10"
                        aria-label={'Delete ' + a.fileName}
                        title="Delete attachment"
                        onClick={() =>
                          setDeletion({ id: a.id, name: a.fileName, version: i.version })
                        }
                      >
                        <Trash2 size={17} />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
                <span>Created {date(i.createdAt)}</span>
                <span>Updated {time(i.updatedAt)}</span>
              </div>
            </div>
          </div>
          <aside
            className={`flex max-h-[max(26rem,calc(100dvh-8rem))] min-w-0 flex-col gap-4 border-t border-border bg-bg/50 p-4 sm:p-5 md:border-l md:border-t-0 ${panel ? 'md:sticky md:min-h-[27rem] md:[contain:size] md:top-[61px] md:max-h-[max(27rem,calc(100dvh-93px))]' : 'md:min-h-0 md:max-h-none md:overflow-y-auto'}`}
          >
            <div className="grid grid-cols-2 rounded-xl bg-surface-2 p-1">
              <Button
                variant="ghost"
                className="gap-1.5 rounded-lg px-1 text-[13px] text-muted aria-pressed:bg-surface aria-pressed:text-primary aria-pressed:shadow-card"
                aria-pressed={!history}
                onClick={() => setHistory(false)}
              >
                <MessageCircle size={16} />
                Comments ({i.comments.length})
              </Button>
              <Button
                variant="ghost"
                className="gap-1.5 rounded-lg px-1 text-[13px] text-muted aria-pressed:bg-surface aria-pressed:text-primary aria-pressed:shadow-card"
                aria-pressed={history}
                onClick={() => setHistory(true)}
              >
                <History size={16} />
                History ({i.activities.length})
              </Button>
            </div>
            <div
              key={history ? 'history' : 'comments'}
              ref={feed}
              role="region"
              aria-label={history ? 'Issue history' : 'Issue comments'}
              tabIndex={0}
              className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-1 [scrollbar-width:thin]"
            >
              {history ? (
                i.activities.length ? (
                  i.activities.map((a) => (
                    <div
                      key={a.id}
                      className="relative flex gap-3 pb-5 before:absolute before:bottom-0 before:left-4 before:top-8 before:w-px before:bg-border last:before:hidden"
                    >
                      <Avatar name={a.actor.name} size={32} />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                          <strong>{a.actor.name}</strong>
                          <time dateTime={a.createdAt} className="text-[11px] text-muted">
                            {time(a.createdAt)}
                          </time>
                        </div>
                        <p className="text-sm text-muted">{a.type}</p>
                        {a.field === 'status' ? (
                          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-bold">
                            <span className="rounded-md bg-surface-2 px-2 py-1 text-muted">
                              {a.fromValue}
                            </span>
                            <ArrowRight size={13} className="text-muted" />
                            <span className="rounded-md bg-primary-soft px-2 py-1 text-primary">
                              {a.toValue}
                            </span>
                          </div>
                        ) : (
                          <p className="text-xs">
                            {a.field} {a.fromValue} {a.toValue && '→ ' + a.toValue}
                          </p>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p>No activity yet.</p>
                )
              ) : (
                <>
                  {!i.comments.length && (
                    <div className="flex h-full min-h-28 flex-col items-center justify-center gap-3 text-muted">
                      <span className="grid size-12 place-items-center rounded-full bg-primary-soft text-primary">
                        <MessageCircle size={22} />
                      </span>
                      <p className="font-semibold">No comments yet</p>
                    </div>
                  )}
                  {i.comments.map((c) => (
                    <CommentBubble key={c.id} comment={c} people={people} />
                  ))}
                </>
              )}
            </div>
            {!history && editable && (
              <CommentComposer
                people={people}
                value={comment}
                onChange={setComment}
                busy={busy}
                send={() => void save({ action: 'comment', version: i.version, body: comment })}
              />
            )}
          </aside>
        </div>
      )}
    </section>
  );
}

function Handoff({
  issue,
  statuses,
  busy,
  cancel,
  save,
}: {
  issue: Detail;
  statuses: IssuePageData['statuses'];
  busy: boolean;
  cancel: () => void;
  save: (command: unknown) => void;
}) {
  const available = statuses.filter((s) => s.category !== 'done');
  const [recipient, setRecipient] = useState('');
  const [note, setNote] = useState('');
  const nextPerson = issue.handoffRecipients.find((person) => person.id === recipient);
  const instructions = nextPerson ? handoffNote(note, nextPerson.name) : '';
  const [status, setStatus] = useState(issue.status.category === 'done' ? '' : issue.statusId);
  return (
    <form
      className="space-y-3 rounded-xl border border-border bg-surface-2 p-4 text-sm motion-safe:animate-[arrive_160ms_ease-out]"
      onSubmit={(event) => {
        event.preventDefault();
        save({
          action: 'handoff',
          note,
          version: issue.version,
          assigneeId: recipient,
          statusId: status,
        });
      }}
    >
      <h2 className="font-bold">Hand off to a teammate</h2>
      {!issue.handoffRecipients.length ? (
        <p>Add another project member with permission to work on issues first.</p>
      ) : (
        <>
          <p className="text-muted">
            Choose who takes over. Only that person can mark the issue done or hand it on again.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="min-w-0 space-y-1 font-semibold">
              Next assignee
              <Select
                className={field}
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                required
                disabled={busy}
              >
                <option value="">Choose a teammate</option>
                {issue.handoffRecipients.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="min-w-0 space-y-1 font-semibold">
              Next status
              <Select
                className={field}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                required
                disabled={busy}
              >
                {issue.status.category === 'done' && (
                  <option value="">Choose an open status</option>
                )}
                {available.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.id === issue.statusId ? ' (current)' : ''}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <div className="space-y-1 font-semibold">
            <label htmlFor="handoff-note">Handoff comment (required)</label>
            <span className="block rounded-xl border border-border bg-surface p-3">
              {nextPerson && (
                <span className="mb-1 block break-words text-sky-ink">@{nextPerson.name}</span>
              )}
              <textarea
                id="handoff-note"
                aria-describedby="handoff-hint"
                className="block min-h-20 w-full resize-y bg-transparent font-normal"
                placeholder="Explain the issue or what to do next…"
                rows={3}
                required
                disabled={busy}
                maxLength={10000 - (nextPerson?.name.length ?? 0) - 2}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </span>
            <span id="handoff-hint" className="block text-xs font-normal text-muted">
              Waymark will post your comment and mention the selected teammate.
            </span>
          </div>
        </>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={cancel} disabled={busy}>
          Cancel
        </Button>
        {!!issue.handoffRecipients.length && (
          <Button type="submit" disabled={!instructions || !status || busy}>
            Confirm handoff
          </Button>
        )}
      </div>
    </form>
  );
}

function IssueForm({
  data,
  busy,
  save,
  cancel,
}: {
  data: IssuePageData;
  busy: boolean;
  save: (command: unknown) => void;
  cancel: () => void;
}) {
  const [params] = useSearchParams();
  const i = data.issue;
  const [type, setType] = useState(i?.type ?? (params.has('parent') ? 'subtask' : 'task'));
  const [version] = useState(i?.version);
  const references = useIssueImages(busy);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (references.reading) return;
    const form = new FormData(e.currentTarget);
    const fields = {
      title: form.get('title'),
      description: form.get('description'),
      type,
      priority: form.get('priority'),
      assigneeId: i?.handedOff ? i.assigneeId : form.get('assigneeId') || null,
      dueDate: form.get('dueDate') || null,
      storyPoints: form.get('points') ? Number(form.get('points')) : null,
      parentId: form.get('parentId') || null,
    };
    const labels = String(form.get('labels'))
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    save({
      action: i ? 'edit' : 'create',
      fields: i ? { ...fields, version } : { ...fields, projectId: data.projectId },
      labels,
      ...(references.images.length ? { images: references.images } : {}),
    });
  }
  return (
    <form
      onPaste={references.paste}
      onSubmit={submit}
      className={i ? 'flex flex-1 flex-col' : undefined}
    >
      <div
        className={
          i
            ? 'grid flex-1 content-start gap-4 p-5 sm:grid-cols-2 sm:px-7 lg:grid-cols-4 [&>label]:min-w-0 [&>label]:space-y-1 [&>label]:text-sm [&>label]:font-semibold [&_input]:font-normal [&_select]:font-normal [&_textarea]:font-normal'
            : 'grid gap-3 p-4 sm:grid-cols-2 sm:px-6 sm:pt-5'
        }
      >
        {i && (
          <h1 className="col-span-full flex items-center gap-2 text-xl font-bold">
            <Pencil size={18} className="text-primary" />
            Edit issue
          </h1>
        )}
        <label className="col-span-full">
          Title
          <input name="title" required maxLength={200} defaultValue={i?.title} className={field} />
        </label>
        <label className={i && type !== 'subtask' ? 'lg:col-span-2' : undefined}>
          Type
          <Select className={field} value={type} onChange={(e) => setType(e.target.value)}>
            {issueTypeSchema.options.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </label>
        <label className={i && type !== 'subtask' ? 'lg:col-span-2' : undefined}>
          Priority
          <Select className={field} name="priority" defaultValue={i?.priority ?? 'medium'}>
            {prioritySchema.options.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </label>
        {type === 'subtask' && (
          <label className="sm:col-span-2">
            Parent issue
            <Select
              className={field}
              name="parentId"
              required
              defaultValue={i?.parentId ?? params.get('parent') ?? ''}
            >
              <option value="">Select parent</option>
              {data.options
                .filter((o) => o.type !== 'subtask' && o.id !== i?.id)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    #{o.number} · {o.title}
                  </option>
                ))}
            </Select>
          </label>
        )}
        <label className="col-span-full">
          Description
          <textarea
            name="description"
            maxLength={20000}
            rows={i ? 4 : 3}
            className={field}
            defaultValue={i?.description ?? ''}
          />
        </label>
        {references.picker}
        <label>
          Assignee
          <Select
            disabled={i?.handedOff}
            className={field}
            name="assigneeId"
            defaultValue={i?.assigneeId ?? ''}
          >
            <option value="">Unassigned</option>
            {data.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Due date
          <input
            className={field}
            name="dueDate"
            type="date"
            defaultValue={i?.dueDate?.slice(0, 10)}
          />
        </label>
        <label>
          Story points
          <input
            name="points"
            type="number"
            min={0}
            max={100}
            defaultValue={i?.storyPoints ?? ''}
            className={field}
          />
        </label>
        <label>
          Labels
          <input
            className={field}
            name="labels"
            placeholder="Separate with commas"
            defaultValue={i?.labels.join(', ')}
          />
        </label>
      </div>
      <div
        className={
          i
            ? 'sticky bottom-0 z-10 flex justify-end gap-2 border-t border-border bg-surface px-5 py-3 sm:px-7'
            : 'sticky bottom-0 z-10 flex justify-end gap-2 border-t border-border bg-surface p-4 sm:px-6'
        }
      >
        <Button variant="ghost" onClick={cancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || references.reading}>
          {i ? 'Save changes' : 'Create issue'}
        </Button>
      </div>
    </form>
  );
}

function useIssueViewers(issueId: string | undefined, membershipId: string) {
  const cache = useQueryClient();
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    if (!issueId) return;
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(API_URL, {
      auth: { issueId, membershipId },
      withCredentials: true,
      autoConnect: false,
      forceNew: true,
      transports: ['websocket'],
    });
    const changes = watchChanges(socket, cache);
    socket.on('connect', changes.refresh);
    socket.on('issue.viewers', setNames);
    socket.on('disconnect', (reason) => {
      setNames([]);
      if (reason === 'io server disconnect') changes.refresh();
    });
    function leave() {
      socket.disconnect();
    }
    function sync() {
      if (document.hidden) leave();
      else socket.connect();
    }
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pagehide', leave);
    window.addEventListener('pageshow', sync);
    sync();
    return () => {
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('pageshow', sync);
      changes.stop();
      socket.removeAllListeners();
      leave();
    };
  }, [issueId, membershipId, cache]);
  return names;
}
function IssueViewers({ names }: { names: string[] }) {
  if (!names.length) return null;
  return (
    <span
      role="status"
      title={'Viewing now · ' + names.join(', ')}
      className="inline-flex items-center gap-2 px-2 text-xs font-semibold text-muted"
    >
      <Eye size={16} className="text-success" />
      {names.length} viewing
      <span className="hidden sm:inline-flex">
        <AvatarStack names={names} max={3} size={24} />
      </span>
    </span>
  );
}

const relationships = [
  {
    value: 'relates_to',
    label: 'Relates to',
    help: 'The issues cover connected work. Either can be finished first.',
  },
  {
    value: 'blocks',
    label: 'Blocks',
    help: 'Finish this issue first so the other one can be completed. Waymark won’t enforce this order.',
  },
  {
    value: 'duplicates',
    label: 'Duplicates',
    help: 'Both issues describe the same work. The other issue is the original.',
  },
] as const;

function LinkIssue({
  issue,
  options,
  label,
  busy,
  save,
}: {
  issue: Detail;
  options: IssuePageData['options'];
  label: (number: number) => string;
  busy: boolean;
  save: (command: unknown) => void;
}) {
  const [target, setTarget] = useState('');
  const [relation, setRelation] = useState<(typeof relationships)[number]>(relationships[0]);
  const selected = options.find((o) => o.id === target);
  return (
    <form
      className="space-y-4 rounded-card border border-border bg-bg/60 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (selected)
          save({
            action: 'link',
            version: issue.version,
            type: relation.value,
            target: selected.id,
          });
      }}
    >
      <label className="block font-semibold">
        Which issue do you want to link?
        <Select
          required
          className={field}
          wrapperClassName="mt-2"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        >
          <option value="">Choose another issue</option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {label(o.number)} · {o.title}
            </option>
          ))}
        </Select>
      </label>
      <fieldset className="space-y-1">
        <legend className="mb-2 font-semibold">
          How does {label(issue.number)} connect to{' '}
          {selected ? label(selected.number) : 'the other issue'}?
        </legend>
        {relationships.map((r) => (
          <label
            key={r.value}
            className="flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2 hover:bg-surface has-checked:bg-primary-soft"
          >
            <input
              type="radio"
              className="mt-1 size-4 shrink-0 accent-primary"
              name="relationship"
              checked={relation.value === r.value}
              onChange={() => setRelation(r)}
            />
            <span>
              <strong className="block">{r.label}</strong>
              <span className="text-sm text-muted">{r.help}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p aria-live="polite" className="text-sm leading-6 empty:hidden">
        {selected && (
          <>
            <strong>
              {label(issue.number)} · {issue.title}
            </strong>{' '}
            <span className="font-bold text-primary">{relation.label.toLowerCase()}</span>{' '}
            <strong>
              {label(selected.number)} · {selected.title}
            </strong>
          </>
        )}
      </p>
      <Button type="submit" disabled={busy || !selected}>
        Save link
      </Button>
    </form>
  );
}
