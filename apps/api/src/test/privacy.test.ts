import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { it, expect } from 'vitest';
import { scoped } from '@waymark/db';
import { fixture, localDatabase } from './database';
import { loadEnv } from '../env';
import { createAuth } from '../auth';
import { createApp } from '../app';
import { cleanupCompany } from '../../../worker/src/privacy';

it('protects exports and deletion, applies retention and respects cancellation and grace', async () => {
  const db = localDatabase();
  const env = loadEnv({ ...process.env, BETTER_AUTH_SECRET: randomBytes(32).toString('hex') });
  let token = '';
  const auth = createAuth(env, async (mail) => {
    token = mail.token;
  });
  const api = request(createApp({ auth, webOrigin: env.WEB_ORIGIN, checkDb: async () => true }));
  const email = randomUUID() + '@example.test';
  let password = randomBytes(20).toString('hex') + 'Aa!';
  const a = await fixture(db);
  const org = a.auth.orgId;
  let id = '';
  try {
    await auth.api.signUpEmail({ body: { name: 'Private user', email, password } });
    await auth.api.verifyEmail({ query: { token } });
    id = (await db.user.findUniqueOrThrow({ where: { email } })).id;
    const member = await db.member.create({
      data: scoped(org, { userId: id, role: 'member' as const }),
    });
    const login = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
    const headers = {
      Origin: env.WEB_ORIGIN,
      Cookie: login.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; '),
    };
    const base = '/api/privacy',
      company = base + '/' + member.id;
    const post = (path: string, body: object = {}) => api.post(path).set(headers).send(body);
    await api.get(base).expect(401);
    const change = base + '/change-password';
    const oldPassword = password;
    const nextPassword = randomBytes(20).toString('hex') + 'Aa!';
    const credentials = { currentPassword: oldPassword, newPassword: nextPassword };
    await api.post(change).set('Origin', env.WEB_ORIGIN).send(credentials).expect(401);
    await post(change, { ...credentials, newPassword: 'weak' }).expect(400);
    await post(change, { ...credentials, newPassword: oldPassword }).expect(400);
    await post(change, { ...credentials, currentPassword: 'wrong' }).expect(403);
    const earlier = await fixture(db);
    try {
      await db.member.create({
        data: scoped(earlier.auth.orgId, {
          userId: id,
          role: 'viewer' as const,
          createdAt: new Date(0),
        }),
      });
      const changed = await post(change, credentials).expect(204);
      expect(changed.text).toBe('');
      await api.get(base).set(headers).expect(401);
      headers.Cookie = (changed.headers['set-cookie'] as unknown as string[])
        .map((c) => c.split(';')[0])
        .join('; ');
      expect((await api.get(base).set(headers).expect(200)).body.company.membershipId).toBe(
        member.id,
      );
    } finally {
      await earlier.cleanup();
    }
    expect(
      (await auth.api.signInEmail({ body: { email, password: oldPassword }, asResponse: true })).ok,
    ).toBe(false);
    expect(
      (await auth.api.signInEmail({ body: { email, password: nextPassword }, asResponse: true }))
        .ok,
    ).toBe(true);
    password = nextPassword;
    await api
      .get(company + '/audit')
      .set(headers)
      .expect(403);
    await post(company + '/export').expect(403);
    await post(company + '/delete', { confirmation: 'Test company', password }).expect(403);
    await api
      .patch(base + '/theme')
      .set(headers)
      .send({ theme: 'unknown' })
      .expect(400);
    await api
      .patch(base + '/theme')
      .set(headers)
      .send({ theme: 'dark' })
      .expect(204);
    expect((await api.get(base).set(headers)).body.theme).toBe('dark');
    const user = await post(base + '/export').expect(200);
    expect(user.body.email).toBe(email);
    expect(user.body.accounts).toBeUndefined();
    for (let n = 1; n < 10; n++) await post(base + '/export').expect(200);
    await post(base + '/export').expect(429);
    await db.member.update({ where: scoped(org, { id: member.id }), data: { role: 'owner' } });
    await post(base + '/delete-account', { confirmation: 'DELETE', password }).expect(409);
    await api
      .get(base + '/wrong/audit')
      .set(headers)
      .expect(404);
    const exported = await post(company + '/export').expect(200);
    expect(exported.body.mailConfig).toBeUndefined();
    expect(exported.body.projects).toHaveLength(1);
    await post(company + '/retention', { days: 2 }).expect(400);
    await post(company + '/retention', { days: 90 }).expect(204);
    const now = new Date();
    const scope = scoped(org, { channelId: a.ids.chat, senderId: id });
    await db.chatMessage.createMany({
      data: [
        { ...scope, body: 'Recent' },
        { ...scope, body: 'Old', createdAt: new Date(now.getTime() - 91 * 86400000) },
      ],
    });
    await cleanupCompany(org, now);
    expect(await db.chatMessage.count({ where: scope })).toBe(1);
    const confirm = { password, confirmation: 'Test company' };
    await post(company + '/delete', { ...confirm, confirmation: 'wrong' }).expect(400);
    await post(company + '/delete', confirm).expect(204);
    await cleanupCompany(org, new Date(now.getTime() + 6 * 86400000));
    await post(company + '/cancel').expect(204);
    await cleanupCompany(org, new Date(now.getTime() + 8 * 86400000));
    expect(
      (
        await api
          .get(company + '/audit')
          .set(headers)
          .expect(200)
      ).body.some((r: { action: string }) => r.action === 'company.deletion_cancelled'),
    ).toBe(true);
    await post(company + '/delete', confirm).expect(204);
    await cleanupCompany(org, new Date(now.getTime() + 8 * 86400000));
    expect(await db.organization.count({ where: { id: org } })).toBe(0);
    await post(base + '/delete-account', { password: 'wrong', confirmation: 'DELETE' }).expect(403);
    const other = await fixture(db);
    try {
      const workspace = other.auth.orgId;
      await db.member.create({ data: scoped(workspace, { userId: id, role: 'member' as const }) });
      const issue = scoped(workspace, { id: other.ids.issue });
      await db.issue.update({ where: issue, data: { assigneeId: id } });
      const message = await db.chatMessage.create({
        data: scoped(workspace, { channelId: other.ids.chat, senderId: id, body: 'Shared work' }),
      });
      await post(base + '/delete-account', { password, confirmation: 'DELETE' }).expect(204);
      await api.get(base).set(headers).expect(401);
      expect((await db.user.findUniqueOrThrow({ where: { id } })).name).toBe('Deleted user');
      expect(await db.member.count({ where: scoped(workspace, { userId: id }) })).toBe(0);
      expect((await db.issue.findUniqueOrThrow({ where: issue })).assigneeId).toBeNull();
      expect(
        (
          await db.chatMessage.findUniqueOrThrow({
            where: scoped(workspace, { id: message.id }),
            include: { sender: true },
          })
        ).sender?.name,
      ).toBe('Deleted user');
    } finally {
      await other.cleanup();
    }
  } finally {
    await db.organization.deleteMany({ where: { id: org } });
    await db.user.deleteMany({ where: { id: { in: [a.auth.userId, id] } } });
    await db.$disconnect();
  }
});
