import { createHmac, timingSafeEqual } from 'node:crypto';
import { unsubscribeClaims, type PreferenceRow } from '@waymark/shared';
import type { Env } from '../env';
import { badRequest } from './errors';
function sign(body: string, env: Env) {
  if (!env.BETTER_AUTH_SECRET) throw new Error('Signing key missing');
  return createHmac('sha256', env.BETTER_AUTH_SECRET)
    .update('waymark-unsubscribe-v1.' + body)
    .digest('base64url');
}
export function unsubscribeLink(userId: string, event: PreferenceRow['event'], env: Env) {
  const body = Buffer.from(
    JSON.stringify({ userId, event, expires: Date.now() + 30 * 86400000 }),
  ).toString('base64url');
  return new URL('/unsubscribe#' + body + '.' + sign(body, env), env.WEB_ORIGIN).href;
}
export function readLink(token: string, env: Env) {
  const [body, mac] = token.split('.');
  if (
    !body ||
    !mac ||
    mac.length !== 43 ||
    !timingSafeEqual(Buffer.from(mac), Buffer.from(sign(body, env)))
  )
    throw badRequest();
  const claims = unsubscribeClaims.safeParse(JSON.parse(Buffer.from(body, 'base64url').toString()));
  if (!claims.success || claims.data.expires <= Date.now()) throw badRequest();
  return claims.data;
}
