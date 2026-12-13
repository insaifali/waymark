import { randomUUID, randomBytes } from 'node:crypto';
import { it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { scoped } from '@waymark/db';
import { fixture, localDatabase } from './database';
import { createApp } from '../app';
import { createAuth } from '../auth';
import { loadEnv } from '../env';

const db = localDatabase();
const env = loadEnv({ ...process.env, BETTER_AUTH_SECRET: randomBytes(32).toString('hex') });
let token = '';
const auth = createAuth(env, async (job) => {
  token = job.token;
});
const client = request(createApp({ auth, webOrigin: env.WEB_ORIGIN, checkDb: async () => true }));
const slug = 'company-' + randomUUID();
const email = slug + '@example.test';
afterAll(async () => {
  await db.organization.deleteMany({ where: { slug } });
  await db.user.deleteMany({ where: { email } });
  await db.$disconnect();
});
it('requires a session and trusted origin', async () => {
  for (const path of ['/api/companies', '/api/members', '/api/workspace/unknown'])
    await client.get(path).expect(401);
  await client.post('/api/companies').send({}).expect(403);
});
it('creates, switches and manages only the active company', async () => {
  const password = randomBytes(24).toString('hex') + 'Aa!';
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
  const get = (path: string) => client.get('/api/' + path).set(headers);
  const post = (path: string) => client.post('/api/' + path).set(headers);
  const patch = (id: string, role: string) =>
    client
      .patch('/api/members/' + id)
      .set(headers)
      .send({ role });
  const remove = (id: string) =>
    client
      .delete('/api/members/' + id)
      .set(headers)
      .send({});
  const other = await fixture(db);
  try {
    const foreign = await db.member.findFirstOrThrow({
      where: scoped(other.auth.orgId, { userId: other.auth.userId }),
    });
    expect((await get('companies').expect(200)).body).toEqual([]);
    await post('companies').send({ slug: 'bad slug', name: 'Test' }).expect(400);
    await post('companies')
      .send({ slug, name: 'Test', organizationId: other.auth.orgId, role: 'viewer' })
      .expect(201);
    await post('companies').send({ slug, name: 'Test' }).expect(409);
    const { orgId, userId, orgRole } = (await get('session')).body;
    expect(orgRole).toBe('owner');
    expect(orgId).not.toBe(other.auth.orgId);
    const choices = (await get('companies')).body;
    expect(choices).toHaveLength(1);
    expect(choices[0]).toMatchObject({ slug, active: true });
    const list = (await get('members').query({ organizationId: other.auth.orgId })).body;
    expect(list).toEqual([{ id: expect.any(String), name: 'Test', role: 'owner', self: true }]);
    await patch(list[0].id, 'member').expect(403);
    await remove(list[0].id).expect(403);
    await post('companies/switch').send({ membershipId: foreign.id }).expect(404);
    await patch(foreign.id, 'viewer').expect(404);
    await remove(foreign.id).expect(404);
    const target = await db.member.create({ data: scoped(orgId, { userId: other.auth.userId }) });
    await patch(target.id, 'fake').expect(400);
    await patch(target.id, 'admin').expect(204);
    expect(
      await db.auditLog.count({
        where: scoped(orgId, {
          actorId: userId,
          targetId: target.id,
          action: 'member.role_changed',
        }),
      }),
    ).toBe(1);
    const project = await db.project.create({
      data: scoped(orgId, { key: 'TM', name: 'Test project' }),
    });
    const nav = 'workspace/' + choices[0].membershipId;
    await get('workspace/' + foreign.id).expect(404);
    await get(nav).query({ organizationId: other.auth.orgId }).expect(200, []);
    await db.projectMember.create({ data: scoped(orgId, { userId, projectId: project.id }) });
    expect((await get(nav).expect(200)).body).toMatchObject([
      { key: 'TM', chat: false, issues: [] },
    ]);
    const chat = await db.chatChannel.create({ data: scoped(orgId, { projectId: project.id }) });
    const access = scoped(orgId, { userId: other.auth.userId });
    await db.projectMember.create({ data: { ...access, projectId: project.id } });
    await db.chatMember.create({ data: { ...access, channelId: chat.id } });
    await remove(target.id).expect(204);
    expect(await db.projectMember.count({ where: access })).toBe(0);
    expect(await db.chatMember.count({ where: access })).toBe(0);
    expect(
      await db.chatMember.count({ where: scoped(other.auth.orgId, { userId: other.auth.userId }) }),
    ).toBe(1);
    expect(await db.member.count({ where: scoped(orgId, { id: target.id }) })).toBe(0);
    const second = await db.member.create({
      data: scoped(other.auth.orgId, { userId, role: 'viewer' as const }),
    });
    await post('companies/switch').send({ membershipId: second.id }).expect(204);
    await get(nav).expect(404);
    await get('workspace/' + second.id).expect(200, []);
    expect((await get('session')).body).toMatchObject({
      orgId: other.auth.orgId,
      orgRole: 'viewer',
    });
    await patch(list[0].id, 'admin').expect(404);
    await remove(list[0].id).expect(404);
    await patch(foreign.id, 'member').expect(403);
    await remove(foreign.id).expect(403);
    await post('companies/switch').send({ membershipId: choices[0].membershipId }).expect(204);
    expect((await get('session')).body.orgId).toBe(orgId);
  } finally {
    await other.cleanup();
  }
}, 20000);
