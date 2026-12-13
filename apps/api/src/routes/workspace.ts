import { flow, velocity, completedPoints, sumPoints, burndown } from '@waymark/core';
import { unread } from './chat';
import { Router } from 'express';
import { getPrisma, scoped } from '@waymark/db';
import {
  membershipSchema,
  workspaceQuery,
  projectParams,
  type ProjectReport,
  type WorkspaceProject,
} from '@waymark/shared';
import { requireOrg } from '../middleware/auth';
import { badRequest, notFound } from '../lib/errors';

export const workspace = Router();
workspace.get('/:membershipId', requireOrg('issue.read'), async (req, res) => {
  const query = workspaceQuery.safeParse(req.query);
  if (!query.success) throw badRequest();
  const input = membershipSchema.safeParse(req.params);
  if (!input.success) throw notFound();
  const { userId, orgId } = req.auth!;
  const org = orgId!;
  const db = getPrisma();
  const mine = scoped(org, { userId });
  await db.member.findFirstOrThrow({
    where: scoped(org, { id: input.data.membershipId, userId }),
    select: { id: true },
  });
  const projects = await db.project.findMany({
    where: scoped(org, { archivedAt: null, members: { some: mine } }),
    orderBy: { name: 'asc' },
    select: {
      id: true,
      key: true,
      name: true,
      members: {
        where: scoped(org, { user: { deletedAt: null } }),
        select: { user: { select: { name: true } } },
        orderBy: { createdAt: 'asc' },
        take: 12,
      },
      chatChannel: {
        select: {
          id: true,
          members: { where: mine, select: { id: true, lastReadMessageId: true } },
        },
      },
      sprints: {
        where: scoped(org, { state: 'active' as const }),
        take: 1,
        orderBy: { startDate: 'desc' },
        select: {
          name: true,
          goal: true,
          startDate: true,
          endDate: true,
          issues: { where: scoped(org, {}), select: { status: { select: { category: true } } } },
        },
      },
      issues: {
        where: scoped(org, {}),
        orderBy: [{ updatedAt: 'desc' }, { number: 'asc' }],
        ...(query.data.full ? {} : { take: 24 }),
        select: {
          number: true,
          priority: true,
          updatedAt: true,
          storyPoints: true,
          watchers: { where: { userId }, select: { userId: true } },
          title: true,
          type: true,
          status: { select: { name: true, category: true } },
          assigneeId: true,
          assignee: { select: { name: true } },
          dueDate: true,
          _count: { select: { comments: true, attachments: true, watchers: true } },
        },
      },
    },
  });
  res.json(
    await Promise.all(
      projects.map(async (p): Promise<WorkspaceProject> => {
        const channel = p.chatChannel;
        const member = channel?.members[0];
        const sprint = p.sprints[0];
        return {
          id: p.id,
          key: p.key,
          name: p.name,
          chat: !!member,
          channelId: channel && member ? channel.id : null,
          unread:
            channel && member
              ? await db.chatMessage.count({
                  where: await unread(db, org, channel.id, userId, member.lastReadMessageId),
                })
              : 0,
          members: p.members.map((m) => m.user.name),
          sprint: sprint
            ? {
                name: sprint.name,
                goal: sprint.goal,
                start: sprint.startDate?.toISOString() ?? null,
                end: sprint.endDate?.toISOString() ?? null,
                done: sprint.issues.filter((i) => i.status.category === 'done').length,
                total: sprint.issues.length,
              }
            : null,
          issues: p.issues.map((i) => ({
            key: p.key + '-' + i.number,
            title: i.title,
            type: i.type,
            priority: i.priority,
            updated: i.updatedAt.toISOString(),
            points: i.storyPoints,
            watching: i.watchers.length > 0,
            status: i.status.name,
            category: i.status.category,
            assigned: i.assigneeId === userId,
            assignee: i.assignee?.name ?? null,
            due: i.dueDate?.toISOString() ?? null,
            ...i._count,
          })),
        };
      }),
    ),
  );
});

const day = (date: Date) => date.toISOString().slice(0, 10);
workspace.get('/:membershipId/reports/:projectId', requireOrg('issue.read'), async (req, res) => {
  const parsed = projectParams.safeParse(req.params);
  if (!parsed.success) throw notFound();
  const org = req.auth!.orgId!,
    userId = req.auth!.userId;
  const { membershipId, projectId } = parsed.data;
  const now = new Date(),
    today = day(now);
  const since = new Date(Date.parse(today) - 13 * 86400000);
  const project = await getPrisma().project.findFirstOrThrow({
    where: scoped(org, {
      id: projectId,
      archivedAt: null,
      members: { some: scoped(org, { userId }) },
      organization: { members: { some: scoped(org, { id: membershipId, userId }) } },
    }),
    select: {
      workflow: {
        select: { statuses: { where: scoped(org, {}), select: { name: true, category: true } } },
      },
      issues: {
        where: scoped(org, {}),
        select: {
          createdAt: true,
          status: { select: { category: true } },
          activities: {
            where: scoped(org, { field: 'status', createdAt: { gte: since } }),
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: { createdAt: true, fromValue: true },
          },
        },
      },
      sprints: {
        where: scoped(org, { state: { in: ['active' as const, 'completed' as const] } }),
        orderBy: [{ completedAt: 'desc' }, { startDate: 'desc' }],
        take: 13,
        select: {
          id: true,
          name: true,
          startDate: true,
          endDate: true,
          completedAt: true,
          state: true,
          committedPoints: true,
          issues: {
            where: scoped(org, {}),
            select: {
              storyPoints: true,
              resolvedAt: true,
              updatedAt: true,
              status: { select: { category: true } },
            },
          },
        },
      },
    },
  });
  const categories = new Map(project.workflow?.statuses.map((s) => [s.name, s.category]));
  const counts = flow(
    today,
    project.issues.map((i) => ({
      created: day(i.createdAt),
      category: i.status.category,
      changes: i.activities.flatMap((a) => {
        const from = a.fromValue && categories.get(a.fromValue);
        return from ? [{ day: day(a.createdAt), from }] : [];
      }),
    })),
  );
  const sprints = project.sprints.map((s) => {
    const issues = s.issues.map((i) => ({
      storyPoints: i.storyPoints,
      doneOn: i.status.category === 'done' ? day(i.resolvedAt ?? i.updatedAt) : null,
    }));
    const committed = s.committedPoints ?? sumPoints(issues);
    const burn =
      s.startDate &&
      s.endDate &&
      s.endDate >= s.startDate &&
      s.endDate.getTime() - s.startDate.getTime() <= 366 * 86400000
        ? burndown(day(s.startDate), day(s.endDate), committed, issues, day(s.completedAt ?? now))
        : [];
    return {
      id: s.id,
      name: s.name,
      active: s.state === 'active',
      committed,
      completed: completedPoints(issues),
      burn,
    };
  });
  const report: ProjectReport = {
    flow: counts,
    sprints,
    velocity: velocity(
      sprints
        .filter((s) => !s.active)
        .map((s) => s.completed)
        .reverse(),
    ),
  };
  res.set('Cache-Control', 'no-store').json(report);
});
