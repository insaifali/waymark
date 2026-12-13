import { IssueFilters, defaultFilter } from '../components/IssueFilters';
import { filterIssues } from '@waymark/core';
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { statusColors } from '../lib/statusColors';
import {
  Circle,
  CircleDot,
  CircleCheck,
  GripVertical,
  Plus,
  Layers,
  Flag,
  Play,
  Check,
} from 'lucide-react';
import type { PlanningCommand, PlanningData } from '@waymark/shared';
import { sumPoints } from '@waymark/core';
import { api } from '../lib/api';
import { Button, buttonVariants } from '../components/ui/button';
import { Select } from '../components/Select';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AvatarStack } from '../components/Avatar';

type Row = PlanningData['issues'][number];
type Sprint = PlanningData['sprints'][number];
type WithoutRevision<T> = T extends unknown ? Omit<T, 'revision'> : never;
type Command = WithoutRevision<PlanningCommand>;
const input =
  'block min-h-11 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-sm text-fg';
const date = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
type ListProps = {
  rows: Row[];
  project: string;
  data: PlanningData;
  disabled: boolean;
  save: (cmd: Command) => void;
  filtered: boolean;
};
function IssueStatus({ status }: { status: Row['status'] }) {
  const done = status.category === 'done';
  const started = status.category === 'in_progress';
  const fallback = done ? statusColors.green : started ? statusColors.orange : statusColors.blue;
  const tone = status.color === 'slate' ? fallback : (statusColors[status.color] ?? fallback);
  const Icon = done ? CircleCheck : started ? CircleDot : Circle;
  const stage = done ? 'Completed' : started ? 'In progress' : 'To do';
  const custom = ![stage.toLowerCase(), ...(done ? ['done'] : [])].includes(
    status.name.trim().toLowerCase(),
  );
  return (
    <div className="flex min-w-0 flex-col items-start gap-1 sm:w-36">
      <span
        className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${tone}`}
      >
        <Icon size={16} className="shrink-0" aria-hidden />
        <span className="[overflow-wrap:anywhere]">{status.name}</span>
      </span>
      {custom && <span className="pl-3 text-xs font-semibold text-muted">{stage}</span>}
    </div>
  );
}
function SortRow({
  row,
  index,
  rows,
  project,
  data,
  disabled,
  save,
  filtered,
}: ListProps & { row: Row; index: number }) {
  const key = project + '-' + row.number;
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: row.id, disabled: disabled || filtered });
  const parent = row.parentId ? data.issues.find((i) => i.id === row.parentId) : null;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative flex flex-wrap items-center gap-x-2 rounded-xl border bg-surface p-2 ${isDragging ? 'z-10 border-primary shadow-card' : 'border-border'}`}
    >
      {data.manage && !filtered && (
        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          disabled={disabled}
          aria-label={'Reorder ' + key}
          className="grid size-11 touch-none cursor-grab place-items-center rounded-lg text-muted hover:bg-surface-2 active:cursor-grabbing"
        >
          <GripVertical size={18} />
        </button>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 px-1">
          <div className="flex flex-wrap gap-x-2 text-xs font-semibold text-muted">
            <span className="text-primary">{key}</span>
            <span className="capitalize">{row.type}</span>
            {parent && (
              <Link className="hover:underline" to={'?issue=' + project + '-' + parent.number}>
                ↳ {project}-{parent.number}
              </Link>
            )}
          </div>
          <Link to={'?issue=' + key} className="block break-words font-semibold hover:text-primary">
            {row.title}
          </Link>
        </div>
        <IssueStatus status={row.status} />
      </div>
      <span className="rounded-lg bg-surface-2 px-2 py-1 text-xs font-semibold">
        {row.storyPoints ?? '–'} pts
      </span>
      {row.assignee && <AvatarStack names={[row.assignee.name]} />}
      {data.manage &&
        (row.sprintId ||
          (!filtered && rows.length > 1) ||
          data.sprints.some((s) => s.state !== 'completed')) && (
          <Select
            wrapperClassName="mt-1 w-full sm:mt-0 sm:w-36"
            className={input}
            aria-label={'Move ' + key}
            disabled={disabled}
            value=""
            onChange={(e) => {
              const value = e.target.value;
              if (value === 'up' || value === 'down')
                save({
                  action: 'move',
                  id: row.id,
                  target: row.sprintId,
                  before: rows[value === 'up' ? index - 1 : index + 2]?.id ?? null,
                });
              else
                save({
                  action: 'move',
                  id: row.id,
                  target: value === 'backlog' ? null : value,
                  before: null,
                });
            }}
          >
            <option disabled value="">
              Move to…
            </option>
            {!filtered && index > 0 && <option value="up">Move up</option>}
            {!filtered && index < rows.length - 1 && <option value="down">Move down</option>}
            {row.sprintId && <option value="backlog">Backlog</option>}
            {data.sprints
              .filter((s) => s.state !== 'completed' && s.id !== row.sprintId)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </Select>
        )}
    </li>
  );
}
function SortList(props: ListProps) {
  const { rows, save } = props;
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  if (!rows.length)
    return (
      <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted">
        {props.filtered ? 'No matching issues.' : 'No issues here yet.'}
      </p>
    );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) => {
        if (!over || active.id === over.id) return;
        const from = rows.findIndex((i) => i.id === active.id),
          to = rows.findIndex((i) => i.id === over.id);
        if (from < 0 || to < 0) return;
        const row = rows[from]!;
        save({
          action: 'move',
          id: row.id,
          target: row.sprintId,
          before: arrayMove(rows, from, to)[to + 1]?.id ?? null,
        });
      }}
    >
      <SortableContext items={rows} strategy={verticalListSortingStrategy}>
        <ul className="space-y-2">
          {rows.map((row, index) => (
            <SortRow {...props} key={row.id} row={row} index={index} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

export function Backlog({
  project,
  membershipId,
  create,
}: {
  project: string;
  membershipId: string;
  create: boolean;
}) {
  const url = '/api/planning/' + membershipId + '/' + project;
  const cache = useQueryClient();
  const { data, refetch, isError } = useQuery({
    queryKey: ['issue', url],
    queryFn: () => api<PlanningData>(url),
  });
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<{ sprint: Sprint; revision: string } | null>(null);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [filter, setGlobal] = useState(defaultFilter);
  const [sections, setSections] = useState<Record<string, typeof defaultFilter>>({});
  function setFilter(next: typeof defaultFilter) {
    setGlobal(next);
    setSections({});
  }
  const filtered = filter.subtasks || filter.status !== 'all';
  const [start, setStart] = useState('');
  if (!data)
    return isError ? (
      <Button onClick={() => void refetch()}>Couldn’t load backlog. Try again</Button>
    ) : (
      <p>Loading backlog…</p>
    );
  const { revision, manage, sprints, issues } = data;
  const active = sprints.find((s) => s.state === 'active');
  const plans = sprints.filter((s) => s.state === 'planned');
  const { counts, visible } = filterIssues(
    issues.map((i) => ({ id: i.id, type: i.type, category: i.status.category })),
    filter,
  );
  const visibleSprints = new Set(issues.filter((i) => visible.has(i.id)).map((i) => i.sprintId));
  const completed = sprints.filter(
    (s) => s.state === 'completed' && (!filtered || visibleSprints.has(s.id)),
  );
  function sectionIssues(s: Sprint | null) {
    const id = s?.id ?? 'backlog';
    const rows = issues.filter((i) => i.sprintId === (s?.id ?? null));
    const local = sections[id] ?? filter;
    const result = filterIssues(
      rows.map((i) => ({ id: i.id, type: i.type, category: i.status.category })),
      local,
    );
    const matches = rows.filter((i) => result.visible.has(i.id));
    const controls = filter.status === 'all' && rows.length > 0 && (
      <IssueFilters
        section={s?.name ?? 'Unscheduled issues'}
        counts={result.counts}
        value={local}
        onChange={(next) => setSections((prev) => ({ ...prev, [id]: next }))}
      />
    );
    return { rows, matches, controls, limited: filtered || local.status !== 'all' };
  }
  async function save(cmd: Command, expected = revision) {
    if (busy) return;
    setError('');
    setBusy(true);
    setConfirm(null);
    try {
      await api(url, { method: 'POST', body: JSON.stringify({ ...cmd, revision: expected }) });
      if (cmd.action === 'create') {
        setCreating(false);
        setStart('');
      }
      await Promise.all(
        ['session', 'issue'].map((key) => cache.invalidateQueries({ queryKey: [key] })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the plan.');
      await refetch();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-xl font-bold">Backlog</h2>
        {manage && (
          <Button
            variant="secondary"
            aria-expanded={creating}
            onClick={() => {
              setCreating(!creating);
              setStart('');
            }}
          >
            <Flag size={16} />
            Create sprint
          </Button>
        )}
        {create && (
          <Link className={buttonVariants()} to="?issue=new">
            <Plus size={16} />
            Add issue
          </Link>
        )}
      </div>
      <IssueFilters counts={counts} value={filter} onChange={setFilter} />
      {filtered && !visible.size && (
        <p role="status">
          No matching issues.{' '}
          <Button variant="secondary" onClick={() => setFilter(defaultFilter)}>
            Clear filters
          </Button>
        </p>
      )}
      {manage && visible.size > 0 && (
        <p className="text-sm text-muted">
          {filtered || Object.values(sections).some((f) => f.status !== 'all')
            ? 'Choose All and turn off Subtasks only to reorder issues.'
            : 'Drag the handles to put important work first. Use “Move to…” to add an issue to a sprint.'}
        </p>
      )}
      {error && (
        <div
          role="alert"
          className="sticky top-0 z-10 rounded-xl border border-danger bg-surface p-3 text-danger"
        >
          {error}{' '}
          <button className="font-bold underline" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}
      {creating && manage && (
        <form
          className="grid gap-3 rounded-card bg-surface p-5 shadow-card sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            void save({
              action: 'create',
              name: String(fields.get('name')),
              goal: String(fields.get('goal')),
              start,
              end: String(fields.get('end')),
            });
          }}
        >
          <h3 className="col-span-full text-lg font-bold">Plan a sprint</h3>
          <label>
            Sprint name
            <input className={input} name="name" placeholder="Sprint 2" required maxLength={100} />
          </label>
          <label>
            Goal (optional)
            <input
              className={input}
              name="goal"
              maxLength={500}
              placeholder="What will the team deliver?"
            />
          </label>
          <label>
            Start date
            <input
              className={input}
              type="date"
              required
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            End date
            <input className={input} type="date" name="end" required min={start} />
          </label>
          <div className="col-span-full flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={() => {
                setCreating(false);
                setStart('');
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Save sprint
            </Button>
          </div>
        </form>
      )}
      {[...(active ? [active] : []), null, ...plans].map((s) => {
        const { rows, matches, controls, limited } = sectionIssues(s);
        if (filtered && !visibleSprints.has(s?.id ?? null)) return null;
        const running = s?.state === 'active';
        const done = rows.filter((i) => i.status.category === 'done').length;
        return (
          <section
            key={s?.id ?? 'backlog'}
            className="space-y-3 rounded-card border border-border bg-surface-2/50 p-3 sm:p-4"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
                {s ? <Flag size={19} /> : <Layers size={19} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-muted">
                  {s ? (running ? 'Active sprint' : 'Planned sprint') : 'Backlog'}{' '}
                  {s?.startDate && s.endDate && ' · ' + date(s.startDate) + ' – ' + date(s.endDate)}
                </p>
                <h3 className="break-words text-lg font-bold">{s?.name ?? 'Unscheduled issues'}</h3>
                {s?.goal && <p className="break-words text-sm text-muted">{s.goal}</p>}
              </div>
              {s && manage && !running && active && (
                <span className="text-xs text-muted">
                  Complete the active sprint to start this one.
                </span>
              )}
              {s && manage && (running || !active) && (
                <Button
                  disabled={busy}
                  variant={running ? 'secondary' : 'default'}
                  onClick={() => {
                    setTarget('');
                    setConfirm({ sprint: s, revision });
                  }}
                >
                  {running ? <Check size={16} /> : <Play size={16} />}
                  {running ? 'Complete sprint' : 'Start sprint'}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
              {limited && matches.length + ' of '}
              {rows.length} {rows.length === 1 ? 'issue' : 'issues'} · {sumPoints(rows)} points
              {running && (
                <>
                  {' '}
                  · {s.committedPoints ?? '–'} points at start · {done} done
                  <progress
                    className="h-2 w-28 accent-primary"
                    aria-label="Sprint issues completed"
                    value={done}
                    max={rows.length || 1}
                  />
                </>
              )}
            </div>
            {controls}
            <SortList
              rows={matches}
              project={project}
              data={data}
              filtered={limited}
              disabled={busy || !manage}
              save={save}
            />
          </section>
        );
      })}
      {completed.length > 0 && (
        <details
          key={filter.status + filter.subtasks}
          open={filtered}
          className="rounded-card bg-surface p-4 shadow-card"
        >
          <summary className="cursor-pointer font-semibold">
            Completed sprints ({completed.length})
          </summary>
          {completed.map((s) => {
            const { matches, controls } = sectionIssues(s);
            return (
              <div key={s.id} className="mt-3 border-t border-border py-3">
                <strong className="break-words">{s.name}</strong> · {s.committedPoints ?? '–'}{' '}
                points at start
                {controls}
                {!matches.length && <p className="text-muted text-sm">No matching issues.</p>}
                {matches.map((i) => (
                  <Link
                    key={i.id}
                    className="flex flex-col gap-2 border-b border-border py-3 last:border-0 sm:flex-row sm:items-center"
                    to={'?issue=' + project + '-' + i.number}
                  >
                    <span className="min-w-0 flex-1 break-words font-semibold hover:text-primary">
                      {project}-{i.number} · {i.title}
                    </span>
                    <IssueStatus status={i.status} />
                  </Link>
                ))}
              </div>
            );
          })}
        </details>
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm.sprint.name}
          action={confirm.sprint.state === 'active' ? 'Complete sprint' : 'Start sprint'}
          onCancel={() => setConfirm(null)}
          onConfirm={() =>
            void save(
              confirm.sprint.state === 'active'
                ? { action: 'complete', id: confirm.sprint.id, target: target || null }
                : { action: 'start', id: confirm.sprint.id },
              confirm.revision,
            )
          }
        >
          {confirm.sprint.state === 'active' ? (
            <>
              <p>Finished issues stay in this sprint. Choose where to move the remaining work.</p>
              <label className="mt-3 block">
                Move unfinished issues (
                {
                  issues.filter(
                    (i) => i.sprintId === confirm.sprint.id && i.status.category !== 'done',
                  ).length
                }
                ) to
                <Select
                  className={input}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  <option value="">Backlog</option>
                  {plans.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </label>
            </>
          ) : (
            <p>
              Start this sprint now? Waymark will record{' '}
              {sumPoints(issues.filter((i) => i.sprintId === confirm.sprint.id))} story points as
              the starting commitment.
            </p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
