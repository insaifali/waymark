import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { Prisma, getPrisma, scoped } from '@waymark/db';
import { canManageMember } from '@waymark/core';
import {
  membershipSchema,
  changeRoleSchema,
  createCompanySchema,
  type MemberView,
  type CompanyChoice,
} from '@waymark/shared';
import { requireOrg } from '../middleware/auth';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors';

export const companies = Router();

function parse<T>(schema: z.ZodType<T>, data: unknown) {
  const result = schema.safeParse(data);
  if (!result.success) throw badRequest();
  return result.data;
}

// Before a company is active, only traverse memberships from the signed-in user.
companies.get('/companies', async (req, res) => {
  const { userId, orgId } = req.auth!;
  const user = await getPrisma().user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      memberships: {
        orderBy: { createdAt: 'asc' },
        select: { id: true, organization: { select: { id: true, name: true, slug: true } } },
      },
    },
  });
  res.json(
    user.memberships.map(({ id, organization }): CompanyChoice => ({
      membershipId: id,
      name: organization.name,
      slug: organization.slug,
      active: orgId === organization.id,
    })),
  );
});

companies.post('/companies', async (req, res) => {
  const data = parse(createCompanySchema, req.body);
  const { userId } = req.auth!;
  try {
    await getPrisma().$transaction(async (tx) => {
      const org = await tx.organization.create({ data });
      await tx.member.create({ data: scoped(org.id, { userId, role: 'owner' as const }) });
      await tx.session.update({
        where: { id: res.locals.sessionId, userId },
        data: { activeOrganizationId: org.id },
      });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002')
      throw conflict('That company slug is already in use.');
    throw err;
  }
  res.status(201).json({ created: true });
});

companies.post('/companies/switch', async (req, res) => {
  const { membershipId } = parse(membershipSchema, req.body);
  const { userId } = req.auth!;
  await getPrisma().$transaction(
    async (tx) => {
      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { memberships: { where: { id: membershipId }, select: { organizationId: true } } },
      });
      const membership = user.memberships[0];
      if (!membership) throw notFound();
      await tx.session.update({
        where: { id: res.locals.sessionId, userId },
        data: { activeOrganizationId: membership.organizationId },
      });
    },
    { isolationLevel: 'Serializable' },
  );
  res.sendStatus(204);
});

companies.get('/members', requireOrg('org.members.read'), async (req, res) => {
  const { orgId, userId } = req.auth!;
  const members = await getPrisma().member.findMany({
    where: scoped(orgId!, {}),
    orderBy: { createdAt: 'asc' },
    select: { id: true, userId: true, role: true, user: { select: { name: true } } },
  });
  res.json(
    members.map((m): MemberView => ({
      id: m.id,
      name: m.user.name,
      role: m.role,
      self: userId === m.userId,
    })),
  );
});

// Resolve the scoped target before checking management privileges so foreign IDs always return 404.
// Recheck the actor's current role inside the same transaction as the write.
const manage: RequestHandler = async (req, res) => {
  const { membershipId: id } = parse(membershipSchema, req.params);
  const next = req.method === 'DELETE' ? null : parse(changeRoleSchema, req.body).role;
  if (next === null) parse(z.strictObject({}), req.body ?? {});
  const orgId = req.auth!.orgId!;
  const actorId = req.auth!.userId;
  await getPrisma().$transaction(
    async (tx) => {
      const target = await tx.member.findUniqueOrThrow({ where: scoped(orgId, { id }) });
      const actor = await tx.member.findFirstOrThrow({ where: scoped(orgId, { userId: actorId }) });
      if (!canManageMember(actor.role, target.role, actorId === target.userId, next))
        throw forbidden();
      if (next === target.role) return;
      if (next) {
        await tx.member.update({ where: scoped(orgId, { id }), data: { role: next } });
      } else {
        const where = scoped(orgId, { userId: target.userId });
        await tx.chatMember.deleteMany({ where });
        await tx.projectMember.deleteMany({ where });
        await tx.member.delete({ where: scoped(orgId, { id }) });
        await tx.session.updateMany({
          where: { userId: target.userId, activeOrganizationId: orgId },
          data: { activeOrganizationId: null },
        });
      }
      await tx.auditLog.create({
        data: scoped(orgId, {
          actorId,
          targetType: 'member',
          targetId: id,
          action: next ? 'member.role_changed' : 'member.removed',
        }),
      });
    },
    { isolationLevel: 'Serializable' },
  );
  res.sendStatus(204);
};
companies
  .route('/members/:membershipId')
  .patch(requireOrg('org.members.read'), manage)
  .delete(requireOrg('org.members.read'), manage);
