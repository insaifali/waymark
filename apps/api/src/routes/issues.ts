import { afterSave, issueNotice } from '../lib/notifications';
import { publish } from '../socket/events';
import { lockWorkflow } from './workflows';
import { Router, type Request } from 'express';
import { randomBytes, randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, writeFile, unlink, rename } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { scoped, getPrisma, Prisma } from '@waymark/db';
import {
  canInProject,
  canRemoveAttachment,
  canTransition,
  wouldExceedWip,
  rankBetween,
  validParent,
  mentions,
  attachmentType,
  formatIssueKey,
} from '@waymark/core';
import {
  issuePath,
  issueCommand,
  issueFileBytes,
  handoffNote,
  editCommentSchema,
} from '@waymark/shared';
import { requireOrg } from '../middleware/auth';
import { badRequest, forbidden, conflict, notFound } from '../lib/errors';

import { logger } from '../lib/logger';
export const issues = Router();
issues.use(requireOrg('issue.read'));
const path = '/:membershipId/:key/:number';
const folder = join(homedir(), '.waymark', 'attachments');
const secret = randomBytes(32);
const summary = {
  id: true,
  number: true,
  title: true,
  type: true,
  status: { select: { name: true, category: true } },
} as const;
const person = { select: { name: true } } as const;
const chronological = { createdAt: 'asc' } as const;
function parse<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success) throw badRequest();
  return result.data;
}
export async function issueContext(
  db: Pick<ReturnType<typeof getPrisma>, 'member' | 'project'>,
  req: Request,
  resolved?: { key: string; membershipId: string },
) {
  const { membershipId, key, number } = parse(issuePath, {
    number: '0',
    ...(resolved ?? req.params),
  });
  const org = req.auth!.orgId!,
    userId = req.auth!.userId;
  const actor = await db.member.findFirstOrThrow({
    where: scoped(org, { userId, id: membershipId }),
  });
  const project = await db.project.findFirstOrThrow({
    where: scoped(org, { key, archivedAt: null }),
    select: {
      id: true,
      members: {
        where: scoped(org, { user: { deletedAt: null, memberships: { some: scoped(org, {}) } } }),
        select: {
          role: true,
          user: {
            select: {
              id: true,
              name: true,
              memberships: { where: scoped(org, {}), select: { role: true } },
            },
          },
        },
      },
    },
  });
  const me = project.members.find((m) => m.user.id === userId);
  const permitted = (action: Parameters<typeof canInProject>[2]) =>
    canInProject(actor.role, !!me, action) && (action === 'issue.read' || me?.role !== 'viewer');
  if (!permitted('issue.read')) throw notFound();
  const projectId = project.id;
  return {
    org,
    userId,
    role: actor.role,
    key,
    projectId,
    number,
    where: scoped(org, { projectId, number }),
    people: project.members.map(({ user }) => ({ id: user.id, name: user.name })),
    eligible: project.members
      .filter(
        (m) => m.role !== 'viewer' && canInProject(m.user.memberships[0]!.role, true, 'issue.move'),
      )
      .map(({ user }) => ({ id: user.id, name: user.name })),
    canDeleteFile: (uploaderId: string) =>
      canRemoveAttachment(
        permitted('issue.update'),
        userId === uploaderId,
        permitted('project.update'),
      ),
    permitted,
  };
}
issues.get('/:membershipId/:key', async (req, res) => {
  const db = getPrisma();
  const { org, projectId, key } = await issueContext(db, req);
  const rows = await db.issue.findMany({
    where: scoped(org, { projectId }),
    select: { ...summary, parentId: true, assignee: person, dueDate: true },
    orderBy: [{ updatedAt: 'desc' }, { number: 'desc' }],
  });
  res.json(
    rows.map(({ number, status, assignee, dueDate, ...row }) => ({
      ...row,
      key: key + '-' + number,
      status: status.name,
      category: status.category,
      assignee: assignee?.name ?? null,
      due: dueDate,
    })),
  );
});

issues.get(path, async (req, res) => {
  const db = getPrisma();
  const { org, userId, projectId, number, where, people, eligible, permitted, canDeleteFile } =
    await issueContext(db, req);
  const options = await db.issue.findMany({
    where: scoped(org, { projectId }),
    select: summary,
    orderBy: { number: 'desc' },
  });
  const statuses = await db.workflowStatus.findMany({
    where: scoped(org, { workflow: scoped(org, { projectId }) }),
    select: { id: true, name: true, color: true, category: true },
    orderBy: { position: 'asc' },
  });
  const base = { projectId, people, options, statuses, editable: permitted('issue.update') };
  if (!number) {
    res.json({ ...base, issue: null });
    return;
  }
  const { linksFrom, linksTo, labels, comments, attachments, ...issue } =
    await db.issue.findFirstOrThrow({
      where,
      select: {
        ...summary,
        createdAt: true,
        updatedAt: true,
        description: true,
        priority: true,
        version: true,
        assigneeId: true,
        handedOff: true,
        statusId: true,
        storyPoints: true,
        parentId: true,
        dueDate: true,
        reporter: person,
        children: { where: scoped(org, { projectId }), select: summary, orderBy: chronological },
        linksFrom: {
          where: scoped(org, { toIssue: scoped(org, { projectId }) }),
          select: { type: true, toIssue: { select: summary } },
        },
        linksTo: {
          where: scoped(org, { fromIssue: scoped(org, { projectId }) }),
          select: { type: true, fromIssue: { select: summary } },
        },
        labels: {
          where: { label: scoped(org, {}) },
          select: { label: { select: { name: true } } },
        },
        attachments: {
          where: scoped(org, {}),
          select: { id: true, uploaderId: true, fileName: true, mimeType: true, sizeBytes: true },
          orderBy: chronological,
        },
        comments: {
          where: scoped(org, {}),
          select: { id: true, authorId: true, author: person, body: true, createdAt: true },
          orderBy: chronological,
        },
        activities: {
          where: scoped(org, {}),
          select: {
            id: true,
            actor: person,
            type: true,
            field: true,
            fromValue: true,
            toValue: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  res.json({
    ...base,
    issue: {
      ...issue,
      mine: issue.assigneeId === userId,
      handoffRecipients:
        permitted('issue.move') &&
        (issue.assigneeId === userId ||
          (issue.handedOff &&
            permitted('project.update') &&
            !eligible.some((p) => p.id === issue.assigneeId)))
          ? eligible.filter((p) => p.id !== userId)
          : [],
      attachments: attachments.map(({ uploaderId, ...file }) => ({
        ...file,
        canDelete: canDeleteFile(uploaderId),
      })),
      labels: labels.map((l) => l.label.name),
      comments: comments.map(({ authorId, ...c }) => ({
        ...c,
        mine: authorId === userId,
        mentions: mentions(c.body, people),
      })),
      links: [
        ...linksFrom.map((l) => ({ type: l.type.replace('_', ' '), other: l.toIssue })),
        ...linksTo.map((l) => ({
          type: { blocks: 'blocked by', duplicates: 'duplicated by', relates_to: 'relates to' }[
            l.type
          ],
          other: l.fromIssue,
        })),
      ],
    },
  });
});

// Only a signed, short-lived request from the same account can retrieve the bytes.
issues.get(path + '/file', async (req, res) => {
  const { org, userId, where } = await issueContext(getPrisma(), req);
  const { id, expires, signature } = parse(
    z.strictObject({
      id: z.string().regex(/^[a-z0-9_-]{1,64}$/i),
      expires: z
        .string()
        .regex(/^\d{13}$/)
        .optional(),
      signature: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
    }),
    req.query,
  );
  const file = await getPrisma().attachment.findFirstOrThrow({
    where: scoped(org, { id, issue: where }),
  });
  const until = expires ?? String(Date.now() + 60000);
  const mac = createHmac('sha256', secret)
    .update(JSON.stringify([org, userId, id, until]))
    .digest();
  if (!expires && !signature) {
    res.json({
      url:
        req.baseUrl +
        req.path +
        '?id=' +
        id +
        '&expires=' +
        until +
        '&signature=' +
        mac.toString('hex'),
    });
    return;
  }
  if (
    !expires ||
    !signature ||
    Number(until) <= Date.now() ||
    !timingSafeEqual(mac, Buffer.from(signature, 'hex')) ||
    !z.uuid().safeParse(file.storageKey).success
  )
    throw notFound();
  res
    .attachment(file.fileName)
    .type(file.mimeType)
    .sendFile(join(folder, file.storageKey), { dotfiles: 'allow', cacheControl: false });
});

issues.post(path, async (req, res) => {
  const cmd = parse(issueCommand, req.body);
  let removed: { original: string; staged: string } | undefined;
  const pending: string[] = [];
  try {
    const result = await getPrisma().$transaction(async (tx) => {
      const {
        org,
        key,
        number,
        projectId,
        where,
        userId,
        role,
        people,
        eligible,
        permitted,
        canDeleteFile,
      } = await issueContext(tx, req);
      const action =
        cmd.action === 'create'
          ? 'issue.create'
          : cmd.action === 'comment'
            ? 'comment.create'
            : cmd.action === 'status'
              ? 'issue.move'
              : 'issue.update';
      if (!permitted(action)) throw forbidden();
      const scope = scoped(org, { projectId });
      const audit = (
        issueId: string,
        type: string,
        field?: string,
        fromValue?: string,
        toValue?: string,
      ) =>
        tx.activity.create({
          data: scoped(org, { issueId, actorId: userId, type, field, fromValue, toValue }),
        });
      if (cmd.action === 'create' || cmd.action === 'edit') {
        if (cmd.fields.assigneeId && !people.some((p) => p.id === cmd.fields.assigneeId))
          throw notFound();
      }
      let totalBytes = 0;
      async function attach(issueId: string, file: { name: string; content: string }) {
        const bytes = Buffer.from(file.content, 'base64');
        totalBytes += bytes.length;
        const mimeType = attachmentType(file.name, [...bytes.subarray(0, 8)]);
        if (
          (cmd.action === 'create' || cmd.action === 'edit') &&
          (!mimeType?.startsWith('image/') || totalBytes > issueFileBytes)
        )
          throw badRequest('Choose PNG or JPEG images totalling up to 2 MB.');
        if (!mimeType || bytes.length > issueFileBytes)
          throw badRequest('Choose a PNG, JPEG or PDF up to 2 MB.');
        const storageKey = randomUUID();
        await mkdir(folder, { recursive: true, mode: 0o700 });
        const location = join(folder, storageKey);
        await writeFile(location, bytes, { flag: 'wx', mode: 0o600 });
        pending.push(location);
        await tx.attachment.create({
          data: scoped(org, {
            issueId,
            uploaderId: userId,
            fileName: file.name,
            mimeType,
            sizeBytes: bytes.length,
            storageKey,
          }),
        });
        await audit(issueId, 'File attached', file.name);
      }
      async function setLabels(issueId: string, names: string[]) {
        const rows = [];
        for (const name of [...new Set(names)].sort()) {
          const label = await tx.label.upsert({
            where: scoped(org, { organizationId_name: { organizationId: org, name } }),
            create: scoped(org, { name }),
            update: {},
          });
          rows.push({ labelId: label.id });
        }
        await tx.issue.update({
          where: scoped(org, { id: issueId }),
          data: { labels: { deleteMany: {}, create: rows } },
        });
      }
      if (cmd.action === 'create') {
        const { fields } = cmd;
        if (number || fields.projectId !== projectId) throw notFound();
        const project = await tx.project.update({
          where: scoped(org, { id: projectId, archivedAt: null }),
          data: { nextIssueNumber: { increment: 1 } },
        });
        const parent = fields.parentId
          ? await tx.issue.findFirstOrThrow({ where: { ...scope, id: fields.parentId } })
          : null;
        if (!validParent(fields.type, parent?.type, false))
          throw badRequest('Choose a parent issue for a subtask.');
        const status = await tx.workflowStatus.findFirstOrThrow({
          where: scoped(org, { workflow: scope, category: 'todo' as const }),
          orderBy: { position: 'asc' },
        });
        if (
          status.wipLimit !== null &&
          wouldExceedWip(
            await tx.issue.count({ where: { ...scope, statusId: status.id } }),
            status.wipLimit,
          )
        )
          throw conflict('The initial status is at its work limit.');
        const last = await tx.issue.findFirst({
          where: { ...scope, statusId: status.id },
          orderBy: { rank: 'desc' },
        });
        const created = await tx.issue.create({
          data: scoped(org, {
            ...fields,
            projectId,
            number: project.nextIssueNumber - 1,
            reporterId: userId,
            dueDate: fields.dueDate ? new Date(fields.dueDate) : null,
            statusId: status.id,
            rank: rankBetween(last?.rank ?? null, null),
          }),
        });
        if (cmd.labels.length) await setLabels(created.id, cmd.labels);
        await audit(created.id, 'Issue created');
        for (const image of cmd.images ?? []) await attach(created.id, image);
        return {
          key: formatIssueKey(key, created.number),
          projectId,
          issueId: created.id,
          assigned: !!cmd.fields.assigneeId,
          version: created.version,
        };
      }
      if (cmd.action === 'status' || cmd.action === 'handoff')
        await lockWorkflow(tx, org, projectId);
      const current = await tx.issue.findFirstOrThrow({
        where,
        include: { status: true, labels: { include: { label: true } } },
      });
      const issueId = current.id;
      const version = cmd.action === 'edit' ? cmd.fields.version : cmd.version;
      const changed = await tx.issue.updateMany({
        where: { ...where, id: issueId, version, project: scoped(org, { archivedAt: null }) },
        data: { version: { increment: 1 } },
      });
      if (!changed.count) throw conflict();
      const unique = scoped(org, { id: issueId });
      let commentId: string | undefined;
      let moved: import('@waymark/shared').IssueMovedPayload | undefined;
      switch (cmd.action) {
        case 'edit': {
          const { dueDate, ...fields } = cmd.fields;
          if (
            current.handedOff &&
            fields.assigneeId !== undefined &&
            fields.assigneeId !== current.assigneeId
          )
            throw forbidden('Use Hand off to change who is responsible for this issue.');
          const parentId = fields.parentId === undefined ? current.parentId : fields.parentId;
          const parent = parentId
            ? await tx.issue.findFirstOrThrow({ where: { ...scope, id: parentId } })
            : null;
          if (
            parentId === issueId ||
            !validParent(
              fields.type ?? current.type,
              parent?.type,
              !!(await tx.issue.count({ where: { ...scope, parentId: issueId } })),
            )
          )
            throw badRequest('Check the subtask and parent selection.');
          const updated = await tx.issue.update({
            where: unique,
            data: { ...fields, version: undefined, dueDate: dueDate ? new Date(dueDate) : dueDate },
          });
          await setLabels(issueId, cmd.labels);
          const changes = Object.keys(cmd.fields).filter(
            (k) =>
              k !== 'version' &&
              String(current[k as keyof typeof current]) !==
                String(updated[k as keyof typeof updated]),
          );
          if (
            current.labels
              .map((l) => l.label.name)
              .sort()
              .join(',') !== [...cmd.labels].sort().join(',')
          )
            changes.push('labels');
          await audit(issueId, 'Issue edited', changes.join(', '));
          for (const image of cmd.images ?? []) await attach(issueId, image);
          break;
        }
        case 'comment': {
          const comment = await tx.comment.create({
            data: scoped(org, { issueId, authorId: userId, body: cmd.body }),
          });
          commentId = comment.id;
          await audit(issueId, 'Comment added');
          break;
        }
        case 'handoff':
        case 'status': {
          if (cmd.action === 'handoff') {
            const recovery =
              current.handedOff &&
              permitted('project.update') &&
              !eligible.some((p) => p.id === current.assigneeId);
            if (!permitted('issue.move') || (userId !== current.assigneeId && !recovery))
              throw forbidden('Only the current assignee can hand off this issue.');
            const recipient = eligible.find((p) => p.id === cmd.assigneeId);
            if (!recipient || recipient.id === userId)
              throw badRequest('Choose another project member who can work on issues.');
            if (!permitted('comment.create')) throw forbidden();
            const note = handoffNote(cmd.note, recipient.name);
            if (!note) throw badRequest('Explain the issue or what the next person should do.');
            const { body } = parse(editCommentSchema, { body: '@' + recipient.name + ' ' + note });
            if (cmd.statusId === current.statusId && current.status.category === 'done')
              throw badRequest('Choose an open status for the next person.');
            await tx.issue.update({
              where: unique,
              data: { assigneeId: recipient.id, handedOff: true },
            });
            const previous = people.find((p) => p.id === current.assigneeId);
            await audit(issueId, 'Handed off', 'assignee', previous?.name, recipient.name);
            const comment = await tx.comment.create({
              data: scoped(org, { issueId, authorId: userId, body }),
            });
            commentId = comment.id;
            if (cmd.statusId === current.statusId) break;
          }
          const { workflowId } = current.status;
          const next = await tx.workflowStatus.findFirstOrThrow({
            where: scoped(org, { workflowId, id: cmd.statusId }),
          });
          if (cmd.action === 'handoff' && next.category === 'done')
            throw badRequest('Choose an open status for the next person.');
          const transitions = await tx.workflowTransition.findMany({
            where: scoped(org, { workflowId }),
          });
          const allowed = canTransition({
            transitions,
            fromStatusId: current.statusId,
            toStatusId: next.id,
            toCategory: next.category,
            actor: { userId, orgRole: role },
            issue: current,
          });
          if (!allowed.ok) throw forbidden(allowed.reason);
          if (next.id === current.statusId) throw badRequest('Choose a different status.');
          if (
            next.wipLimit !== null &&
            wouldExceedWip(
              await tx.issue.count({ where: { ...scope, statusId: next.id } }),
              next.wipLimit,
            )
          )
            throw conflict('This status has reached its work limit.');
          const last = await tx.issue.findFirst({
            where: { ...scope, statusId: next.id },
            orderBy: { rank: 'desc' },
          });
          const updated = await tx.issue.update({
            where: unique,
            data: {
              statusId: next.id,
              rank: rankBetween(last?.rank ?? null, null),
              resolvedAt: next.category === 'done' ? new Date() : null,
            },
          });
          moved = {
            issueId,
            statusId: next.id,
            rank: updated.rank,
            sprintId: updated.sprintId,
            actorId: userId,
            version: updated.version,
          };
          await audit(issueId, 'Status changed', 'status', current.status.name, next.name);
          break;
        }
        case 'link': {
          if (cmd.target === issueId) throw badRequest();
          const target = await tx.issue.findFirstOrThrow({ where: { ...scope, id: cmd.target } });
          await tx.issueLink.create({
            data: scoped(org, { fromIssueId: issueId, toIssueId: target.id, type: cmd.type }),
          });
          await audit(
            issueId,
            'Issue linked',
            cmd.type,
            undefined,
            formatIssueKey(key, target.number),
          );
          break;
        }
        case 'deleteAttachment': {
          const filter = scoped(org, { id: cmd.attachmentId, issueId });
          const file = await tx.attachment.findFirstOrThrow({ where: filter });
          if (!canDeleteFile(file.uploaderId)) throw forbidden();
          if (!z.uuid().safeParse(file.storageKey).success) throw notFound();
          await tx.attachment.delete({ where: filter });
          await audit(issueId, 'Attachment deleted', file.fileName);
          // Keep the bytes recoverable until the database commits.
          const original = join(folder, file.storageKey);
          const staged = join(folder, randomUUID() + '.deleted');
          try {
            await rename(original, staged);
            removed = { original, staged };
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          }
          break;
        }
        case 'attach': {
          await attach(issueId, cmd);
          break;
        }
      }
      return {
        key: formatIssueKey(key, number),
        projectId,
        issueId,
        version: version + 1,
        assigned:
          cmd.action === 'handoff' ||
          (cmd.action === 'edit' &&
            !!cmd.fields.assigneeId &&
            cmd.fields.assigneeId !== current.assigneeId),
        commentId,
        moved,
      };
    });
    pending.length = 0; // The transaction committed. Keep files even if live updates fail.
    if (removed) {
      const { staged } = removed;
      removed = undefined;
      await unlink(staged).catch(() => logger.error('Attachment cleanup failed'));
    }
    const { projectId, issueId, version } = result;
    publish(
      req.app,
      req.auth!.orgId!,
      projectId,
      (peer) => {
        if (cmd.action === 'create') peer.emit('issue.created', { issueId, version });
        else if (result.moved) peer.emit('issue.moved', result.moved);
        else {
          peer.emit('issue.updated', {
            issueId,
            version,
            fields:
              cmd.action === 'edit'
                ? Object.keys(cmd.fields).filter((k) => k !== 'version')
                : [cmd.action],
          });
        }
        if (result.commentId)
          peer.emit('comment.added', { issueId, version, commentId: result.commentId });
      },
      cmd.action === 'link' || cmd.action === 'create' ? undefined : issueId,
    );
    const event = result.assigned
      ? 'issue.assigned'
      : cmd.action === 'status'
        ? 'issue.status_changed'
        : cmd.action === 'comment'
          ? 'issue.commented'
          : null;
    if (event)
      await afterSave(
        issueNotice(
          req.app,
          req.auth!.orgId!,
          req.auth!.userId,
          issueId,
          event,
          cmd.action === 'comment' ? cmd.body : undefined,
        ),
      );
    res.json({ key: result.key });
  } catch (error) {
    if (removed) await rename(removed.staged, removed.original);
    for (const path of pending)
      await unlink(path).catch(() => logger.error('Attachment cleanup failed'));
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      throw conflict('That item already exists.');
    throw error;
  }
});
