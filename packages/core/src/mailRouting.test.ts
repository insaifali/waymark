import { showMailReminder } from './mailRouting';
import { describe, expect, it } from 'vitest';
import {
  classifySmtpError,
  needsReverify,
  overHourlyLimit,
  retryDelaySeconds,
  routeCompanyMail,
} from './mailRouting';

const now = new Date('2026-12-12T10:00:00Z');
const hourAgo = new Date('2026-12-12T09:00:00Z');

describe('routeCompanyMail', () => {
  it('sends only with a verified config', () => {
    expect(routeCompanyMail({ status: 'VERIFIED' }, hourAgo, now)).toEqual({ action: 'SEND' });
  });
  it('worked example: company skipped mail setup → invite is held, not sent elsewhere', () => {
    expect(routeCompanyMail(null, hourAgo, now)).toEqual({ action: 'HOLD', reason: 'NO_CONFIG' });
  });
  it('holds while unverified or failing', () => {
    expect(routeCompanyMail({ status: 'UNVERIFIED' }, hourAgo, now)).toEqual({
      action: 'HOLD',
      reason: 'UNVERIFIED',
    });
    expect(routeCompanyMail({ status: 'FAILING' }, hourAgo, now)).toEqual({
      action: 'HOLD',
      reason: 'FAILING',
    });
  });
  it('drops held mail after 7 days', () => {
    expect(routeCompanyMail(null, new Date('2026-12-01T00:00:00Z'), now)).toEqual({
      action: 'DROP',
      reason: 'TOO_OLD',
    });
  });
});

describe('errors and limits', () => {
  it('classifies SMTP errors', () => {
    expect(classifySmtpError({ code: 'EAUTH', responseCode: 535 })).toBe('auth');
    expect(classifySmtpError({ code: 'ETIMEDOUT' })).toBe('retry');
    expect(classifySmtpError({ responseCode: 421 })).toBe('retry');
    expect(classifySmtpError({ responseCode: 550 })).toBe('permanent');
  });
  it('backs off', () => {
    expect([1, 2, 3].map(retryDelaySeconds)).toEqual([30, 120, 480]);
  });
  it('hourly limit', () => {
    expect(overHourlyLimit(300, 300)).toBe(true);
    expect(overHourlyLimit(299, 300)).toBe(false);
  });
  it('changing the password or host needs a new test; changing the from name does not', () => {
    expect(needsReverify(['secret'])).toBe(true);
    expect(needsReverify(['host'])).toBe(true);
    expect(needsReverify(['fromName', 'replyTo'])).toBe(false);
  });
});

it('only a recent dismissal hides the setup reminder', () => {
  const now = new Date(7 * 86400000);
  expect(showMailReminder('VERIFIED', null, now)).toBe(false);
  expect(showMailReminder(null, new Date(1), now)).toBe(false);
  expect(showMailReminder('FAILING', new Date(0), now)).toBe(true);
  expect(showMailReminder('UNVERIFIED', null, now)).toBe(true);
});

it('never releases expired mail even after verification', () => {
  expect(
    routeCompanyMail({ status: 'VERIFIED' }, new Date(now.getTime() - 7 * 86400000 - 1), now)
      .action,
  ).toBe('DROP');
});
