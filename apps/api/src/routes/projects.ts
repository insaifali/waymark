import { wire } from './chat';
import { broadcastChat } from '../socket/events';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { Prisma, getPrisma, scoped } from '@waymark/db';
import { allToAll, DEFAULT_STATUSES, can, canInProject, type Action } from '@waymark/core';
import {
  createProjectSchema,
  projectSettingsSchema,
  projectParams,
  projectMemberSchema,
  projectArchiveSchema,
  membershipSchema,
  type ProjectDirectoryEntry,
} from '@waymark/shared';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { requireOrg } from '../middleware/auth';

export const projects = Router();
projects.use(requireOrg('issue.read'));
function parse<T>(schema: z.ZodType<T>, value: unknown) {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw badRequest();
  return parsed.data;
}

// A membership ID guards against a company switch in another tab. Scope always comes from the session.
projects.get('/:membershipId', async (req, res) => {
  const { membershipId } = parse(membershipSchema, req.params);
  const { orgId, userId } = req.auth!;
  const org = orgId!;
  const db = getPrisma();
  const actor = await db.member.findFirstOrThrow({
    where: scoped(org, { id: membershipId, userId }),
  });
  const all = canInProject(actor.role, false, 'issue.read');
  const rows = await db.project.findMany({
    where: scoped(org, all ? {} : { archivedAt: null, members: { some: scoped(org, { userId }) } }),
    orderBy: { name: 'asc' },
    select: {
      id: true,
      key: true,
      name: true,
      description: true,
      archivedAt: true,
      members: {
        where: scoped(org, { user: { deletedAt: null } }),
        orderBy: { createdAt: 'asc' },
        select: {
          role: true,
          user: {
            select: { name: true, memberships: { where: scoped(org, {}), select: { id: true } } },
          },
        },
      },
    },
  });
  res.json(
    rows.map(({ archivedAt, members, ...p }): ProjectDirectoryEntry => ({
      ...p,
      archived: !!archivedAt,
      members: members.flatMap(({ user, role }) =>
        user.memberships.map((m) => ({ memberId: m.id, name: user.name, role })),
      ),
    })),
  );
});

const actions = {
  create: 'project.create',
  update: 'project.update',
  add: 'project.members.manage',
  remove: 'project.members.manage',
  archive: 'project.delete',
} as const satisfies Record<string, Action>;
function change(operation: keyof typeof actions): RequestHandler {
  return async (req, res) => {
    const { orgId, userId } = req.auth!;
    const org = orgId!;
    const params =
      operation === 'create'
        ? { ...parse(membershipSchema, req.params), projectId: null }
        : parse(projectParams, req.params);
    const { membershipId } = params;
    let system: ReturnType<typeof wire> | undefined;
    let users: string[] = [];
    try {
      const result = await getPrisma().$transaction(
        async (tx) => {
          const actor = await tx.member.findFirstOrThrow({
            where: scoped(org, { id: membershipId, userId }),
          });
          const audit = (id: string, action: string) =>
            tx.auditLog.create({
              data: scoped(org, {
                actorId: userId,
                action: 'project.' + action,
                targetType: 'project',
                targetId: id,
              }),
            });
          const permission = actions[operation];
          if (params.projectId === null) {
            if (!can(actor.role, permission)) throw forbidden();
            const input = parse(createProjectSchema.strict(), req.body);
            const { id, key } = await tx.project.create({ data: scoped(org, input) });
            const projectId = id;
            await tx.projectMember.create({
              data: scoped(org, { projectId, userId, role: 'lead' as const }),
            });
            const { id: workflowId } = await tx.workflow.create({
              data: scoped(org, { projectId, name: 'Default workflow' }),
            });
            const statuses = await tx.workflowStatus.createManyAndReturn({
              data: DEFAULT_STATUSES.map((status) => scoped(org, { workflowId, ...status })),
              select: { id: true },
            });
            await tx.workflowTransition.createMany({
              data: allToAll(statuses.map((s) => s.id)).map((edge) =>
                scoped(org, { workflowId, ...edge }),
              ),
            });
            const channel = await tx.chatChannel.create({
              data: scoped(org, { projectId, type: 'PROJECT' as const }),
            });
            await tx.chatMember.create({ data: scoped(org, { channelId: channel.id, userId }) });
            await tx.chatMessage.create({
              data: scoped(org, { channelId: channel.id, body: 'Project chat created' }),
            });
            await audit(id, 'created');
            return { id, key };
          }
          const { projectId } = params;
          const where = scoped(org, { id: projectId });
          const project = await tx.project.findFirstOrThrow({
            where,
            select: {
              archivedAt: true,
              members: { where: scoped(org, { userId }), select: { id: true } },
            },
          });
          const joined = project.members.length > 0;
          if (!canInProject(actor.role, joined, 'issue.read')) throw notFound();
          if (!canInProject(actor.role, joined, permission)) throw forbidden();
          if (operation === 'archive') {
            const { archived } = parse(projectArchiveSchema, req.body);
            if (!!project.archivedAt !== archived) {
              await tx.project.update({
                where,
                data: { archivedAt: archived ? new Date() : null },
              });
              await audit(projectId, archived ? 'archived' : 'restored');
            }
            return;
          }
          if (project.archivedAt) throw conflict('Restore this project before making changes.');
          if (operation === 'update') {
            await tx.project.update({ where, data: parse(projectSettingsSchema, req.body) });
            await audit(projectId, 'updated');
            return;
          }
          const { memberId } = parse(projectMemberSchema, req.body);
          const target = await tx.member.findFirstOrThrow({
            where: scoped(org, { id: memberId, user: { deletedAt: null } }),
            include: { user: { select: { name: true } } },
          });
          const channel = await tx.chatChannel.findFirstOrThrow({
            where: scoped(org, { projectId, type: 'PROJECT' as const }),
          });
          const projectMember = scoped(org, { projectId, userId: target.userId });
          const chatMember = scoped(org, { channelId: channel.id, userId: target.userId });
          if (operation === 'add') {
            await tx.projectMember.create({ data: projectMember });
            await tx.chatMember.create({ data: chatMember });
          } else {
            const removed = await tx.projectMember.deleteMany({ where: projectMember });
            if (!removed.count) throw notFound();
            await tx.chatMember.deleteMany({ where: chatMember });
          }
          system = wire(
            await tx.chatMessage.create({
              data: scoped(org, {
                channelId: channel.id,
                body:
                  target.user.name +
                  (operation === 'add' ? ' joined the project' : ' left the project'),
              }),
            }),
          );
          users = (
            await tx.chatMember.findMany({
              where: scoped(org, { channelId: channel.id }),
              select: { userId: true },
            })
          ).map((m) => m.userId);
          if (operation === 'remove') users.push(target.userId);
          await audit(projectId, operation === 'add' ? 'member_added' : 'member_removed');
        },
        { isolationLevel: 'Serializable' },
      );
      const message = system;
      if (message)
        broadcastChat(
          req.app,
          org,
          message.channelId,
          (p) => p.emit('chat.message', message),
          users,
        );
      if (result) res.status(201).json(result);
      else res.sendStatus(204);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw conflict(
          operation === 'create'
            ? 'That key is already in use. Choose another project key.'
            : 'This teammate already belongs to the project.',
        );
      throw error;
    }
  };
}
projects.post('/:membershipId', change('create'));
projects.patch('/:membershipId/:projectId', change('update'));
projects.patch('/:membershipId/:projectId/archive', change('archive'));
projects.post('/:membershipId/:projectId/members', change('add'));
projects.delete('/:membershipId/:projectId/members', change('remove'));
