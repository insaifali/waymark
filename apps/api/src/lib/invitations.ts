import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Env } from '../env';
import type { companyQueue } from './mailQueue';
import { notFound } from './errors';

export function invitationService(env: Env, enqueue?: ReturnType<typeof companyQueue>) {
  function signature(org: string, id: string, email: string) {
    return createHmac('sha256', env.BETTER_AUTH_SECRET)
      .update(JSON.stringify(['waymark-invite-v1', org, id, email.toLowerCase()]))
      .digest('base64url');
  }
  function token(org: string, id: string, email: string) {
    return [org, id, signature(org, id, email)].join('.');
  }
  function link(org: string, id: string, email: string) {
    return new URL('/invite#' + token(org, id, email), env.WEB_ORIGIN).href;
  }
  function resolve(token: string, email: string) {
    const [org, id, mac] = token.split('.');
    if (
      !org ||
      !id ||
      !mac ||
      mac.length !== 43 ||
      !timingSafeEqual(Buffer.from(mac), Buffer.from(signature(org, id, email)))
    )
      throw notFound();
    return { org, id };
  }
  async function sendInvitationEmail({
    id,
    email,
    organization,
  }: {
    id: string;
    email: string;
    organization: { id: string };
  }) {
    if (!enqueue) throw new Error('Company queue unavailable');
    await enqueue(organization.id, 'org.invited', null, {
      invitationId: id,
      link: link(organization.id, id, email),
    });
  }
  return { token, link, resolve, sendInvitationEmail };
}
