import { encryptSecret, decryptSecret, parseKey } from './crypto';
import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import { getPrisma } from '@waymark/db';
import type { MailConfigInput } from '@waymark/shared';
import { saveMail, parseMail } from './companyMail';
import type { Env } from '../env';
import { badRequest } from './errors';

type Provider = Exclude<MailConfigInput['provider'], 'SMTP'>;
export function oauthApp(provider: Provider, env: Env) {
  const google = provider === 'GOOGLE_OAUTH2';
  const base = 'https://login.microsoftonline.com/organizations/oauth2/v2.0/';
  const client_id = google ? env.GOOGLE_MAIL_CLIENT_ID : env.MICROSOFT_MAIL_CLIENT_ID;
  const client_secret = google ? env.GOOGLE_MAIL_CLIENT_SECRET : env.MICROSOFT_MAIL_CLIENT_SECRET;
  if (!client_id || !client_secret) return null;
  return {
    client_id,
    client_secret,
    redirect_uri: new URL('/api/mail/oauth/callback', env.BETTER_AUTH_URL).href,
    scope: google
      ? 'https://mail.google.com/'
      : 'offline_access https://outlook.office.com/SMTP.Send',
    authorize: google ? 'https://accounts.google.com/o/oauth2/v2/auth' : base + 'authorize',
    token: google ? 'https://oauth2.googleapis.com/token' : base + 'token',
  };
}

export async function exchange(provider: Provider, env: Env, fields: Record<string, string>) {
  const app = oauthApp(provider, env);
  if (!app) throw badRequest();
  const response = await fetch(app.token, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    body: new URLSearchParams({
      client_id: app.client_id,
      client_secret: app.client_secret,
      ...fields,
    }),
  });
  if (fields.grant_type === 'refresh_token' && [400, 401, 403].includes(response.status))
    throw Object.assign(new Error('Mailbox authorization failed'), { code: 'EAUTH' });
  if (!response.ok) throw badRequest();
  return z
    .object({ access_token: z.string().min(1), refresh_token: z.string().min(1).optional() })
    .parse(await response.json());
}

const hash = (v: string) => createHash('sha256').update(v).digest('base64url');
const identifier = (state: string, session: string, orgId: string) =>
  'mail-oauth-' + hash(JSON.stringify([state, session, orgId]));
export async function startOAuth(
  input: MailConfigInput,
  env: Env,
  session: string,
  orgId: string,
  onboarding: boolean,
) {
  if (input.provider === 'SMTP') throw badRequest();
  const app = oauthApp(input.provider, env);
  if (!app) throw badRequest('This provider is not configured.');
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const url = new URL(app.authorize);
  url.search = new URLSearchParams({
    client_id: app.client_id,
    redirect_uri: app.redirect_uri,
    response_type: 'code',
    scope: app.scope,
    state,
    code_challenge: hash(verifier),
    code_challenge_method: 'S256',
    prompt: 'consent',
    login_hint: input.username,
    ...(input.provider === 'GOOGLE_OAUTH2' ? { access_type: 'offline' } : {}),
  }).toString();
  await getPrisma().verification.create({
    data: {
      identifier: identifier(state, session, orgId),
      expiresAt: new Date(Date.now() + 600000),
      value: JSON.stringify(
        encryptSecret(
          JSON.stringify({ input, verifier, onboarding }),
          parseKey(env.MAIL_ENCRYPTION_KEY),
          env.MAIL_ENCRYPTION_KEY_VERSION,
        ),
      ),
    },
  });
  return url.href;
}

export async function finishOAuth(
  query: unknown,
  env: Env,
  session: string,
  orgId: string,
  userId: string,
) {
  const { state, code } = z
    .object({ state: z.string().length(43), code: z.string().min(1).max(8192) })
    .parse(query);
  const db = getPrisma();
  const row = await db.verification.findFirstOrThrow({
    where: { identifier: identifier(state, session, orgId), expiresAt: { gt: new Date() } },
  });
  await db.verification.delete({ where: { id: row.id } });
  const { input, verifier, onboarding } = JSON.parse(
    decryptSecret(JSON.parse(row.value), parseKey(env.MAIL_ENCRYPTION_KEY)),
  );
  const form = parseMail(input);
  if (form.provider === 'SMTP') throw badRequest();
  const tokens = await exchange(form.provider, env, {
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    redirect_uri: oauthApp(form.provider, env)!.redirect_uri,
  });
  if (!tokens.refresh_token) throw badRequest();
  await saveMail(orgId, userId, { ...form, secret: tokens.refresh_token }, env);
  return onboarding;
}
