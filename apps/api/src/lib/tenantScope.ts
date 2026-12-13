import { scoped, type getPrisma } from '@waymark/db';
import { notFound, unauthorized } from './errors';

export type SessionIdentity = Readonly<{ orgId: string; userId: string }>;

// Pass req.auth only. Recheck membership and constrain the actual write, not just a preflight read.
// Action-specific role checks belong in the calling route.
export async function tenantScope(
  db: Pick<ReturnType<typeof getPrisma>, 'member'>,
  auth?: SessionIdentity,
) {
  if (!auth?.userId || !auth.orgId) throw unauthorized();
  const { userId, orgId } = auth;
  const member = scoped(orgId, { userId });
  if (!(await db.member.findFirst({ where: member, select: { id: true } }))) throw notFound();
  const projectAccess = scoped(orgId, {
    archivedAt: null,
    members: { some: member },
    organization: { members: { some: member } },
  });
  return {
    project: (id: string) => ({ ...projectAccess, id }),
    issue: (id: string) => scoped(orgId, { id, project: projectAccess }),
    chat: (id: string) => scoped(orgId, { id, project: projectAccess, members: { some: member } }),
  };
}
