import { passwordChecks, MIN_PASSWORD_LENGTH } from '@waymark/core';
import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Mail,
  LockKeyhole,
  UserRound,
  ArrowLeft,
  KeyRound,
  LoaderCircle,
} from 'lucide-react';
import {
  signInSchema,
  signUpSchema,
  forgotPasswordSchema,
  resetPasswordFormSchema,
  verifyEmailSchema,
} from '@waymark/shared';
import { ThemeToggle } from '../theme/ThemeToggle';
import { Logo } from '../components/AppShell';
import { AccountLandscape } from '../components/AccountLandscape';
import { API_URL } from '../lib/api';

const screens = {
  '/sign-in': [
    'Sign in',
    'Welcome back',
    'Sign in to your Waymark workspace.',
    'sign-in/email',
    signInSchema,
  ],
  '/sign-up': [
    'Create account',
    'Create your account',
    'Use your work email to get started.',
    'sign-up/email',
    signUpSchema,
  ],
  '/forgot-password': [
    'Send reset link',
    'Forgot your password?',
    'Enter your account email and we’ll send you a link to reset your password.',
    'request-password-reset',
    forgotPasswordSchema,
  ],
  '/reset-password': [
    'Save password',
    'Choose a new password',
    'This will sign you out on all devices.',
    'reset-password',
    resetPasswordFormSchema,
  ],
  '/verify-email': [
    'Verify email',
    'Verify your email',
    'Confirm this address to finish creating your account.',
    'verify-email',
    verifyEmailSchema,
  ],
  '/resend-verification': [
    'Send verification link',
    'Verify your email',
    'Enter your email to request a fresh link.',
    'send-verification-email',
    forgotPasswordSchema,
  ],
} as const;
export type AccountPath = keyof typeof screens;
export function isAccountPath(path: string): path is AccountPath {
  return Object.hasOwn(screens, path);
}

// Keep the email token out of request URLs, browser history and referrers.
const token = new URLSearchParams(location.hash.slice(1)).get('token');
if (token && ['/verify-email', '/reset-password'].includes(location.pathname))
  history.replaceState(null, '', location.pathname);

export function AccountPage({ path }: { path: AccountPath }) {
  const [action, title, hint, endpoint, schema] = screens[path];
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [show, setShow] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showConfirmation, setShowConfirmation] = useState(false);
  const checks = passwordChecks(password);
  const mismatch = confirmation.length > 0 && password !== confirmation;
  const signup = path === '/sign-up',
    signin = path === '/sign-in',
    reset = path === '/reset-password',
    verify = path === '/verify-email';
  const needsLink = (reset || verify) && !token;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = schema.safeParse({
      ...Object.fromEntries(new FormData(event.currentTarget)),
      token,
    });
    if (!result.success) {
      if (!mismatch)
        setError(result.error.issues[0]?.message ?? 'Check the details you entered and try again.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const response = await fetch(API_URL + '/api/auth/' + endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(result.data),
      });
      if (response.status === 429) {
        setError('Too many attempts. Please wait 15 minutes and try again.');
        return;
      }
      if (!response.ok) {
        setError(
          signin
            ? 'Check your email and password, and verify your email before signing in.'
            : reset || verify
              ? 'This link may have expired. Request a new one.'
              : 'Unable to complete this request. Please try again.',
        );
        return;
      }
      if (signin) {
        const invite = sessionStorage.getItem('waymark-invite');
        sessionStorage.removeItem('waymark-invite');
        location.replace(invite ? '/invite#' + invite : '/');
      } else if (verify) location.replace('/sign-in');
      else setDone(true);
    } catch {
      setError('Could not reach Waymark. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  const link = 'font-bold text-primary underline-offset-4 hover:underline focus-visible:underline';
  const field =
    'mt-2 h-12 w-full rounded-xl border border-muted/40 bg-surface pl-11 pr-3 text-base sm:text-sm font-medium placeholder:text-muted/80 hover:border-muted focus:border-primary focus:shadow-[var(--wm-focus)] transition-colors';
  return (
    <div className="account-entry grid min-h-dvh bg-surface lg:grid-cols-[53%_47%]">
      <div
        className="flex flex-col"
        data-password-form={((signup || reset) && !done && !needsLink) || undefined}
      >
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-6 sm:px-10 lg:px-12 lg:py-9">
          <Logo />
          <nav className="flex items-center gap-3 text-xs font-semibold text-muted">
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <ThemeToggle />
          </nav>
        </header>
        <main className="my-auto w-full px-6 pt-5 pb-16 sm:px-10 lg:pb-16">
          <section className="mx-auto max-w-[400px] motion-safe:animate-[arrive_320ms_ease-out]">
            {(done || (!signin && !signup && !reset)) && (
              <div className="mb-6 grid size-13 place-items-center rounded-2xl bg-primary-soft text-primary">
                {done ? (
                  <CheckCircle2 />
                ) : verify || path === '/resend-verification' ? (
                  <Mail />
                ) : (
                  <KeyRound />
                )}
              </div>
            )}
            <h1 className="text-[30px] font-extrabold leading-tight tracking-[-0.035em] sm:text-[34px]">
              {done ? (reset ? 'Password updated' : 'Check your inbox') : title}
            </h1>
            <p role="status" className="mt-3 mb-8 text-[15px] leading-6 text-muted">
              {done
                ? reset
                  ? 'You can now sign in.'
                  : 'If your address is eligible, a link will arrive shortly. It expires in one hour.'
                : needsLink
                  ? 'Open the link in your email or request another one.'
                  : hint}
            </p>
            {!done && !needsLink && (
              <form method="post" onSubmit={submit} className="space-y-5 font-bold">
                {signup && (
                  <label className="block">
                    Full name
                    <span className="relative block">
                      <UserRound
                        aria-hidden
                        size={18}
                        className="absolute top-[23px] left-4 text-muted"
                      />
                      <input
                        className={field}
                        name="name"
                        placeholder="Your full name"
                        required
                        maxLength={100}
                        autoComplete="name"
                      />
                    </span>
                  </label>
                )}
                {!reset && !verify && (
                  <label className="block">
                    Email address
                    <span className="relative block">
                      <Mail
                        aria-hidden
                        size={18}
                        className="absolute top-[23px] left-4 text-muted"
                      />
                      <input
                        className={field}
                        name="email"
                        placeholder="you@company.com"
                        type="email"
                        required
                        maxLength={254}
                        autoComplete="email"
                      />
                    </span>
                  </label>
                )}
                {(signup || signin || reset) && (
                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="password">{reset ? 'New password' : 'Password'}</label>
                      {signin && (
                        <a className={link + ' text-[13px]'} href="/forgot-password">
                          Forgot password?
                        </a>
                      )}
                    </div>
                    <div className="relative">
                      <LockKeyhole
                        aria-hidden
                        size={18}
                        className="absolute top-[23px] left-4 text-muted"
                      />
                      <input
                        className={field + ' pr-12'}
                        id="password"
                        placeholder={signin ? 'Enter your password' : 'At least 12 characters'}
                        name={reset ? 'newPassword' : 'password'}
                        required
                        minLength={signin ? 1 : MIN_PASSWORD_LENGTH}
                        aria-describedby={signin ? undefined : 'password-checks'}
                        onChange={
                          signin
                            ? undefined
                            : (e) => {
                                setPassword(e.currentTarget.value);
                                setError('');
                              }
                        }
                        maxLength={128}
                        autoComplete={signin ? 'current-password' : 'new-password'}
                        type={show ? 'text' : 'password'}
                      />
                      <button
                        className="absolute top-2 right-0 grid size-12 place-items-center text-muted"
                        type="button"
                        aria-label={show ? 'Hide password' : 'Show password'}
                        onClick={() => setShow(!show)}
                      >
                        {show ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    {!signin && (
                      <div id="password-checks" className="mt-3 rounded-xl bg-bg p-3">
                        <ul className="grid grid-cols-2 gap-2 text-xs font-medium">
                          {checks.map(({ label, met }) => (
                            <li
                              key={label}
                              className={
                                'flex items-center gap-2 ' + (met ? 'text-fg' : 'text-muted')
                              }
                            >
                              <input
                                type="checkbox"
                                checked={met}
                                disabled
                                aria-label={label}
                                className="size-4 shrink-0 appearance-none rounded border border-muted checked:border-primary checked:bg-primary"
                              />
                              {met && (
                                <svg
                                  aria-hidden
                                  viewBox="0 0 16 16"
                                  className="pointer-events-none absolute size-4 text-primary-fg"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                >
                                  <path d="M3 8l3 3 7-7" />
                                </svg>
                              )}
                              {label}
                            </li>
                          ))}
                        </ul>
                        <span className="sr-only" role="status">
                          {checks.filter((c) => c.met).length} of 4 password requirements met
                        </span>
                      </div>
                    )}
                  </div>
                )}
                {reset && (
                  <div>
                    <label htmlFor="confirm-password">Confirm password</label>
                    <div className="relative">
                      <LockKeyhole
                        aria-hidden
                        size={18}
                        className="absolute top-[23px] left-4 text-muted"
                      />
                      <input
                        className={field + ' pr-12'}
                        id="confirm-password"
                        placeholder="Repeat your new password"
                        name="confirmPassword"
                        required
                        maxLength={128}
                        autoComplete="new-password"
                        type={showConfirmation ? 'text' : 'password'}
                        onChange={(e) => {
                          setConfirmation(e.currentTarget.value);
                          setError('');
                        }}
                        aria-invalid={mismatch}
                        aria-describedby={mismatch ? 'password-mismatch' : undefined}
                      />
                      <button
                        className="absolute top-2 right-0 grid size-12 place-items-center text-muted"
                        type="button"
                        aria-label={showConfirmation ? 'Hide confirmation' : 'Show confirmation'}
                        onClick={() => setShowConfirmation(!showConfirmation)}
                      >
                        {showConfirmation ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    {mismatch && (
                      <p className="mt-2 text-sm text-fg" role="status" id="password-mismatch">
                        Passwords do not match.
                      </p>
                    )}
                  </div>
                )}
                {error && (
                  <p
                    role="alert"
                    className="rounded-xl border-l-4 border-danger bg-danger/10 px-4 py-3 text-sm font-medium"
                  >
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="group mt-7 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary text-[15px] font-bold text-primary-fg transition-opacity hover:opacity-90 disabled:cursor-wait disabled:opacity-70"
                >
                  {busy ? 'Please wait…' : action}
                  {busy ? (
                    <LoaderCircle size={18} aria-hidden className="animate-spin" />
                  ) : (
                    <ArrowRight
                      size={18}
                      aria-hidden
                      className="motion-safe:transition-transform group-hover:translate-x-1"
                    />
                  )}
                </button>
              </form>
            )}
            <div
              className={
                reset && !done
                  ? 'mt-4 flex flex-wrap items-center justify-center gap-x-5 text-sm text-muted'
                  : 'mt-7 space-y-4 text-center text-sm text-muted'
              }
            >
              {signin ? (
                <p>
                  New to Waymark?{' '}
                  <a className={link} href="/sign-up">
                    Create an account
                  </a>
                </p>
              ) : signup && !done ? (
                <p>
                  Already have an account?{' '}
                  <a className={link} href="/sign-in">
                    Sign in
                  </a>
                </p>
              ) : (
                <a className={link + ' inline-flex min-h-11 items-center gap-2'} href="/sign-in">
                  <ArrowLeft size={16} aria-hidden />
                  Back to sign in
                </a>
              )}
              {(signin || (done && signup) || verify) && (
                <p className="text-[13px]">
                  <a
                    className="inline-flex items-center gap-2 font-semibold underline-offset-4 hover:text-primary hover:underline"
                    href="/resend-verification"
                  >
                    <Mail size={15} aria-hidden />
                    Resend verification email
                  </a>
                </p>
              )}
              {reset && !done && (
                <p>
                  <a className={link} href="/forgot-password">
                    Request a new link
                  </a>
                </p>
              )}
            </div>
          </section>
        </main>
      </div>
      <AccountLandscape />
    </div>
  );
}
