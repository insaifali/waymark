import { useState, type FormEvent } from 'react';
import { Check, KeyRound } from 'lucide-react';
import { passwordChecks } from '@waymark/core';
import { changePasswordSchema } from '@waymark/shared';
import { api } from '../lib/api';
import { Button } from './ui/button';

const fields = [
  ['currentPassword', 'Current password'],
  ['newPassword', 'New password'],
  ['confirmPassword', 'Confirm new password'],
] as const;
const empty = { currentPassword: '', newPassword: '', confirmPassword: '' };

export function ChangePassword() {
  const [values, setValues] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const { currentPassword, newPassword, confirmPassword } = values;
  const mismatch = confirmPassword && newPassword !== confirmPassword;
  const same = newPassword && currentPassword === newPassword;
  const valid =
    changePasswordSchema.safeParse({ currentPassword, newPassword }).success &&
    !mismatch &&
    !!confirmPassword;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await api('/api/privacy/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setValues(empty);
      setSaved(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not change your password. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="space-y-3 rounded-card border border-border bg-surface p-5 shadow-sm"
      aria-labelledby="password-heading"
    >
      <h2 id="password-heading" className="flex items-center gap-2 text-lg font-bold">
        <KeyRound size={19} className="text-primary" />
        Change password
      </h2>
      <p className="text-muted">
        This changes your password for all companies and signs you out on other devices.
      </p>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 lg:grid-cols-3">
          {fields.map(([name, label]) => (
            <label key={name} className="min-w-0 font-semibold">
              {label}
              <input
                type="password"
                required
                maxLength={128}
                disabled={busy}
                name={name}
                autoComplete={name === 'currentPassword' ? 'current-password' : 'new-password'}
                value={values[name]}
                onChange={(e) => {
                  setValues({ ...values, [name]: e.target.value });
                  setSaved(false);
                  setError('');
                }}
                className="mt-2 block min-h-11 w-full rounded-xl border border-border bg-bg px-3 text-base font-medium sm:text-sm"
              />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold">
            {passwordChecks(newPassword).map(({ met, label }) => (
              <li
                key={label}
                className={'flex items-center gap-1 ' + (met ? 'text-success' : 'text-muted')}
              >
                {met ? (
                  <Check aria-label="Met" size={14} />
                ) : (
                  <span className="mx-1 size-1.5 rounded-full bg-current" />
                )}
                {label}
              </li>
            ))}
          </ul>
          <Button type="submit" disabled={busy || !valid}>
            {busy ? 'Updating…' : 'Change password'}
          </Button>
        </div>
        {(error || same || mismatch) && (
          <p role="alert" className="text-danger">
            {error || (same ? 'Choose a different new password.' : 'New passwords do not match.')}
          </p>
        )}
        {saved && (
          <p role="status" className="text-success">
            Password changed. You’re still signed in on this device.
          </p>
        )}
      </form>
    </section>
  );
}
