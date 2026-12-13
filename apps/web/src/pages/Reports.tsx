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
            className="text-primary"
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
  const scale = Math.max(1, ...data.flow.map((d) => d.todo + d.in_progress + d.done));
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
      <section className={card}>
        <h3 className="font-bold">Cumulative flow · Last 14 days</h3>
        <div className="flex flex-wrap gap-4 text-xs font-semibold">
          {['To do', 'In progress', 'Done'].map((name, i) => (
            <span key={name} className="flex items-center gap-2">
              <span className={'size-3 rounded-sm ' + ['bg-blue', 'bg-orange', 'bg-green'][i]} />
              {name}
            </span>
          ))}
        </div>
        <div className="flex h-48 gap-1 sm:gap-2">
          {data.flow.map((d, i) => (
            <div
              key={d.date}
              className="flex min-w-0 flex-1 flex-col items-center gap-1"
              title={
                short(d.date) +
                ' · ' +
                d.todo +
                ' to do, ' +
                d.in_progress +
                ' in progress, ' +
                d.done +
                ' done'
              }
            >
              <div className="flex w-full flex-1 flex-col justify-end overflow-hidden rounded-md bg-surface-2">
                <div className="bg-blue" style={{ height: (d.todo * 100) / scale + '%' }} />
                <div
                  className="bg-orange"
                  style={{ height: (d.in_progress * 100) / scale + '%' }}
                />
                <div className="bg-green" style={{ height: (d.done * 100) / scale + '%' }} />
              </div>
              <span className="text-xs text-muted">{i % 2 === 0 ? '' : d.date.slice(-2)}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted">
          Daily issue counts in UTC, reconstructed from recorded moves and current status
          categories. Renamed or removed statuses may affect earlier counts.
        </p>
      </section>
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
