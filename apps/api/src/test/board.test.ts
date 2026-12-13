import { randomBytes, randomUUID } from 'node:crypto';
import { it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { scoped } from '@waymark/db';

import { createApp } from '../app';
import { createAuth } from '../auth';
import { loadEnv } from '../env';
import { fixture, localDatabase } from './database';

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

it('checks board access, order, workflow rules, limits and stale moves', async () => {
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
    const foreign = await db.member.findFirstOrThrow({ where: scoped(b.auth.orgId, {}) });
    const login = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
    const headers = {
      Origin: env.WEB_ORIGIN,
      Cookie: login.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; '),
    };
    const url = '/api/issues/' + actor.id + '/TST/board';
    await client.get(url).expect(401);
    await client
      .get('/api/issues/' + foreign.id + '/TST/board')
      .set(headers)
      .expect(404);
    const read = async () =>
      (await client.get(url).set(headers).expect(200)).body as import('@waymark/shared').BoardData;
    expect((await read()).cards.map((c) => c.id)).toEqual([a.ids.issue]);
    const { workflowId } = await db.workflowStatus.findFirstOrThrow({
      where: scoped(orgId, { id: a.statusId }),
    });
    const done = await db.workflowStatus.create({
      data: scoped(orgId, {
        workflowId,
        name: 'Done',
        category: 'done' as const,
        position: 1,
        wipLimit: 1,
      }),
    });
    const second = await db.issue.create({
      data: scoped(orgId, {
        projectId: a.ids.project,
        number: 2,
        title: 'Other',
        rank: 'z',
        reporterId: userId,
        statusId: a.statusId,
      }),
    });
    const move = { toStatusId: done.id, beforeId: null, afterId: null, version: 1 };
    const patch = (id: string, cmd: object) =>
      client
        .patch('/api/issues/' + id + '/move')
        .set(headers)
        .send(cmd);
    await patch(b.ids.issue, move).expect(404);
    await patch(a.ids.issue, { ...move, toStatusId: b.statusId }).expect(404);
    await patch(a.ids.issue, { ...move, toStatusId: a.statusId, afterId: b.ids.issue }).expect(404);
    await patch(a.ids.issue, { ...move, version: -1 }).expect(400);
    await patch(a.ids.issue, move).expect(403);
    await patch(second.id, {
      ...move,
      toStatusId: a.statusId,
      afterId: a.ids.issue,
      rank: 'zzz',
    }).expect(200);
    expect((await read()).cards[0]?.id).toBe(second.id);
    await patch(second.id, move).expect(409);
    const rule = await db.workflowTransition.create({
      data: scoped(orgId, {
        workflowId,
        fromStatusId: a.statusId,
        toStatusId: done.id,
        requireAssignee: true,
      }),
    });
    await patch(a.ids.issue, move).expect(403);
    await db.workflowTransition.update({
      where: scoped(orgId, { id: rule.id }),
      data: { requireAssignee: false },
    });
    const results = await Promise.all([patch(a.ids.issue, move), patch(a.ids.issue, move)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    await patch(second.id, { ...move, version: 2, beforeId: a.ids.issue }).expect(409);
    expect(
      await db.activity.count({ where: scoped(orgId, { issueId: a.ids.issue, field: 'status' }) }),
    ).toBe(1);
    await db.member.update({ where: scoped(orgId, { id: actor.id }), data: { role: 'viewer' } });
    await client.get(url).set(headers).expect(404);
    await db.projectMember.create({ data: scoped(orgId, { userId, projectId: a.ids.project }) });
    expect((await read()).canMove).toBe(false);
    await patch(second.id, move).expect(403);
  } finally {
    await a.cleanup();
    await b.cleanup();
  }
});
