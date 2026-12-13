import { it, expect } from 'vitest';
import { dailySummary, dueWindow, recipientsFor } from './notifications';
it('covers today and tomorrow in Colombo across the year boundary', () => {
  expect(dueWindow(new Date('2026-12-30T19:00:00Z'))).toEqual({
    gte: new Date('2026-12-31T00:00:00Z'),
    lt: new Date('2027-01-02T00:00:00Z'),
  });
});
it('skips empty summaries and includes unread chat mentions', () => {
  expect(dailySummary(0, 0)).toBeNull();
  expect(dailySummary(2, 1)).toBe('2 unread updates · 1 unread chat mention');
  expect(
    recipientsFor({ event: 'daily.digest', actorId: '', allowedUserIds: ['a'] }, [
      { userId: 'a', event: 'daily.digest', inApp: true, email: false },
    ]),
  ).toEqual({ email: [], inApp: ['a'] });
});
it('avoids duplicate comment alerts per channel when the assignee is mentioned', () => {
  const ctx = {
    event: 'issue.commented' as const,
    actorId: 'a',
    assigneeId: 'b',
    allowedUserIds: ['a', 'b'],
  };
  expect(recipientsFor(ctx, [], { email: ['b'], inApp: [] })).toEqual({ inApp: ['b'], email: [] });
});
