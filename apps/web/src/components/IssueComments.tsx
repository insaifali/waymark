import { useId, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { mentionSuggestions, mentionRanges } from '@waymark/core';
import type { IssuePageData } from '@waymark/shared';
import { Avatar } from './Avatar';
import { Button } from './ui/button';

type People = IssuePageData['people'];
type Comment = NonNullable<IssuePageData['issue']>['comments'][number];

function MessageText({ comment, people }: { comment: Comment; people: People }) {
  const { body, mentions } = comment;
  if (!mentions.length) return body;
  const parts = [];
  let cursor = 0;
  for (const { start, end } of mentionRanges(
    body,
    people.filter((p) => mentions.includes(p.id)),
  )) {
    if (start < cursor) continue;
    parts.push(
      body.slice(cursor, start),
      <strong key={start} className="font-bold text-sky-ink">
        {body.slice(start, end)}
      </strong>,
    );
    cursor = end;
  }
  return (
    <>
      {parts}
      {body.slice(cursor)}
    </>
  );
}

export function CommentBubble({ comment, people }: { comment: Comment; people: People }) {
  const { mine, author, createdAt } = comment;
  const date = new Date(createdAt);
  return (
    <article
      aria-label={mine ? 'Your comment' : author.name}
      data-mine={mine}
      className={
        'comment-bubble mb-3 flex items-start gap-2 ' + (mine ? 'justify-end' : 'justify-start')
      }
    >
      {!mine && <Avatar name={author.name} size={28} />}
      <div
        className={
          'min-w-0 max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow-card ' +
          (mine ? 'rounded-tr-sm bg-primary-soft' : 'rounded-tl-sm bg-surface')
        }
      >
        {!mine && <p className="mb-1 text-xs font-bold text-primary">{author.name}</p>}
        <p className="whitespace-pre-wrap leading-6 [overflow-wrap:anywhere]">
          <MessageText comment={comment} people={people} />
        </p>
        <time
          dateTime={createdAt}
          title={date.toLocaleString()}
          className="mt-1 block text-right text-[11px] text-muted"
        >
          {date.toLocaleString(undefined, {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </time>
      </div>
    </article>
  );
}

export function CommentComposer({
  people,
  value,
  onChange,
  busy,
  send,
}: {
  people: People;
  value: string;
  onChange: (v: string) => void;
  busy: boolean;
  send: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const listId = useId();
  const [caret, setCaret] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const menu = caret === null ? null : mentionSuggestions(value, caret, people);
  const index = menu && active < menu.matches.length ? active : 0;
  function track(el: HTMLTextAreaElement) {
    setActive(0);
    setCaret(el.selectionStart === el.selectionEnd ? el.selectionStart : null);
  }
  function choose(name: string) {
    if (!menu || caret === null) return;
    const suffix = value.slice(caret);
    const before = value.slice(0, menu.start) + '@' + name + (suffix.startsWith(' ') ? '' : ' ');
    if ((before + suffix).length > 10000) return;
    onChange(before + suffix);
    setCaret(null);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(before.length, before.length);
    });
  }
  return (
    <form
      className="issue-composer relative flex shrink-0 items-center gap-2 rounded-card border border-border bg-surface p-2 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && value.trim()) {
          setCaret(null);
          send();
        }
      }}
    >
      {menu && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Project members"
          className="absolute inset-x-0 bottom-full z-10 mb-2 max-h-48 overflow-y-auto overscroll-contain rounded-xl border border-border bg-surface p-1 shadow-card"
        >
          {menu.matches.map((p, n) => (
            <li
              id={listId + n}
              key={p.id}
              role="option"
              aria-selected={n === index}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-3 font-semibold hover:bg-surface-2 aria-selected:bg-primary-soft aria-selected:text-primary"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p.name)}
            >
              <Avatar name={p.name} size={26} />
              {p.name}
            </li>
          ))}
        </ul>
      )}
      <textarea
        ref={input}
        aria-label="Comment"
        aria-autocomplete="list"
        aria-controls={menu ? listId : undefined}
        aria-activedescendant={menu ? listId + index : undefined}
        placeholder="Comment… @ to mention"
        className="max-h-36 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-2 py-2.5 leading-6 [field-sizing:content]"
        rows={1}
        maxLength={10000}
        readOnly={busy}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          track(e.target);
        }}
        onClick={(e) => track(e.currentTarget)}
        onKeyUp={(e) => {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) track(e.currentTarget);
        }}
        onBlur={() => setCaret(null)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (menu) {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setCaret(null);
              return;
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const next =
                (index + (e.key === 'ArrowDown' ? 1 : -1) + menu.matches.length) %
                menu.matches.length;
              setActive(next);
              document.getElementById(listId + next)?.scrollIntoView({ block: 'nearest' });
              return;
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              choose(menu.matches[index]!.name);
              return;
            }
          }
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            e.currentTarget.form?.requestSubmit();
          }
        }}
      />
      <Button
        type="submit"
        aria-label="Send comment"
        title="Send comment"
        className="size-11 rounded-full px-0"
        disabled={busy || !value.trim()}
      >
        <Send size={18} />
      </Button>
    </form>
  );
}
