import { Select } from '../components/Select';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Download, Search } from 'lucide-react';
import { csv } from '@waymark/core';
import type { ProjectReport, WorkspaceProject } from '@waymark/shared';
import { api } from '../lib/api';
import { buttonVariants } from '../components/ui/button';

export function Export({ name, rows }: { name: string; rows: (string | number | null)[][] }) {
  return (
    <button
      className={buttonVariants('secondary')}
      disabled={rows.length < 2}
      onClick={() => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(
          new Blob(['\uFEFF', csv(rows)], { type: 'text/csv;charset=utf-8' }),
        );
        a.download = name + '.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }}
    >
      <Download size={16} />
      Export CSV
    </button>
  );
}
const card = 'min-w-0 space-y-4 rounded-card bg-surface p-5 shadow-card';
const short = (day: string) =>
  new Date(day).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
function Burn({ sprint }: { sprint: ProjectReport['sprints'][number] }) {
  const rows = sprint.burn;
  if (!rows.length)
    return <p className="text-muted">A dated sprint is needed to chart progress.</p>;
  if (!sprint.committed)
    return <p className="text-muted">No story points were committed when this sprint started.</p>;
  const max = sprint.committed;
  const points = (key: 'ideal' | 'remaining') =>
    rows
      .flatMap((r, i) =>
        r[key] === null
          ? []
          : [
              (100 * i) / Math.max(1, rows.length - 1) +
                ',' +
                (100 - (100 * Math.max(0, r[key])) / max),
            ],
      )
      .join(' ');
  return (
    <>
      <div className="flex flex-wrap gap-4 text-sm font-semibold">
        <span className="text-primary">{Math.max(0, max - sprint.completed)} points remaining</span>
        <span className="text-muted">{max} committed · Dashed line shows target</span>
      </div>
      <div className="relative ml-10 h-44">
        {[0, 0.5, 1].map((n) => (
          <div
            key={n}
            style={{ bottom: n * 100 + '%' }}
            className="absolute inset-x-0 border-t border-border"
          >
            <span className="absolute right-full mr-2 -translate-y-1/2 text-xs text-muted">
              {n * max}
            </span>
          </div>
        ))}
        <svg
          className="absolute inset-0 h-full w-full overflow-visible"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label="Remaining sprint points compared with the target"
        >
          <polyline
            fill="none"
            stroke="currentColor"
            className="text-muted"
            strokeDasharray="5 5"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            points={points('ideal')}
          />
          <polyline
            fill="none"
            stroke="currentColor"
            className="report-trend text-primary"
            strokeWidth="3"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            points={points('remaining')}
          />
        </svg>
        {rows.map(
          (r, i) =>
            r.remaining !== null &&
            (rows.length < 35 || i === 0 || rows[i + 1]?.remaining == null) && (
              <span
                key={r.date}
                title={short(r.date) + ' · ' + Math.max(0, r.remaining) + ' points'}
                className="absolute size-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-primary"
                style={{
                  left: (i * 100) / Math.max(1, rows.length - 1) + '%',
                  bottom: (100 * Math.max(0, r.remaining)) / max + '%',
                }}
              />
            ),
        )}
      </div>
      <div className="ml-10 flex justify-between text-xs text-muted">
        <span>{short(rows[0]!.date)}</span>
        <span>{short(rows.at(-1)!.date)}</span>
      </div>
    </>
  );
}
const stages = [
  { key: 'todo', label: 'To do', color: 'bg-blue' },
  { key: 'in_progress', label: 'In progress', color: 'bg-orange' },
  { key: 'done', label: 'Done', color: 'bg-green' },
] as const;

type FlowDay = ProjectReport['flow'][number];
const totalIssues = (day: FlowDay) => day.todo + day.in_progress + day.done;

function CumulativeFlow({ days }: { days: ProjectReport['flow'] }) {
  const [selectedDate, setSelectedDate] = useState('');
  const [hoverDate, setHoverDate] = useState('');
  const latest = days.at(-1);
  const max = Math.max(0, ...days.map(totalIssues));
  if (!latest || !max)
    return (
      <section className={card}>
        <h3 className="font-bold">Cumulative flow</h3>
        <p className="text-sm text-muted">No issues in this project over the last 14 days.</p>
      </section>
    );
  const active = days.find((day) => day.date === (hoverDate || selectedDate)) ?? latest;
  const count = totalIssues(active);
  const step = Math.ceil(max / 4);
  const ticks = Math.ceil(max / step);
  const scale = step * ticks;
  const dateLabel = (day: FlowDay) => short(day.date) + (day === latest ? ' · Today' : '');
  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">Cumulative flow</h3>
        <span className="text-xs font-semibold text-muted">All project issues · Last 14 days</span>
      </div>
      <p className="text-sm text-muted">
        Each bar shows one day. Its height is the total number of issues. The green section shows
        how many were done by that day.
      </p>
      <div className="grid min-w-0 items-center gap-5 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="min-w-0">
          <div className="mb-7 flex flex-wrap items-center justify-between gap-1 text-xs text-muted">
            <span className="font-semibold">Issues</span>
            <span>Hover or tap a day for details</span>
          </div>
          <div className="relative ml-11 h-48">
            {Array.from({ length: ticks + 1 }, (_, i) => (
              <div
                key={i}
                aria-hidden
                className="pointer-events-none absolute inset-x-0 border-t border-border"
                style={{ bottom: (100 * i) / ticks + '%' }}
              >
                <span className="absolute right-full mr-2 -translate-y-1/2 whitespace-nowrap text-xs tabular-nums text-muted">
                  {i * step}
                </span>
              </div>
            ))}
            <div
              className="absolute inset-0 flex"
              role="group"
              aria-label="Daily issue counts"
              onPointerLeave={() => setHoverDate('')}
            >
              {days.map((day, index) => {
                const total = totalIssues(day);
                const current = day === active;
                return (
                  <button
                    key={day.date}
                    type="button"
                    aria-label={
                      dateLabel(day) +
                      ', ' +
                      total +
                      ' total, ' +
                      day.todo +
                      ' to do, ' +
                      day.in_progress +
                      ' in progress, ' +
                      day.done +
                      ' done'
                    }
                    aria-pressed={day.date === (selectedDate || latest.date)}
                    tabIndex={day.date === (selectedDate || latest.date) ? 0 : -1}
                    className={
                      'flow-day relative flex min-w-0 flex-1 flex-col items-center justify-end rounded-t-lg px-px sm:px-1 ' +
                      (current ? 'bg-primary-soft' : '')
                    }
                    onPointerEnter={(event) => {
                      if (event.pointerType === 'mouse') setHoverDate(day.date);
                    }}
                    onFocus={() => {
                      setHoverDate('');
                      setSelectedDate(day.date);
                    }}
                    onClick={() => {
                      setHoverDate('');
                      setSelectedDate(day.date);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                        event.preventDefault();
                        const next = index + (event.key === 'ArrowLeft' ? -1 : 1);
                        const buttons =
                          event.currentTarget.parentElement?.querySelectorAll('button');
                        buttons?.[next]?.focus();
                      }
                    }}
                  >
                    {current && (
                      <span
                        aria-hidden
                        className="pointer-events-none absolute z-10 mb-1 whitespace-nowrap rounded-md bg-ink px-1.5 py-0.5 text-xs font-bold text-ink-fg"
                        style={{
                          bottom: (total * 100) / scale + '%',
                          right: day === latest && total >= 100 ? 0 : undefined,
                        }}
                      >
                        {total}
                      </span>
                    )}
                    <span className="flex h-full w-full max-w-12 flex-col justify-end">
                      {stages.map(
                        (stage) =>
                          day[stage.key] > 0 && (
                            <span
                              key={stage.key}
                              className={'first:rounded-t-sm ' + stage.color}
                              style={{ height: (day[stage.key] * 100) / scale + '%' }}
                            />
                          ),
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div aria-hidden className="ml-11 mt-2 flex justify-between text-xs text-muted">
            {[0, Math.floor(days.length / 2), days.length - 1].map((i) => (
              <span key={i}>{short(days[i]!.date)}</span>
            ))}
          </div>
        </div>
        <div
          className="space-y-3 rounded-2xl bg-surface-2 p-4 tabular-nums"
          aria-live="polite"
          aria-atomic="true"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-bold">{dateLabel(active)}</h4>
            <span className="text-sm text-muted">
              {count} {count === 1 ? 'issue' : 'issues'}
            </span>
          </div>
          <dl className="space-y-2 text-sm">
            {stages.map((stage) => (
              <div key={stage.key} className="flex items-center justify-between">
                <dt className="flex items-center gap-2">
                  <span className={'size-3 rounded-sm ' + stage.color} />
                  {stage.label}
                </dt>
                <dd className="font-bold">{active[stage.key]}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-border pt-3 text-sm font-semibold text-muted">
            {count
              ? Math.round((active.done * 100) / count) +
                '% done · ' +
                (count - active.done) +
                ' remaining'
              : 'No issues yet'}
          </p>
        </div>
      </div>
      <details className="text-xs text-muted">
        <summary className="cursor-pointer font-semibold">How are these counts calculated?</summary>
        <p className="mt-2">
          Each issue counts once per day, starting on the day it was created. Today shows the
          current counts. Earlier days use the last recorded status that day (UTC). Renaming or
          removing statuses can affect past counts.
        </p>
      </details>
    </section>
  );
}

export function Reports({
  project,
  membershipId,
}: {
  project: WorkspaceProject;
  membershipId: string;
}) {
  const [selected, setSelected] = useState('');
  const { data, isError } = useQuery({
    queryKey: ['reports', membershipId, project.id],
    queryFn: () => api<ProjectReport>('/api/workspace/' + membershipId + '/reports/' + project.id),
    staleTime: 0,
    refetchInterval: 60000,
  });
  if (!data)
    return <p role="status">{isError ? 'Could not load project reports.' : 'Loading reports…'}</p>;
  const sprint = data.sprints.find((s) => s.id === selected) ?? data.sprints[0];
  const finished = data.sprints
    .filter((s) => !s.active)
    .slice(0, 6)
    .reverse();
  const max = Math.max(1, ...finished.map((s) => s.completed));
  const rows: (string | number | null)[][] = [
    [
      'Report',
      'Date or sprint',
      'Committed',
      'Completed',
      'Target',
      'Remaining',
      'To do',
      'In progress',
      'Done',
    ],
    ...data.sprints.map((s) => [
      'Sprint',
      s.name,
      s.committed,
      s.completed,
      null,
      null,
      null,
      null,
      null,
    ]),
    ...(sprint?.burn ?? []).map((d) => [
      'Burndown · ' + sprint!.name,
      d.date,
      null,
      null,
      d.ideal,
      d.remaining === null ? null : Math.max(0, d.remaining),
      null,
      null,
      null,
    ]),
    ...data.flow.map((d) => [
      'Flow',
      d.date,
      null,
      null,
      null,
      null,
      d.todo,
      d.in_progress,
      d.done,
    ]),
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Project reports</h2>
        <div className="flex flex-wrap gap-2">
          <Link to={'/search?project=' + project.key} className={buttonVariants('ghost')}>
            <Search size={16} />
            Find issues
          </Link>
          <Export name={project.key + '-reports'} rows={rows} />
        </div>
      </div>
      <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold">Sprint burndown</h3>
            {sprint && (
              <Select
                aria-label="Sprint"
                wrapperClassName="max-w-full"
                className="min-h-11 max-w-full rounded-xl border border-border bg-surface-2 px-3 text-sm"
                value={sprint.id}
                onChange={(e) => setSelected(e.target.value)}
              >
                {data.sprints.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.active ? ' · Active' : ''}
                  </option>
                ))}
              </Select>
            )}
          </div>
          {sprint ? (
            <Burn sprint={sprint} />
          ) : (
            <p className="text-sm text-muted">
              Start a sprint in the{' '}
              <Link
                className="font-semibold text-primary"
                to={'/projects/' + project.key + '/backlog'}
              >
                backlog
              </Link>{' '}
              to track remaining story points.
            </p>
          )}
        </section>
        <section className={card}>
          <h3 className="font-bold">Velocity</h3>
          {finished.length ? (
            <>
              <p className="text-sm text-muted">
                <strong className="mr-2 text-2xl text-primary">{data.velocity}</strong>points per
                sprint · Last {Math.min(3, finished.length)}
              </p>
              {finished.map((s) => (
                <div key={s.id} className="flex items-center gap-3 text-sm">
                  <span className="w-1/3 truncate" title={s.name}>
                    {s.name}
                  </span>
                  <span className="flex-1 rounded-full bg-surface-2">
                    <span
                      className="block h-2 rounded-full bg-primary"
                      style={{ width: (100 * s.completed) / max + '%' }}
                    />
                  </span>
                  <b>{s.completed}</b>
                </div>
              ))}
            </>
          ) : (
            <p className="text-sm text-muted">
              Finish a sprint to see the average points completed across the last three sprints.
            </p>
          )}
        </section>
      </div>
      <CumulativeFlow days={data.flow} />
      <details className={card}>
        <summary className="cursor-pointer font-semibold text-primary">View report data</summary>
        <div className="overflow-auto">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead>
              <tr>
                {rows[0]!.map((h) => (
                  <th className="p-2" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(1).map((r, i) => (
                <tr className="border-t border-border" key={i}>
                  {r.map((v, j) => (
                    <td key={j} className="p-2">
                      {v ?? '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
