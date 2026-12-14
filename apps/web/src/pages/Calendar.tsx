import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router';
import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flag,
  CircleCheck,
  Clock3,
  Timer,
  X,
} from 'lucide-react';
import type { WorkspaceProject } from '@waymark/shared';
import { Button } from '../components/ui/button';

const tones = {
  overdue: { name: 'Overdue', icon: Clock3, style: 'bg-pink/15 text-rose-ink' },
  today: { name: 'Due today', icon: Timer, style: 'bg-orange/20 text-amber-ink' },
  upcoming: { name: 'Upcoming', icon: CalendarDays, style: 'bg-blue/15 text-sky-ink' },
  done: { name: 'Completed', icon: CircleCheck, style: 'bg-green/15 text-success' },
  sprint: { name: 'Sprint ends', icon: Flag, style: 'bg-primary-soft text-primary' },
};
type Deadline = {
  day: string;
  title: string;
  project: string;
  key: string;
  detail: string;
  href: string;
  tone: keyof typeof tones;
};
const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (date: Date) =>
  [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
const dateLabel = (date: Date) =>
  date.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

function deadlines(projects: WorkspaceProject[], today: string) {
  const byDay = new Map<string, Deadline[]>();
  function add(item: Deadline) {
    const list = byDay.get(item.day) ?? [];
    list.push(item);
    byDay.set(item.day, list);
  }
  for (const p of projects) {
    for (const issue of p.issues) {
      if (!issue.due) continue;
      // The API serializes date-only deadlines at UTC midnight.
      const day = issue.due.slice(0, 10);
      add({
        day,
        title: issue.title,
        key: issue.key,
        project: p.name,
        href: '/issues/' + issue.key,
        detail: [issue.status, issue.assignee ?? 'Unassigned', issue.priority + ' priority'].join(
          ' · ',
        ),
        tone:
          issue.category === 'done'
            ? 'done'
            : day < today
              ? 'overdue'
              : day === today
                ? 'today'
                : 'upcoming',
      });
    }
    const s = p.sprint;
    if (s?.end)
      add({
        day: s.end.slice(0, 10),
        key: p.key,
        title: s.name,
        project: p.name,
        href: '/projects/' + p.key + '/board',
        tone: 'sprint',
        detail: s.done + ' of ' + s.total + ' issues completed',
      });
  }
  return byDay;
}

function DeadlineEntry({ item }: { item: Deadline }) {
  const { style, icon: Icon, name } = tones[item.tone];
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);
  const pinned = useRef(false);
  function close() {
    pinned.current = false;
    setPosition(null);
  }
  function show() {
    const rect = ref.current!.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom;
    const above = below < 280 && rect.top > below;
    setPosition({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 328)),
      ...(above ? { bottom: window.innerHeight - rect.top } : { top: rect.bottom }),
      maxHeight: (above ? rect.top : below) - 8,
    });
  }
  useEffect(() => {
    if (!position) return;
    function outside(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) close();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        ref.current?.querySelector('button')?.focus();
        close();
      }
    }
    function scroll(e: Event) {
      if (!ref.current?.contains(e.target as Node)) close();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', close);
    document.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', close);
      document.removeEventListener('scroll', scroll, true);
    };
  }, [position]);
  return (
    <div
      ref={ref}
      className="relative min-w-0"
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') show();
      }}
      onPointerLeave={() => {
        if (!pinned.current) close();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <button
        type="button"
        aria-expanded={!!position}
        aria-label={name + ' · ' + item.key + ' · ' + item.title}
        onFocus={show}
        onClick={() => {
          if (pinned.current) close();
          else {
            pinned.current = true;
            show();
          }
        }}
        className={
          'flex w-full items-center gap-2 rounded-lg border-l-[3px] border-current px-2 py-2 text-left text-xs font-bold hover:ring-1 hover:ring-current ' +
          style
        }
      >
        <Icon size={14} className="shrink-0" aria-hidden />
        <span className="min-w-0">
          <span className="block text-[11px] md:hidden">
            {name} · {item.key}
          </span>
          <span className="block break-words md:truncate">{item.title}</span>
        </span>
      </button>
      {position && (
        <div
          className="deadline-details fixed z-[80] w-80 max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl border border-border bg-surface p-4 text-sm shadow-xl"
          style={position}
        >
          <div className="flex items-center justify-between">
            <span className={'rounded-lg px-2 py-1 text-xs font-bold ' + style}>{name}</span>
            <button
              aria-label="Close deadline details"
              className="grid size-9 place-items-center rounded-lg hover:bg-surface-2"
              onClick={close}
            >
              <X size={16} />
            </button>
          </div>
          <p className="text-xs font-semibold text-muted">
            {item.project} · {item.key}
          </p>
          <h3 className="my-1 text-base font-extrabold">{item.title}</h3>
          <p className="font-semibold">{dateLabel(new Date(item.day + 'T12:00:00'))}</p>
          <p className="mt-1 text-muted">{item.detail}</p>
          <Link
            className="inline-flex min-h-11 items-center gap-1 font-bold text-primary"
            to={item.href}
          >
            {item.tone === 'sprint' ? 'Open board' : 'Open issue'}
            <ArrowUpRight size={15} />
          </Link>
        </div>
      )}
    </div>
  );
}

export function CalendarPage({ projects }: { projects: WorkspaceProject[] }) {
  const today = dateKey(new Date());
  const [month, setMonth] = useState(() => new Date());
  const [direction, setDirection] = useState(0);
  function visitMonth(next: Date) {
    setDirection(Math.sign(next.getTime() - month.getTime()));
    setMonth(next);
  }
  const year = month.getFullYear(),
    index = month.getMonth();
  const first = new Date(year, index, 1);
  const offset = (first.getDay() + 6) % 7;
  const count = new Date(year, index + 1, 0).getDate();
  const days = Array.from(
    { length: Math.ceil((count + offset) / 7) * 7 },
    (_, n) => new Date(year, index, n - offset + 1),
  );
  const events = deadlines(projects, today);
  const empty = !days.some((day) => day.getMonth() === index && events.has(dateKey(day)));
  return (
    <section className="flex min-h-full flex-col bg-surface">
      <header className="space-y-4 px-4 py-4 md:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
              <CalendarDays size={23} />
            </span>
            <h1 className="text-xl font-extrabold md:text-2xl">Calendar</h1>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button variant="secondary" onClick={() => visitMonth(new Date())}>
              Today
            </Button>
            <Button
              variant="ghost"
              className="w-11 px-0"
              aria-label="Previous month"
              onClick={() => visitMonth(new Date(year, index - 1, 1))}
            >
              <ChevronLeft size={18} />
            </Button>
            <h2 className="min-w-32 text-center font-bold" aria-live="polite">
              <span
                key={dateKey(first)}
                className="month-label inline-block"
                data-direction={direction}
              >
                {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
              </span>
            </h2>
            <Button
              variant="ghost"
              className="w-11 px-0"
              aria-label="Next month"
              onClick={() => visitMonth(new Date(year, index + 1, 1))}
            >
              <ChevronRight size={18} />
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {Object.values(tones).map(({ name, icon: Icon, style }) => (
            <span
              key={name}
              className={
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold ' +
                style
              }
            >
              <Icon size={13} />
              {name}
            </span>
          ))}
        </div>
      </header>
      {empty && (
        <p className="border-t border-border p-4 text-sm text-muted">No deadlines this month.</p>
      )}
      <div className="hidden grid-cols-7 border-y border-border bg-bg md:grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
          <span className="py-2 text-center text-xs font-bold text-muted" key={day}>
            {day}
          </span>
        ))}
      </div>
      <div
        key={dateKey(first)}
        className="calendar-month md:grid md:flex-1 md:grid-cols-7 md:auto-rows-[minmax(6rem,1fr)]"
      >
        {days.map((date) => {
          const key = dateKey(date),
            items = events.get(key) ?? [],
            outside = date.getMonth() !== index;
          return (
            <section
              key={key}
              aria-label={dateLabel(date)}
              className={
                'min-w-0 space-y-1.5 border-border p-3 max-md:border-t md:border-r md:border-b md:p-2 ' +
                (outside || !items.length ? 'hidden md:block ' : '') +
                (outside
                  ? 'bg-bg text-muted'
                  : key === today
                    ? 'bg-primary-soft/45'
                    : date.getDay() % 6 === 0
                      ? 'bg-bg/60'
                      : '')
              }
            >
              <time
                dateTime={key}
                aria-current={key === today ? 'date' : undefined}
                className={
                  'inline-flex min-h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-bold ' +
                  (key === today ? 'bg-primary text-primary-fg' : '')
                }
              >
                <span className="md:hidden">{dateLabel(date)}</span>
                <span className="hidden md:block">{date.getDate()}</span>
              </time>
              {items.map((item) => (
                <DeadlineEntry key={item.href} item={item} />
              ))}
            </section>
          );
        })}
      </div>
    </section>
  );
}
