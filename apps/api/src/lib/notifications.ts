import type { Application } from 'express';
import { getPrisma, scoped } from '@waymark/db';
import { mentions, recipientsFor, type EventContext } from '@waymark/core';
import type { companyQueue, CompanyJob } from './mailQueue';
import { logger } from './logger';

type Queue = ReturnType<typeof companyQueue>;
type Notice = { id: string; userId: string; title: string; link: string };
export const liveNotices = new WeakMap<Application, (org: string, row: Notice) => Promise<void>>();
export const mailers = new WeakMap<Application, Queue>();
type Store = Pick<ReturnType<typeof getPrisma>, 'notification' | 'notificationPreference'>;

export async function prepare(
  db: Store,
  org: string,
  ctx: EventContext,
  title: string,
  data: CompanyJob['data'],
  createdAt?: Date,
  alreadySent?: ReturnType<typeof recipientsFor>,
) {
  const event = ctx.event;
  const prefs = await db.notificationPreference.findMany({
    where: { event, userId: { in: ctx.allowedUserIds } },
  });
  const targets = recipientsFor(
    ctx,
    prefs.map((p) => ({ ...p, event })),
    alreadySent,
  );
  const rows = targets.inApp.length
    ? await db.notification.createManyAndReturn({
        data: targets.inApp.map((userId) =>
          scoped(org, { userId, event, title, link: data.link, createdAt }),
        ),
        select: { id: true, title: true, link: true, userId: true },
      })
    : [];
  return async (app?: Application, queue = app ? mailers.get(app) : undefined) => {
    const publish = app && liveNotices.get(app);
    const results = await Promise.allSettled([
      ...rows.map(async (row) => publish?.(org, row)),
      ...targets.email.map(async (user) => queue?.(org, event, user, data)),
    ]);
    if (results.some((r) => r.status === 'rejected')) logger.warn('Notification delivery failed');
    return targets;
  };
}
export async function afterSave(task: Promise<void>) {
  try {
    await task;
  } catch {
    logger.warn('Notification unavailable');
  }
}
export async function issueNotice(
  app: Application | undefined,
  org: string,
  actorId: string,
  issueId: string,
  event: 'issue.assigned' | 'issue.status_changed' | 'issue.commented' | 'issue.due_soon',
  comment?: string,
  queue?: Queue,
) {
  const db = getPrisma();
  const issue = await db.issue.findFirst({
    where: scoped(org, { id: issueId, project: scoped(org, { archivedAt: null }) }),
    select: {
      number: true,
      title: true,
      assigneeId: true,
      reporterId: true,
      projectId: true,
      status: { select: { name: true } },
      watchers: { select: { userId: true } },
      project: {
        select: {
          key: true,
          members: {
            where: scoped(org, {
              user: { deletedAt: null, memberships: { some: scoped(org, {}) } },
            }),
            select: { userId: true, user: { select: { name: true } } },
          },
        },
      },
    },
  });
  if (!issue) return;
  const people = issue.project.members.map((m) => ({ id: m.userId, name: m.user.name }));
  const issueKey = issue.project.key + '-' + issue.number;
  const data = {
    link: '/issues/' + issueKey,
    projectId: issue.projectId,
    issueKey,
    issueTitle: issue.title,
  };
  const mentionedIds = comment ? mentions(comment, people) : [];
  const ctx = {
    actorId,
    mentionedIds,
    assigneeId: issue.assigneeId,
    reporterId: issue.reporterId,
    watcherIds: issue.watchers.map((w) => w.userId),
    allowedUserIds: people.map((p) => p.id),
  };
  const label = {
    'issue.assigned': 'Assigned to you',
    'issue.status_changed': 'Moved to ' + issue.status.name,
    'issue.commented': 'New comment',
    'issue.due_soon': 'Due today or tomorrow',
  }[event];
  let mentioned;
  if (mentionedIds.length) {
    const deliver = await prepare(
      db,
      org,
      { ...ctx, event: 'issue.mentioned', mentionedIds },
      'Mentioned in a comment on ' + issueKey + ' · ' + issue.title,
      data,
    );
    mentioned = await deliver(app, queue);
  }
  const deliver = await prepare(
    db,
    org,
    { ...ctx, event },
    label + ' · ' + issueKey + ' · ' + issue.title,
    { ...data, summary: label },
    undefined,
    mentioned,
  );
  await deliver(app, queue);
}
export async function sprintNotice(
  app: Application,
  org: string,
  actorId: string,
  projectId: string,
  id: string,
  event: 'sprint.started' | 'sprint.completed',
) {
  const db = getPrisma();
  const row = await db.sprint.findFirstOrThrow({
    where: scoped(org, { projectId, id }),
    select: {
      name: true,
      project: {
        select: {
          key: true,
          members: {
            where: scoped(org, {
              user: { deletedAt: null, memberships: { some: scoped(org, {}) } },
            }),
            select: { userId: true },
          },
        },
      },
    },
  });
  const summary =
    (event === 'sprint.started' ? 'Sprint started' : 'Sprint completed') + ' · ' + row.name;
  const deliver = await prepare(
    db,
    org,
    { event, actorId, allowedUserIds: row.project.members.map((m) => m.userId) },
    summary,
    { projectId, link: '/projects/' + row.project.key + '/backlog', summary },
  );
  await deliver(app);
}
