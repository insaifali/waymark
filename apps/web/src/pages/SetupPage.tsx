import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CircleDashed,
  Mail,
  Plus,
  Rocket,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { AvatarStack } from '../components/Avatar';
import { IssueCard, type Accent } from '../components/IssueCard';
import { cn } from '../lib/cn';
import { useSetupStatus, type Check } from '../lib/useSetupStatus';

function StatusTile({ label, state, hint }: { label: string; state: Check; hint: string }) {
  const Icon = state === 'ok' ? CheckCircle2 : state === 'down' ? XCircle : CircleDashed;
  return (
    <div className="flex items-center gap-3 rounded-card bg-surface p-4 shadow-card">
      <Icon
        key={state}
        size={36}
        aria-hidden
        className={cn(
          'shrink-0 p-1.5',
          state === 'ok' && 'check-passed rounded-full bg-success/10 text-success',
          state === 'down' && 'text-danger',
          state === 'checking' && 'animate-spin text-subtle',
        )}
      />
      <div className="min-w-0">
        <p className="font-semibold">{label}</p>
        <p className="truncate text-xs text-muted">
          <span className="sr-only">Status: </span>
          {state === 'ok' ? 'Running' : state === 'down' ? hint : 'Checking…'}
        </p>
      </div>
    </div>
  );
}

const lineup: Array<{
  issueKey: string;
  title: string;
  summary: string;
  accent: Accent;
  people: string[];
}> = [
  {
    issueKey: 'LTW-12',
    title: 'Homepage hero redesign',
    summary: 'New hero with tour search and seasonal offers for the Lanka Trails site.',
    accent: 'pink',
    people: ['Nimal Perera'],
  },
  {
    issueKey: 'LTW-15',
    title: 'Booking form validation',
    summary: 'Server-side checks for dates, group size and contact details.',
    accent: 'green',
    people: ['Sara Fernando', 'Ravi Kumar', 'Saif Ali'],
  },
];

const tabs = [
  { label: 'To do', count: 15 },
  { label: 'In review', count: 2 },
  { label: 'Done', count: 15 },
  { label: 'Watching', count: 4 },
];

const myWork: Array<{
  path: string;
  title: string;
  accent: string;
  progress: string;
  people: string[];
  due: string;
}> = [
  {
    path: 'Lanka Trails Website / Board',
    title: 'LTW-12 Homepage hero redesign',
    accent: 'bg-pink',
    progress: '3/10',
    people: ['Nimal Perera', 'Saif Ali', 'Ravi Kumar'],
    due: 'Dec 22',
  },
  {
    path: 'Mobile App / Backlog',
    title: 'MOB-4 Offline itinerary view',
    accent: 'bg-blue',
    progress: '1/8',
    people: ['Sara Fernando', 'Ravi Kumar'],
    due: 'Dec 23',
  },
  {
    path: 'Operations / Sprint 4',
    title: 'OPS-9 Supplier onboarding checklist',
    accent: 'bg-green',
    progress: '2/14',
    people: ['Kamal Silva', 'Nimal Perera', 'Sara Fernando', 'Saif Ali', 'Ravi Kumar'],
    due: 'Dec 26',
  },
];

function WeekRail() {
  const today = new Date();
  const start = new Date(today);
  start.setDate(today.getDate() - 2);
  const days = Array.from({ length: 5 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
  const items = [
    {
      title: 'LTW-12 Homepage hero',
      pct: null,
      people: ['Nimal Perera', 'Saif Ali'],
      offset: 'ml-0',
      tone: 'bg-pink/15 border-pink',
    },
    {
      title: 'MOB-4 Offline view',
      pct: 63,
      people: ['Sara Fernando'],
      offset: 'ml-8',
      tone: 'bg-blue/15 border-blue',
    },
    {
      title: 'OPS-9 Supplier checklist',
      pct: 44,
      people: ['Kamal Silva'],
      offset: 'ml-3',
      tone: 'bg-green/15 border-green',
    },
    {
      title: 'LTW-15 Booking form',
      pct: 72,
      people: ['Ravi Kumar', 'Sara Fernando'],
      offset: 'ml-10',
      tone: 'bg-orange/15 border-orange',
    },
  ];
  return (
    <div className="flex min-h-full flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">
          {today.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </h2>
        <div className="flex items-center gap-1 text-xs text-muted">
          <button
            type="button"
            aria-label="Previous week"
            className="rounded p-1 hover:bg-surface-2"
          >
            <ChevronLeft size={14} aria-hidden />
          </button>
          Today
          <button type="button" aria-label="Next week" className="rounded p-1 hover:bg-surface-2">
            <ChevronRight size={14} aria-hidden />
          </button>
        </div>
      </div>
      <ol className="grid grid-cols-5 text-center">
        {days.map((d, i) => (
          <li
            key={d.toISOString()}
            className={cn('rounded-xl py-1', i === 2 && 'bg-primary-soft text-primary')}
          >
            <p className="text-xs text-muted">
              {d.toLocaleDateString(undefined, { weekday: 'short' })}
            </p>
            <p className="text-xl font-bold">{d.getDate()}</p>
          </li>
        ))}
      </ol>
      <ul className="space-y-3">
        {items.map((it) => (
          <li
            key={it.title}
            className={cn(
              'flex items-center gap-2 rounded-card border-l-4 p-2.5',
              it.offset,
              it.tone,
            )}
          >
            {it.pct !== null && (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-primary text-[11px] font-bold">
                {it.pct}%
              </span>
            )}
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{it.title}</span>
            <AvatarStack names={it.people} size={24} />
          </li>
        ))}
      </ul>
      <div className="mt-auto rounded-[20px] sprint-card p-5">
        <Rocket size={40} aria-hidden className="mx-auto opacity-90" />
        <p className="mt-3 text-center font-bold">Sprint 4 · 3 days left</p>
        <p className="mt-1 text-center text-sm opacity-90">18 of 26 points done</p>
        <button type="button" className="mt-4 h-10 w-full rounded-xl font-semibold">
          Open sprint board
        </button>
      </div>
    </div>
  );
}

export function SetupRail() {
  return <WeekRail />;
}

export function SetupPage({ invite }: { invite: boolean }) {
  const { api, database, socket } = useSetupStatus();
  const [tab, setTab] = useState('To do');
  const done = [api, database, socket].filter((s) => s === 'ok').length;

  return (
    <div className="setup-page space-y-8">
      <section
        aria-labelledby="setup-heading"
        className="flex flex-wrap items-center gap-4 rounded-card bg-surface p-4 shadow-card"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Rocket size={20} aria-hidden />
        </span>
        <div className="min-w-[200px] flex-1">
          <h1 id="setup-heading" className="font-bold">
            Waymark setup is running
          </h1>
          <div className="mt-1 flex items-center gap-3">
            <div
              className="h-1.5 w-40 rounded-full bg-surface-2"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={3}
              aria-valuenow={done}
              aria-label="Setup checks passed"
            >
              <div
                className="h-1.5 rounded-full bg-primary motion-safe:transition-[width] motion-safe:duration-500"
                style={{ width: `${(done / 3) * 100}%` }}
              />
            </div>
            <span className="text-xs font-semibold text-primary">{done}/3 checks</span>
          </div>
        </div>
        <AvatarStack
          names={['Nimal Perera', 'Sara Fernando', 'Ravi Kumar', 'Kamal Silva', 'Saif Ali']}
        />
        {invite && (
          <a
            href="/members#invite"
            className="flex h-10 items-center gap-2 rounded-xl bg-primary px-4 font-semibold text-primary-fg"
          >
            <Plus size={16} aria-hidden /> Add member
          </a>
        )}
      </section>

      <section aria-labelledby="checks-heading">
        <h2 id="checks-heading" className="mb-3 text-xl font-bold">
          Setup check
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
          <StatusTile label="API" state={api} hint="Run npm run dev" />
          <StatusTile label="Database" state={database} hint="Run npm run db:up, then db:migrate" />
          <StatusTile label="Live connection" state={socket} hint="Socket.io not reachable" />
          <a
            href="http://localhost:8025"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-card bg-surface p-4 shadow-card hover:ring-2 hover:ring-primary/30"
          >
            <Mail
              size={36}
              aria-hidden
              className="shrink-0 rounded-full bg-primary-soft p-2 text-primary"
            />
            <div>
              <p className="font-semibold">Dev mail inbox</p>
              <p className="text-xs text-muted">Mailpit · localhost:8025</p>
            </div>
          </a>
        </div>
      </section>

      <section aria-labelledby="lineup-heading">
        <h2 id="lineup-heading" className="mb-3 text-xl font-bold">
          Lineup <sup className="text-sm text-muted">(2)</sup>
        </h2>
        <div className="grid gap-4 md:grid-cols-[1fr_1fr_140px]">
          {lineup.map((c, i) => (
            <IssueCard
              key={c.issueKey}
              {...c}
              watchers={9 - i * 2}
              comments={3 + i * 5}
              attachments={2}
            />
          ))}
          <button
            type="button"
            className="flex min-h-[132px] flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-border text-sm font-semibold text-muted hover:border-primary hover:text-primary"
          >
            <Plus size={20} aria-hidden /> Add issue
          </button>
        </div>
      </section>

      <section aria-labelledby="mywork-heading">
        <h2 id="mywork-heading" className="mb-3 text-xl font-bold">
          My work <sup className="text-sm text-muted">(3)</sup>
        </h2>
        <div role="tablist" aria-label="My work" className="mb-3 flex flex-wrap gap-2">
          {tabs.map((t) => {
            const active = t.label === tab;
            return (
              <button
                key={t.label}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(t.label)}
                className={cn(
                  'flex h-9 items-center gap-2 rounded-full px-4 text-sm font-semibold',
                  active ? 'bg-primary text-primary-fg' : 'text-fg hover:bg-surface-2',
                )}
              >
                {t.label}
                <span
                  className={cn(
                    'rounded-full px-2 text-xs',
                    active ? 'bg-primary-fg text-primary' : 'bg-primary-soft text-primary',
                  )}
                >
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>
        <ul className="space-y-2" role="tabpanel" aria-label={tab}>
          {myWork.map((w) => (
            <li
              key={w.title}
              className="relative grid grid-cols-[1fr_auto] items-center gap-4 overflow-hidden rounded-card bg-surface p-3 pl-5 shadow-card md:grid-cols-[1fr_70px_150px_70px]"
            >
              <span
                aria-hidden
                className={cn('absolute inset-y-2 left-0 w-1 rounded-r-full', w.accent)}
              />
              <div className="min-w-0">
                <p className="truncate text-xs text-muted">{w.path}</p>
                <p className="truncate font-semibold">{w.title}</p>
              </div>
              <span className="hidden text-xs font-semibold text-muted md:block">{w.progress}</span>
              <span className="hidden md:block">
                <AvatarStack names={w.people} size={26} />
              </span>
              <span className="text-xs font-semibold text-muted">{w.due}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-xs text-muted">
        Starter page with sample data — Phase 8 replaces it with the real app shell and pages.
      </p>
    </div>
  );
}
