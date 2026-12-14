import { useCompletion } from '../components/Completion';
import { createPortal } from 'react-dom';
import { useRef, useState, useLayoutEffect } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDroppable,
  pointerWithin,
  closestCenter,
  type KeyboardCoordinateGetter,
  type DragEndEvent,
  type CollisionDetection,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus, TriangleAlert, X } from 'lucide-react';
import { boardDrop, filterIssues } from '@waymark/core';
import type { BoardData } from '@waymark/shared';
import { IssueCard } from '../components/IssueCard';
import { IssueFilters, defaultFilter } from '../components/IssueFilters';
import { Select } from '../components/Select';
import { Button, buttonVariants } from '../components/ui/button';
import { api } from '../lib/api';
import { statusTone } from '../lib/statusColors';

type Card = BoardData['cards'][number];
type Status = BoardData['statuses'][number];
type Controls = {
  project: string;
  statuses: Status[];
  canMove: boolean;
  busy: boolean;
  move: (card: Card, statusId: string, index?: number) => void;
  parents: Map<string, Card>;
  choose: (card: Card) => void;
};
const accents = {
  task: 'blue',
  story: 'green',
  bug: 'pink',
  subtask: 'ink',
  epic: 'orange',
} as const;
function Face({ card, project, parents }: Pick<Controls, 'project' | 'parents'> & { card: Card }) {
  const parent = card.parentId ? parents.get(card.parentId) : null;
  const type = card.type[0]!.toUpperCase() + card.type.slice(1);
  return (
    <IssueCard
      issueKey={project + '-' + card.number + ' · ' + type}
      title={card.title}
      summary={
        parent
          ? '↳ ' + project + '-' + parent.number + ' · ' + parent.title
          : (card.description ?? '')
      }
      accent={accents[card.type]}
      people={card.assignee ? [card.assignee.name] : []}
      comments={card._count.comments}
      attachments={card._count.attachments}
    />
  );
}
function Tile({ card, controls }: { card: Card; controls: Controls }) {
  const { canMove, busy, move, statuses, project } = controls;
  const key = project + '-' + card.number;
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({ id: card.id, disabled: !canMove || busy });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`board-card relative rounded-card bg-surface shadow-card ${isDragging ? 'opacity-30' : isOver ? 'ring-2 ring-primary' : ''}`}
    >
      <Link
        draggable={false}
        onMouseDown={(event) => listeners?.onMouseDown?.(event)}
        className="block rounded-card break-words hover:text-primary"
        to={'?issue=' + key}
      >
        <Face card={card} {...controls} />
      </Link>
      {canMove && (
        <>
          <button
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={'Move ' + key + ' ' + card.title}
            disabled={busy}
            onClick={() => controls.choose(card)}
            className="absolute right-1 top-1 grid size-12 touch-none select-none cursor-grab place-items-center rounded-xl bg-primary-soft text-primary md:size-11 md:bg-transparent md:text-muted hover:bg-surface-2 active:cursor-grabbing"
          >
            <GripVertical size={18} />
          </button>
          <Select
            wrapperClassName="hidden md:block border-t border-border"
            className="min-h-11 rounded-b-card bg-surface px-4 text-sm font-semibold text-muted hover:text-primary"
            value={card.statusId}
            aria-label={'Status of ' + key}
            disabled={busy}
            onChange={(e) => move(card, e.target.value)}
          >
            {statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <button
            disabled={busy}
            className="flex min-h-12 w-full items-center justify-between gap-2 border-t border-border px-4 text-sm font-semibold md:hidden"
            onClick={() => controls.choose(card)}
          >
            <span className="truncate text-muted">
              {statuses.find((s) => s.id === card.statusId)?.name}
            </span>
            <span className="shrink-0 text-primary">Move issue →</span>
          </button>
        </>
      )}
    </div>
  );
}
function MoveMenu({
  card,
  controls,
  close,
}: {
  card: Card;
  controls: Controls;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const rows = Array.from(controls.parents.values()).filter((c) => c.statusId === card.statusId);
  const index = rows.findIndex((c) => c.id === card.id);
  function pick(id: string, position?: number) {
    close();
    controls.move(card, id, position);
  }
  return (
    <dialog
      ref={ref}
      aria-label="Move issue"
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="m-auto mb-0 max-h-[85dvh] w-full max-w-md rounded-t-2xl bg-surface text-fg shadow-card backdrop:bg-black/50 md:mb-auto md:rounded-2xl"
    >
      <div className="space-y-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">
            Move {controls.project}-{card.number}
          </h2>
          <Button variant="ghost" aria-label="Close" onClick={close}>
            <X size={18} />
          </Button>
        </div>
        <p className="line-clamp-2 break-words text-sm text-muted">{card.title}</p>
        {rows.length > 1 && (
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              disabled={index === 0}
              onClick={() => pick(card.statusId, index - 1)}
            >
              ↑ Move up
            </Button>
            <Button
              variant="secondary"
              disabled={index === rows.length - 1}
              onClick={() => pick(card.statusId, index + 1)}
            >
              ↓ Move down
            </Button>
          </div>
        )}
        <div className="space-y-2">
          {controls.statuses.map((s) => (
            <button
              key={s.id}
              disabled={card.statusId === s.id}
              className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-4 text-left font-bold ${statusTone(s)}`}
              onClick={() => pick(s.id)}
            >
              <span className="min-w-0 break-words">{s.name}</span>
              {card.statusId === s.id && <span className="text-xs">Current</span>}
            </button>
          ))}
        </div>
      </div>
    </dialog>
  );
}

function TouchTarget({ status }: { status: Status }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'drop:' + status.id });
  return (
    <div
      ref={setNodeRef}
      className={`grid min-h-14 place-items-center rounded-xl px-2 text-center text-sm font-bold [overflow-wrap:anywhere] ${isOver ? 'bg-primary text-primary-fg ring-2 ring-primary' : statusTone(status)}`}
    >
      {status.name}
    </div>
  );
}

function Column({
  status,
  cards,
  total,
  controls,
  highlight,
}: {
  status: Status;
  cards: Card[];
  total: number;
  controls: Controls;
  highlight: boolean;
}) {
  const { setNodeRef } = useDroppable({ id: status.id });
  const full = status.wipLimit !== null && total >= status.wipLimit;
  return (
    <section
      ref={setNodeRef}
      aria-label={status.name}
      data-highlight={highlight || undefined}
      data-tone={status.color === 'slate' ? status.category : status.color}
      className={`board-lane min-h-56 w-full shrink-0 snap-start space-y-3 rounded-2xl border bg-surface-2/70 p-3 md:w-auto md:min-w-[17rem] md:flex-1 ${highlight ? 'border-primary bg-primary-soft' : 'border-border'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className={`break-words rounded-lg px-2 py-1 text-sm font-bold ${statusTone(status)}`}>
          {status.name}
        </h3>
        <span className="shrink-0 text-sm font-bold text-muted">
          {cards.length !== total ? cards.length + ' of ' : ''}
          {total}
          {status.wipLimit !== null ? ' / ' + status.wipLimit : ''}
        </span>
      </div>
      {full && (
        <div className="flex items-center gap-1 text-xs font-semibold text-amber-ink">
          <TriangleAlert size={15} />
          Work limit reached
        </div>
      )}
      <SortableContext items={cards} strategy={verticalListSortingStrategy}>
        {cards.map((card) => (
          <Tile key={card.id} card={card} controls={controls} />
        ))}
      </SortableContext>
      {!cards.length && (
        <p className="rounded-xl border border-dashed border-border px-2 py-6 text-center text-sm text-muted">
          {total
            ? 'No matching issues'
            : full || !controls.canMove
              ? 'No issues'
              : 'Drop an issue here'}
        </p>
      )}
    </section>
  );
}
const collision: CollisionDetection = (args) => {
  if (!args.pointerCoordinates) return closestCenter(args);
  const hits = pointerWithin(args);
  const shortcut = hits.find((h) => String(h.id).startsWith('drop:'));
  if (shortcut) return [shortcut];
  const tile = hits.find(
    (hit) => args.droppableContainers.find((c) => c.id === hit.id)?.data.current?.sortable,
  );
  return tile ? [tile] : hits;
};

export function Board({
  project,
  membershipId,
  create,
}: {
  project: string;
  membershipId: string;
  create: boolean;
}) {
  const url = '/api/issues/' + membershipId + '/' + project + '/board';
  const cache = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: ['issue', url],
    queryFn: () => api<BoardData>(url),
    refetchOnWindowFocus: false,
  });
  const [filter, setFilter] = useState(defaultFilter);
  const [pending, setPending] = useState<Card[] | null>(null);
  const [error, setError] = useState('');
  const { celebrate, badge } = useCompletion();
  const [notice, setNotice] = useState('');
  const [drag, setDrag] = useState<BoardData | null>(null);
  const [active, setActive] = useState<Card | null>(null);
  const [touch, setTouch] = useState(false);
  const [menu, setMenu] = useState<Card | null>(null);
  const [highlight, setHighlight] = useState('');
  const strip = useRef<HTMLDivElement>(null);
  const {
    cards: original,
    statuses,
    canMove,
  } = drag ?? data ?? { cards: [], statuses: [], canMove: false };
  const cards = pending ?? original;
  const parents = new Map(cards.map((c) => [c.id, c]));
  const columnOf = (id: string) => parents.get(id)?.statusId ?? id.replace(/^drop:/, '');
  const heading = (id: string) => statuses.find((s) => s.id === columnOf(id))?.name;
  const categorized = cards.map((c) => ({
    ...c,
    category: statuses.find((s) => s.id === c.statusId)?.category ?? '',
  }));
  const { counts, visible } = filterIssues(categorized, filter);
  const shown = (statusId: string) =>
    cards.filter((c) => c.statusId === statusId && visible.has(c.id));
  const keyboard: KeyboardCoordinateGetter = (
    event,
    { context, currentCoordinates, active: id },
  ) => {
    const { over, droppableRects, collisionRect } = context;
    if (!collisionRect || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.code))
      return;
    event.preventDefault();
    const overId = String(over?.id ?? id);
    const col = columnOf(overId);
    const position = statuses.findIndex((s) => s.id === col);
    const index = shown(col).findIndex((c) => c.id === overId);
    const next =
      event.code === 'ArrowLeft'
        ? position - 1
        : event.code === 'ArrowRight'
          ? position + 1
          : position;
    const status = statuses[next];
    if (!status) return;
    const list = shown(status.id);
    const row =
      next === position
        ? index + (event.code === 'ArrowUp' ? -1 : 1)
        : Math.max(0, Math.min(index, list.length - 1));
    const target = list[row]?.id ?? (!list.length ? status.id : undefined);
    const rect = target && droppableRects.get(target);
    if (!rect) return;
    return {
      x:
        currentCoordinates.x +
        rect.left -
        collisionRect.left +
        (rect.width - collisionRect.width) / 2,
      y:
        currentCoordinates.y +
        rect.top -
        collisionRect.top +
        (rect.height - collisionRect.height) / 2,
    };
  };
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 12 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboard }),
  );
  if (!data)
    return isError ? (
      <Button onClick={() => void refetch()}>Couldn’t load board. Retry</Button>
    ) : (
      <p>Loading board…</p>
    );
  async function move(card: Card, statusId: string, index?: number) {
    if (pending || !canMove) return;
    const drop = boardDrop(
      original,
      card.id,
      statusId,
      index ?? original.filter((c) => c.statusId === statusId && c.id !== card.id).length,
    );
    if (!drop) return;
    setPending(drop.cards);
    setError('');
    setNotice('Saving move…');
    try {
      await api('/api/issues/' + card.id + '/move', {
        method: 'PATCH',
        body: JSON.stringify({
          toStatusId: statusId,
          beforeId: drop.beforeId,
          afterId: drop.afterId,
          version: card.version,
        }),
      });
      if (window.matchMedia('(max-width: 767px)').matches && strip.current) {
        const dest = strip.current.children[statuses.findIndex((s) => s.id === statusId)];
        if (dest)
          strip.current.scrollLeft +=
            dest.getBoundingClientRect().left - strip.current.getBoundingClientRect().left;
      }
      if (
        statuses.find((s) => s.id === statusId)?.category === 'done' &&
        statuses.find((s) => s.id === card.statusId)?.category !== 'done'
      )
        celebrate(project + '-' + card.number);
      setNotice(project + '-' + card.number + ' moved to ' + heading(statusId));
      await Promise.all(
        ['issue', 'session'].map((k) => cache.invalidateQueries({ queryKey: [k] })),
      );
    } catch (e) {
      setPending(original);
      setNotice('');
      setError(e instanceof Error ? e.message : 'Unable to move this issue.');
      await refetch();
    } finally {
      setPending(null);
    }
  }
  function clear() {
    setTouch(false);
    setDrag(null);
    setActive(null);
    setHighlight('');
  }
  function end({ over, active: source, activatorEvent }: DragEndEvent) {
    clear();
    if (!over || !active || over.id === source.id) return;
    const id = String(over.id),
      statusId = columnOf(id);
    const list = original.filter((c) => c.statusId === statusId);
    let index = list.findIndex((c) => c.id === id);
    if (index < 0) {
      void move(active, statusId);
      return;
    }
    if (statusId !== active.statusId && !(activatorEvent instanceof KeyboardEvent)) {
      const rect = source.rect.current.translated;
      if (rect && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2) index++;
    }
    void move(active, statusId, index);
  }
  const controls = { choose: setMenu, canMove, project, parents, statuses, busy: !!pending, move };
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <IssueFilters
          value={filter}
          counts={counts}
          onChange={(next) => {
            setFilter(next);
            const matches = filterIssues(categorized, next).visible;
            const index = statuses.findIndex((s) =>
              cards.some((c) => c.statusId === s.id && matches.has(c.id)),
            );
            const container = strip.current;
            const column = container?.children[Math.max(0, index)];
            if (container && column)
              container.scrollLeft +=
                column.getBoundingClientRect().left - container.getBoundingClientRect().left;
          }}
        />
        {create && (
          <Link to="?issue=new" className={buttonVariants()}>
            <Plus size={17} />
            Add issue
          </Link>
        )}
      </div>
      {error && (
        <div
          role="alert"
          className="sticky top-0 z-20 flex items-center justify-between rounded-xl border border-danger bg-surface px-4 text-danger"
        >
          {error}
          <Button aria-label="Dismiss error" variant="ghost" onClick={() => setError('')}>
            <X size={16} />
          </Button>
        </div>
      )}
      {badge}
      {!visible.size && (
        <p className="text-sm text-muted">
          {cards.length
            ? 'No matching issues. Choose All or turn off Subtasks only.'
            : 'No issues yet.'}
        </p>
      )}
      <div role="status" className="sr-only">
        {notice}
      </div>
      {menu && <MoveMenu card={menu} controls={controls} close={() => setMenu(null)} />}
      <DndContext
        autoScroll={!touch || statuses.length > 7}
        sensors={sensors}
        collisionDetection={collision}
        onDragStart={({ active, activatorEvent }) => {
          setTouch(activatorEvent.type === 'touchstart');
          setDrag(data);
          setActive(parents.get(String(active.id)) ?? null);
          setError('');
        }}
        onDragOver={({ over }) => setHighlight(over ? columnOf(String(over.id)) : '')}
        onDragCancel={clear}
        onDragEnd={end}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              'Press Space to pick up an issue. Use left and right to change column and up and down to reorder. Space drops it. Escape cancels.',
          },
          announcements: {
            onDragStart: ({ active }) =>
              'Picked up ' + project + '-' + parents.get(String(active.id))?.number,
            onDragOver: ({ over }) =>
              over
                ? 'Over ' +
                  heading(String(over.id)) +
                  (parents.has(String(over.id))
                    ? ', position ' +
                      (shown(columnOf(String(over.id))).findIndex((c) => c.id === over.id) + 1)
                    : '')
                : 'Outside board',
            onDragEnd: ({ over }) =>
              over ? 'Dropped in ' + heading(String(over.id)) : 'Move cancelled',
            onDragCancel: () => 'Move cancelled',
          },
        }}
      >
        <div
          ref={strip}
          className="flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-4 md:snap-none"
        >
          {statuses.map((status) => (
            <Column
              key={status.id}
              status={status}
              cards={shown(status.id)}
              total={cards.filter((c) => c.statusId === status.id).length}
              controls={controls}
              highlight={highlight === status.id}
            />
          ))}
        </div>
        {touch &&
          active &&
          statuses.length > 1 &&
          statuses.length <= 7 &&
          createPortal(
            <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[1000] rounded-t-2xl border-t border-border bg-surface p-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-card">
              <p className="mb-2 text-center text-xs font-semibold text-muted">
                Drop here to change status
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {statuses
                  .filter((s) => s.id !== active.statusId)
                  .map((status) => (
                    <TouchTarget key={status.id} status={status} />
                  ))}
              </div>
            </div>,
            document.body,
          )}
        <DragOverlay zIndex={900} dropAnimation={null}>
          {active && (
            <div className="rotate-1 shadow-xl">
              <Face card={active} {...controls} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
