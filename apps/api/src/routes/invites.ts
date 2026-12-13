import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { getPrisma, scoped } from '@waymark/db';
import { can, invitationExpiry, inviteLimitReached } from '@waymark/core';
import { inviteSchema, invitationParams, inviteToken } from '@waymark/shared';
import type { Auth } from '../auth';
import { requireOrg } from '../middleware/auth';
import { inviteLimiter } from '../middleware/rateLimit';
import { badRequest, conflict, forbidden, notFound, tooMany } from '../lib/errors';
import { retryMailTransaction } from '../lib/mailTransaction';

function parse<T>(schema: z.ZodType<T>, body: unknown) {
  const result = schema.safeParse(body);
  if (!result.success) throw badRequest();
  return result.data;
}
const empty = z.strictObject({});
const pending = () => ({ status: 'pending' as const, expiresAt: { gt: new Date() } });
export function inviteRoutes(service: Auth['invitations']) {
  const router = Router();
  const db = getPrisma();
  // Before membership exists, discover companies only through the verified recipient.
  router.get('/mine', async (req, res) => {
    const user = await db.user.findUniqueOrThrow({
      where: { id: req.auth!.userId, emailVerified: true, deletedAt: null },
      select: { email: true },
    });
    const email = user.email.toLowerCase();
    const filter = { email, ...pending(), role: { not: 'owner' as const } };
    const companies = await db.organization.findMany({
      where: { invitations: { some: filter }, members: { none: { userId: req.auth!.userId } } },
      select: { id: true, name: true },
    });
    const invites = await Promise.all(
      companies.map(async (company) => {
        const invitation = await db.invitation.findFirst({
          where: scoped(company.id, filter),
          select: { id: true, role: true },
          orderBy: { createdAt: 'desc' },
        });
        if (!invitation) return null;
        return {
          company: company.name,
          role: invitation.role,
          token: service.token(company.id, invitation.id, email),
        };
      }),
    );
    res.json(invites.filter(Boolean));
  });
  // Joining requires a verified session but the user may have no active company yet.
  const redeem =
    (accept: boolean): RequestHandler =>
    async (req, res) => {
      const { token } = parse(inviteToken, req.body);
      const { userId } = req.auth!;
      const result = await retryMailTransaction(() =>
        db.$transaction(
          async (tx) => {
            const user = await tx.user.findUniqueOrThrow({
              where: { id: userId, deletedAt: null, emailVerified: true },
              select: { email: true },
            });
            const { org, id } = service.resolve(token, user.email);
            const where = scoped(org, { id, ...pending(), email: user.email.toLowerCase() });
            const invitation = await tx.invitation.findFirstOrThrow({
              where,
              select: { role: true, organization: { select: { name: true } } },
            });
            if (invitation.role === 'owner') throw notFound();
            if (accept) {
              if (await tx.member.findFirst({ where: scoped(org, { userId }) }))
                throw conflict('You already belong to this company.');
              const claimed = await tx.invitation.updateMany({
                where,
                data: { status: 'accepted' },
              });
              if (!claimed.count) throw notFound();
              await tx.member.create({ data: scoped(org, { userId, role: invitation.role }) });
              await tx.session.update({
                where: { id: res.locals.sessionId, userId },
                data: { activeOrganizationId: org },
              });
              await tx.auditLog.create({
                data: scoped(org, {
                  actorId: userId,
                  action: 'invite.accepted',
                  targetType: 'invitation',
                  targetId: id,
                }),
              });
            }
            return { company: invitation.organization.name, role: invitation.role };
          },
          { isolationLevel: 'Serializable' },
        ),
      );
      res.json(result);
    };
  router.post('/review', redeem(false));
  router.post('/accept', redeem(true));
  router.use(requireOrg('org.members.manage'));
  router.get('/', async (req, res) => {
    const org = req.auth!.orgId!;
    const [config, invitations] = await Promise.all([
      db.mailConfig.findUnique({ where: scoped(org, {}), select: { status: true } }),
      db.invitation.findMany({
        where: scoped(org, pending()),
        orderBy: { createdAt: 'desc' },
        select: { id: true, email: true, role: true, expiresAt: true },
      }),
    ]);
    res.json({ verified: config?.status === 'VERIFIED', invitations });
  });

  // Use scoped writes for the organization plugin's lifecycle. Dispatch its mail hook after commit.
  const manage =
    (action: 'create' | 'resend' | 'copy' | 'revoke'): RequestHandler =>
    async (req, res) => {
      const org = req.auth!.orgId!;
      const actorId = req.auth!.userId;
      const input = action === 'create' ? parse(inviteSchema.strict(), req.body) : null;
      const id = input ? null : parse(invitationParams, req.params).id;
      if (!input) parse(empty, req.body);
      const result = await retryMailTransaction(() =>
        db.$transaction(
          async (tx) => {
            const actor = await tx.member.findFirstOrThrow({
              where: scoped(org, { userId: actorId }),
            });
            if (!can(actor.role, 'org.members.manage')) throw forbidden();
            const old = id
              ? await tx.invitation.findFirstOrThrow({ where: scoped(org, { id, ...pending() }) })
              : null;
            const { email, role } = input ?? old!;
            if (role === 'owner') throw forbidden();
            const address = email.toLowerCase();
            if (action === 'copy') {
              const config = await tx.mailConfig.findUnique({ where: scoped(org, {}) });
              if (config?.status === 'VERIFIED') throw forbidden();
              return { link: service.link(org, old!.id, address) };
            }
            if (old)
              await tx.invitation.update({
                where: scoped(org, { id: old.id, ...pending() }),
                data: { status: 'canceled' },
              });
            if (action === 'revoke') {
              await tx.auditLog.create({
                data: scoped(org, {
                  actorId,
                  action: 'invite.revoked',
                  targetType: 'invitation',
                  targetId: id,
                }),
              });
              return {};
            }
            const count = await tx.invitation.count({
              where: scoped(org, { createdAt: { gte: new Date(Date.now() - 86400000) } }),
            });
            if (inviteLimitReached(count)) throw tooMany();
            if (await tx.member.findFirst({ where: scoped(org, { user: { email: address } }) }))
              throw conflict('This person is already a member.');
            if (
              await tx.invitation.findFirst({
                where: scoped(org, { ...pending(), email: address }),
              })
            )
              throw conflict('An invitation is already pending. Use Resend to replace it.');
            const invitation = await tx.invitation.create({
              data: scoped(org, {
                email: address,
                role,
                inviterId: actorId,
                expiresAt: invitationExpiry(new Date()),
              }),
            });
            await tx.auditLog.create({
              data: scoped(org, {
                actorId,
                action: old ? 'invite.resent' : 'invite.created',
                targetType: 'invitation',
                targetId: invitation.id,
              }),
            });
            return { invitation };
          },
          { isolationLevel: 'Serializable' },
        ),
      );
      if (result.link) {
        res.json({ link: result.link });
        return;
      }
      if (result.invitation) {
        try {
          await service.sendInvitationEmail({ ...result.invitation, organization: { id: org } });
        } catch {
          throw conflict(
            'Invitation saved, but email could not be queued. Use Resend to try again.',
          );
        }
      }
      res.sendStatus(204);
    };
  router.post('/', inviteLimiter, manage('create'));
  router.post('/:id/resend', inviteLimiter, manage('resend'));
  router.post('/:id/revoke', manage('revoke'));
  router.post('/:id/copy', manage('copy'));
  return router;
}
