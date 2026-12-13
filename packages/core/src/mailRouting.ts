export type MailConfigStatus = 'UNVERIFIED' | 'VERIFIED' | 'FAILING';

export type CompanyMailDecision =
  | { action: 'SEND' }
  | { action: 'HOLD'; reason: 'NO_CONFIG' | 'UNVERIFIED' | 'FAILING' }
  | { action: 'DROP'; reason: 'TOO_OLD' };

/** How long a held company email waits for the company to fix its mail settings. */
export const HOLD_MAX_DAYS = 7;

/**
 * Company emails ONLY go through the company's own verified config.
 * There is deliberately no "fall back to platform mailer" branch.
 */
export function routeCompanyMail(
  config: { status: MailConfigStatus } | null,
  queuedAt: Date,
  now: Date,
): CompanyMailDecision {
  const ageDays = (now.getTime() - queuedAt.getTime()) / 86_400_000;
  if (!config || config.status !== 'VERIFIED') {
    if (ageDays > HOLD_MAX_DAYS) return { action: 'DROP', reason: 'TOO_OLD' };
    if (!config) return { action: 'HOLD', reason: 'NO_CONFIG' };
    return { action: 'HOLD', reason: config.status === 'FAILING' ? 'FAILING' : 'UNVERIFIED' };
  }
  return { action: 'SEND' };
}

export type SmtpErrorKind = 'retry' | 'auth' | 'permanent';

/** Classify a Nodemailer error into what the worker should do next. */
export function classifySmtpError(err: { code?: string; responseCode?: number }): SmtpErrorKind {
  if (err.code === 'EAUTH' || err.responseCode === 535 || err.responseCode === 534) return 'auth';
  if (err.responseCode && err.responseCode >= 500) return 'permanent';
  // timeouts, connection resets, DNS hiccups, 4xx greylisting
  return 'retry';
}

export const MAX_MAIL_ATTEMPTS = 5;

/** Exponential backoff in seconds: 30s, 2m, 8m, 32m, ~2h. */
export function retryDelaySeconds(attempt: number): number {
  return 30 * 4 ** Math.max(0, attempt - 1);
}

/** Has this company used up its hourly sending limit? */
export function overHourlyLimit(sentLastHour: number, hourlyLimit: number): boolean {
  return sentLastHour >= hourlyLimit;
}

/** Fields that, when changed, make a VERIFIED config UNVERIFIED again. */
export const REVERIFY_FIELDS = [
  'provider',
  'host',
  'port',
  'secureMode',
  'username',
  'fromAddress',
  'secret',
] as const;

export function needsReverify(changed: string[]): boolean {
  return changed.some((f) => (REVERIFY_FIELDS as readonly string[]).includes(f));
}

export function showMailReminder(
  status: MailConfigStatus | null,
  dismissed: Date | null,
  now: Date,
) {
  return (
    status !== 'VERIFIED' && (!dismissed || now.getTime() - dismissed.getTime() >= 7 * 86400000)
  );
}
