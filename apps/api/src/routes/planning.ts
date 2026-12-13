import { afterSave, sprintNotice } from '../lib/notifications';
import { publish } from '../socket/events';
import { createHash } from 'node:crypto';
import { Router } from 'express';
import { canStartSprint, carryOver, placement, rankBetween, sumPoints } from '@waymark/core';
import { getPrisma, scoped } from '@waymark/db';
import { planningCommand } from '@waymark/shared';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { requireOrg } from '../middleware/auth';
import { issueContext } from './issues';
import { lockWorkflow } from './workflows';

export const planning = Router();
planning.use(requireOrg('issue.read'));
const path = '/:membershipId/:key';
async function snapshot(
  db: Pick<ReturnType<typeof getPrisma>, 'issue' | 'sprint'>,
  org: string,
  projectId: string,
) {
  const where = scoped(org, { projectId });
  const sprints = await db.sprint.findMany({
    where,
    orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      name: true,
      goal: true,
      state: true,
      startDate: true,
      endDate: true,
      committedPoints: true,
    },
  });
  const issues = await db.issue.findMany({
    where,
    orderBy: [{ rank: 'asc' }, { number: 'asc' }],
    select: {
      id: true,
      version: true,
      rank: true,
      statusId: true,
      number: true,
      title: true,
      type: true,
      parentId: true,
      sprintId: true,
      storyPoints: true,
      status: { select: { name: true, category: true, color: true } },
      assignee: { select: { name: true } },
    },
  });
  const revision = createHash('sha256')
    .update(JSON.stringify([sprints, issues.map((i) => [i.id, i.version, i.status.category])]))
    .digest('hex');
  return { revision, sprints, issues };
}
planning.get(path, async (req, res) => {
  const db = getPrisma();
  const { org, projectId, permitted } = await issueContext(db, req);
  res.json({ ...(await snapshot(db, org, projectId)), manage: permitted('sprint.manage') });
});
planning.post(path, async (req, res) => {
  const parsed = planningCommand.safeParse(req.body);
  if (!parsed.success) throw badRequest('Check the sprint details and dates.');
  const cmd = parsed.data;
  const updates: import('@waymark/shared').IssueMovedPayload[] = [];
  let project = '';
  await getPrisma().$transaction(async (tx) => {
    const { org, projectId, userId, permitted } = await issueContext(tx, req);
    project = projectId;
    if (!permitted('sprint.manage')) throw forbidden();
    await lockWorkflow(tx, org, projectId);
    const { sprints, issues, revision } = await snapshot(tx, org, projectId);
    const sprint = (id: string) => {
      const item = sprints.find((s) => s.id === id);
      if (!item) throw notFound();
      return item;
    };
    const target = 'target' in cmd && cmd.target ? sprint(cmd.target) : null;
    const item = cmd.action === 'start' || cmd.action === 'complete' ? sprint(cmd.id) : null;
    const current = cmd.action === 'move' ? issues.find((i) => i.id === cmd.id) : null;
    if (
      cmd.action === 'move' &&
      (!current || (cmd.before && !issues.some((i) => i.id === cmd.before)))
    )
      throw notFound();
    if (cmd.revision !== revision)
      throw conflict('The plan changed. Review the refreshed list and try again.');
    if (cmd.action === 'create') {
      await tx.sprint.create({
        data: scoped(org, {
          projectId,
          name: cmd.name,
          goal: cmd.goal || null,
          startDate: new Date(cmd.start),
          endDate: new Date(cmd.end),
        }),
      });
      return;
    }
    const scope = scoped(org, { projectId });
    const inSprint = issues.filter((i) => i.sprintId === cmd.id);
    if (cmd.action === 'start') {
      if (
        !canStartSprint(
          item!.state,
          sprints.some((s) => s.state === 'active'),
        )
      )
        throw conflict('Finish the active sprint before starting another.');
      await tx.sprint.update({
        where: { ...scope, id: cmd.id },
        data: { state: 'active', committedPoints: sumPoints(inSprint) },
      });
      return;
    }
    const destination = issues.filter((i) => i.sprintId === cmd.target && i.id !== cmd.id);
    async function move(row: (typeof issues)[number], rank: string, sprintId: string | null) {
      const result = await tx.issue.updateMany({
        where: { ...scope, id: row.id, version: row.version },
        data: { rank, sprintId, version: { increment: 1 } },
      });
      if (!result.count) throw conflict();
      updates.push({
        issueId: row.id,
        statusId: row.statusId,
        rank,
        sprintId,
        version: row.version + 1,
        actorId: userId,
      });
      const name = (id: string | null) => (id ? sprint(id).name : 'Backlog');
      await tx.activity.create({
        data: scoped(org, {
          issueId: row.id,
          actorId: userId,
          type:
            row.sprintId === sprintId
              ? 'Reordered issue'
              : 'Moved from ' + name(row.sprintId) + ' to ' + name(sprintId),
        }),
      });
    }
    if (cmd.action === 'complete') {
      const remaining = carryOver(
        item!.state,
        target?.state ?? null,
        inSprint.map((i) => ({ ...i, category: i.status.category })),
      );
      if (!remaining) throw conflict('Choose a planned sprint or the backlog.');
      let last = destination.at(-1)?.rank ?? null;
      for (const row of remaining) {
        last = rankBetween(last, null);
        await move(row, last, cmd.target);
      }
      await tx.sprint.update({
        where: { ...scope, id: cmd.id },
        data: { state: 'completed', completedAt: new Date() },
      });
      return;
    }
    if (
      target?.state === 'completed' ||
      (current!.sprintId && sprint(current!.sprintId).state === 'completed')
    )
      throw conflict('Completed sprints are closed.');
    const changes = placement(destination, cmd.before);
    if (!changes) throw notFound();
    for (const change of changes)
      await move(
        change.id ? destination.find((i) => i.id === change.id)! : current!,
        change.rank,
        cmd.target,
      );
  });
  publish(req.app, req.auth!.orgId!, project, (peer) => {
    for (const update of updates) peer.emit('issue.moved', update);
    if (cmd.action === 'start') peer.emit('sprint.started', { sprintId: cmd.id });
    if (cmd.action === 'complete') peer.emit('sprint.completed', { sprintId: cmd.id });
    if (cmd.action === 'create') peer.emit('project.updated', { projectId: project });
  });
  if (cmd.action === 'start' || cmd.action === 'complete')
    await afterSave(
      sprintNotice(
        req.app,
        req.auth!.orgId!,
        req.auth!.userId,
        project,
        cmd.id,
        cmd.action === 'start' ? 'sprint.started' : 'sprint.completed',
      ),
    );
  res.json({ ok: true });
});
