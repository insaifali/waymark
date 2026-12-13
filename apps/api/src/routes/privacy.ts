import { randomUUID } from 'node:crypto';
import { Router, type Request } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { z } from 'zod';
import { getPrisma, scoped } from '@waymark/db';
import { deletionDate } from '@waymark/core';
import {
  membershipSchema,
  retentionChange,
  profileTheme,
  changePasswordSchema,
  deleteCompany,
  deleteAccount,
} from '@waymark/shared';
import { requireOrg } from '../middleware/auth';
import { sensitiveLimiter } from '../middleware/rateLimit';
import { badRequest, conflict, forbidden } from '../lib/errors';
import type { Auth } from '../auth';

const empty = z.strictObject({});
function input<T>(schema: z.ZodType<T>, data: unknown) {
  const result = schema.safeParse(data);
  if (!result.success) throw badRequest();
  return result.data;
}
export function privacyRoutes(auth: Auth) {
  const router = Router();
  async function verify(req: Request, password: string) {
    const result = await auth.api.verifyPassword({
      headers: fromNodeHeaders(req.headers),
      body: { password },
      asResponse: true,
    });
    if (!result.ok) throw forbidden('Check your password and try again.');
  }
  router.get('/', async (req, res) => {
    const { userId, orgId } = req.auth!;
    const user = await getPrisma().user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        theme: true,
        memberships: {
          select: {
            id: true,
            role: true,
            organization: {
              select: { id: true, name: true, chatRetentionDays: true, deletionRequestedAt: true },
            },
          },
        },
      },
    });
    const active = user.memberships.find((m) => m.organization.id === orgId);
    const org = active?.organization;
    res.json({
      theme: user.theme,
      owned: user.memberships.filter((m) => m.role === 'owner').map((m) => m.organization.name),
      company:
        org && active
          ? {
              name: org.name,
              membershipId: active.id,
              days: org.chatRetentionDays,
              deleteAfter: org.deletionRequestedAt ? deletionDate(org.deletionRequestedAt) : null,
            }
          : null,
    });
  });
  router.patch('/theme', async (req, res) => {
    const { theme } = input(profileTheme, req.body);
    await getPrisma().user.update({
      where: { id: req.auth!.userId, deletedAt: null },
      data: { theme },
    });
    res.sendStatus(204);
  });
  router.post('/change-password', sensitiveLimiter, async (req, res) => {
    const data = input(changePasswordSchema, req.body);
    const response = await auth.api.changePassword({
      headers: fromNodeHeaders(req.headers),
      body: { ...data, revokeOtherSessions: true },
      asResponse: true,
    });
    if (response.status >= 500)
      return res.status(503).json({ error: 'Account service unavailable.' });
    if (!response.ok) throw forbidden('Check your current password and try again.');
    // Session creation normally defaults to the oldest membership. Keep the validated workspace.
    const { userId, orgId } = req.auth!;
    const { token } = z.object({ token: z.string().min(1) }).parse(await response.json());
    await getPrisma().session.update({
      where: { token, userId },
      data: { activeOrganizationId: orgId },
    });
    for (const cookie of response.headers.getSetCookie()) res.append('Set-Cookie', cookie);
    res.status(204).end();
  });
  router.post('/export', sensitiveLimiter, async (req, res) => {
    input(empty, req.body);
    const id = req.auth!.userId;
    const data = await getPrisma().user.findUniqueOrThrow({
      where: { id, deletedAt: null },
      select: {
        name: true,
        email: true,
        image: true,
        theme: true,
        createdAt: true,
        memberships: { select: { role: true, organization: { select: { name: true } } } },
        notificationPrefs: { select: { event: true, inApp: true, email: true } },
        activities: { select: { issueId: true, type: true, field: true, createdAt: true } },
        comments: { select: { issueId: true, body: true, createdAt: true } },
        chatMessages: {
          where: { deletedAt: null },
          select: { channelId: true, body: true, fileName: true, createdAt: true, editedAt: true },
        },
        attachments: {
          select: { issueId: true, fileName: true, sizeBytes: true, createdAt: true },
        },
      },
    });
    res.attachment('waymark-personal.json').json(data);
  });
  router.post('/delete-account', sensitiveLimiter, async (req, res) => {
    const { password } = input(deleteAccount, req.body);
    await verify(req, password);
    const id = req.auth!.userId;
    await getPrisma().$transaction(
      async (tx) => {
        const user = await tx.user.findUniqueOrThrow({
          where: { id, deletedAt: null },
          select: { email: true, memberships: { select: { role: true, organizationId: true } } },
        });
        if (user.memberships.some((m) => m.role === 'owner'))
          throw conflict('Transfer ownership or finish deleting your companies first.');
        for (const { organizationId: org } of user.memberships) {
          await tx.invitation.deleteMany({ where: scoped(org, { email: user.email }) });
          await tx.auditLog.create({
            data: scoped(org, { actorId: id, action: 'account.deleted' }),
          });
        }
        await tx.verification.deleteMany({
          where: { value: id, identifier: { startsWith: 'reset-password:' } },
        });
        await tx.user.update({
          where: { id },
          data: {
            name: 'Deleted user',
            email: randomUUID() + '@deleted.invalid',
            emailVerified: false,
            image: null,
            theme: null,
            deletedAt: new Date(),
            sessions: { deleteMany: {} },
            accounts: { deleteMany: {} },
            memberships: { deleteMany: {} },
            invitationsSent: { deleteMany: {} },
            chatMembers: { deleteMany: {} },
            projectMembers: { deleteMany: {} },
            watching: { deleteMany: {} },
            assignedIssues: { set: [] },
            notifications: { deleteMany: {} },
            notificationPrefs: { deleteMany: {} },
          },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    res.sendStatus(204);
  });

  router.get('/:membershipId/audit', requireOrg('org.update'), async (req, res) => {
    const { membershipId } = input(membershipSchema, req.params);
    const db = getPrisma(),
      org = req.auth!.orgId!;
    await db.member.findFirstOrThrow({
      where: scoped(org, {
        id: membershipId,
        userId: req.auth!.userId,
        role: { in: ['owner' as const, 'admin' as const] },
      }),
    });
    const rows = await db.auditLog.findMany({
      where: scoped(org, {}),
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, action: true, targetType: true, actorId: true, createdAt: true },
    });
    const members = await db.member.findMany({
      where: scoped(org, { userId: { in: rows.flatMap((r) => (r.actorId ? [r.actorId] : [])) } }),
      select: { userId: true, user: { select: { name: true } } },
    });
    const names = new Map(members.map((m) => [m.userId, m.user.name]));
    res.json(
      rows.map(({ actorId, ...row }) => ({
        ...row,
        actor: actorId ? (names.get(actorId) ?? 'Former member') : 'System',
      })),
    );
  });
  router.post(
    '/:membershipId/export',
    requireOrg('org.export'),
    sensitiveLimiter,
    async (req, res) => {
      input(empty, req.body);
      const { membershipId } = input(membershipSchema, req.params);
      const org = req.auth!.orgId!,
        userId = req.auth!.userId;
      const data = await getPrisma().organization.findFirstOrThrow({
        where: {
          id: org,
          members: { some: scoped(org, { id: membershipId, userId, role: 'owner' as const }) },
        },
        select: {
          name: true,
          slug: true,
          createdAt: true,
          chatRetentionDays: true,
          members: {
            where: scoped(org, {}),
            select: { userId: true, role: true, user: { select: { name: true, email: true } } },
          },
          projects: {
            where: scoped(org, {}),
            include: {
              workflow: { include: { statuses: true, transitions: true } },
              members: true,
              sprints: true,
            },
          },
          issues: {
            where: scoped(org, {}),
            include: {
              comments: true,
              activities: true,
              labels: { include: { label: true } },
              linksFrom: true,
              attachments: { select: { fileName: true, sizeBytes: true, createdAt: true } },
            },
          },
          chatChannels: { where: scoped(org, {}), select: { id: true, projectId: true } },
          chatMessages: {
            where: scoped(org, { deletedAt: null }),
            select: {
              id: true,
              channelId: true,
              body: true,
              senderId: true,
              fileName: true,
              createdAt: true,
            },
          },
        },
      });
      await getPrisma().auditLog.create({
        data: scoped(org, { actorId: userId, action: 'company.exported' }),
      });
      res.attachment('waymark-company.json').json(data);
    },
  );
  router.post(
    '/:membershipId/:operation',
    requireOrg('org.update'),
    sensitiveLimiter,
    async (req, res) => {
      const { membershipId, operation } = input(
        membershipSchema.extend({ operation: z.enum(['retention', 'delete', 'cancel']) }),
        req.params,
      );
      const org = req.auth!.orgId!,
        userId = req.auth!.userId;
      const retention = operation === 'retention' ? input(retentionChange, req.body) : null;
      const deletion = operation === 'delete' ? input(deleteCompany, req.body) : null;
      if (operation === 'cancel') input(empty, req.body);
      if (deletion) await verify(req, deletion.password);
      await getPrisma().$transaction(
        async (tx) => {
          const member = await tx.member.findFirstOrThrow({
            where: scoped(org, { id: membershipId, userId }),
            select: {
              role: true,
              organization: { select: { name: true, deletionRequestedAt: true } },
            },
          });
          if (member.role !== 'owner' && !(retention && member.role === 'admin')) throw forbidden();
          const requested = member.organization.deletionRequestedAt;
          if (deletion && deletion.confirmation !== member.organization.name)
            throw badRequest('Enter the exact company name.');
          if (deletion && requested) throw conflict('Deletion is already scheduled.');
          if (operation === 'cancel' && (!requested || deletionDate(requested) <= new Date()))
            throw conflict('The cancellation window is closed.');
          await tx.organization.update({
            where: { id: org, deletionRequestedAt: requested },
            data: retention
              ? { chatRetentionDays: retention.days }
              : { deletionRequestedAt: deletion ? new Date() : null },
          });
          await tx.auditLog.create({
            data: scoped(org, {
              actorId: userId,
              action: retention
                ? 'chat.retention_updated'
                : deletion
                  ? 'company.deletion_requested'
                  : 'company.deletion_cancelled',
            }),
          });
        },
        { isolationLevel: 'Serializable' },
      );
      res.sendStatus(204);
    },
  );
  return router;
}
