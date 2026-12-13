import { randomBytes, randomUUID } from 'node:crypto';
import { it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { scoped } from '@waymark/db';
import { DEFAULT_STATUSES, allToAll } from '@waymark/core';
import { createApp } from '../app';
import { createAuth } from '../auth';
import { loadEnv } from '../env';
import { fixture, localDatabase } from './database';
import { tenantScope } from '../lib/tenantScope';

const db = localDatabase();
const env = loadEnv({ ...process.env, BETTER_AUTH_SECRET: randomBytes(32).toString('hex') });
let token = '';
const auth = createAuth(env, async (mail) => {
  token = mail.token;
});
const client = request(createApp({ auth, webOrigin: env.WEB_ORIGIN, checkDb: async () => true }));
const email = randomUUID() + '@example.test';
afterAll(async () => {
  await db.user.deleteMany({ where: { email } });
  await db.$disconnect();
});

it('creates the full project atomically and keeps team and chat access scoped and synchronized', async () => {
  const a = await fixture(db),
    b = await fixture(db);
  const { orgId } = a.auth;
  try {
    const password = randomBytes(24).toString('hex') + 'Aa!';
    await auth.api.signUpEmail({ body: { email, password, name: 'Project test' } });
    await auth.api.verifyEmail({ query: { token } });
    const { id: userId } = await db.user.findUniqueOrThrow({ where: { email } });
    const actor = await db.member.create({
      data: scoped(orgId, { userId, role: 'admin' as const }),
    });
    const target = await db.member.findFirstOrThrow({
      where: scoped(orgId, { userId: a.auth.userId }),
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
    const base = '/api/projects/' + actor.id;
    const send = (method: 'post' | 'patch' | 'delete', url: string, data: object) =>
      client[method](url).set(headers).send(data);
    const input = { name: 'Customer Support', key: 'cs', description: 'A project' };
    await client.get(base).expect(401);
    await client
      .get('/api/projects/' + foreign.id)
      .set(headers)
      .expect(404);
    await send('post', '/api/projects/' + foreign.id, input).expect(404);
    await send('post', base, { ...input, organizationId: b.auth.orgId }).expect(400);
    await send('post', base, { ...input, key: '123' }).expect(400);
    const { id, key } = (await send('post', base, input).expect(201)).body;
    expect(key).toBe('CS');
    await send('post', base, input).expect(409);
    const where = scoped(orgId, { projectId: id });
    const workflow = await db.workflow.findFirstOrThrow({ where });
    const byFlow = scoped(orgId, { workflowId: workflow.id });
    const statuses = await db.workflowStatus.findMany({
      where: byFlow,
      orderBy: { position: 'asc' },
    });
    expect(statuses).toMatchObject(DEFAULT_STATUSES);
    const transitions = await db.workflowTransition.findMany({
      where: byFlow,
      select: { fromStatusId: true, toStatusId: true },
    });
    expect(transitions).toHaveLength(12);
    expect(transitions).toEqual(expect.arrayContaining(allToAll(statuses.map((s) => s.id))));
    const channel = await db.chatChannel.findFirstOrThrow({ where });
    expect(channel.type).toBe('PROJECT');
    expect(await db.projectMember.findFirst({ where })).toMatchObject({ role: 'lead', userId });
    expect(
      await db.chatMember.count({ where: scoped(orgId, { channelId: channel.id, userId }) }),
    ).toBe(1);
    const reports = '/api/workspace/' + actor.id + '/reports/';
    await client.get(reports + id).expect(401);
    await client
      .get(reports + b.ids.project)
      .set(headers)
      .expect(404);
    await client
      .get(reports + a.ids.project)
      .set(headers)
      .expect(404);
    const stats = (
      await client
        .get(reports + id)
        .set(headers)
        .expect(200)
    ).body;
    expect(stats.flow).toHaveLength(14);
    expect(stats.sprints).toEqual([]);
    const sprint = await db.sprint.create({
      data: {
        ...where,
        name: 'First',
        state: 'completed',
        startDate: new Date('2026-10-01'),
        endDate: new Date('2026-10-03'),
        completedAt: new Date('2026-10-03'),
        committedPoints: 8,
      },
    });
    await db.issue.createMany({
      data: Array.from({ length: 26 }, (_, i) => ({
        ...where,
        number: i + 1,
        rank: String(i),
        title: 'Ticket ' + i,
        reporterId: userId,
        statusId: (i ? statuses[0] : statuses.find((s) => s.category === 'done'))!.id,
        ...(i ? {} : { storyPoints: 5, sprintId: sprint.id, resolvedAt: new Date('2026-10-02') }),
      })),
    });
    const detailed = (
      await client
        .get(reports + id)
        .set(headers)
        .expect(200)
    ).body;
    expect(detailed.velocity).toBe(5);
    expect(detailed.sprints[0].burn.map((r: { remaining: number }) => r.remaining)).toEqual([
      8, 3, 3,
    ]);
    expect(detailed.flow.at(-1)).toMatchObject({ done: 1, todo: 25 });
    const dashboard = (
      await client
        .get('/api/workspace/' + actor.id + '?full=1')
        .set(headers)
        .expect(200)
    ).body;
    expect(dashboard[0].issues).toHaveLength(26);
    const url = base + '/' + id;
    const bad = base + '/' + b.ids.project;
    const team = url + '/members';
    const addition = { memberId: target.id };
    const archive = { archived: true };
    const update = { name: 'Customer care', description: 'New description' };
    await send('patch', bad, update).expect(404);
    await send('patch', bad + '/archive', archive).expect(404);
    for (const method of ['post', 'delete'] as const) {
      await send(method, bad + '/members', addition).expect(404);
      await send(method, team, { memberId: foreign.id }).expect(404);
    }
    await send('patch', url, { ...update, key: 'BAD' }).expect(400);
    await send('patch', url, update).expect(204);
    const chat = scoped(orgId, { channelId: channel.id, userId: target.userId });
    // Force the second insert to fail and verify the project membership rolls back.
    await db.chatMember.create({ data: chat });
    await send('post', team, addition).expect(409);
    expect(await db.projectMember.count({ where: { ...where, userId: target.userId } })).toBe(0);
    await db.chatMember.deleteMany({ where: chat });
    await send('post', team, addition).expect(204);
    await send('post', team, addition).expect(409);
    const access = await tenantScope(db, a.auth);
    expect(await db.chatChannel.count({ where: access.chat(channel.id) })).toBe(1);
    const directory = (await client.get(base).set(headers).expect(200)).body;
    expect(directory).toHaveLength(2);
    expect(directory).toContainEqual(
      expect.objectContaining({
        ...update,
        key: 'CS',
        members: expect.arrayContaining([expect.objectContaining(addition)]),
      }),
    );
    await send('patch', url + '/archive', archive).expect(204);
    expect(await db.chatChannel.count({ where: access.chat(channel.id) })).toBe(0);
    await client
      .get('/api/workspace/' + actor.id)
      .set(headers)
      .expect(200, []);
    await send('patch', url, update).expect(409);
    await send('patch', url + '/archive', { archived: false }).expect(204);
    expect(await db.chatChannel.count({ where: access.chat(channel.id) })).toBe(1);
    await send('delete', team, addition).expect(204);
    expect(await db.chatMember.count({ where: chat })).toBe(0);
    expect(await db.projectMember.count({ where: { ...where, userId: target.userId } })).toBe(0);
    await db.member.update({ where: scoped(orgId, { id: actor.id }), data: { role: 'member' } });
    expect((await client.get(base).set(headers)).body).toHaveLength(1);
    await send('post', base, { ...input, key: 'NEW' }).expect(201);
    await send('post', team, addition).expect(403);
    await send('patch', url, update).expect(403);
    await send('patch', url + '/archive', archive).expect(403);
    await db.member.update({ where: scoped(orgId, { id: actor.id }), data: { role: 'viewer' } });
    await send('post', base, input).expect(403);
  } finally {
    await a.cleanup();
    await b.cleanup();
  }
}, 20000);
