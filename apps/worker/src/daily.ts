import { getPrisma, scoped } from '@waymark/db';
import { dailySummary, dueWindow } from '@waymark/core';
import { issueNotice, prepare } from '../../api/src/lib/notifications';
import type { companyQueue } from '../../api/src/lib/mailQueue';

export async function dailyForCompany(
  org: string,
  now: Date,
  queue: ReturnType<typeof companyQueue>,
) {
  const db = getPrisma();
  const issues = await db.issue.findMany({
    where: scoped(org, {
      dueDate: dueWindow(now),
      status: { category: { not: 'done' as const } },
      project: scoped(org, { archivedAt: null }),
      assigneeId: { not: null },
    }),
    select: { id: true },
  });
  for (const issue of issues)
    await issueNotice(undefined, org, '', issue.id, 'issue.due_soon', undefined, queue);
  const counts = await db.notification.groupBy({
    by: ['userId', 'event'],
    where: scoped(org, {
      event: { not: 'daily.digest' },
      readAt: null,
      user: { deletedAt: null, memberships: { some: scoped(org, {}) } },
    }),
    _count: true,
  });
  const summaries = new Map<string, { chat: number; updates: number }>();
  for (const row of counts) {
    const item = summaries.get(row.userId) ?? { chat: 0, updates: 0 };
    item[row.event === 'chat.mentioned' ? 'chat' : 'updates'] += row._count;
    summaries.set(row.userId, item);
  }
  for (const [id, { updates, chat }] of summaries) {
    const summary = dailySummary(updates, chat);
    if (!summary) continue;
    const deliver = await prepare(
      db,
      org,
      { event: 'daily.digest', actorId: '', allowedUserIds: [id] },
      summary,
      { link: '/notifications', summary },
    );
    await deliver(undefined, queue);
  }
}
