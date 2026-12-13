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

it('plans sprints with isolated, versioned moves', async () => {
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
    const path = '/api/planning/' + actor.id + '/TST';
    const other = '/api/planning/' + foreign.id + '/TST';
    const read = async () =>
      (await client.get(path).set(headers).expect(200))
        .body as import('@waymark/shared').PlanningData;
    const post = async (cmd: object, status = 200) => {
      const { revision } = await read();
      await client
        .post(path)
        .set(headers)
        .send({ revision, ...cmd })
        .expect(status);
    };
    const create = {
      action: 'create',
      name: 'Iteration',
      goal: 'Ship',
      start: '2026-12-01',
      end: '2026-12-10',
    };
    await client.get(path).expect(401);
    await client.get(other).set(headers).expect(404);
    const old = await read();
    await client
      .post(other)
      .set(headers)
      .send({ ...create, revision: old.revision })
      .expect(404);
    await post({ ...create, end: '2026-11-01' }, 400);
    await post(create);
    await post({ ...create, revision: old.revision }, 409);
    await post({ ...create, name: 'Next' });
    const [first, next] = (await read()).sprints;
    const id = first!.id;
    const move = { action: 'move', id: a.ids.issue, target: id, before: null };
    await post({ ...move, id: b.ids.issue }, 404);
    const foreignSprint = await db.sprint.create({
      data: scoped(b.auth.orgId, { projectId: b.ids.project, name: 'Other' }),
    });
    await post({ ...move, target: foreignSprint.id }, 404);
    const done = await db.workflowStatus.create({
      data: scoped(orgId, {
        workflowId: (
          await db.workflowStatus.findFirstOrThrow({ where: scoped(orgId, { id: a.statusId }) })
        ).workflowId,
        name: 'Done',
        category: 'done' as const,
        position: 1,
      }),
    });
    const second = await db.issue.create({
      data: scoped(orgId, {
        projectId: a.ids.project,
        number: 2,
        title: 'Finished',
        reporterId: userId,
        rank: 'z',
        storyPoints: 5,
        statusId: done.id,
      }),
    });
    await post({ ...move, id: second.id, target: null, before: a.ids.issue });
    expect((await read()).issues[0]!.id).toBe(second.id);
    await post(move);
    await post({ ...move, id: second.id });
    await post({ action: 'start', id });
    await post({ action: 'start', id: next!.id }, 409);
    await post({ action: 'complete', id, target: foreignSprint.id }, 404);
    await post({ action: 'complete', id, target: next!.id });
    const plan = await read();
    expect(plan.sprints[0]).toMatchObject({ state: 'completed', committedPoints: 5 });
    expect(plan.issues.find((i) => i.id === second.id)?.sprintId).toBe(id);
    expect(plan.issues.find((i) => i.id === a.ids.issue)?.sprintId).toBe(next!.id);
    await post({ action: 'start', id: next!.id });
    await post({ action: 'complete', id: next!.id, target: null });
    expect((await read()).issues.find((i) => i.id === a.ids.issue)?.sprintId).toBeNull();
    await db.member.update({ where: scoped(orgId, { id: actor.id }), data: { role: 'viewer' } });
    await client.get(path).set(headers).expect(404);
    await db.projectMember.create({ data: scoped(orgId, { userId, projectId: a.ids.project }) });
    await post(create, 403);
  } finally {
    await a.cleanup();
    await b.cleanup();
  }
});
