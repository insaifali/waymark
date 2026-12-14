import { ChangePassword } from '../components/ChangePassword';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Download, ShieldCheck, Trash2, History } from 'lucide-react';
import type { PrivacyInfo, AuditEntry } from '@waymark/shared';
import { api } from '../lib/api';
import { Button } from '../components/ui/button';
import { Select } from '../components/Select';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useTheme, type ThemePref } from '../theme/ThemeProvider';

const root = '/api/privacy';
const card = 'space-y-3 rounded-card border border-border bg-surface p-5 shadow-sm';
const field = 'mt-1 block min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-fg';
const danger = 'min-h-11 rounded-xl bg-danger/10 px-4 font-semibold text-danger hover:bg-danger/20';
const post = (path: string, body: object = {}) =>
  api(root + path, { method: 'POST', body: JSON.stringify(body) });

export function useProfileSettings(userId: string, membership: string) {
  const cache = useQueryClient();
  const { setPref } = useTheme();
  const key = ['privacy', userId, membership];
  const info = useQuery({ queryKey: key, queryFn: () => api<PrivacyInfo>(root), staleTime: 30000 });
  const theme = info.data?.theme;
  useEffect(() => {
    if (theme !== undefined) setPref(theme ?? 'system');
  }, [theme, setPref]);
  const save = useMutation({
    mutationFn: (value: ThemePref) =>
      api(root + '/theme', { method: 'PATCH', body: JSON.stringify({ theme: value }) }),
    onSuccess: (_, value) => {
      setPref(value);
      cache.setQueryData<PrivacyInfo>(key, (old) => old && { ...old, theme: value });
    },
  });
  return { info, save };
}

function Audit({ base }: { base: string }) {
  const log = useQuery({
    queryKey: ['audit', base],
    queryFn: () => api<AuditEntry[]>(root + base + '/audit'),
    staleTime: 0,
  });
  return (
    <section className={card}>
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <History size={19} className="text-primary" />
        Audit log
      </h2>
      <p className="text-muted">
        The latest 100 recorded company events. Times are local to your device.
      </p>
      {log.isPending ? (
        'Loading events…'
      ) : log.isError ? (
        'Could not load events.'
      ) : !log.data.length ? (
        'No events yet.'
      ) : (
        <ul className="max-h-96 divide-y divide-border overflow-auto">
          {log.data.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 break-words">
                <p className="font-semibold first-letter:uppercase">
                  {row.action.replace(/[._]/g, ' ')}
                </p>
                <p className="text-muted">{row.actor}</p>
              </div>
              <time className="text-xs text-muted">{new Date(row.createdAt).toLocaleString()}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Dialog = 'account' | 'company' | 'retention';
export function Privacy({
  section,
  userId,
  membership,
  admin,
  owner,
}: {
  section: 'account' | 'theme' | 'privacy';
  userId: string;
  membership: string;
  admin: boolean;
  owner: boolean;
}) {
  const { info, save } = useProfileSettings(userId, membership);
  const cache = useQueryClient();
  const { pref } = useTheme();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [days, setDays] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  if (!info.data)
    return <p role="status">{info.isError ? 'Could not load settings.' : 'Loading settings…'}</p>;
  if (section === 'theme')
    return (
      <div className="space-y-3">
        {save.isError && <p role="alert">Your theme could not be saved.</p>}
        <section className={card + ' personal-settings'}>
          <h2 className="text-lg font-bold">Theme</h2>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="profile-theme">Appearance across your devices</label>
            <Select
              id="profile-theme"
              className={field}
              disabled={save.isPending}
              value={pref}
              onChange={(e) => save.mutate(e.target.value as ThemePref)}
            >
              <option value="system">Match device</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </Select>
          </div>
        </section>
      </div>
    );
  const { owned, company } = info.data;
  const base = '/' + membership;
  const expected = dialog === 'company' ? company?.name : 'DELETE';
  function close() {
    setDialog(null);
    setConfirmation('');
    setPassword('');
    setError('');
  }
  function open(kind: Dialog) {
    setFeedback('');
    setError('');
    setDialog(kind);
  }
  async function run(fn: () => Promise<void>, message: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      await fn();
      close();
      setFeedback(message);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['privacy'] }),
        cache.invalidateQueries({ queryKey: ['audit'] }),
      ]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save. Try again.');
    } finally {
      setBusy(false);
    }
  }
  function download(companyData: boolean) {
    void run(async () => {
      const data = await post(companyData ? base + '/export' : '/export');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      );
      a.download = companyData ? 'waymark-company.json' : 'waymark-personal.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'Export prepared.');
  }
  function confirm() {
    if (dialog === 'account')
      void run(async () => {
        await post('/delete-account', { password, confirmation });
        try {
          for (const k of Object.keys(sessionStorage))
            if (k.startsWith('waymark-chat:')) sessionStorage.removeItem(k);
          localStorage.removeItem('waymark:notification-sound:' + userId);
          localStorage.removeItem('waymark:notification-sound:' + userId + ':recent');
          localStorage.removeItem('waymark-theme');
        } catch {
          /* Storage may be disabled. */
        }
        location.replace('/sign-in');
      }, '');
    if (dialog === 'company')
      void run(async () => {
        await post(base + '/delete', { password, confirmation });
      }, 'Company deletion scheduled.');
    if (dialog === 'retention')
      void run(async () => {
        await post(base + '/retention', { days });
      }, 'Chat retention saved.');
  }
  return (
    <div className="page-content privacy-layout grid min-w-0 gap-5 pb-6 text-sm">
      {section === 'privacy' && (
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <ShieldCheck className="text-primary" />
            Privacy
          </h2>
          <div className="flex gap-4 font-semibold text-primary">
            <Link to="/privacy">Privacy policy</Link>
            <Link to="/terms">Terms</Link>
          </div>
        </header>
      )}
      {section === 'account' && <ChangePassword />}
      {!dialog && (error || feedback) && (
        <p className={error ? 'text-danger' : 'text-success'} role="status">
          {error || feedback}
        </p>
      )}
      {section === 'privacy' && (
        <>
          <section className={card + ' personal-settings'}>
            <h2 className="text-lg font-bold">Your data</h2>
            <p className="border-t border-border pt-4 text-muted">
              Download your profile, memberships, notification preferences, activity, comments and
              messages. File details are included without file contents.
            </p>
            <Button disabled={busy} variant="secondary" onClick={() => download(false)}>
              <Download size={16} />
              Download my data
            </Button>
          </section>
          {admin && company && company.membershipId === membership && (
            <>
              <section className={card + ' company-settings'}>
                <h2 className="break-words text-lg font-bold">{company.name}</h2>
                <p className="text-muted">
                  The nightly cleanup removes older project messages and their files at 2 AM Colombo
                  time.
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="retention">Keep chat history</label>
                  <Select
                    id="retention"
                    className={field}
                    disabled={busy}
                    value={company.days ?? ''}
                    onChange={(e) => {
                      setDays(Number(e.target.value) || null);
                      open('retention');
                    }}
                  >
                    <option value="">Forever</option>
                    <option value="365">1 year</option>
                    <option value="90">90 days</option>
                  </Select>
                </div>
                {owner && (
                  <div className="space-y-3 border-t border-border pt-4">
                    <p className="text-muted">
                      The company export includes member details, projects, workflows, sprints,
                      issues and chats. It excludes credentials and file contents.
                    </p>
                    <Button variant="secondary" disabled={busy} onClick={() => download(true)}>
                      <Download size={16} />
                      Download company data
                    </Button>
                    {company.deleteAfter ? (
                      <div className="rounded-xl bg-danger/10 p-4">
                        <p>
                          Deletion is scheduled after{' '}
                          {new Date(company.deleteAfter).toLocaleString()}.
                        </p>
                        <Button
                          disabled={busy || info.dataUpdatedAt >= Date.parse(company.deleteAfter)}
                          variant="ghost"
                          className="text-danger"
                          onClick={() =>
                            void run(async () => {
                              await post(base + '/cancel');
                            }, 'Company deletion cancelled.')
                          }
                        >
                          Cancel deletion
                        </Button>
                      </div>
                    ) : (
                      <div>
                        <button disabled={busy} className={danger} onClick={() => open('company')}>
                          Delete company
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
              <Audit base={base} />
            </>
          )}
        </>
      )}
      {section === 'account' && (
        <section className={card}>
          <h2 className="flex items-center gap-2 font-bold text-danger">
            <Trash2 size={17} />
            Delete account
          </h2>
          {owned.length ? (
            <p className="break-words text-muted">
              You own {owned.join(', ')}. Account deletion is unavailable while you own a company.
            </p>
          ) : (
            <>
              <p className="text-muted">
                Removes your profile and sign-in access immediately across all companies. Shared
                work and messages remain under “Deleted user”.
              </p>
              <button className={danger} disabled={busy} onClick={() => open('account')}>
                Delete my account
              </button>
            </>
          )}
        </section>
      )}
      {dialog && (
        <ConfirmDialog
          destructive={dialog !== 'retention' || days !== null}
          title={
            dialog === 'retention'
              ? 'Change chat retention?'
              : dialog === 'company'
                ? 'Schedule company deletion?'
                : 'Delete your account?'
          }
          action={
            busy
              ? 'Saving…'
              : dialog === 'retention'
                ? 'Save retention'
                : dialog === 'company'
                  ? 'Schedule deletion'
                  : 'Delete account'
          }
          onCancel={() => {
            if (!busy) close();
          }}
          onConfirm={confirm}
          confirmDisabled={
            busy || (dialog !== 'retention' && (confirmation !== expected || !password))
          }
        >
          {dialog === 'retention' ? (
            <p>
              {days
                ? 'The next cleanup will permanently remove messages and chat attachments older than ' +
                  days +
                  ' days across this company.'
                : 'Keep all remaining messages indefinitely. Previously removed messages cannot be recovered.'}
            </p>
          ) : (
            <div className="space-y-3">
              <p>
                {dialog === 'company'
                  ? 'You have seven days to cancel. After that, the nightly cleanup permanently deletes the company, its projects, files, chats and mail configuration for everyone.'
                  : 'This immediately removes your account and signs you out on all devices. Shared contributions remain. This cannot be undone.'}
              </p>
              <label className="block">
                Type <strong className="text-fg">{expected}</strong> to confirm
                <input
                  className={field}
                  autoComplete="off"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                />
              </label>
              <label className="block">
                Current password
                <input
                  type="password"
                  className={field}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 text-danger">
              {error}
            </p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
