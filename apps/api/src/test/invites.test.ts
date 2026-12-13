import { randomBytes, randomUUID } from 'node:crypto';
import { it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { PgBoss } from 'pg-boss';
import { scoped } from '@waymark/db';
import { fixture, localDatabase } from './database';
import { localMailbox } from './localMailbox';
import { loadEnv } from '../env';
import { companyQueue, type CompanyJob } from '../lib/mailQueue';
import { createAuth } from '../auth';
import { createApp } from '../app';
const db = localDatabase();
const env = loadEnv({ ...process.env, BETTER_AUTH_SECRET: randomBytes(32).toString('hex') });
const queued: CompanyJob['data'][] = [];
let verification = '';
const auth = createAuth(
  env,
  async (mail) => {
    verification = mail.token;
  },
  async (org, template, user, data) => {
    if (template !== 'org.invited' || user !== null || !org) throw new Error();
    queued.push(data);
    return randomUUID();
  },
);
const client = request(createApp({ auth, webOrigin: env.WEB_ORIGIN, checkDb: async () => true }));
const emails: string[] = [];
afterAll(async () => {
  await db.user.deleteMany({ where: { email: { in: emails } } });
  await db.$disconnect();
});
async function account(org?: string) {
  const email = randomUUID() + '@example.test';
  emails.push(email);
  const password = randomBytes(24).toString('hex') + 'Aa!';
  await auth.api.signUpEmail({ body: { email, password, name: 'Test' } });
  await auth.api.verifyEmail({ query: { token: verification } });
  const { id: userId } = await db.user.findUniqueOrThrow({ where: { email } });
  if (org) await db.member.create({ data: scoped(org, { userId, role: 'admin' as const }) });
  const login = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
  const headers = {
    Origin: env.WEB_ORIGIN,
    Cookie: login.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; '),
  };
  return {
    userId,
    email,
    mine: () => client.get('/api/invites/mine').set(headers),
    list: () => client.get('/api/invites').set(headers),
    post: (path: string, data: object = {}) =>
      client
        .post('/api/invites' + path)
        .set(headers)
        .send(data),
  };
}
it('isolates pending links, rotates resends, revokes and accepts once for the verified address', async () => {
  const a = await fixture(db),
    b = await fixture(db);
  const { orgId } = a.auth;
  try {
    const admin = await account(orgId),
      other = await account(b.auth.orgId);
    const invite = { email: other.email, role: 'viewer' };
    await client.get('/api/invites').expect(401);
    await admin.post('', { ...invite, role: 'owner' }).expect(400);
    await admin.post('', { ...invite, organizationId: b.auth.orgId }).expect(400);
    await admin.post('', { ...invite, email: admin.email }).expect(409);
    await admin.post('', invite).expect(204);
    await admin.post('', invite).expect(409);
    expect(queued).toHaveLength(1);
    const id = queued[0]!.invitationId!;
    expect((await admin.list().expect(200)).body.invitations).toMatchObject([
      { id, role: 'viewer' },
    ]);
    expect((await other.list().expect(200)).body.invitations).toEqual([]);
    for (const action of ['copy', 'resend', 'revoke'])
      await other.post('/' + id + '/' + action).expect(404);
    const link = (await admin.post('/' + id + '/copy').expect(200)).body.link;
    expect(link === queued[0]!.link).toBe(true);
    const token = link.split('#')[1];
    await admin.post('/review', { token }).expect(404);
    await admin.post('/accept', { token }).expect(404);
    await other
      .post('/accept', { token: token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a') })
      .expect(404);
    await admin.post('/' + id + '/resend').expect(204);
    await other.post('/accept', { token }).expect(404);
    const next = queued[1]!;
    await admin.post('/' + next.invitationId + '/revoke').expect(204);
    await other.post('/accept', { token: next.link.split('#')[1] }).expect(404);
    await admin.post('', invite).expect(204);
    const expired = queued[2]!;
    await db.invitation.update({
      where: scoped(orgId, { id: expired.invitationId! }),
      data: { expiresAt: new Date(0) },
    });
    await other.post('/accept', { token: expired.link.split('#')[1] }).expect(404);
    await localMailbox(a.auth);
    await db.mailConfig.update({ where: scoped(orgId, {}), data: { status: 'VERIFIED' } });
    await admin.post('', invite).expect(204);
    const current = queued[3]!;
    await admin.post('/' + current.invitationId + '/copy').expect(403);
    const valid = { token: current.link.split('#')[1] };
    await other.post('/review', valid).expect(200, { company: 'Test company', role: 'viewer' });
    await other.post('/accept', valid).expect(200);
    await other.post('/accept', valid).expect(404);
    await other.list().expect(403);
    await other.post('', invite).expect(403);
    expect((await admin.list()).body.invitations).toEqual([]);
    expect(
      await db.member.count({
        where: scoped(orgId, { userId: other.userId, role: 'viewer' as const }),
      }),
    ).toBe(1);
    const first = await account();
    await admin.post('', { email: first.email, role: 'member' }).expect(204);
    await client.get('/api/invites/mine').expect(401);
    expect((await admin.mine().query({ email: first.email }).expect(200)).body).toEqual([]);
    const inbox = (await first.mine().expect(200)).body;
    expect(inbox.length).toBe(1);
    expect(inbox[0].company).toBe('Test company');
    expect(inbox[0].role).toBe('member');
    expect(inbox[0].token === queued[4]!.link.split('#')[1]).toBe(true);
    const firstLink = { token: inbox[0].token };
    await first.post('/review', firstLink).expect(200);
    const results = await Promise.all([
      first.post('/accept', firstLink),
      first.post('/accept', firstLink),
    ]);
    expect((await first.mine().expect(200)).body).toEqual([]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 404]);
    expect(await db.member.count({ where: scoped(orgId, { userId: first.userId }) })).toBe(1);
    await db.invitation.createMany({
      data: Array.from({ length: 45 }, () =>
        scoped(orgId, {
          email: randomUUID() + '@example.test',
          inviterId: admin.userId,
          expiresAt: new Date(0),
        }),
      ),
    });
    await admin.post('', { ...invite, email: randomUUID() + '@example.test' }).expect(429);
  } finally {
    await a.cleanup();
    await b.cleanup();
  }
}, 20000);

it.runIf(process.env.WAYMARK_MAILPIT_TEST === '1')(
  'sends a company invitation through the development worker to Mailpit',
  async () => {
    const local = loadEnv();
    if (!local.ALLOW_LOCAL_SMTP) throw new Error('Local mail required');
    const a = await fixture(db);
    const { orgId, userId } = a.auth;
    const boss = new PgBoss({ connectionString: local.DATABASE_URL });
    boss.on('error', () => {});
    try {
      await boss.start();
      await localMailbox(a.auth);
      await db.mailConfig.update({ where: scoped(orgId, {}), data: { status: 'VERIFIED' } });
      const email = randomUUID() + '@example.test';
      const { id } = await db.invitation.create({
        data: scoped(orgId, {
          email,
          inviterId: userId,
          expiresAt: new Date(Date.now() + 172800000),
        }),
      });
      const live = createAuth(
        local,
        async () => {
          throw new Error('Unexpected platform mail');
        },
        companyQueue(boss, local),
      );
      await live.invitations.sendInvitationEmail({ id, email, organization: { id: orgId } });
      await expect
        .poll(
          async () =>
            (await db.mailLog.findFirst({ where: scoped(orgId, { template: 'org.invited' }) }))
              ?.status,
          { timeout: 20000, interval: 500 },
        )
        .toBe('SENT');
      const inbox = 'http://localhost:8025/api/v1/';
      const list = (await (
        await fetch(inbox + 'search?query=' + encodeURIComponent('to:' + email))
      ).json()) as { messages: { ID: string }[] };
      expect(list.messages.length).toBe(1);
      const message = (await (await fetch(inbox + 'message/' + list.messages[0]!.ID)).json()) as {
        From: { Address: string };
        HTML: string;
        Text: string;
      };
      expect(message.From.Address).toBe('team@example.test');
      expect(message.HTML.toLowerCase().includes('unsubscribe')).toBe(false);
      expect(message.Text.includes(live.invitations.link(orgId, id, email))).toBe(true);
    } finally {
      await boss.stop();
      await a.cleanup();
    }
  },
  30000,
);
