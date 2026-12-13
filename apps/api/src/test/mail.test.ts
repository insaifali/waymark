import { oauthHosts } from '@waymark/shared';
import { startOAuth, finishOAuth } from '../lib/mailOAuth';
import { randomBytes, randomUUID } from 'node:crypto';
import { it, expect, afterAll, vi } from 'vitest';
import request from 'supertest';
import { scoped } from '@waymark/db';
import { fixture, localDatabase } from './database';
import { createApp } from '../app';
import { createAuth } from '../auth';
import { loadEnv } from '../env';
import { sendTestMail } from '../../../worker/src/testMail';
import type { MailTestJob } from '../../../worker/src/jobs';
import { saveMail, mailView } from '../lib/companyMail';
import { parseKey, decryptSecret } from '../lib/crypto';

const { send, transport } = vi.hoisted(() => ({ send: vi.fn(), transport: vi.fn() }));
vi.mock('nodemailer', () => ({ createTransport: transport }));
vi.mock('node:dns/promises', () => ({ lookup: async () => [{ address: '142.250.4.108' }] }));
const db = localDatabase();
const env = loadEnv({
  ...process.env,
  NODE_ENV: 'development',
  ALLOW_LOCAL_SMTP: 'true',
  MAIL_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
});
let token = '';
const auth = createAuth(env, async (mail) => {
  token = mail.token;
});
const jobs: MailTestJob[] = [];
const client = request(
  createApp({
    auth,
    webOrigin: env.WEB_ORIGIN,
    checkDb: async () => true,
    mail: {
      env,
      enqueue: async (j) => {
        jobs.push(j);
      },
    },
  }),
);
const email = randomUUID() + '@example.test';
const local = {
  provider: 'SMTP',
  host: 'localhost',
  port: 1025,
  secureMode: 'STARTTLS',
  username: '',
  fromName: 'Test',
  fromAddress: 'team@example.test',
};
afterAll(async () => {
  await db.user.deleteMany({ where: { email } });
  await db.$disconnect();
});
it('encrypts stored credentials, keeps blank edits and invalidates transport changes', async () => {
  const a = await fixture(db);
  try {
    const { orgId, userId } = a.auth;
    const secret = randomBytes(32).toString('hex');
    const input = {
      ...local,
      host: 'smtp.example.test',
      port: 587,
      provider: 'SMTP' as const,
      secureMode: 'STARTTLS' as const,
      username: 'test',
      secret,
    };
    const where = scoped(orgId, {});
    await saveMail(orgId, userId, input, env);
    await db.mailConfig.update({ where, data: { status: 'VERIFIED' } });
    await saveMail(orgId, userId, { ...input, secret: '', fromName: 'New name' }, env);
    const row = await db.mailConfig.findUniqueOrThrow({ where });
    expect(row.status).toBe('VERIFIED');
    expect(JSON.stringify(row).includes(secret)).toBe(false);
    expect(decryptSecret(row, parseKey(env.MAIL_ENCRYPTION_KEY)) === secret).toBe(true);
    await expect(
      saveMail(orgId, userId, { ...input, host: 'other.example.test', secret: '' }, env),
    ).rejects.toMatchObject({ status: 400 });
    await saveMail(orgId, userId, { ...input, username: 'changed', secret: '' }, env);
    expect((await db.mailConfig.findUniqueOrThrow({ where })).status).toBe('UNVERIFIED');
  } finally {
    await a.cleanup();
  }
});
it('keeps test drafts private, verifies the sender and scopes every operation', async () => {
  const a = await fixture(db),
    b = await fixture(db);
  try {
    const password = randomBytes(24).toString('hex') + 'Aa!';
    await auth.api.signUpEmail({ body: { email, password, name: 'Test' } });
    await auth.api.verifyEmail({ query: { token } });
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    const { orgId } = a.auth;
    const member = await db.member.create({
      data: scoped(orgId, { userId: user.id, role: 'owner' as const }),
    });
    const foreign = await db.member.findFirstOrThrow({ where: scoped(b.auth.orgId, {}) });
    const login = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
    const headers = {
      Origin: env.WEB_ORIGIN,
      Cookie: login.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; '),
    };
    const path = '/api/mail/' + member.id;
    const post = (action: string, data: object = {}) =>
      client
        .post(path + '/' + action)
        .set(headers)
        .send(data);
    const read = () => client.get(path).set(headers);
    await client.get(path).expect(401);
    const other = '/api/mail/' + foreign.id;
    await client.get(other).set(headers).expect(404);
    await client.put(other).set(headers).send(local).expect(404);
    for (const action of ['test', 'skip', 'dismiss', 'oauth'])
      await client
        .post(other + '/' + action)
        .set(headers)
        .send({})
        .expect(404);
    await client
      .get(other + '/test/abc')
      .set(headers)
      .expect(404);
    await post('skip').expect(204);
    expect((await read()).body).toMatchObject({ reminder: true, config: null });
    expect(
      (await db.organization.findUniqueOrThrow({ where: { id: orgId } })).onboardingMailSkipped,
    ).toBe(true);
    await db.member.update({ where: scoped(orgId, { id: member.id }), data: { role: 'admin' } });
    await post('skip').expect(403);
    await post('dismiss').expect(204);
    expect((await read()).body.reminder).toBe(false);
    await client
      .put(path)
      .set(headers)
      .send({ ...local, host: '127.0.0.1', port: 587, username: 'test' })
      .expect(400);
    const test = await post('test', { ...local, to: 'other@example.test' }).expect(202);
    expect((await read()).body.config).toBeNull();
    transport.mockReturnValue({ verify: vi.fn(), sendMail: send, close: vi.fn() });
    await sendTestMail(jobs[0]!, env);
    expect(transport).toHaveBeenCalledWith(
      expect.objectContaining({ host: '127.0.0.1', port: 1025, ignoreTLS: true }),
    );
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: email }));
    await client
      .get(path + '/test/' + test.body.id)
      .set(headers)
      .expect(200, { status: 'SENT' });
    await client.put(path).set(headers).send(local).expect(204);
    const view = (await read()).body.config;
    expect(view.status).toBe('VERIFIED');
    expect(view.lastVerifiedAt).toBeTruthy();
    expect(Object.keys(view).filter((k) => /^(secret|token|keyVersion)/i.test(k))).toEqual([]);
    await post('test', local).expect(202);
    send.mockRejectedValueOnce(new Error('simulated'));
    await sendTestMail(jobs[1]!, env);
    expect((await read()).body.config.status).toBe('FAILING');
    for (let i = 0; i < 3; i++)
      await db.mailLog.create({ data: scoped(orgId, { template: 'testEmail' }) });
    await post('test', local).expect(429);
    await db.member.update({ where: scoped(orgId, { id: member.id }), data: { role: 'member' } });
    await read().expect(403);
    await client.put(path).set(headers).send(local).expect(403);
    for (const action of ['test', 'skip', 'dismiss', 'oauth']) await post(action).expect(403);
  } finally {
    await a.cleanup();
    await b.cleanup();
  }
}, 20000);

it.each(['GOOGLE_OAUTH2', 'MICROSOFT_OAUTH2'] as const)(
  'binds %s consent to the company and session, and consumes it once',
  async (provider) => {
    const a = await fixture(db);
    const { orgId, userId } = a.auth;
    const clientId = randomUUID(),
      clientSecret = randomUUID(),
      refresh = randomUUID();
    const options = {
      ...env,
      GOOGLE_MAIL_CLIENT_ID: clientId,
      GOOGLE_MAIL_CLIENT_SECRET: clientSecret,
      MICROSOFT_MAIL_CLIENT_ID: clientId,
      MICROSOFT_MAIL_CLIENT_SECRET: clientSecret,
    };
    const input = {
      ...local,
      provider,
      host: oauthHosts[provider],
      port: 587,
      secureMode: 'STARTTLS' as const,
      username: local.fromAddress,
    };
    const session = randomUUID();
    const exchange = vi.fn(async () =>
      Response.json({ access_token: randomUUID(), refresh_token: refresh }),
    );
    vi.stubGlobal('fetch', exchange);
    try {
      const link = new URL(await startOAuth(input, options, session, orgId, true));
      const query = { state: link.searchParams.get('state'), code: randomUUID() };
      expect(link.searchParams.get('code_challenge_method')).toBe('S256');
      await expect(finishOAuth(query, options, randomUUID(), orgId, userId)).rejects.toBeTruthy();
      await expect(finishOAuth(query, options, session, randomUUID(), userId)).rejects.toBeTruthy();
      expect(exchange).not.toHaveBeenCalled();
      expect(await finishOAuth(query, options, session, orgId, userId)).toBe(true);
      await expect(finishOAuth(query, options, session, orgId, userId)).rejects.toBeTruthy();
      expect(exchange).toHaveBeenCalledTimes(1);
      const row = await db.mailConfig.findUniqueOrThrow({ where: scoped(orgId, {}) });
      expect(row.status).toBe('UNVERIFIED');
      expect(decryptSecret(row, parseKey(options.MAIL_ENCRYPTION_KEY)) === refresh).toBe(true);
      expect(JSON.stringify(mailView(row)).includes(refresh)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      await a.cleanup();
    }
  },
);
