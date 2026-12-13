import { Invitations } from './Invitations';
import { Select } from '../components/Select';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, UsersRound, UserMinus } from 'lucide-react';
import { suggestCompanySlug, canManageMember, type OrgRole } from '@waymark/core';
import {
  changeRoleSchema,
  createCompanySchema,
  type MemberView,
  type CompanyChoice,
} from '@waymark/shared';
import { Avatar } from '../components/Avatar';
import { api } from '../lib/api';

const field =
  'h-12 w-full rounded-xl border border-muted/40 bg-surface px-3 text-base sm:text-sm focus:border-primary';
const primary =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-bold text-primary-fg disabled:opacity-60';

export function CompanySwitcher({ companies }: { companies: CompanyChoice[] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = companies.find((c) => c.active);
  async function choose(membershipId: string) {
    if (membershipId === 'create') {
      location.assign('/create-company');
      return;
    }
    setBusy(true);
    try {
      await api('/api/companies/switch', {
        method: 'POST',
        body: JSON.stringify({ membershipId }),
      });
      location.replace('/');
    } catch {
      setError('Unable to switch companies. Refresh and try again.');
      setBusy(false);
    }
  }
  return (
    <div className="relative min-w-0">
      <label className="relative flex h-11 items-center rounded-xl bg-surface-2">
        <Building2
          size={17}
          aria-hidden
          className="pointer-events-none absolute left-3 hidden text-primary sm:block"
        />
        <Select
          aria-label="Switch company"
          wrapperClassName="h-full w-full"
          className="h-full cursor-pointer rounded-xl bg-transparent pl-2 font-bold sm:pl-10"
          value={current?.membershipId ?? ''}
          disabled={busy}
          onChange={(e) => void choose(e.target.value)}
        >
          {!current && (
            <option disabled value="">
              Choose company
            </option>
          )}
          {companies.map((c) => (
            <option key={c.membershipId} value={c.membershipId}>
              {companies.some(
                (other) => other.name === c.name && other.membershipId !== c.membershipId,
              )
                ? c.name + ' · ' + c.slug
                : c.name}
            </option>
          ))}
          <option value="create">+ Create company</option>
        </Select>
      </label>
      {error && (
        <p
          role="alert"
          className="absolute top-full z-10 w-52 rounded-xl bg-surface p-3 shadow-card"
        >
          {error}
        </p>
      )}
    </div>
  );
}

export function CreateCompany({ first }: { first: boolean }) {
  const [slug, setSlug] = useState('');
  const [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = createCompanySchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the company details.');
      return;
    }
    setBusy(true);
    try {
      await api('/api/companies', { method: 'POST', body: JSON.stringify(parsed.data) });
      location.replace('/setup/mail');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
      setBusy(false);
    }
  }
  return (
    <section className="mx-auto my-4 max-w-lg rounded-[24px] border border-border bg-surface p-6 shadow-card sm:my-12 sm:p-10">
      <div className="mb-5 flex items-center gap-3 text-sm font-bold text-primary">
        <span className="grid size-11 place-items-center rounded-xl bg-primary-soft">
          <Building2 size={21} />
        </span>
        {first ? 'Step 2 of 3' : 'New workspace'}
      </div>
      <h1 className="text-2xl font-extrabold tracking-tight">Create your company</h1>
      <p className="mt-2 leading-6 text-muted">
        You’ll be the owner of this workspace. Its projects and members stay separate from other
        companies.
      </p>
      <form className="mt-7 space-y-5" onSubmit={submit}>
        <label className="block space-y-2">
          <span className="block font-bold">Company name</span>
          <input
            name="name"
            className={field}
            required
            minLength={2}
            maxLength={100}
            placeholder="Lanka Trails Ltd"
            autoComplete="organization"
            onChange={(e) => {
              if (!edited) setSlug(suggestCompanySlug(e.target.value));
            }}
          />
        </label>
        <label className="block space-y-2">
          <span className="block font-bold">Company slug</span>
          <input
            name="slug"
            className={field}
            required
            minLength={2}
            maxLength={63}
            value={slug}
            placeholder="lanka-trails"
            onChange={(e) => {
              setEdited(true);
              setSlug(e.target.value.toLowerCase());
            }}
          />
          <span className="block text-xs leading-5 text-muted">
            A unique short name using lowercase letters, numbers and single hyphens.
          </span>
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className={primary + ' w-full'}>
          {busy ? 'Creating…' : 'Create company'} <ArrowRight size={18} />
        </button>
        {!first && (
          <a href="/" className="block text-center font-semibold text-primary">
            Cancel
          </a>
        )}
      </form>
    </section>
  );
}

const descriptions: Record<OrgRole, string> = {
  owner: 'Full access, including company ownership and deletion.',
  admin: 'Manages members, projects and company settings.',
  member: 'Creates projects and works on assigned teams.',
  viewer: 'Views project work and participates in chat.',
};

export function Members({ company }: { company: CompanyChoice }) {
  const members = useQuery({
    queryKey: ['members', company.membershipId],
    queryFn: () => api<MemberView[]>('/api/members'),
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const actor = members.data?.find((m) => m.self);
  const [pending, setPending] = useState<{ target: MemberView; role: OrgRole | null } | null>(null);
  async function confirmChange() {
    if (!pending || busy) return;
    const { target, role } = pending;
    setPending(null);
    setBusy(true);
    try {
      await api('/api/members/' + target.id, {
        method: role ? 'PATCH' : 'DELETE',
        body: JSON.stringify(role ? { role } : {}),
      });
      setNotice(role ? 'Role updated.' : 'Member removed.');
    } catch {
      setNotice('Unable to make that change. Check your access and try again.');
    } finally {
      await members.refetch();
      setBusy(false);
    }
  }
  return (
    <section className="mx-auto max-w-5xl py-3 md:py-6">
      <p className="mb-2 break-words font-semibold text-muted">{company.name}</p>
      <div className="mb-6 flex items-center gap-3">
        <h1 className="text-2xl font-extrabold">Company members</h1>
        {members.data && (
          <span className="rounded-full bg-primary-soft px-3 py-1 font-bold text-primary">
            {members.data.length}
          </span>
        )}
      </div>
      {actor && (actor.role === 'admin' || actor.role === 'owner') && (
        <Invitations membershipId={company.membershipId} />
      )}
      {pending && (
        <ConfirmDialog
          title={pending.role ? 'Change member role?' : 'Remove member?'}
          action={pending.role ? 'Change role' : 'Remove member'}
          destructive={!pending.role}
          onCancel={() => setPending(null)}
          onConfirm={confirmChange}
        >
          <p>
            <strong className="text-fg">{pending.target.name}</strong>{' '}
            {pending.role ? 'will have a new role in' : 'will lose access to'}{' '}
            <strong className="text-fg">{company.name}</strong>.
          </p>
          {pending.role ? (
            <>
              <div className="my-4 flex items-center gap-3 font-bold capitalize">
                <span className="rounded-full bg-surface-2 px-3 py-1">{pending.target.role}</span>
                <ArrowRight size={16} aria-hidden />
                <span className="sr-only">to</span>
                <span className="rounded-full bg-primary-soft px-3 py-1 text-primary">
                  {pending.role}
                </span>
              </div>
              <p>{descriptions[pending.role]}</p>
            </>
          ) : (
            <p className="mt-2">This includes all projects and team chats in this company.</p>
          )}
        </ConfirmDialog>
      )}
      {notice && (
        <p role="status" className="mb-4 rounded-xl bg-primary-soft p-3">
          {notice}
        </p>
      )}
      {members.isLoading ? (
        <p>Loading members…</p>
      ) : members.isError ? (
        <p role="alert">
          Unable to load members.{' '}
          <a className="text-primary" href="/">
            Return home
          </a>
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-card bg-surface shadow-card">
          {members.data?.map((m) => {
            const editable = actor && canManageMember(actor.role, m.role, m.self, null);
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
                <Avatar name={m.name} size={40} />
                <div className="min-w-0 flex-1 basis-36">
                  <p className="break-words font-bold">
                    {m.name}
                    {m.self && <span className="ml-2 text-xs font-medium text-muted">(You)</span>}
                  </p>
                </div>
                {editable ? (
                  <div className="flex w-full items-center justify-between gap-3 sm:w-auto">
                    <Select
                      aria-label={'Role for ' + m.name}
                      className="h-11 rounded-xl border border-border bg-surface-2 px-3 font-semibold capitalize"
                      value={m.role}
                      disabled={busy}
                      onChange={(e) =>
                        setPending({
                          target: m,
                          role: changeRoleSchema.shape.role.parse(e.target.value),
                        })
                      }
                    >
                      {changeRoleSchema.shape.role.options
                        .filter((r) => canManageMember(actor.role, m.role, m.self, r))
                        .map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                    </Select>
                    <button
                      disabled={busy}
                      onClick={() => setPending({ target: m, role: null })}
                      aria-label={'Remove ' + m.name}
                      className="flex h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold hover:bg-danger/10"
                    >
                      <UserMinus size={17} aria-hidden /> Remove
                    </button>
                  </div>
                ) : (
                  <span className="rounded-full bg-primary-soft px-4 py-2 font-bold text-primary capitalize">
                    {m.role}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <h2 className="mt-9 mb-4 flex items-center gap-2 text-lg font-bold">
        <UsersRound size={19} />
        Company roles
      </h2>
      <dl className="grid gap-3 sm:grid-cols-2">
        {Object.entries(descriptions).map(([role, description]) => (
          <div key={role} className="rounded-card border border-border bg-surface p-4">
            <dt className="font-bold capitalize">{role}</dt>
            <dd className="mt-1 text-sm text-muted">{description}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
