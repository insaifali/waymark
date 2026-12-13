import '../env';
import { expect, it } from 'vitest';
import { scoped } from '@waymark/db';
import { dailyForCompany } from '../../../worker/src/daily';
import { fixture, localDatabase } from './database';
it('sends due reminders and digest with unread mentions only to eligible members', async () => {
  const db = localDatabase(),
    a = await fixture(db);
  const { orgId, userId } = a.auth;
  try {
    const now = new Date('2026-12-13T03:00:00Z');
    await db.issue.update({
      where: scoped(orgId, { id: a.ids.issue }),
      data: { assigneeId: userId, dueDate: new Date('2026-12-14') },
    });
    for (const readAt of [now, null])
      await db.notification.create({
        data: scoped(orgId, {
          userId,
          readAt,
          event: 'chat.mentioned',
          title: 'Chat',
          link: '/projects/TST/chat',
        }),
      });
    const sent: string[] = [];
    await dailyForCompany(orgId, now, async (org, event, to, data) => {
      expect([org, to]).toEqual([orgId, userId]);
      if (event === 'daily.digest') expect(data.summary).toContain('1 unread chat mention');
      sent.push(event);
      return 'ok';
    });
    expect(sent).toEqual(['issue.due_soon', 'daily.digest']);
  } finally {
    await a.cleanup();
    await db.$disconnect();
  }
});
