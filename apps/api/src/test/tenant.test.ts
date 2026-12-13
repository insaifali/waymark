import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { initialRanks } from '@waymark/core';
import { allocateIssueNumber, scoped } from '@waymark/db';
import { errorHandler } from '../middleware/errorHandler';
import { badRequest } from '../lib/errors';
import { tenantScope, type SessionIdentity } from '../lib/tenantScope';
import { fixture, localDatabase } from './database';

const db = localDatabase();
type Company = Awaited<ReturnType<typeof fixture>>;
let a: Company, b: Company;
beforeAll(async () => {
  a = await fixture(db);
  b = await fixture(db);
});
afterAll(async () => {
  try {
    await Promise.all([a?.cleanup(), b?.cleanup()]);
  } finally {
    await db.$disconnect();
  }
});

// Test-only routing. The session is injected by the server, never by the HTTP client.
function probe(auth?: SessionIdentity) {
  const app = express();
  app.use(express.json());
  app.all('/:kind/:id', async (req, res) => {
    const parsed = z
      .object({ kind: z.enum(['project', 'issue', 'chat']), id: z.string().cuid() })
      .safeParse(req.params);
    if (!parsed.success) throw badRequest();
    const { kind, id } = parsed.data;
    const scope = await tenantScope(db, auth);
    const operation = req.method;
    if (kind === 'project') {
      const where = scope.project(id);
      if (operation === 'GET') await db.project.findUniqueOrThrow({ where });
      else if (operation === 'PATCH') await db.project.update({ where, data: { name: 'Changed' } });
      else if (operation === 'DELETE') await db.project.delete({ where });
      else throw badRequest();
    } else if (kind === 'issue') {
      const where = scope.issue(id);
      if (operation === 'GET') await db.issue.findUniqueOrThrow({ where });
      else if (operation === 'PATCH')
        await db.issue.update({ where, data: { title: 'Changed', version: { increment: 1 } } });
      else if (operation === 'DELETE') await db.issue.delete({ where });
      else throw badRequest();
    } else {
      const where = scope.chat(id);
      if (operation === 'GET') await db.chatChannel.findUniqueOrThrow({ where });
      else if (operation === 'PATCH')
        await db.chatChannel.update({ where, data: { type: 'PROJECT' } });
      else if (operation === 'DELETE') await db.chatChannel.delete({ where });
      else throw badRequest();
    }
    res.sendStatus(204);
  });
  app.use(errorHandler);
  return request(app);
}

for (const kind of ['project', 'issue', 'chat'] as const) {
  for (const method of ['get', 'patch', 'delete'] as const) {
    it(method + ' ' + kind + ' hides other companies in both directions', async () => {
      for (const [actor, target] of [
        [a, b],
        [b, a],
      ] as const) {
        const path = '/' + kind + '/' + target.ids[kind];
        const client = probe(actor.auth);
        const foreign = await client[method](path)
          .query({ organizationId: target.auth.orgId })
          .send({ orgId: target.auth.orgId })
          .expect(404);
        const missing = await client[method]('/' + kind + '/' + actor.auth.userId).expect(404);
        expect(foreign.body).toEqual(missing.body);
        await probe(target.auth).get(path).expect(204);
      }
    });
  }
}
it('rejects signed-out and mismatched sessions', async () => {
  const path = '/project/' + a.ids.project;
  await probe().get(path).expect(401);
  await probe({ ...b.auth, orgId: a.auth.orgId })
    .get(path)
    .expect(404);
});
it('requires an interactive transaction', async () => {
  await expect(allocateIssueNumber(db, a.auth.orgId, a.ids.project)).rejects.toThrow(
    'requires a transaction',
  );
});
it('rolls back allocations on failure and refuses a foreign project', async () => {
  await expect(
    db.$transaction((tx) => allocateIssueNumber(tx, a.auth.orgId, b.ids.project)),
  ).rejects.toMatchObject({ code: 'P2025' });
  await expect(
    db.$transaction(async (tx) => {
      await allocateIssueNumber(tx, a.auth.orgId, a.ids.project);
      throw new Error('rollback');
    }),
  ).rejects.toThrow('rollback');
});
it('creates 20 issues in separate concurrent transactions', async () => {
  const {
    auth: { orgId, userId },
    ids: { project: projectId },
    statusId,
  } = a;
  const ranks = initialRanks(21).slice(1);
  const results = await Promise.all(
    ranks.map((rank) =>
      db.$transaction(
        async (tx) => {
          const number = await allocateIssueNumber(tx, orgId, projectId);
          return tx.issue.create({
            data: scoped(orgId, {
              number,
              projectId,
              statusId,
              rank,
              reporterId: userId,
              title: 'Concurrent',
            }),
          });
        },
        { maxWait: 10000 },
      ),
    ),
  );
  expect(results.map((i) => i.number).sort((x, y) => x - y)).toEqual(
    Array.from({ length: 20 }, (_, i) => i + 2),
  );
  const scope = await tenantScope(db, a.auth);
  expect(await db.issue.count({ where: scoped(orgId, { projectId }) })).toBe(21);
  expect(
    (await db.project.findUniqueOrThrow({ where: scope.project(projectId) })).nextIssueNumber,
  ).toBe(22);
}, 20000);

it('blocks missing or broad company filters even inside a transaction', async () => {
  await expect(db.project.findMany()).rejects.toThrow('company scope');
  await expect(
    db.issue.count({ where: { organizationId: { not: b.auth.orgId } } }),
  ).rejects.toThrow('company scope');
  await expect(
    db.$transaction((tx) => tx.chatChannel.findFirst({ where: { id: b.ids.chat } })),
  ).rejects.toThrow('company scope');
  await expect(
    db.project.update({
      where: scoped(a.auth.orgId, { id: a.ids.project }),
      data: { organizationId: b.auth.orgId },
    }),
  ).rejects.toThrow('company scope');
});
