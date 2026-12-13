import { randomBytes, randomUUID } from 'node:crypto';
import { it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { scoped } from '@waymark/db';
import type { WorkflowView } from '@waymark/shared';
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

it('guards workflow edits, enforces limits and moves issues atomically', async () => {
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
    const base = '/api/workflows/' + actor.id + '/TST';
    const issue = '/api/issues/' + actor.id + '/TST/';
    await client.get(base).expect(401);
    await client
      .get('/api/workflows/' + foreign.id + '/TST')
      .set(headers)
      .expect(404);
    let view: WorkflowView = (await client.get(base).set(headers).expect(200)).body;
    const first = view.statuses[0]!;
    expect(first.count).toBe(1);
    const change = async (data: object, code = 200) => {
      const result = await client
        .post(base)
        .set(headers)
        .send({ revision: view.revision, ...data })
        .expect(code);
      if (code === 200) view = result.body;
    };
    const fields = { name: 'QA', category: 'in_progress', color: 'pink', wipLimit: 1 };
    const add = { action: 'save', statusId: null, fields };
    await change({ ...add, fields: { ...fields, wipLimit: 0 } }, 400);
    await change({ ...add, statusId: b.statusId }, 404);
    await change({ action: 'remove', statusId: first.id, destination: null }, 400);
    const stale = view.revision;
    await change(add);
    const qa = view.statuses[1]!;
    expect(qa).toMatchObject(fields);
    await change({ ...add, revision: stale }, 409);
    await change(add, 400);
    await change({ action: 'reorder', statusId: qa.id, direction: 'up' });
    expect(view.statuses[0]!.id).toBe(qa.id);
    await change({ ...add, statusId: qa.id, fields: { ...fields, name: 'Review', color: 'blue' } });
    expect(view.statuses[0]?.name).toBe('Review');
    const rule = {
      fromStatusId: first.id,
      toStatusId: qa.id,
      allowedOrgRoles: [],
      onlyAssignee: false,
      requireAssignee: false,
      requireEstimate: false,
    };
    const edit = { action: 'rule', rule, enabled: true };
    await change({ ...edit, rule: { ...rule, toStatusId: b.statusId } }, 404);
    const move = (n: number) =>
      client
        .post(issue + n)
        .set(headers)
        .send({ action: 'status', statusId: qa.id, version: 1 });
    await change({ ...edit, enabled: false });
    await move(1).expect(403);
    for (const override of [
      { requireEstimate: true },
      { requireAssignee: true },
      { allowedOrgRoles: ['member'] },
    ]) {
      await change({ ...edit, rule: { ...rule, ...override } });
      await move(1).expect(403);
    }
    await change(edit);
    const create = {
      action: 'create',
      fields: { projectId: a.ids.project, title: 'Another task' },
      labels: [],
    };
    await client
      .post(issue + 0)
      .set(headers)
      .send(create)
      .expect(200);
    const results = await Promise.all([move(1), move(2)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    view = (await client.get(base).set(headers).expect(200)).body;
    const remove = { action: 'remove', statusId: qa.id, destination: null };
    await change(remove, 409);
    await change({ ...remove, destination: b.statusId }, 404);
    await change({
      ...add,
      statusId: first.id,
      fields: { ...fields, name: 'Ready', category: 'todo' },
    });
    await client
      .post(issue + 0)
      .set(headers)
      .send(create)
      .expect(409);
    await change({ ...remove, destination: first.id }, 409);
    await change({
      ...add,
      statusId: first.id,
      fields: { ...fields, name: 'Ready', category: 'todo', wipLimit: null },
    });
    const reverse = { ...rule, fromStatusId: qa.id, toStatusId: first.id };
    await change({ ...edit, rule: { ...reverse, requireEstimate: true } });
    await change({ ...remove, destination: first.id }, 403);
    await change({ ...edit, rule: reverse });
    await change({ ...remove, destination: first.id });
    expect(view.statuses).toMatchObject([{ name: 'Ready', count: 2 }]);
    expect(view.transitions).toHaveLength(0);
    const changed = await db.issue.findFirstOrThrow({
      where: scoped(orgId, { projectId: a.ids.project, version: 3 }),
    });
    expect(changed.statusId).toBe(first.id);
    expect(
      await db.activity.count({ where: scoped(orgId, { issueId: changed.id, field: 'status' }) }),
    ).toBe(2);
    await db.member.update({ where: scoped(orgId, { id: actor.id }), data: { role: 'member' } });
    await client.get(base).set(headers).expect(403);
    await change(add, 403);
  } finally {
    await a.cleanup();
    await b.cleanup();
  }
});
