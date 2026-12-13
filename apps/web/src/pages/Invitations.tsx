import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MailPlus, Copy } from 'lucide-react';
import {
  inviteSchema,
  inviteToken,
  type InvitationSummary,
  type PendingInvites,
} from '@waymark/shared';
import { Select } from '../components/Select';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { api, API_URL } from '../lib/api';
const path = '/api/invites';
const primary =
  'flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 font-bold text-primary-fg disabled:opacity-60';
const field = 'h-11 w-full rounded-xl border border-muted/40 bg-surface px-3';
const post = <T,>(url: string, data: unknown = {}) =>
  api<T>(url, { method: 'POST', body: JSON.stringify(data) });
export function Invitations({ membershipId }: { membershipId: string }) {
  const list = useQuery({
    queryKey: ['invites', membershipId],
    queryFn: () => api<PendingInvites>(path),
    staleTime: 0,
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [fallback, setFallback] = useState('');
  const [pending, setPending] = useState<{
    id: string;
    email: string;
    action: 'resend' | 'revoke';
  } | null>(null);
  async function perform(url: string, body: unknown = {}, form?: HTMLFormElement) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setFallback('');
    setPending(null);
    try {
      const response = await post<{ link?: string }>(url, body);
      if (response?.link) {
        try {
          await navigator.clipboard.writeText(response.link);
          setNotice('Invite link copied. Share it privately with the invited person.');
        } catch {
          setFallback(response.link);
        }
      } else {
        form?.reset();
        setNotice(
          url.endsWith('/revoke')
            ? 'Invitation revoked.'
            : list.data?.verified
              ? 'Invitation queued for delivery.'
              : 'Invitation ready. Copy the link below to share it privately.',
        );
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to update invitations.');
    } finally {
      await list.refetch();
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = inviteSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!data.success) {
      setNotice('Enter a valid email address and role.');
      return;
    }
    void perform(path, data.data, e.currentTarget);
  }
  return (
    <section id="invite" className="mb-6 rounded-card bg-surface p-4 shadow-card sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <MailPlus className="text-primary" size={21} />
        Invite a teammate
      </h2>
      <p className="mt-1 text-sm text-muted">
        Only the invited email address can accept. Links expire in 48 hours.
      </p>
      <form
        onSubmit={submit}
        className="mt-4 grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_9rem_auto]"
      >
        <label className="grid gap-1 font-semibold">
          Email address
          <input
            className={field}
            placeholder="teammate@example.com"
            type="email"
            required
            name="email"
            maxLength={254}
          />
        </label>
        <label className="grid gap-1 font-semibold">
          Role
          <Select className={field} name="role" defaultValue="member">
            <option value="member">Member</option>
            <option value="viewer">Viewer</option>
            <option value="admin">Admin</option>
          </Select>
        </label>
        <button disabled={busy || !list.data} className={primary}>
          {list.data?.verified ? 'Send invite' : 'Create invite'}
        </button>
      </form>
      {list.isError ? (
        <p role="alert">Could not load invitations. Refresh to try again.</p>
      ) : (
        list.data &&
        !list.data.verified && (
          <p className="mt-3 rounded-xl bg-primary-soft p-3 text-sm">
            Company email is on hold. Copy a link below or{' '}
            <a href="/settings/mail" className="font-bold underline">
              verify mail settings
            </a>{' '}
            to send pending invitations.
          </p>
        )
      )}
      {notice && (
        <p className="mt-3 text-sm font-semibold" role="status">
          {notice}
        </p>
      )}
      {fallback && (
        <label className="mt-3 block">
          Copy this private invite link
          <input readOnly className={field} onFocus={(e) => e.target.select()} value={fallback} />
        </label>
      )}
      {list.data && (
        <h3 className="mt-5 font-bold">Pending invitations ({list.data.invitations.length})</h3>
      )}
      {list.data?.invitations.map(({ email, role, id, expiresAt }) => (
        <div
          key={id}
          className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm"
        >
          <div className="min-w-0">
            <p className="break-all font-bold">{email}</p>
            <p className="text-muted">
              <span className="capitalize">{role}</span> · Expires{' '}
              {new Date(expiresAt).toLocaleString()}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-semibold">
            {!list.data.verified && (
              <button
                disabled={busy}
                onClick={() => perform(path + '/' + id + '/copy')}
                className="flex min-h-10 items-center gap-1 text-primary"
              >
                <Copy size={15} />
                Copy invite link
              </button>
            )}
            <button
              className="min-h-10 text-primary"
              disabled={busy}
              onClick={() => setPending({ email, id, action: 'resend' })}
            >
              Resend
            </button>
            <button
              className="min-h-10 text-danger"
              disabled={busy}
              onClick={() => setPending({ email, id, action: 'revoke' })}
            >
              Revoke
            </button>
          </div>
        </div>
      ))}
      {pending && (
        <ConfirmDialog
          title={pending.action === 'revoke' ? 'Revoke invitation?' : 'Replace invitation?'}
          action={pending.action === 'revoke' ? 'Revoke' : 'Resend'}
          destructive={pending.action === 'revoke'}
          onCancel={() => setPending(null)}
          onConfirm={() => void perform(path + '/' + pending.id + '/' + pending.action)}
        >
          The current link for <strong className="break-all">{pending.email}</strong> will stop
          working. {pending.action === 'resend' && 'The new link will be valid for 48 hours.'}
        </ConfirmDialog>
      )}
    </section>
  );
}

export function IncomingInvitations({
  invites,
}: {
  invites: (InvitationSummary & { token: string })[];
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function accept(token: string) {
    setBusy(true);
    try {
      await post(path + '/accept', { token });
      sessionStorage.removeItem('waymark-invite');
      location.replace('/');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return (
    <section className="mx-auto mt-8 max-w-lg rounded-card bg-surface p-6 shadow-card">
      <MailPlus className="mb-4 text-primary" size={30} aria-hidden />
      <h1 className="text-2xl font-bold">Join your team</h1>
      <p className="mt-2 text-muted">
        You have {invites.length === 1 ? 'an invitation' : 'invitations'} for your verified email
        address.
      </p>
      {invites.map(({ company, role, token }, index) => (
        <div key={index} className="mt-5 rounded-xl bg-surface-2 p-4">
          <h2 className="break-words text-lg font-bold">{company}</h2>
          <p className="mb-4 capitalize text-muted">{role}</p>
          <button className={primary + ' w-full'} disabled={busy} onClick={() => accept(token)}>
            Accept invitation
          </button>
        </div>
      ))}
      {failed && (
        <p role="alert" className="mt-3">
          Could not accept this invitation.{' '}
          <a className="underline" href="/">
            Refresh invitations
          </a>
        </p>
      )}
      <a className="mt-5 block text-center font-semibold text-primary" href="/create-company">
        Create a separate company
      </a>
    </section>
  );
}

export function JoinCompany() {
  const [token] = useState(() => location.hash.slice(1));
  const [switchFailed, setSwitchFailed] = useState(false);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const review = useQuery({
    queryKey: ['invite-review'],
    retry: false,
    queryFn: async () => {
      if (!inviteToken.safeParse({ token }).success) throw new Error('invalid');
      const res = await fetch(API_URL + path + '/review', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      if (res.status === 401) return null;
      if (res.status === 404) throw new Error('unavailable');
      if (!res.ok) throw new Error();
      return (await res.json()) as InvitationSummary;
    },
  });
  async function switchAccount() {
    setBusy(true);
    setSwitchFailed(false);
    try {
      await post('/api/auth/sign-out');
      location.reload();
    } catch {
      setSwitchFailed(true);
      setBusy(false);
    }
  }
  async function accept() {
    setBusy(true);
    try {
      await post(path + '/accept', { token });
      sessionStorage.removeItem('waymark-invite');
      location.replace('/');
    } catch {
      setError(true);
      setBusy(false);
    }
  }
  function remember() {
    sessionStorage.setItem('waymark-invite', token);
  }
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <section className="w-full max-w-md rounded-card bg-surface p-7 shadow-card">
        <MailPlus size={30} className="mb-4 text-primary" />
        <h1 className="text-2xl font-bold">Waymark invitation</h1>
        <div className="mt-4 grid gap-4">
          {review.isPending ? (
            <p role="status">Checking invitation…</p>
          ) : review.isError || error ? (
            <>
              {review.error?.message === 'unavailable' ? (
                <>
                  <p role="alert">
                    This account can’t open the invitation. If you’re signed in as the sender, open
                    the link in a private window or sign out here and use the invited email address.
                  </p>
                  <button type="button" className={primary} disabled={busy} onClick={switchAccount}>
                    Sign out and switch accounts
                  </button>
                  {switchFailed && <p role="alert">Could not sign out. Please try again.</p>}
                  <p className="text-sm text-muted">
                    Already using the invited address? Check the newest invitation. Links expire
                    after 48 hours and can only be used once.
                  </p>
                </>
              ) : review.error?.message === 'invalid' ? (
                <p role="alert">
                  This link is incomplete or invalid. Open the invitation from the original email.
                </p>
              ) : (
                <>
                  <p role="alert">
                    {error
                      ? 'Could not accept this invitation. Check the latest link and try again.'
                      : 'Could not check this invitation. Please try again.'}
                  </p>
                  <button type="button" className={primary} onClick={() => location.reload()}>
                    Try again
                  </button>
                </>
              )}
              <a
                href="/"
                className="font-bold text-primary"
                onClick={() => sessionStorage.removeItem('waymark-invite')}
              >
                Return to Waymark
              </a>
            </>
          ) : review.data ? (
            <>
              <p className="break-words">
                Join <strong>{review.data.company}</strong> with the{' '}
                <strong>{review.data.role}</strong> role.
              </p>
              <button disabled={busy} onClick={accept} className={primary}>
                Accept invitation
              </button>
              <a
                className="text-center text-muted"
                onClick={() => sessionStorage.removeItem('waymark-invite')}
                href="/"
              >
                Maybe later
              </a>
            </>
          ) : (
            <>
              <p>
                Sign in with the invited email address. If you’re new, create an account and verify
                your email, then return to this invitation.
              </p>
              <a onClick={remember} href="/sign-in" className={primary}>
                Sign in
              </a>
              <a onClick={remember} href="/sign-up" className="text-center font-bold text-primary">
                Create account
              </a>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
