import { unread } from './chat';
import { Router } from 'express';
import { getPrisma, scoped } from '@waymark/db';
import { membershipSchema, type WorkspaceProject } from '@waymark/shared';
import { requireOrg } from '../middleware/auth';
import { notFound } from '../lib/errors';

export const workspace = Router();
workspace.get('/:membershipId', requireOrg('issue.read'), async (req, res) => {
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
        take: 24,
        select: {
          number: true,
          title: true,
          type: true,
          status: { select: { name: true, category: true } },
          assigneeId: true,
          assignee: { select: { name: true } },
          dueDate: true,
          _count: { select: { comments: true, attachments: true } },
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
