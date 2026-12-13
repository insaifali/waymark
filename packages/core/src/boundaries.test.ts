import { expect, it } from 'vitest';
import * as core from './index';

it('handles empty and equal rank boundaries', () => {
  expect(core.initialRanks(0)).toEqual([]);
  expect(core.isValidRank('a0')).toBe(false);
  expect(() => core.rankBetween('a', 'a')).toThrow();
  expect(core.rankBetween(null, '01')).toBe('00i');
});
it('keeps suggested keys valid through collisions and numeric names', () => {
  expect(core.suggestProjectKey('123', ['P123', 'P1232'])).toBe('P1233');
  expect(core.suggestProjectKey('')).toBe('PRJ');
  expect(core.parseIssueKey('AB-01')).toBeNull();
  expect(core.parseIssueKey(' AB-999999999 ')).toEqual({ projectKey: 'AB', number: 999999999 });
});
it('denies access outside a project and reserves company deletion for owners', () => {
  expect(core.canInProject('viewer', false, 'chat.read')).toBe(false);
  expect(core.can('admin', 'org.delete')).toBe(false);
  expect(core.canChangeRole('member', 'viewer', 'admin')).toBe(false);
});
it('counts zero as an estimate and zero WIP as a closed column', () => {
  expect(
    core.canTransition({
      fromStatusId: 'a',
      toStatusId: 'b',
      actor: { userId: 'u', orgRole: 'member' },
      issue: { assigneeId: null, storyPoints: 0 },
      transitions: [{ fromStatusId: 'a', toStatusId: 'b', requireEstimate: true }],
    }),
  ).toEqual({ ok: true });
  expect(core.wouldExceedWip(0, 0)).toBe(true);
  expect(core.allToAll(['a'])).toEqual([]);
});
it('counts leap days, missing estimates and one-day sprints', () => {
  expect(core.daysLeft('2028-03-01', '2028-02-28')).toBe(3);
  expect(core.sumPoints([{ storyPoints: null }, { storyPoints: 0 }])).toBe(0);
  expect(core.burndown('2028-02-29', '2028-02-29', 3, [], '2028-02-29')).toEqual([
    { date: '2028-02-29', ideal: 0, remaining: 3 },
  ]);
});
it('deduplicates mentions, skips the actor and keeps mandatory invitations enabled', () => {
  const ctx = { actorId: 'a', allowedUserIds: ['a', 'b'], mentionedIds: ['a', 'b', 'b', 'c'] };
  expect(core.recipientsFor({ ...ctx, event: 'chat.mentioned' }, [])).toEqual({
    inApp: ['b'],
    email: [],
  });
  expect(core.audienceFor({ ...ctx, event: 'sprint.completed' })).toEqual(['b']);
  expect(
    core.wants('b', 'org.invited', 'email', [
      { userId: 'b', event: 'org.invited', email: false, inApp: false },
    ]),
  ).toBe(true);
});
it('holds through day seven and expires immediately afterwards without configuration', () => {
  const week = 7 * 86400000;
  expect(core.routeCompanyMail(null, new Date(0), new Date(week)).action).toBe('HOLD');
  expect(core.routeCompanyMail(null, new Date(0), new Date(week + 1)).action).toBe('DROP');
  expect(core.classifySmtpError({ responseCode: 534 })).toBe('auth');
  expect(core.needsReverify([])).toBe(false);
});
it('includes the exact edit and deletion cutoffs, never a deleted message', () => {
  const msg = { senderId: 'u', createdAt: new Date(0), deletedAt: null };
  for (const [fn, limit] of [
    [core.canEditMessage, 900000],
    [core.canDeleteForEveryone, 3600000],
  ] as const) {
    expect(fn(msg, 'u', new Date(limit))).toBe(true);
    expect(fn(msg, 'u', new Date(limit + 1))).toBe(false);
    expect(fn({ ...msg, deletedAt: new Date(1) }, 'u', new Date(2))).toBe(false);
  }
});
it('handles lone senders, repeated handles and maximum size messages', () => {
  expect(core.tickState(0, 0, 0)).toBe('sent');
  expect(
    core.mentionedUserIds(
      core.tokenizeChatBody('@Sam @sam @unknown', [{ userId: 'u', handle: 'sam' }]),
    ),
  ).toEqual(['u']);
  expect(core.normaliseChatBody('x'.repeat(4000)).ok).toBe(true);
  expect(core.normaliseChatBody('\u0000 ').ok).toBe(false);
});

it('allows digest opt-out but excludes invitations from editable preferences', () => {
  expect(core.editableEvents).not.toContain('org.invited');
  expect(
    core.wants('a', 'daily.digest', 'email', [
      { userId: 'a', event: 'daily.digest', email: false, inApp: true },
    ]),
  ).toBe(false);
});
