import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  ArrowRight,
  GitBranch,
  Plus,
  Pencil,
  Trash2,
  Check,
  RefreshCw,
} from 'lucide-react';
import {
  statusColor,
  workflowCommand,
  type WorkflowCommand,
  type WorkflowView,
} from '@waymark/shared';
import { api } from '../lib/api';
import { statusColors } from '../lib/statusColors';
import { Button } from '../components/ui/button';
import { Card, CardTitle, CardDescription } from '../components/ui/card';
import { Select } from '../components/Select';
import { ConfirmDialog } from '../components/ConfirmDialog';

const categories = { todo: 'To do', in_progress: 'In progress', done: 'Done' };
const field =
  'mt-1 min-h-11 w-full min-w-0 rounded-xl border border-border bg-surface px-3 font-medium';
type Status = WorkflowView['statuses'][number];
type Rule = WorkflowView['transitions'][number];
type Submit = (data: unknown) => void;
const check = 'size-4 shrink-0 accent-primary';
function Badge({ status }: { status: Status }) {
  return (
    <span
      className={
        'inline-flex min-w-0 items-center gap-2 rounded-lg px-3 py-1.5 font-bold ' +
        statusColors[status.color]
      }
    >
      <span className="size-2 shrink-0 rounded-full bg-current" />
      {status.name}
    </span>
  );
}

export function Workflow({ membershipId }: { membershipId: string }) {
  const { key } = useParams();
  const path = '/api/workflows/' + membershipId + '/' + key;
  const cache = useQueryClient();
  const queryKey = ['workflow', path];
  const query = useQuery({
    queryKey,
    queryFn: () => api<WorkflowView>(path),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    staleTime: 0,
  });
  const [rules, setRules] = useState(false);
  const [editing, setEditing] = useState<Status | 'new' | null>(null);
  const [remove, setRemove] = useState<Status | null>(null);
  const [destination, setDestination] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const data = query.data;
  async function save(input: unknown) {
    if (busy || !data) return;
    const parsed = workflowCommand.safeParse(input);
    if (!parsed.success) {
      setError('Check the name, category and work limit.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await api<WorkflowView>(path, {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      cache.setQueryData(queryKey, updated);
      setEditing(null);
      setNotice('Workflow saved.');
      await Promise.all(
        ['session', 'issue'].map((k) => cache.invalidateQueries({ queryKey: [k] })),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save this workflow.');
    } finally {
      setBusy(false);
    }
  }
  function switchTab(next: boolean) {
    setRules(next);
    setEditing(null);
    setError('');
    setNotice('');
  }
  if (query.isError)
    return (
      <p role="alert">
        Workflow unavailable. <Button onClick={() => query.refetch()}>Try again</Button>
      </p>
    );
  if (!data) return <p role="status">Loading workflow…</p>;
  const { statuses, revision } = data;
  const destinations = statuses.filter(
    (s) =>
      s.id !== remove?.id &&
      data.transitions.some((t) => t.fromStatusId === remove?.id && t.toStatusId === s.id),
  );
  const editor = editing && (
    <StatusForm
      key={editing === 'new' ? 'new' : editing.id}
      status={editing === 'new' ? null : editing}
      revision={revision}
      save={save}
      cancel={() => setEditing(null)}
    />
  );
  return (
    <section className="page-content space-y-5">
      <Link
        to={'/projects/' + key + '/settings'}
        className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary"
      >
        <ArrowLeft size={16} />
        {key} settings
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-3 text-2xl font-extrabold">
          <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
            <GitBranch size={22} />
          </span>
          Workflow
        </h1>
        {!rules && (
          <Button
            disabled={busy || !!editing}
            onClick={() => {
              setEditing('new');
              setNotice('');
            }}
          >
            <Plus size={17} />
            Add status
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-1 rounded-xl bg-surface p-1 shadow-card sm:w-fit">
        {['Statuses', 'Transition rules'].map((name, n) => (
          <Button
            key={name}
            disabled={busy}
            className="flex-auto px-3"
            aria-pressed={rules === !!n}
            variant={rules === !!n ? 'secondary' : 'ghost'}
            onClick={() => switchTab(!!n)}
          >
            {name}
          </Button>
        ))}
      </div>
      {error && (
        <div
          role="alert"
          className="sticky top-0 z-10 flex flex-wrap items-center justify-between rounded-xl border border-danger bg-surface px-3 py-2 text-danger"
        >
          {error}
          <Button
            variant="ghost"
            onClick={() => {
              switchTab(rules);
              void query.refetch();
            }}
          >
            <RefreshCw size={15} />
            Reload workflow
          </Button>
        </div>
      )}
      <div
        role="status"
        className="flex items-center gap-2 font-semibold text-success empty:hidden"
      >
        {notice && (
          <>
            <Check size={16} />
            {notice}
          </>
        )}
      </div>
      <fieldset className="min-w-0 space-y-4" disabled={busy || query.isFetching}>
        {rules ? (
          <Rules data={data} save={save} />
        ) : (
          <>
            {editing === 'new' && editor}
            <Card className="gap-0 p-0">
              <div className="space-y-2 p-5">
                <CardTitle className="text-lg">Issue statuses</CardTitle>
                <CardDescription>
                  New issues start in the first status in the To do category. A work-in-progress
                  (WIP) limit caps the number of issues in a status.
                </CardDescription>
              </div>
              {statuses.map((s, index) =>
                editing && editing !== 'new' && editing.id === s.id ? (
                  <div className="border-y border-border" key={s.id}>
                    {editor}
                  </div>
                ) : (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center gap-3 border-t border-border p-4"
                  >
                    <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
                      <span className="text-xs font-bold tabular-nums text-muted">{index + 1}</span>
                      <div className="min-w-0 space-y-1">
                        <Badge status={s} />
                        <p className="text-xs text-muted">
                          {categories[s.category]} · {s.count} {s.count === 1 ? 'issue' : 'issues'}
                          {s.wipLimit !== null ? ' / ' + s.wipLimit + ' limit' : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center">
                      {(['up', 'down'] as const).map((direction) => (
                        <Button
                          key={direction}
                          className="size-11 px-0 text-muted"
                          variant="ghost"
                          aria-label={'Move ' + s.name + ' ' + direction}
                          disabled={
                            !!editing ||
                            (direction === 'up' ? index === 0 : index === statuses.length - 1)
                          }
                          onClick={() =>
                            save({ action: 'reorder', revision, statusId: s.id, direction })
                          }
                        >
                          {direction === 'up' ? <ArrowUp size={17} /> : <ArrowDown size={17} />}
                        </Button>
                      ))}
                      <Button
                        variant="ghost"
                        disabled={!!editing}
                        aria-label={'Edit ' + s.name}
                        className="size-11 px-0 text-primary"
                        onClick={() => {
                          setEditing(s);
                          setNotice('');
                        }}
                      >
                        <Pencil size={17} />
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={!!editing}
                        aria-label={'Delete ' + s.name}
                        className="size-11 px-0 text-danger"
                        onClick={() => {
                          setRemove(s);
                          setDestination('');
                          setNotice('');
                        }}
                      >
                        <Trash2 size={17} />
                      </Button>
                    </div>
                  </div>
                ),
              )}
            </Card>
          </>
        )}
      </fieldset>
      {remove && (
        <ConfirmDialog
          title={'Delete ' + remove.name + '?'}
          icon={Trash2}
          destructive
          action={remove.count ? 'Move and delete' : 'Delete status'}
          confirmDisabled={!!remove.count && !destination}
          onCancel={() => setRemove(null)}
          onConfirm={() => {
            if (remove.count && !destination) return;
            setRemove(null);
            void save({
              action: 'remove',
              revision,
              statusId: remove.id,
              destination: destination || null,
            });
          }}
        >
          {remove.count ? (
            <>
              <p>
                Move {remove.count} {remove.count === 1 ? 'issue' : 'issues'} before deleting this
                status. All transition rules and limits apply.
              </p>
              {destinations.length ? (
                <label className="mt-3 block font-semibold text-fg">
                  Move to
                  <Select
                    className={field}
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                  >
                    <option value="">Choose a status</option>
                    {destinations.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </label>
              ) : (
                <p className="mt-3">Enable an outgoing transition first.</p>
              )}
            </>
          ) : (
            <p>This empty status and its transition rules will be removed.</p>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}

function StatusForm({
  status,
  revision,
  save,
  cancel,
}: {
  status: Status | null;
  revision: string;
  save: Submit;
  cancel: () => void;
}) {
  const [color, setColor] = useState<Status['color']>(status?.color ?? 'purple');
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    save({
      action: 'save',
      revision,
      statusId: status?.id ?? null,
      fields: {
        name: form.get('name'),
        category: form.get('category'),
        color,
        wipLimit: form.get('limit') ? Number(form.get('limit')) : null,
      },
    });
  }
  return (
    <form
      className="grid gap-4 rounded-card bg-surface p-5 shadow-card sm:grid-cols-2"
      onSubmit={submit}
    >
      <h2 className="text-lg font-bold sm:col-span-2">{status ? 'Edit status' : 'New status'}</h2>
      <label>
        Status name
        <input
          className={field}
          defaultValue={status?.name}
          name="name"
          required
          maxLength={60}
          placeholder="Quality check"
        />
      </label>
      <label>
        Category
        <Select className={field} name="category" defaultValue={status?.category ?? 'in_progress'}>
          {Object.entries(categories).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </label>
      <label>
        WIP limit
        <input
          className={field}
          type="number"
          min={1}
          max={9999}
          name="limit"
          defaultValue={status?.wipLimit ?? ''}
          placeholder="Unlimited"
        />
      </label>
      <label>
        Colour
        <Select
          className={field + ' capitalize ' + statusColors[color]}
          value={color}
          onChange={(e) => setColor(statusColor.parse(e.target.value))}
        >
          {statusColor.options.map((c) => (
            <option className="bg-surface text-fg" key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      </label>
      <p className="text-sm text-muted sm:col-span-2">
        {status
          ? 'Changing the category affects all issues in this status. Done marks them as resolved.'
          : 'New statuses initially allow moves to and from all other statuses.'}
      </p>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button variant="ghost" onClick={cancel}>
          Cancel
        </Button>
        <Button type="submit">Save status</Button>
      </div>
    </form>
  );
}

function Rules({ data, save }: { data: WorkflowView; save: Submit }) {
  const [from, setFrom] = useState(data.statuses[0]!.id);
  const [to, setTo] = useState(data.statuses[1]?.id ?? '');
  const available = data.statuses.filter((s) => s.id !== from);
  const rule = data.transitions.find((t) => t.fromStatusId === from && t.toStatusId === to);
  if (!available.length) return <Card>Add another status to configure transitions.</Card>;
  return (
    <Card className="gap-5 p-5">
      <CardTitle className="text-lg">Allowed moves</CardTitle>
      <CardDescription>
        Choose a starting status and destination. The reverse direction has its own rule.
      </CardDescription>
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
        <label>
          From
          <Select
            className={field}
            value={from}
            onChange={(e) => {
              const id = e.target.value;
              setFrom(id);
              if (id === to) setTo(from);
            }}
          >
            {data.statuses.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </label>
        <ArrowRight className="mb-3 hidden text-muted sm:block" size={18} />
        <label>
          To
          <Select className={field} value={to} onChange={(e) => setTo(e.target.value)}>
            {available.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </label>
      </div>
      <RuleForm
        key={from + ':' + to + data.revision}
        from={from}
        to={to}
        rule={rule}
        revision={data.revision}
        save={save}
      />
    </Card>
  );
}

function RuleForm({
  from,
  to,
  rule,
  revision,
  save,
}: {
  from: string;
  to: string;
  rule?: Rule;
  revision: string;
  save: Submit;
}) {
  const [enabled, setEnabled] = useState(!!rule);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const command: WorkflowCommand = {
      action: 'rule',
      revision,
      enabled,
      rule: {
        fromStatusId: from,
        toStatusId: to,
        onlyAssignee: form.has('onlyAssignee'),
        requireAssignee: form.has('requireAssignee'),
        requireEstimate: form.has('requireEstimate'),
        allowedOrgRoles: (['owner', 'admin', 'member'] as const).filter((r) => form.has(r)),
      },
    };
    save(command);
  }
  return (
    <form className="space-y-4" onSubmit={submit}>
      <label className="flex min-h-12 items-center gap-3 rounded-xl bg-primary-soft px-4 font-bold text-primary">
        <input
          className={check}
          type="checkbox"
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
        />
        Allow this move
      </label>
      {enabled && (
        <>
          <fieldset>
            <legend className="mb-1 font-bold">Requirements</legend>
            {(
              [
                ['onlyAssignee', 'Only the assignee, owners or admins can move'],
                ['requireAssignee', 'Issue must have an assignee'],
                ['requireEstimate', 'Issue must have story points'],
              ] as const
            ).map(([name, text]) => (
              <label className="flex min-h-11 items-center gap-3" key={name}>
                <input
                  type="checkbox"
                  className={check}
                  name={name}
                  defaultChecked={rule?.[name]}
                />
                {text}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend className="font-bold">Allowed roles</legend>
            <p className="text-sm text-muted">
              Leave all unchecked to allow anyone with move permission. Viewers cannot move issues.
            </p>
            <div className="flex flex-wrap gap-x-5">
              {(['owner', 'admin', 'member'] as const).map((r) => (
                <label className="flex min-h-11 items-center gap-2 capitalize" key={r}>
                  <input
                    type="checkbox"
                    className={check}
                    name={r}
                    defaultChecked={rule?.allowedOrgRoles.includes(r)}
                  />
                  {r}
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
      <div className="flex justify-end">
        <Button type="submit">Save rule</Button>
      </div>
    </form>
  );
}
