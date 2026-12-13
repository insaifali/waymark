import { expect, it } from 'vitest';
import * as s from './index';

const account = { name: 'Sam', email: 'sam@example.test', password: 'Abcdefghijk!' };
it('validates accounts without trimming passwords or accepting roles', () => {
  expect(s.signUpSchema.parse({ ...account, password: '  Abcdefgh!  ', role: 'owner' })).toEqual({
    ...account,
    password: '  Abcdefgh!  ',
  });
  expect(s.signUpSchema.safeParse({ ...account, password: 'short' }).success).toBe(false);
  expect(s.signInSchema.safeParse({ ...account, email: 'invalid' }).success).toBe(false);
  expect(s.forgotPasswordSchema.parse(account)).toEqual({ email: account.email });
  expect(
    s.resetPasswordSchema.safeParse({ token: ' ', newPassword: account.password }).success,
  ).toBe(false);
});
it('normalises slugs and rejects malformed companies', () => {
  expect(
    s.createCompanySchema.parse({ name: ' Demo ', slug: ' Demo-Co ', organizationId: 'other' }),
  ).toEqual({ name: 'Demo', slug: 'demo-co' });
  for (const slug of ['-demo', 'a--b', 'demo/', 'a b', 'x'.repeat(64)])
    expect(s.createCompanySchema.safeParse({ name: 'Demo', slug }).success).toBe(false);
});
it('normalises project keys, strips server fields and checks issue dates and estimates', () => {
  expect(s.createProjectSchema.parse({ name: 'Demo', key: ' ab2 ' }).key).toBe('AB2');
  expect(s.createProjectSchema.safeParse({ name: 'Demo', key: '2ab' }).success).toBe(false);
  const issue = { projectId: 'p', title: ' Fix ' };
  expect(
    s.createIssueSchema.parse({ ...issue, number: 4, organizationId: 'else', rank: 'x' }),
  ).toEqual({ projectId: 'p', title: 'Fix', type: 'task', priority: 'medium' });
  for (const fields of [
    { storyPoints: 0.5 },
    { storyPoints: 101 },
    { dueDate: '2026-02-29' },
    { title: ' ' },
    { type: 'bad' },
    { priority: 'bad' },
  ])
    expect(s.createIssueSchema.safeParse({ ...issue, ...fields }).success).toBe(false);
  expect(s.updateIssueSchema.safeParse({ version: 1, rank: 'x' }).success).toBe(false);
  expect(s.updateIssueSchema.parse({ version: 1, title: 'Next', projectId: 'other' })).toEqual({
    version: 1,
    title: 'Next',
  });
  expect(
    s.moveIssueSchema.safeParse({ version: 1, toStatusId: 'a', beforeId: 'b', afterId: 'b' })
      .success,
  ).toBe(false);
});
it('keeps comments plain and derives the author on the server', () => {
  expect(
    s.createCommentSchema.parse({ issueId: 'i', body: ' <b>ok</b> ', authorId: 'other' }),
  ).toEqual({ issueId: 'i', body: '<b>ok</b>' });
  for (const body of [' ', 'x'.repeat(10001)])
    expect(s.editCommentSchema.safeParse({ body }).success).toBe(false);
});
it('permits undated plans and one-day sprints but requires valid dates at start', () => {
  const plan = { name: 'Week 1', projectId: 'p' };
  expect(s.createSprintSchema.safeParse(plan).success).toBe(true);
  const dates = { startDate: '2028-02-29', endDate: '2028-02-29' };
  expect(s.startSprintSchema.parse({ ...dates, committedPoints: 42 })).toEqual(dates);
  for (const invalid of [
    { startDate: dates.startDate },
    { ...dates, endDate: '2028-02-28' },
    { ...dates, startDate: '2028-02-30' },
  ])
    expect(s.createSprintSchema.safeParse({ ...plan, ...invalid }).success).toBe(false);
  expect(s.startSprintSchema.safeParse({}).success).toBe(false);
  expect(s.completeSprintSchema.parse({ destinationSprintId: null })).toEqual({
    destinationSprintId: null,
  });
});
it('excludes owner invitations and unsafe mail fields', () => {
  expect(s.inviteSchema.safeParse({ email: account.email, role: 'owner' }).success).toBe(false);
  expect(s.inviteSchema.safeParse({ email: account.email, role: 'viewer' }).success).toBe(true);
  expect(s.mailProviderSchema.safeParse('OTHER').success).toBe(false);
});
it('rejects blank chat, invalid receipts, forged senders and unsafe page sizes', () => {
  const msg = { channelId: 'channel', clientMessageId: crypto.randomUUID(), body: 'hello' };
  expect(s.chatSendSchema.parse({ ...msg, senderId: 'fake' })).toEqual(msg);
  for (const body of [' ', '\u0000', 'x'.repeat(4001)])
    expect(s.chatEditSchema.safeParse({ body }).success).toBe(false);
  expect(s.chatSendSchema.safeParse({ ...msg, body: '  ' }).success).toBe(false);
  expect(s.chatSendSchema.safeParse({ ...msg, clientMessageId: 'duplicate' }).success).toBe(false);
  expect(s.chatReceiptSchema.safeParse({ channelId: ' ', messageId: 'm' }).success).toBe(false);
  expect(s.chatHistoryQuerySchema.parse({}).limit).toBe(50);
  expect(s.chatHistoryQuerySchema.parse({ limit: '100' }).limit).toBe(100);
  for (const limit of [0, 101, true, [2]])
    expect(s.chatHistoryQuerySchema.safeParse({ limit }).success).toBe(false);
  expect(s.chatSearchSchema.parse({ query: ' hello ' })).toEqual({ query: 'hello' });
});

it('enforces each new password rule without changing sign-in', () => {
  for (const password of [
    'Abcdefghij!',
    'abcdefghijk!',
    'ABCDEFGHIJK!',
    'Abcdefghijk1',
    'Abcdefghijk ',
    'Aa!' + 'x'.repeat(126),
  ]) {
    expect(s.signUpSchema.safeParse({ ...account, password }).success).toBe(false);
    expect(s.resetPasswordSchema.safeParse({ token: 'test', newPassword: password }).success).toBe(
      false,
    );
  }
  expect(s.signInSchema.safeParse({ ...account, password: 'existing' }).success).toBe(true);
  expect(s.signUpSchema.safeParse(account).success).toBe(true);
});
it('requires matching confirmation on the reset form and omits it from the request', () => {
  const data = { token: 'test', newPassword: account.password };
  expect(s.resetPasswordFormSchema.safeParse(data).success).toBe(false);
  expect(
    s.resetPasswordFormSchema.safeParse({ ...data, confirmPassword: account.password + 'x' })
      .success,
  ).toBe(false);
  expect(s.resetPasswordFormSchema.parse({ ...data, confirmPassword: account.password })).toEqual(
    data,
  );
});
