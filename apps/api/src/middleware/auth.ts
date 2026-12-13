import type { RequestHandler } from 'express';
import { can, type Action, type OrgRole } from '@waymark/core';
import { forbidden, unauthorized } from '../lib/errors';

/**
 * Set by the Better Auth session middleware in Phase 3. Until then every protected route
 * returns 401 — fail closed.
 */
export interface AuthContext {
  userId: string;
  /** Active company, from the SERVER session — never from the request. */
  orgId: string;
  orgRole: OrgRole;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.auth?.userId) return next(unauthorized());
  next();
};

/** requireOrg('org.mail.manage') → signed in, in a company, and the role allows it. */
export function requireOrg(action: Action): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth?.userId) return next(unauthorized());
    if (!req.auth.orgId || !can(req.auth.orgRole, action)) return next(forbidden());
    next();
  };
}
