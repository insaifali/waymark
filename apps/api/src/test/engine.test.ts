import { randomUUID, randomBytes } from 'node:crypto';
import { it, expect, vi, afterAll } from 'vitest';
import { scoped } from '@waymark/db';
import request from 'supertest';
import { fixture, localDatabase } from './database';
import { loadEnv } from '../env';
import { createAuth } from '../auth';
import { createApp } from '../app';
import { unsubscribeLink } from '../lib/unsubscribe';
import { localMailbox } from './localMailbox';
import { deliverCompanyMail } from '../../../worker/src/companyMail';
import type { CompanyJob } from '../lib/mailQueue';

const send = vi.hoisted(() => vi.fn());
vi.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: send, close: () => {} }) }));
const env = loadEnv({
  ...process.env,
  NODE_ENV: 'development',
  ALLOW_LOCAL_SMTP: 'true',
  MAIL_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
});
const db = localDatabase();
afterAll(async () => {
  await db.$disconnect();
});
it('isolates deliveries, rechecks holds, observes preferences, expiry and hourly capacity', async () => {
  const a = await fixture(db),
    b = await fixture(db);
  const { orgId, userId } = a.auth;
  const job: CompanyJob = {
    id: randomUUID(),
    organizationId: orgId,
    recipientUserId: userId,
    template: 'issue.assigned',
    queuedAt: new Date().toISOString(),
    data: {
      projectId: a.ids.project,
      link: '/',
      actorName: '<img>',
      issueTitle: 'Hello\r\nworld',
      issueKey: 'TEST-1',
    },
  };
  const run = (changes: Partial<CompanyJob> = {}) =>
    deliverCompanyMail({ ...job, ...changes }, env);
  const log = () => db.mailLog.findUniqueOrThrow({ where: scoped(orgId, { id: job.id }) });
  try {
    await db.user.update({ where: { id: userId }, data: { emailVerified: true } });
    expect(await run()).toBe(60);
    expect(await log()).toMatchObject({ attempts: 0, status: 'BLOCKED_NO_CONFIG' });
    await localMailbox(a.auth);
    expect(await run()).toBe(60);
    await db.mailConfig.update({
      where: scoped(orgId, {}),
      data: { status: 'VERIFIED', hourlyLimit: 1 },
    });
    await run({ id: randomUUID(), queuedAt: new Date(0).toISOString() });
    await run({ id: randomUUID(), recipientUserId: b.auth.userId });
    await run({ id: randomUUID(), data: { ...job.data, projectId: b.ids.project } });
    await run({ id: randomUUID(), template: 'issue.status_changed' });
    expect(send).not.toHaveBeenCalled();
    send.mockResolvedValueOnce({ messageId: 'delivery-id' });
    await run();
    await run();
    expect(await log()).toMatchObject({
      attempts: 1,
      status: 'SENT',
      providerMessageId: 'delivery-id',
    });
    expect(await run({ id: randomUUID() })).toBe(60);
    expect(send).toHaveBeenCalledTimes(1);
    const mail = send.mock.calls[0]![0];
    expect(mail.html).toContain('&lt;img&gt;');
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.text).toContain('/unsubscribe#');
    await db.mailConfig.update({ where: scoped(orgId, {}), data: { hourlyLimit: 10 } });
    job.id = randomUUID();
    send.mockRejectedValue(new Error('temporary'));
    for (const delay of [30, 120, 480, 1920, undefined]) expect(await run()).toBe(delay);
    expect(await log()).toMatchObject({ attempts: 5, status: 'FAILED', errorCode: 'retry' });
    job.id = randomUUID();
    send.mockRejectedValueOnce(Object.assign(new Error(), { responseCode: 550 }));
    await run();
    expect(await log()).toMatchObject({ attempts: 1, status: 'FAILED', errorCode: 'permanent' });
    job.id = randomUUID();
    send.mockRejectedValueOnce(Object.assign(new Error(), { code: 'EAUTH' }));
    await run();
    expect(await db.mailConfig.findUnique({ where: scoped(orgId, {}) })).toMatchObject({
      status: 'FAILING',
    });
    expect(
      await db.notification.count({ where: scoped(orgId, { userId, event: 'mail.failed' }) }),
    ).toBe(1);
    expect(
      await db.notification.count({ where: scoped(b.auth.orgId, { event: 'mail.failed' }) }),
    ).toBe(0);
    expect(await run()).toBe(60);
  } finally {
    await a.cleanup();
    await b.cleanup();
  }
});
it('binds settings to the session and signed opt-outs to one user and event', async () => {
  const b = await fixture(db);
  let token = '';
  const auth = createAuth(env, async (mail) => {
    token = mail.token;
  });
  const client = request(
    createApp({
      auth,
      webOrigin: env.WEB_ORIGIN,
      checkDb: async () => true,
      mail: { env, enqueue: async () => {} },
    }),
  );
  const email = randomUUID() + '@example.test';
  const password = randomBytes(24).toString('hex') + 'Aa!';
  try {
    await auth.api.signUpEmail({ body: { email, password, name: 'Test' } });
    await auth.api.verifyEmail({ query: { token } });
    const login = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
    const headers = {
      Origin: env.WEB_ORIGIN,
      Cookie: login.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; '),
    };
    const path = '/api/preferences';
    const change = { event: 'issue.assigned', channel: 'email', enabled: false };
    await client.get(path).expect(401);
    await client
      .patch(path)
      .set(headers)
      .send({ ...change, userId: b.auth.userId })
      .expect(400);
    await client
      .patch(path)
      .set(headers)
      .send({ ...change, event: 'org.invited' })
      .expect(400);
    await client.patch(path).set(headers).send(change).expect(204);
    const link = unsubscribeLink(b.auth.userId, 'issue.commented', env).split('#')[1]!;
    const post = (token: string) =>
      client.post('/api/unsubscribe').set('Origin', env.WEB_ORIGIN).send({ token });
    await post(link + 'x').expect(400);
    await post(link.slice(0, -1) + (link.endsWith('x') ? 'y' : 'x')).expect(400);
    const past = vi.spyOn(Date, 'now').mockReturnValue(Date.now() - 31 * 86400000);
    const expired = unsubscribeLink(b.auth.userId, 'issue.assigned', env).split('#')[1]!;
    past.mockRestore();
    await post(expired).expect(400);
    await post(link).expect(200);
    await post(link).expect(200);
    const rows = (await client.get(path).set(headers).query({ userId: b.auth.userId }).expect(200))
      .body;
    expect(rows).toContainEqual({ event: 'issue.assigned', email: false, inApp: true });
    expect(rows).toContainEqual({ event: 'issue.commented', email: true, inApp: true });
    expect(
      await db.notificationPreference.findMany({ where: { userId: b.auth.userId } }),
    ).toMatchObject([{ event: 'issue.commented', email: false, inApp: true }]);
  } finally {
    await db.user.deleteMany({ where: { email } });
    await b.cleanup();
  }
});
