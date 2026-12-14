import { Select } from '../components/Select';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mail, Send, X, ShieldCheck, ArrowRight } from 'lucide-react';
import {
  mailConfigInputSchema,
  oauthHosts,
  type CompanyChoice,
  type MailConfigInput,
  type MailSettings,
} from '@waymark/shared';
import { api } from '../lib/api';

const securityPorts = { STARTTLS: '587', TLS: '465', MAILPIT: '1025' } as const;
type Security = keyof typeof securityPorts;

const inputStyle =
  'mt-2 h-11 w-full min-w-0 rounded-xl border border-muted/40 bg-surface px-3 text-base font-medium sm:text-sm';
const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-bold disabled:opacity-60';
const secondary = button + ' border border-primary text-primary hover:bg-primary-soft';
const post = (path: string, body: unknown = {}) =>
  api(path, { method: 'POST', body: JSON.stringify(body) });

export function CompanyMail({
  company,
  page,
}: {
  company: CompanyChoice;
  page: 'banner' | 'setup' | 'settings';
}) {
  const path = '/api/mail/' + company.membershipId;
  const [error, setError] = useState(false);
  const query = useQuery({
    queryKey: ['companyMail', company.membershipId],
    queryFn: () => api<MailSettings>(path),
    retry: false,
    staleTime: 0,
  });
  if (page === 'banner') {
    if (query.data?.config?.status === 'FAILING' && query.data.config.lastErrorCode === 'auth')
      return (
        <p role="alert" className="mb-5 rounded-card border border-danger bg-surface p-4">
          Company email sign-in failed. Delivery is paused.{' '}
          <a href="/settings/mail" className="font-bold text-primary underline">
            Review mail settings
          </a>
        </p>
      );
    if (!query.data?.reminder || query.isError) return null;
    return (
      <div className="mb-5 flex items-center gap-3 rounded-card border border-orange/35 bg-orange/10 p-4">
        <Mail
          size={36}
          className="shrink-0 rounded-xl bg-orange/20 p-2 text-amber-ink"
          aria-hidden
        />
        <div className="flex-1">
          <p className="font-bold">Company email needs verification</p>
          <p className="mt-1 text-sm">
            Invitations and project emails are on hold.{' '}
            <a
              className="font-bold text-amber-ink underline underline-offset-2"
              href="/settings/mail"
            >
              Set up mail
            </a>
          </p>
          {error && <p role="alert">Unable to dismiss this reminder.</p>}
        </div>
        <button
          aria-label="Dismiss for seven days"
          title="Dismiss for seven days"
          className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-surface"
          onClick={async () => {
            try {
              await post(path + '/dismiss');
              await query.refetch();
            } catch {
              setError(true);
            }
          }}
        >
          <X size={18} />
        </button>
      </div>
    );
  }
  if (query.isError)
    return (
      <p role="alert">
        Mail settings are unavailable.{' '}
        <a className="text-primary" href="/">
          Return home
        </a>
      </p>
    );
  if (!query.data) return <p role="status">Loading mail settings…</p>;
  return (
    <MailForm
      settings={query.data}
      company={company}
      path={path}
      setup={page === 'setup'}
      refresh={() => query.refetch()}
    />
  );
}

function MailForm({
  settings,
  company,
  path,
  setup,
  refresh,
}: {
  settings: MailSettings;
  company: CompanyChoice;
  path: string;
  setup: boolean;
  refresh: () => Promise<unknown>;
}) {
  const saved = settings.config;
  const connection = new URLSearchParams(location.search).get('connection');
  const [message, setMessage] = useState(
    connection === 'success'
      ? 'Mailbox connected. Send a test to verify it.'
      : connection === 'failed'
        ? 'Could not connect your mailbox. Please try again.'
        : '',
  );
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<MailConfigInput['provider']>(saved?.provider ?? 'SMTP');
  const [host, setHost] = useState(
    saved?.provider === 'SMTP' && saved.port !== 1025 ? saved.host : '',
  );
  const [security, setSecurity] = useState<Security>(
    settings.local && (!saved || saved.port === 1025)
      ? 'MAILPIT'
      : (saved?.secureMode ?? 'STARTTLS'),
  );
  const [port, setPort] = useState(String(saved?.port ?? securityPorts[security]));
  const smtp = provider === 'SMTP';
  const local = smtp && security === 'MAILPIT';
  const currentHost = !smtp ? oauthHosts[provider] : local ? 'localhost' : host;
  function changeSecurity(mode: Security) {
    setSecurity(mode);
    setPort(securityPorts[mode]);
    setMessage('');
  }
  const connected = saved?.provider === provider && saved.hasSecret;
  const verified = saved?.status === 'VERIFIED';
  const needsAuth = !smtp && !connected;
  const Heading = setup ? 'h1' : 'h2';
  const heading = setup ? 'Set up company email' : 'Mail';
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const intent = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value');
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (intent === 'skip') {
        if (!saved) await post(path + '/skip');
        location.replace('/');
        return;
      }
      const fields = Object.fromEntries(new FormData(form));
      const parsed = mailConfigInputSchema.safeParse({
        ...fields,
        provider,
        host: currentHost,
        port: smtp ? port : 587,
        username: local ? '' : fields.username,
        secureMode: local || !smtp ? 'STARTTLS' : security,
      });
      if (!parsed.success) {
        setMessage(parsed.error.issues[0]?.message ?? 'Check the form.');
        return;
      }
      if (intent === 'connect') {
        const { url } = await api<{ url: string }>(path + '/oauth', {
          method: 'POST',
          body: JSON.stringify({ input: parsed.data, onboarding: setup }),
        });
        location.assign(url);
        return;
      }
      if (intent === 'test') {
        const { id } = await api<{ id: string }>(path + '/test', {
          method: 'POST',
          body: JSON.stringify(parsed.data),
        });
        setMessage('Checking the connection and sending your test…');
        for (let i = 0; i < 35; i++) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          const result = await api<{ status: string }>(path + '/test/' + id);
          if (result.status === 'SENT' || result.status === 'FAILED') {
            await refresh();
            setMessage(
              result.status === 'SENT'
                ? 'Test sent to your account email. Save these settings to keep them verified.'
                : 'The test failed. Check your server, security mode and credentials.',
            );
            return;
          }
        }
        setMessage('The test is still pending. Check that the worker is running.');
        return;
      }
      await api(path, { method: 'PUT', body: JSON.stringify(parsed.data) });
      if (setup) {
        location.replace('/');
        return;
      }
      const password = form.elements.namedItem('secret');
      if (password instanceof HTMLInputElement) password.value = '';
      await refresh();
      setMessage('Mail settings saved.');
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : 'Could not complete this request. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="page-content">
      <p className="mb-2 break-words text-sm font-semibold text-muted">
        {setup ? 'Step 3 of 3' : 'Company settings'} · {company.name}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Heading className="text-2xl font-extrabold">{heading}</Heading>
        <span
          className={
            'rounded-full px-3 py-1 text-xs font-bold ' +
            (verified ? 'bg-success/10 text-success' : 'bg-primary-soft text-primary')
          }
        >
          {verified
            ? 'Mail: verified'
            : saved?.status === 'FAILING'
              ? 'Mail: test failed'
              : 'Mail: not set up'}
        </span>
      </div>
      <p className="mt-2 text-muted">
        {verified && saved.lastVerifiedAt
          ? 'Verified ' + new Date(saved.lastVerifiedAt).toLocaleString()
          : 'Verify a sender for company invitations and project notifications.'}
      </p>
      <form
        onSubmit={submit}
        className="mt-5 space-y-5 rounded-[20px] bg-surface p-5 shadow-card sm:p-7"
      >
        <fieldset disabled={busy} className="min-w-0 space-y-5">
          <legend className="mb-4 flex items-center gap-2 font-extrabold">
            <Mail size={18} className="text-primary" />
            Mail provider
          </legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(['SMTP', 'GOOGLE_OAUTH2', 'MICROSOFT_OAUTH2'] as const).map((p, i) => (
              <button
                key={p}
                type="button"
                aria-pressed={p === provider}
                className={
                  button +
                  ' border ' +
                  (p === provider
                    ? 'border-primary bg-primary-soft text-primary'
                    : 'border-border hover:bg-surface-2')
                }
                onClick={() => {
                  setProvider(p);
                  setMessage('');
                }}
              >
                {['SMTP', 'Google OAuth2', 'Microsoft 365 OAuth2'][i]}
              </button>
            ))}
          </div>
          {settings.local && (
            <p className="rounded-xl bg-surface-2 p-3 text-sm">
              Choose Off (Mailpit) to use localhost on port 1025. Development sends only to Mailpit.{' '}
              <a
                className="font-bold text-primary underline"
                target="_blank"
                rel="noreferrer"
                href="http://localhost:8025"
              >
                Open Mailpit
              </a>
            </p>
          )}
          <div className="grid gap-4 font-semibold sm:grid-cols-2">
            <label>
              SMTP host
              <input
                className={inputStyle}
                value={currentHost}
                onChange={(e) => setHost(e.target.value)}
                readOnly={!smtp || local}
                required
                placeholder="smtp.example.com"
              />
            </label>
            <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-3">
              <label>
                Security
                <Select
                  wrapperClassName="mt-2"
                  className={inputStyle + ' mt-0'}
                  name="secureMode"
                  disabled={!smtp}
                  value={smtp ? security : 'STARTTLS'}
                  onChange={(e) => changeSecurity(e.target.value as Security)}
                >
                  <option value="STARTTLS">STARTTLS</option>
                  <option value="TLS">SSL/TLS</option>
                  {settings.local && smtp && <option value="MAILPIT">Off (Mailpit)</option>}
                </Select>
              </label>
              <label>
                Port
                <input
                  className={inputStyle}
                  inputMode="numeric"
                  required
                  value={smtp ? port : '587'}
                  readOnly={!smtp || local}
                  onChange={(e) => setPort(e.target.value)}
                />
              </label>
            </div>
            {!local && (
              <label>
                {smtp ? 'Username' : 'Mailbox email'}
                <input
                  className={inputStyle}
                  type={smtp ? 'text' : 'email'}
                  name="username"
                  defaultValue={saved?.username}
                  autoComplete="off"
                  required
                />
              </label>
            )}
            {!local && smtp && (
              <label>
                Password
                <input
                  className={inputStyle}
                  type="password"
                  name="secret"
                  autoComplete="new-password"
                  placeholder={connected ? 'Leave blank to keep saved password' : 'SMTP password'}
                  required={!connected}
                  maxLength={4096}
                />
              </label>
            )}
            <label>
              From name
              <input
                className={inputStyle}
                name="fromName"
                maxLength={100}
                required
                defaultValue={saved?.fromName ?? company.name}
              />
            </label>
            <label>
              From address
              <input
                className={inputStyle}
                name="fromAddress"
                type="email"
                required
                defaultValue={
                  saved?.fromAddress ?? (local ? 'projects@' + company.slug + '.example' : '')
                }
                placeholder="projects@example.com"
              />
            </label>
            <label>
              Reply-to (optional)
              <input
                className={inputStyle}
                type="email"
                name="replyTo"
                defaultValue={saved?.replyTo ?? ''}
              />
            </label>
          </div>
          {!smtp && (
            <div>
              {settings.oauth[provider] ? (
                <>
                  <p className="mb-3 text-muted">
                    Connecting saves these settings. Authorize the mailbox entered above.
                  </p>
                  <button value="connect" className={secondary}>
                    {connected ? 'Reconnect' : 'Connect'} mailbox <ArrowRight size={16} />
                  </button>
                </>
              ) : (
                <p className="text-muted">
                  The server administrator needs to configure this OAuth provider before you can
                  connect.
                </p>
              )}
            </div>
          )}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-5">
          <button value="test" disabled={busy || needsAuth} className={secondary}>
            <Send size={16} />
            Send test email
          </button>
          <span className="text-xs text-muted">To your signed-in address · 5 tests per hour</span>
        </div>
        {message && (
          <p role="status" className="rounded-xl bg-primary-soft p-3 font-semibold">
            {message}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          {setup && (
            <button value="skip" formNoValidate disabled={busy} className={secondary + ' flex-1'}>
              {saved ? 'Continue later' : 'Skip for now'}
            </button>
          )}
          <button
            value="save"
            disabled={busy || needsAuth}
            className={button + ' flex-1 bg-primary text-primary-fg'}
          >
            {setup ? 'Save and continue' : 'Save settings'}
          </button>
        </div>
        {setup && (
          <p className="text-center text-sm text-muted">
            You can do this later in Settings &gt; Mail
          </p>
        )}
      </form>
      <details className="mt-5 rounded-card border border-border bg-surface p-5">
        <summary className="cursor-pointer font-bold">
          <ShieldCheck size={18} className="mr-2 inline text-primary" />
          Sender domain help
        </summary>
        <div className="mt-3 space-y-2 leading-6 text-muted">
          <p>
            <strong>SPF</strong> lists which servers can send for your domain.
          </p>
          <p>
            <strong>DKIM</strong> adds a digital signature that recipients can check.
          </p>
          <p>
            <strong>DMARC</strong> checks that your From domain matches authenticated mail and sets
            a policy for failures.
          </p>
          <p>Ask your mail provider for the DNS records for your domain.</p>
        </div>
      </details>
    </section>
  );
}
