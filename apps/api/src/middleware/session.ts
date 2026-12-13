import type { RequestHandler } from 'express';
import type { IncomingHttpHeaders } from 'node:http';
import { fromNodeHeaders } from 'better-auth/node';
import { getPrisma, scoped } from '@waymark/db';
import type { Auth } from '../auth';
import type { AuthContext as Identity } from './auth';

async function readSession(
  auth: Auth,
  headers: IncomingHttpHeaders,
): Promise<{ identity: Identity; sessionId: string } | null> {
  if (!headers.cookie) return null;
  const session = await auth.api.getSession({
    headers: fromNodeHeaders(headers),
    query: { disableRefresh: true },
  });
  if (!session?.user.emailVerified) return null;
  const userId = session.user.id;
  const db = getPrisma();
  const user = await db.user.findUnique({
    where: { id: userId, deletedAt: null },
    select: { emailVerified: true, name: true },
  });
  if (!user?.emailVerified) return null;
  const orgId = session.session.activeOrganizationId ?? null;
  const member = orgId
    ? await db.member.findFirst({ where: scoped(orgId, { userId }), select: { role: true } })
    : null;
  return {
    sessionId: session.session.id,
    identity: {
      userId,
      name: user.name,
      orgId: member ? orgId : null,
      orgRole: member?.role ?? null,
    },
  };
}
export async function resolveSession(auth: Auth, headers: IncomingHttpHeaders) {
  return (await readSession(auth, headers))?.identity ?? null;
}
export function loadSession(auth: Auth): RequestHandler {
  return async (req, res, next) => {
    const session = await readSession(auth, req.headers);
    if (session) {
      req.auth = session.identity;
      res.locals.sessionId = session.sessionId;
    }
    next();
  };
}
