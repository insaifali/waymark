import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowLeft,
  MessagesSquare,
  Paperclip,
  Download,
  FileText,
  Search,
  Send,
  Check,
  CheckCheck,
  Reply,
  Pencil,
  Trash2,
  X,
  Users,
  Ellipsis,
  ArrowDown,
  Clock,
} from 'lucide-react';
import {
  atLeast,
  canDeleteForEveryone,
  canEditMessage,
  tickState,
  tokenizeChatBody,
  normaliseChatBody,
} from '@waymark/core';
import type { ChatPerson, ChatRow, WorkspaceProject } from '@waymark/shared';
import { api, API_URL } from '../lib/api';
import { useChat } from '../lib/useChat';
import { AttachmentPreview } from '../components/AttachmentPreview';
import { Avatar, AvatarStack } from '../components/Avatar';
import { Button } from '../components/ui/button';
import { ConfirmDialog } from '../components/ConfirmDialog';

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
function Body({ body, people }: { body: string; people: ChatPerson[] }) {
  return (
    <p className="whitespace-pre-wrap text-[15px] leading-6 [overflow-wrap:anywhere]">
      {tokenizeChatBody(body, people).map((token, i) => {
        if (token.type === 'mention')
          return (
            <strong key={i} className="text-sky-ink">
              {token.value}
            </strong>
          );
        if (token.type === 'issue')
          return (
            <Link
              key={i}
              to={'/issues/' + token.value}
              className="font-bold text-primary underline"
            >
              {token.value}
            </Link>
          );
        if (token.type === 'link')
          return (
            <a
              key={i}
              href={token.value}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="text-sky-ink underline"
            >
              {token.value}
            </a>
          );
        return token.value;
      })}
    </p>
  );
}
function Person({ name, online }: { name: string; online: boolean }) {
  return (
    <span className="relative inline-flex shrink-0">
      <Avatar name={name} size={32} />
      {online && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 size-2.5 rounded-full bg-green ring-2 ring-surface"
        />
      )}
    </span>
  );
}
type Action = 'reply' | 'edit' | 'delete';
function Bubble({
  m,
  people,
  me,
  online,
  act,
  expanded,
  toggle,
}: {
  m: ChatRow;
  people: ChatPerson[];
  me: string;
  online: string[];
  act: (action: Action) => void;
  expanded: boolean;
  toggle: () => void;
}) {
  const attachment = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const fileUrl =
    m.fileName && !m.deletedAt ? API_URL + '/api/chat/' + m.channelId + '/' + m.id + '/file' : '';
  const pdf = /[.]pdf$/i.test(m.fileName ?? '');
  useLayoutEffect(() => {
    if (expanded) actions.current?.scrollIntoView({ block: 'nearest' });
  }, [expanded]);
  useEffect(() => {
    const node = attachment.current;
    if (!node || !fileUrl) return;
    const controller = new AbortController();
    let url: string | undefined;
    async function load() {
      try {
        const response = await fetch(fileUrl, {
          credentials: 'include',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        if (!['image/png', 'image/jpeg', 'application/pdf'].includes(blob.type)) throw new Error();
        url = URL.createObjectURL(blob);
        setSrc(url);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        void load();
      }
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [fileUrl, attempt]);
  if (!m.senderId)
    return (
      <p className="mx-auto w-fit rounded-xl bg-surface-2 px-3 py-2 text-center text-xs text-muted">
        {m.body}
      </p>
    );
  const mine = m.senderId === me;
  const name =
    m.sender?.name ??
    people.find((person) => person.userId === m.senderId)?.name ??
    'Former member';
  const others = people.filter((p) => p.userId !== me);
  const seen = others.filter((p) => atLeast(p.read, m));
  const tick = tickState(
    others.length,
    others.filter((p) => atLeast(p.delivered, m)).length,
    seen.length,
  );
  const own = {
    senderId: m.senderId,
    createdAt: new Date(m.createdAt),
    deletedAt: m.deletedAt ? new Date(m.deletedAt) : null,
  };
  return (
    <div className={'flex items-start gap-2 ' + (mine ? 'flex-row-reverse' : '')}>
      {!mine && <Person name={name} online={online.includes(m.senderId)} />}
      <article
        data-mine={mine}
        className={`chat-bubble relative min-w-0 max-w-[85%] rounded-[19px] border border-border bg-surface py-2.5 pl-4 pr-11 shadow-sm sm:max-w-[74%] ${mine ? 'rounded-tr-[5px]' : 'rounded-tl-[5px]'}`}
      >
        {!mine && <p className="mb-1 text-[13px] font-extrabold text-primary">{name}</p>}
        {m.deletedAt ? (
          <p className="text-sm italic text-muted">Message deleted</p>
        ) : (
          <>
            {m.replyTo && (
              <blockquote className="mb-2 max-w-md rounded-lg border-l-4 border-primary bg-bg/60 px-3 py-2 text-sm">
                <strong className="text-xs text-primary">
                  {m.replyTo.sender?.name ?? 'Project'}
                </strong>
                <p className="line-clamp-2 text-muted">
                  {m.replyTo.deletedAt ? 'Message deleted' : m.replyTo.body}
                </p>
              </blockquote>
            )}
            {m.fileName && (
              <div
                ref={attachment}
                className="my-1 w-64 max-w-full overflow-hidden rounded-xl border border-border bg-bg"
              >
                {src ? (
                  <AttachmentPreview
                    name={m.fileName}
                    src={src}
                    pdf={pdf}
                    className="block w-full text-left hover:bg-primary-soft"
                  >
                    {!pdf && (
                      <img
                        src={src}
                        alt=""
                        className="h-40 w-full object-contain"
                        onError={() => {
                          setSrc('');
                          setFailed(true);
                        }}
                      />
                    )}
                    <span className="flex h-16 items-center gap-2 px-3">
                      {pdf && <FileText size={22} className="shrink-0 text-danger" />}
                      <span className="min-w-0">
                        <strong className="block truncate text-sm">{m.fileName}</strong>
                        <span className="text-xs text-muted">
                          {pdf ? 'PDF' : 'Image'} · {Math.ceil((m.fileSize ?? 0) / 1024)} KB · View
                        </span>
                      </span>
                    </span>
                  </AttachmentPreview>
                ) : (
                  <div
                    className={
                      'grid place-content-center px-3 text-center text-xs text-muted ' +
                      (pdf ? 'h-16' : 'h-56')
                    }
                  >
                    <span className="truncate">{m.fileName}</span>
                    {failed ? (
                      <button
                        type="button"
                        className="py-2 font-semibold text-primary"
                        onClick={() => {
                          setFailed(false);
                          setAttempt((value) => value + 1);
                        }}
                      >
                        Preview unavailable · Retry
                      </button>
                    ) : (
                      'Loading file…'
                    )}
                  </div>
                )}
              </div>
            )}
            {m.body !== m.fileName && <Body body={m.body} people={people} />}
            <button
              type="button"
              aria-label="Message options"
              aria-expanded={expanded}
              onClick={toggle}
              className="absolute right-0 top-0 grid size-11 place-items-center rounded-xl text-muted hover:text-primary"
            >
              <Ellipsis size={17} />
            </button>
          </>
        )}
        <div className="-mr-7 mt-1 flex items-center justify-end gap-1 text-[11px] text-muted">
          {m.editedAt && !m.deletedAt && 'Edited · '}
          <time dateTime={m.createdAt}>{time(m.createdAt)}</time>
          {mine && !m.deletedAt && (
            <span role="img" aria-label={tick} title={tick}>
              {tick === 'sent' ? (
                <Check size={16} />
              ) : (
                <CheckCheck size={16} className={tick === 'read' ? 'text-sky-ink' : ''} />
              )}
            </span>
          )}
        </div>
        {expanded && !m.deletedAt && (
          <div ref={actions} className="message-actions -mr-8 mt-2 border-t border-border pt-1">
            <div className="flex flex-wrap gap-1">
              <Button variant="ghost" className="px-2 text-xs" onClick={() => act('reply')}>
                <Reply size={14} />
                Reply
              </Button>
              {m.fileName && (
                <a
                  href={src || fileUrl}
                  download={m.fileName}
                  onClick={toggle}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-xs font-semibold hover:bg-surface-2"
                >
                  <Download size={14} /> Save to device
                </a>
              )}
              {canEditMessage(own, me, new Date()) && (
                <Button variant="ghost" className="px-2 text-xs" onClick={() => act('edit')}>
                  <Pencil size={14} />
                  Edit
                </Button>
              )}
              {canDeleteForEveryone(own, me, new Date()) && (
                <Button
                  variant="ghost"
                  className="px-2 text-xs text-danger"
                  onClick={() => act('delete')}
                >
                  <Trash2 size={14} />
                  Delete for everyone
                </Button>
              )}
            </div>
            {mine && (
              <p className="pb-1 text-xs text-muted">
                Seen by {seen.map((p) => p.name).join(', ') || 'no one yet'}
              </p>
            )}
          </div>
        )}
      </article>
    </div>
  );
}

export function ProjectChat({
  project,
  channelId,
  membership,
}: {
  project: WorkspaceProject;
  channelId: string;
  membership: string;
}) {
  const [search, setSearch] = useState(false),
    [term, setTerm] = useState(''),
    [input, setInput] = useState('');
  const [roster, setRoster] = useState(false);
  const [draft, setDraft] = useState('');
  const [cursor, setCursor] = useState(0);
  const [action, setAction] = useState<{ kind: Action; message: ChatRow } | null>(null);
  const [expanded, setExpanded] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ file: File; id: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  function selectFile(files: FileList | null) {
    if (!files?.length || busy) return;
    if (action?.kind === 'edit') return setError('Finish editing before attaching a file.');
    if (files.length !== 1) return setError('Attach one file at a time.');
    const file = files[0]!;
    if (!file.size || file.size > 2097152 || !/[.](png|jpe?g|pdf)$/i.test(file.name))
      return setError('Choose a PNG, JPEG or PDF up to 2 MB.');
    setError('');
    setPending({ file, id: crypto.randomUUID() });
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [away, setAway] = useState(false);
  const chat = useChat(channelId, membership, term);
  const { first, query, messages, online, latest, socket } = chat;
  const people = first?.people ?? [];
  const panel = useRef<HTMLElement>(null);
  const feed = useRef<HTMLDivElement>(null),
    composer = useRef<HTMLTextAreaElement>(null);
  const previousHeight = useRef(0);
  const initialUnread = useRef<string | null | undefined>(undefined);
  const pinned = useRef(true);
  const lastRead = useRef('');
  const [marker, setMarker] = useState<string | null>(null);
  const match = draft.slice(0, cursor).match(/(?:^|\s)@([\w.-]*)$/);
  const suggestions = match
    ? people
        .filter(
          (p) =>
            p.userId !== first?.me &&
            (p.name + ' ' + p.handle).toLowerCase().includes(match[1]!.toLowerCase()),
        )
        .slice(0, 6)
    : [];
  function choose(person: ChatPerson) {
    if (!match) return;
    const prefix = draft.slice(0, cursor - match[1]!.length - 1) + '@' + person.handle + ' ';
    setDraft(prefix + draft.slice(cursor));
    setCursor(prefix.length);
    requestAnimationFrame(() => {
      composer.current?.focus();
      composer.current?.setSelectionRange(prefix.length, prefix.length);
    });
  }
  function read() {
    if (socket && latest && pinned.current && !document.hidden && lastRead.current !== latest) {
      lastRead.current = latest;
      socket.emit('chat.read', { channelId, messageId: latest });
    }
  }
  function bottom() {
    const node = feed.current;
    if (node) node.scrollTop = node.scrollHeight;
    pinned.current = true;
    setAway(false);
    read();
  }
  useEffect(() => {
    const timer = setTimeout(() => setTerm(input.trim()), 250);
    return () => clearTimeout(timer);
  }, [input]);
  useLayoutEffect(() => {
    if (!first || term || initialUnread.current !== undefined) return;
    initialUnread.current = first.firstUnread;
    setMarker(first.firstUnread);
  }, [first, term]);
  useLayoutEffect(() => {
    const node = feed.current;
    if (!node) return;
    if (previousHeight.current && !query.isFetchingNextPage) {
      node.scrollTop += node.scrollHeight - previousHeight.current;
      previousHeight.current = 0;
    } else if (pinned.current) node.scrollTop = node.scrollHeight;
  }, [messages.length, latest, query.isFetchingNextPage, chat.queue.length, term]);
  useEffect(() => {
    if (!socket) lastRead.current = '';
    read();
    document.addEventListener('visibilitychange', read);
    return () => document.removeEventListener('visibilitychange', read);
  });
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    function fit() {
      const root = panel.current;
      if (root && viewport && window.innerWidth < 768) {
        root.style.height = viewport.height + 'px';
        root.style.top = viewport.offsetTop + 'px';
      } else if (root) {
        root.style.height = '';
        root.style.top = '';
      }
    }
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, []);
  function older() {
    const node = feed.current;
    if (!node || !query.hasNextPage || query.isFetching) return;
    previousHeight.current = node.scrollHeight;
    void query.fetchNextPage();
  }
  function cancel() {
    if (action?.kind === 'edit') setDraft('');
    setAction(null);
    setCursor(0);
  }
  function act(kind: Action, message: ChatRow) {
    setExpanded('');
    setError('');
    cancel();
    setAction({ kind, message });
    if (kind === 'edit') setDraft(message.body);
    if (kind !== 'delete') composer.current?.focus();
  }
  async function submit() {
    if (busy) return;
    const clean = normaliseChatBody(
      draft.trim() || (action?.kind !== 'edit' && pending ? pending.file.name : ''),
    );
    if (!clean.ok) {
      setError(clean.reason);
      return;
    }
    setError('');
    if (action?.kind === 'edit') {
      setBusy(true);
      try {
        await chat.change(action.message.id, clean.body);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not edit message.');
        return;
      } finally {
        setBusy(false);
      }
    } else {
      const replyToId = action?.kind === 'reply' ? action.message.id : null;
      if (pending) {
        setBusy(true);
        try {
          const content = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1]!);
            reader.onerror = () => reject(new Error('Could not read this file.'));
            reader.readAsDataURL(pending.file);
          });
          await api('/api/chat/' + channelId + '/files', {
            method: 'POST',
            body: JSON.stringify({
              name: pending.file.name,
              content,
              body: clean.body,
              clientMessageId: pending.id,
              replyToId,
            }),
          });
          setPending(null);
          void chat.refresh();
        } catch (e) {
          setError(
            e instanceof Error && !(e instanceof TypeError)
              ? e.message
              : 'Upload failed. Check your connection and send again.',
          );
          return;
        } finally {
          setBusy(false);
        }
      } else chat.send(clean.body, replyToId);
      setInput('');
      setTerm('');
      setSearch(false);
      pinned.current = true;
    }
    setAction(null);
    setDraft('');
    setCursor(0);
    requestAnimationFrame(() => composer.current?.focus());
  }
  const typing = people
    .filter((p) => p.userId !== first?.me && chat.typing.includes(p.userId))
    .map((p) => p.name);
  return (
    <section
      ref={panel}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        selectFile(e.dataTransfer.files);
      }}
      className="project-chat fixed inset-x-0 top-0 z-40 flex h-dvh min-h-0 flex-col bg-bg md:relative md:z-auto md:h-full"
    >
      {dragging && (
        <div className="chat-drop pointer-events-none absolute inset-3 z-50 grid place-content-center justify-items-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-surface/95 text-primary">
          <Paperclip />
          <strong>Drop a file to attach</strong>
          <span className="text-sm text-muted">PNG, JPEG or PDF · Up to 2 MB</span>
        </div>
      )}
      <header className="flex shrink-0 items-center gap-2 border-b border-border bg-surface px-2 py-3 sm:px-5">
        <Link
          className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-surface-2"
          aria-label="Back to board"
          to={'/projects/' + project.key + '/board'}
        >
          <ArrowLeft size={19} />
        </Link>
        <span className="chat-mark grid size-10 shrink-0 place-items-center rounded-2xl text-sm font-extrabold text-white sm:size-11">
          {project.key.slice(0, 3)}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-extrabold">{project.name}</h1>
          <p role="status" className="truncate text-xs font-medium text-muted">
            <span
              aria-hidden
              className={
                'mr-1.5 inline-block size-2 rounded-full ' + (socket ? 'bg-green' : 'bg-orange')
              }
            />
            {!socket
              ? 'Connecting…'
              : typing.length
                ? typing.join(', ') + (typing.length === 1 ? ' is typing…' : ' are typing…')
                : people.length +
                  (people.length === 1 ? ' member · ' : ' members · ') +
                  online.length +
                  ' online'}
          </p>
        </div>
        <div className="mr-2 hidden lg:block">
          <AvatarStack names={people.slice(0, 4).map((p) => p.name)} max={4} size={30} />
        </div>
        <Button
          aria-expanded={search}
          variant={search ? 'secondary' : 'ghost'}
          className="size-11 px-0 text-primary"
          aria-label="Search messages"
          onClick={() => {
            setSearch(!search);
            setInput('');
            setTerm('');
            setRoster(false);
            pinned.current = true;
          }}
        >
          <Search size={19} />
        </Button>
        <Button
          aria-expanded={roster}
          variant={roster ? 'secondary' : 'ghost'}
          className="size-11 px-0 text-success"
          aria-label="Team members"
          onClick={() => setRoster(!roster)}
        >
          <Users size={19} />
        </Button>
      </header>
      {search && (
        <div className="border-b border-border bg-surface p-3">
          <input
            aria-label="Search chat"
            placeholder="Search this conversation"
            maxLength={200}
            className="min-h-11 w-full rounded-xl bg-surface-2 px-4"
            value={input}
            onChange={(e) => {
              pinned.current = true;
              setInput(e.target.value);
            }}
          />
        </div>
      )}
      {roster && (
        <div className="max-h-[35%] overflow-y-auto border-b border-border bg-surface p-4">
          {people.map((p) => (
            <div className="flex items-center gap-2 py-2" key={p.userId}>
              <Person name={p.name} online={online.includes(p.userId)} />
              {p.name}
              <span className="text-sm text-muted">@{p.handle}</span>
            </div>
          ))}
        </div>
      )}
      <div
        ref={feed}
        role="log"
        aria-label="Project messages"
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 [overflow-anchor:none] sm:px-6"
        onScroll={(e) => {
          const n = e.currentTarget;
          pinned.current = n.scrollHeight - n.scrollTop - n.clientHeight < 55;
          setAway(!pinned.current);
          read();
          if (n.scrollTop < 70 && !pinned.current) older();
        }}
      >
        <div className="mx-auto max-w-4xl space-y-3">
          {query.hasNextPage && (
            <div className="text-center">
              <Button variant="ghost" onClick={older}>
                Load earlier messages
              </Button>
            </div>
          )}
          {query.isError ? (
            <Button onClick={() => void query.refetch()}>Couldn’t load chat. Retry</Button>
          ) : !first ? (
            <p>Loading chat…</p>
          ) : !messages.length ? (
            <div className="mx-auto grid max-w-md justify-items-center gap-3 py-10 text-center">
              <span className="chat-mark grid size-16 place-items-center rounded-[22px] text-white">
                <MessagesSquare size={30} />
              </span>
              <p className="text-lg font-extrabold">
                {term ? 'No matching messages.' : 'Start the conversation'}
              </p>
              <p className="text-sm text-muted">
                {term
                  ? 'Try a shorter phrase.'
                  : 'Send a message, share a file or type @ to mention someone on the team.'}
              </p>
            </div>
          ) : null}
          {messages.map((m, i) => (
            <div key={m.id}>
              {(!i || day(messages[i - 1]!.createdAt) !== day(m.createdAt)) && (
                <div className="my-4 flex items-center justify-center gap-3 before:h-px before:max-w-24 before:flex-1 before:bg-border after:h-px after:max-w-24 after:flex-1 after:bg-border">
                  <span className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-bold text-muted shadow-sm">
                    {day(m.createdAt)}
                  </span>
                </div>
              )}
              {marker === m.id && !term && (
                <div className="my-4 flex items-center gap-2 text-xs font-bold text-primary before:h-px before:flex-1 before:bg-primary/40 after:h-px after:flex-1 after:bg-primary/40">
                  New messages
                </div>
              )}
              <Bubble
                m={m}
                people={people}
                me={first!.me}
                online={online}
                expanded={expanded === m.id}
                toggle={() => setExpanded(expanded === m.id ? '' : m.id)}
                act={(kind) => act(kind, m)}
              />
            </div>
          ))}
          {!term &&
            chat.queue.map((m) => (
              <div
                key={m.clientMessageId}
                className="ml-auto max-w-[80%] w-fit rounded-xl bg-primary-soft p-3"
              >
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <span className="flex items-center justify-end gap-1 text-xs text-muted">
                  <Clock size={13} />
                  {socket ? 'Pending' : 'Queued offline'}
                </span>
              </div>
            ))}
        </div>
      </div>
      <footer className="relative shrink-0 px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {away && (
          <button
            aria-label="Jump to latest"
            className="absolute bottom-full right-5 mb-3 grid size-11 place-items-center rounded-full bg-primary text-primary-fg shadow-card"
            onClick={bottom}
          >
            <ArrowDown size={19} />
          </button>
        )}
        <div className="relative mx-auto max-w-4xl">
          {chat.failed && (
            <div role="alert">
              {chat.failed}
              <Button variant="ghost" onClick={chat.retry}>
                Retry
              </Button>
              <Button variant="ghost" onClick={chat.discard}>
                Discard
              </Button>
            </div>
          )}
          {error && (
            <div role="alert" className="flex items-center justify-between text-danger">
              {error}
              <Button variant="ghost" aria-label="Dismiss" onClick={() => setError('')}>
                <X size={16} />
              </Button>
            </div>
          )}
          {action && action.kind !== 'delete' && (
            <div className="mb-2 flex items-center justify-between rounded-xl border-l-4 border-primary bg-surface-2 pl-3 text-sm">
              <div className="min-w-0">
                <strong>
                  {action.kind === 'edit'
                    ? 'Editing message'
                    : 'Reply to ' + action.message.sender?.name}
                </strong>
                <p className="truncate">{action.message.body}</p>
              </div>
              <Button variant="ghost" aria-label="Cancel" onClick={cancel}>
                <X size={16} />
              </Button>
            </div>
          )}
          {suggestions.length > 0 && (
            <div className="mention-menu absolute inset-x-3 bottom-full z-10 max-h-48 overflow-y-auto rounded-card border border-border bg-surface p-2 shadow-card">
              {suggestions.map((p) => (
                <button
                  key={p.userId}
                  onClick={() => choose(p)}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left hover:bg-surface-2"
                >
                  <Person name={p.name} online={online.includes(p.userId)} />
                  {p.name} <span className="text-xs text-muted">@{p.handle}</span>
                </button>
              ))}
            </div>
          )}
          {pending && action?.kind !== 'edit' && (
            <div
              className="mb-2 flex items-center gap-3 rounded-xl bg-surface-2 px-3 text-sm"
              role="status"
            >
              <Paperclip size={17} className="text-primary" />
              <span className="min-w-0 flex-1 truncate font-semibold">{pending.file.name}</span>
              <span className="text-xs text-muted">
                {busy ? 'Sending…' : Math.ceil(pending.file.size / 1024) + ' KB'}
              </span>
              <button
                type="button"
                disabled={busy}
                aria-label="Remove attachment"
                className="grid size-11 place-items-center"
                onClick={() => setPending(null)}
              >
                <X size={17} />
              </button>
            </div>
          )}
          <form
            className="chat-composer flex items-end gap-1 rounded-[22px] border border-border bg-surface p-1.5 shadow-card sm:gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {action?.kind !== 'edit' && (
              <>
                <input
                  type="file"
                  hidden
                  ref={picker}
                  accept=".png,.jpg,.jpeg,.pdf"
                  onChange={(e) => {
                    selectFile(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={busy}
                  aria-label="Attach file"
                  title="Attach or drop a PNG, JPEG or PDF up to 2 MB"
                  onClick={() => picker.current?.click()}
                  className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary hover:bg-purple/20"
                >
                  <Paperclip size={21} />
                </button>
              </>
            )}
            <textarea
              ref={composer}
              rows={1}
              className="min-h-11 max-h-32 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-base leading-6 sm:px-2 [field-sizing:content]"
              aria-label="Message"
              placeholder="Message or @mention…"
              value={draft}
              maxLength={4000}
              disabled={busy}
              onChange={(e) => {
                setDraft(e.target.value);
                setCursor(e.target.selectionStart);
                chat.type();
              }}
              onSelect={(e) => setCursor(e.currentTarget.selectionStart)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setCursor(0);
                  return;
                }
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (suggestions[0]) choose(suggestions[0]);
                  else void submit();
                }
              }}
            />
            <Button
              type="submit"
              disabled={(!draft.trim() && (!pending || action?.kind === 'edit')) || busy}
              aria-label={action?.kind === 'edit' ? 'Save message' : 'Send message'}
              className="size-11 rounded-2xl px-0"
            >
              {action?.kind === 'edit' ? <Check /> : <Send size={19} />}
            </Button>
          </form>
        </div>
      </footer>
      {action?.kind === 'delete' && (
        <ConfirmDialog
          title="Delete message for everyone?"
          icon={Trash2}
          destructive
          action="Delete"
          confirmDisabled={busy}
          onCancel={cancel}
          onConfirm={async () => {
            setBusy(true);
            try {
              await chat.change(action.message.id);
            } catch {
              setError('Could not delete this message.');
            } finally {
              setBusy(false);
              cancel();
            }
          }}
        >
          The message will be replaced with a deletion notice for the whole team.
        </ConfirmDialog>
      )}
    </section>
  );
}
