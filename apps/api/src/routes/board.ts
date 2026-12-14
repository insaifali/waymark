import { afterSave, issueNotice } from '../lib/notifications';
import { publish } from '../socket/events';
import { Router } from 'express';
import { boardPlacement, canTransition, wouldExceedWip } from '@waymark/core';
import { getPrisma, scoped } from '@waymark/db';
import { boardMovePath, moveIssueSchema } from '@waymark/shared';
import { requireOrg } from '../middleware/auth';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';
import { issueContext } from './issues';
import { lockWorkflow } from './workflows';

export const boardRoutes = Router();
const orderBy = [{ rank: 'asc' as const }, { number: 'asc' as const }];
boardRoutes.get('/:membershipId/:key/board', requireOrg('issue.read'), async (req, res) => {
  const db = getPrisma();
  const { org, projectId, permitted } = await issueContext(db, req);
  const where = scoped(org, { projectId });
  const statuses = await db.workflowStatus.findMany({
    where: scoped(org, { workflow: where }),
    orderBy: { position: 'asc' },
    select: { id: true, name: true, color: true, category: true, wipLimit: true },
  });
  const cards = await db.issue.findMany({
    where,
    orderBy,
    select: {
      id: true,
      number: true,
      title: true,
      description: true,
      type: true,
      statusId: true,
      version: true,
      parentId: true,
      assignee: { select: { name: true } },
      _count: { select: { comments: true, attachments: true } },
    },
  });
  res.json({ statuses, cards, canMove: permitted('issue.move') });
});
boardRoutes.patch('/:id/move', requireOrg('issue.move'), async (req, res) => {
  const path = boardMovePath.safeParse(req.params),
    body = moveIssueSchema.safeParse(req.body);
  if (!path.success || !body.success) throw badRequest();
  const { id } = path.data;
  const { toStatusId, beforeId, afterId, version, sprintId } = body.data;
  if (beforeId === id || afterId === id) throw badRequest();
  const org = req.auth!.orgId!,
    userId = req.auth!.userId;
  const result = await getPrisma().$transaction(async (tx) => {
    const ref = await tx.issue.findFirstOrThrow({
      where: scoped(org, { id }),
      select: { project: { select: { key: true } } },
    });
    const actor = await tx.member.findFirstOrThrow({
      where: scoped(org, { userId }),
      select: { id: true },
    });
    const { projectId, permitted, role } = await issueContext(tx, req, {
      key: ref.project.key,
      membershipId: actor.id,
    });
    if (!permitted('issue.move')) throw forbidden();
    await lockWorkflow(tx, org, projectId);
    const scope = scoped(org, { projectId });
    const issue = await tx.issue.findFirstOrThrow({
      where: { ...scope, id },
      include: { status: true },
    });
    if (issue.version !== version)
      throw conflict('This issue changed. The board has been refreshed.');
    if (sprintId !== undefined && sprintId !== issue.sprintId) throw notFound();
    const workflowId = issue.status.workflowId;
    const next = await tx.workflowStatus.findFirstOrThrow({
      where: scoped(org, { workflowId, id: toStatusId }),
    });
    const transitions = await tx.workflowTransition.findMany({
      where: scoped(org, { workflowId, fromStatusId: issue.statusId, toStatusId }),
    });
    const allowed = canTransition({
      transitions,
      toCategory: next.category,
      fromStatusId: issue.statusId,
      toStatusId,
      actor: { userId, orgRole: role },
      issue,
    });
    if (!allowed.ok) throw forbidden(allowed.reason);
    const changing = issue.statusId !== toStatusId;
    const rows = await tx.issue.findMany({
      where: { ...scope, statusId: toStatusId, id: { not: id } },
      orderBy,
      select: { id: true, rank: true, version: true, sprintId: true },
    });
    const changes = boardPlacement(rows, beforeId, afterId);
    if (!changes) {
      const ids = [beforeId, afterId].filter((v): v is string => v !== null);
      if ((await tx.issue.count({ where: { ...scope, id: { in: ids } } })) !== ids.length)
        throw notFound();
      throw conflict('The column order changed. Please try again.');
    }
    if (changing && next.wipLimit !== null && wouldExceedWip(rows.length, next.wipLimit))
      throw conflict(next.name + ' has reached its work limit. Move an issue out first.');
    for (const change of changes) {
      const other = change.id ? rows.find((r) => r.id === change.id) : null;
      const changed = await tx.issue.updateMany({
        where: { ...scope, id: other?.id ?? id, version: other?.version ?? version },
        data: {
          version: { increment: 1 },
          rank: change.rank,
          ...(!other && changing
            ? { statusId: toStatusId, resolvedAt: next.category === 'done' ? new Date() : null }
            : {}),
        },
      });
      if (!changed.count) throw conflict();
    }
    await tx.activity.create({
      data: scoped(org, {
        issueId: id,
        actorId: userId,
        type: changing ? 'Status changed' : 'Reordered issue',
        ...(changing ? { field: 'status', fromValue: issue.status.name, toValue: next.name } : {}),
      }),
    });
    return {
      projectId,
      changing,
      updates: changes.map((change) => {
        const row = change.id ? rows.find((r) => r.id === change.id) : null;
        return {
          issueId: change.id ?? id,
          statusId: toStatusId,
          rank: change.rank,
          sprintId: row ? row.sprintId : issue.sprintId,
          actorId: userId,
          version: (row?.version ?? version) + 1,
        };
      }),
    };
  });
  for (const update of result.updates)
    publish(
      req.app,
      org,
      result.projectId,
      (peer) => peer.emit('issue.moved', update),
      update.issueId,
    );
  if (result.changing)
    await afterSave(issueNotice(req.app, org, userId, id, 'issue.status_changed'));
  res.json({ id, statusId: toStatusId, version: version + 1 });
});
