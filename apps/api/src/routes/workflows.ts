import { publish } from '../socket/events';
import { createHash } from 'node:crypto';
import { Router } from 'express';
import { can, canTransition, rankBetween, statusProblem, wouldExceedWip } from '@waymark/core';
import { getPrisma, scoped, Prisma } from '@waymark/db';
import { workflowCommand, workflowPath } from '@waymark/shared';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { requireOrg } from '../middleware/auth';

export const workflows = Router();
workflows.use(requireOrg('workflow.manage'));
const path = '/:membershipId/:key';

// Creation also updates this project row. Serialize all capacity checks before reading issues.
export async function lockWorkflow(
  tx: Pick<ReturnType<typeof getPrisma>, 'project'>,
  org: string,
  projectId: string,
) {
  await tx.project.update({
    where: scoped(org, { id: projectId, archivedAt: null }),
    data: { nextIssueNumber: { increment: 0 } },
    select: { id: true },
  });
}

async function snapshot(
  tx: Pick<ReturnType<typeof getPrisma>, 'workflow'>,
  org: string,
  projectId: string,
) {
  const flow = await tx.workflow.findFirstOrThrow({
    where: scoped(org, { projectId }),
    select: {
      id: true,
      statuses: {
        where: scoped(org, {}),
        orderBy: { position: 'asc' },
        select: {
          id: true,
          name: true,
          category: true,
          color: true,
          wipLimit: true,
          _count: { select: { issues: { where: scoped(org, { projectId }) } } },
        },
      },
      transitions: {
        where: scoped(org, {}),
        orderBy: { id: 'asc' },
        select: {
          fromStatusId: true,
          toStatusId: true,
          onlyAssignee: true,
          requireAssignee: true,
          requireEstimate: true,
          allowedOrgRoles: true,
        },
      },
    },
  });
  const revision = createHash('sha256').update(JSON.stringify(flow)).digest('hex');
  return {
    workflowId: flow.id,
    revision,
    statuses: flow.statuses.map(({ _count, ...s }) => ({ ...s, count: _count.issues })),
    transitions: flow.transitions,
  };
}

workflows.route(path).get(handle).post(handle);
async function handle(req: import('express').Request, res: import('express').Response) {
  const params = workflowPath.safeParse(req.params);
  if (!params.success) throw notFound();
  const { membershipId, key } = params.data;
  const { userId, orgId } = req.auth!;
  const org = orgId!;
  const input = req.method === 'POST' ? workflowCommand.safeParse(req.body) : null;
  if (input && !input.success) throw badRequest();
  const cmd = input?.data;
  try {
    let project = '';
    const result = await getPrisma().$transaction(
      async (tx) => {
        const actor = await tx.member.findFirstOrThrow({
          where: scoped(org, { id: membershipId, userId }),
        });
        if (!can(actor.role, 'workflow.manage')) throw forbidden();
        const { id: projectId } = await tx.project.findFirstOrThrow({
          where: scoped(org, { key, archivedAt: null }),
          select: { id: true },
        });
        project = projectId;
        if (cmd) await lockWorkflow(tx, org, projectId);
        const view = await snapshot(tx, org, projectId);
        if (!cmd) return view;
        if (cmd.revision !== view.revision)
          throw conflict(
            'The workflow or issue counts changed. Reload the workflow and try again.',
          );
        const { statuses, transitions, workflowId } = view;
        const scope = scoped(org, { workflowId });
        const status = (id: string) => {
          const row = statuses.find((s) => s.id === id);
          if (!row) throw notFound();
          return row;
        };
        const updatePosition = (id: string, position: number) =>
          tx.workflowStatus.update({ where: { ...scope, id }, data: { position } });
        const activity = (
          issueId: string,
          type: string,
          field: string,
          fromValue: string,
          toValue: string,
        ) => scoped(org, { issueId, actorId: userId, type, field, fromValue, toValue });
        switch (cmd.action) {
          case 'save': {
            const { fields, statusId } = cmd;
            const existing = statusId ? status(statusId) : null;
            const problem = statusProblem(statuses, statusId, fields);
            if (problem) throw badRequest(problem);
            if (existing) {
              if (wouldExceedWip(existing.count, fields.wipLimit, 0))
                throw conflict('Move issues out before lowering this limit.');
              await tx.workflowStatus.update({
                where: { ...scope, id: existing.id },
                data: fields,
              });
              if (existing.count && existing.category !== fields.category) {
                const where = scoped(org, { projectId, statusId: existing.id });
                const affected = await tx.issue.findMany({
                  where,
                  select: { id: true, handedOff: true, assigneeId: true },
                });
                if (
                  fields.category === 'done' &&
                  affected.some((i) => i.handedOff && i.assigneeId !== userId)
                )
                  throw forbidden(
                    'Move handed-off issues out of this status before changing it to Done.',
                  );
                await tx.issue.updateMany({
                  where,
                  data: {
                    resolvedAt: fields.category === 'done' ? new Date() : null,
                    version: { increment: 1 },
                  },
                });
                await tx.activity.createMany({
                  data: affected.map((i) =>
                    activity(
                      i.id,
                      'Category changed',
                      'category',
                      existing.category,
                      fields.category,
                    ),
                  ),
                });
              }
            } else {
              const added = await tx.workflowStatus.create({
                data: { ...scope, ...fields, position: statuses.length },
              });
              // Only add edges for the new status. Preserve every existing restriction.
              await tx.workflowTransition.createMany({
                data: statuses.flatMap((s) => [
                  { ...scope, fromStatusId: s.id, toStatusId: added.id },
                  { ...scope, fromStatusId: added.id, toStatusId: s.id },
                ]),
              });
            }
            break;
          }
          case 'reorder': {
            const row = status(cmd.statusId);
            const index = statuses.indexOf(row);
            const target = index + (cmd.direction === 'up' ? -1 : 1);
            const neighbor = statuses[target];
            if (!neighbor) throw badRequest();
            await updatePosition(row.id, target);
            await updatePosition(neighbor.id, index);
            break;
          }
          case 'rule': {
            const { fromStatusId, toStatusId } = cmd.rule;
            status(fromStatusId);
            status(toStatusId);
            if (fromStatusId === toStatusId) throw badRequest();
            await tx.workflowTransition.deleteMany({
              where: { ...scope, fromStatusId, toStatusId },
            });
            if (cmd.enabled)
              await tx.workflowTransition.create({ data: { ...scope, ...cmd.rule } });
            break;
          }
          case 'remove': {
            const source = status(cmd.statusId);
            const problem = statusProblem(statuses, source.id, null);
            if (problem) throw badRequest(problem);
            if (source.count && !cmd.destination)
              throw conflict('Choose where to move the issues first.');
            if (cmd.destination) {
              const dest = status(cmd.destination);
              if (dest.id === source.id) throw badRequest();
              if (wouldExceedWip(dest.count, dest.wipLimit, source.count))
                throw conflict('The destination has insufficient capacity.');
              const moving = await tx.issue.findMany({
                where: scoped(org, { projectId, statusId: source.id }),
                orderBy: [{ rank: 'asc' }, { number: 'asc' }],
                select: {
                  id: true,
                  version: true,
                  handedOff: true,
                  assigneeId: true,
                  storyPoints: true,
                },
              });
              const last = await tx.issue.findFirst({
                where: scoped(org, { projectId, statusId: dest.id }),
                orderBy: { rank: 'desc' },
                select: { rank: true },
              });
              let rank = last?.rank ?? null;
              for (const issue of moving) {
                const allowed = canTransition({
                  transitions,
                  fromStatusId: source.id,
                  toStatusId: dest.id,
                  toCategory: dest.category,
                  actor: { userId, orgRole: actor.role },
                  issue,
                });
                if (!allowed.ok) throw forbidden(allowed.reason);
                rank = rankBetween(rank, null);
                const moved = await tx.issue.updateMany({
                  where: scoped(org, {
                    projectId,
                    id: issue.id,
                    statusId: source.id,
                    version: issue.version,
                  }),
                  data: {
                    rank,
                    statusId: dest.id,
                    version: { increment: 1 },
                    resolvedAt: dest.category === 'done' ? new Date() : null,
                  },
                });
                if (!moved.count) throw conflict();
              }
              if (moving.length)
                await tx.activity.createMany({
                  data: moving.map((i) =>
                    activity(i.id, 'Status changed', 'status', source.name, dest.name),
                  ),
                });
            }
            await tx.workflowTransition.deleteMany({
              where: { ...scope, OR: [{ fromStatusId: source.id }, { toStatusId: source.id }] },
            });
            await tx.workflowStatus.delete({
              where: { ...scope, id: source.id, issues: { none: scoped(org, {}) } },
            });
            for (const [index, row] of statuses.entries())
              if (index > statuses.indexOf(source)) await updatePosition(row.id, index - 1);
            break;
          }
        }
        await tx.auditLog.create({
          data: scoped(org, {
            actorId: userId,
            action: 'workflow.' + cmd.action,
            targetType: 'workflow',
            targetId: workflowId,
          }),
        });
        return snapshot(tx, org, projectId);
      },
      { timeout: 15000 },
    );
    if (cmd)
      publish(req.app, org, project, (peer) =>
        peer.emit('project.updated', { projectId: project }),
      );
    res.json(result);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
      throw conflict('That status name is already in use.');
    throw err;
  }
}
