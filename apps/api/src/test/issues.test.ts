import { createServer } from 'node:http';
import { once } from 'node:events';
import { io, type Socket } from 'socket.io-client';
import { attachSocket } from '../socket';
import { access, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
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
const qaEmail = randomUUID() + '@example.test';
afterAll(async () => {
  await db.user.deleteMany({ where: { email: { in: [email, qaEmail] } } });
  await db.$disconnect();
});

it('isolates issues and rejects stale, foreign and unauthorized writes', async () => {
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
    const base = '/api/issues/' + actor.id + '/TST/';
    const post = (n: number, data: object) =>
      client
        .post(base + n)
        .set(headers)
        .send(data);
    const fields = { title: 'New issue', projectId: a.ids.project, assigneeId: a.auth.userId };
    const create = { action: 'create', fields, labels: ['test'] };
    await client.get(base + 1).expect(401);
    await client
      .get('/api/issues/' + foreign.id + '/TST/1')
      .set(headers)
      .expect(404);
    await post(0, { ...create, fields: { ...fields, projectId: b.ids.project } }).expect(404);
    await post(0, { ...create, fields: { ...fields, assigneeId: b.auth.userId } }).expect(404);
    const both = await Promise.all([post(0, create).expect(200), post(0, create).expect(200)]);
    expect(
      await db.notification.count({
        where: scoped(orgId, { event: 'issue.assigned', userId: a.auth.userId }),
      }),
    ).toBe(2);
    expect(both.map((r) => r.body.key).sort()).toEqual(['TST-2', 'TST-3']);
    await post(2, {
      action: 'edit',
      fields: { version: 1, title: 'Edited' },
      labels: ['changed'],
    }).expect(200);
    await post(2, { action: 'comment', version: 1, body: 'Stale' }).expect(409);
    await post(2, { action: 'comment', version: 2, body: '@Test user' }).expect(200);
    await post(2, { action: 'comment', version: 3, body: '@Test user <script>' }).expect(200);
    expect(
      await db.notification.count({
        where: scoped(orgId, { event: 'issue.mentioned', userId: a.auth.userId }),
      }),
    ).toBe(2);
    await post(2, { action: 'status', version: 4, statusId: b.statusId }).expect(404);
    await post(2, { action: 'link', version: 4, target: b.ids.issue, type: 'blocks' }).expect(404);
    await post(2, { action: 'link', version: 4, target: a.ids.issue, type: 'blocks' }).expect(200);
    await post(2, { action: 'attach', version: 5, name: 'fake.png', content: 'YWJj' }).expect(400);
    const { body } = await client
      .get(base + 2)
      .set(headers)
      .expect(200);
    expect(body.issue).toMatchObject({
      title: 'Edited',

      labels: ['changed'],
      version: 5,
    });
    expect(body.issue.comments[0].mine).toBe(true);
    expect(body.issue.comments[0].mentions).toContain(a.auth.userId);
    expect(body.issue.activities).toHaveLength(5);
    await post(2, {
      action: 'attach',
      version: 5,
      name: 'example.pdf',
      content: Buffer.from('%PDF-1.4').toString('base64'),
    }).expect(200);
    const file = await db.attachment.findFirstOrThrow({
      where: scoped(orgId, { issueId: body.issue.id }),
    });
    try {
      const ticket = await client
        .get(base + '2/file?id=' + file.id)
        .set(headers)
        .expect(200);
      const url = ticket.body.url;
      await client.get(url).expect(401);
      await client
        .get(url.replace(/expires=\d+/, 'expires=1000000000000'))
        .set(headers)
        .expect(404);
      await client
        .get(url)
        .set(headers)
        .expect(200)
        .expect('Content-Type', /application\/pdf/);
      const remove = { action: 'deleteAttachment', attachmentId: file.id, version: 6 };
      await post(2, { ...remove, attachmentId: '../invalid' }).expect(400);
      await post(2, { ...remove, version: 5 }).expect(409);
      await post(1, { ...remove, version: 1 }).expect(404);
      await db.projectMember.create({ data: scoped(orgId, { userId, projectId: a.ids.project }) });
      await db.member.update({ where: scoped(orgId, { id: actor.id }), data: { role: 'viewer' } });
      await post(2, remove).expect(403);
      await db.member.update({ where: scoped(orgId, { id: actor.id }), data: { role: 'member' } });
      await db.attachment.update({
        where: scoped(orgId, { id: file.id }),
        data: { uploaderId: a.auth.userId },
      });
      await post(2, remove).expect(403);
      await client.get(url).set(headers).expect(200);
      await db.member.update({ where: scoped(orgId, { id: actor.id }), data: { role: 'admin' } });
      await db.projectMember.deleteMany({
        where: scoped(orgId, { userId, projectId: a.ids.project }),
      });
      await post(2, remove).expect(200);
      await client.get(url).set(headers).expect(404);
      await expect(
        access(join(homedir(), '.waymark', 'attachments', file.storageKey)),
      ).rejects.toMatchObject({ code: 'ENOENT' });
      const after = await client
        .get(base + 2)
        .set(headers)
        .expect(200);
      expect(after.body.issue.attachments).toEqual([]);
      expect(after.body.issue.activities[0].type).toBe('Attachment deleted');
    } finally {
      await rm(join(homedir(), '.waymark', 'attachments', file.storageKey), { force: true });
    }
    await post(0, {
      ...create,
      fields: { ...fields, type: 'subtask', parentId: body.issue.id },
    }).expect(200);
    await post(0, {
      ...create,
      fields: { ...fields, type: 'subtask', parentId: b.ids.issue },
    }).expect(404);
    const { workflowId } = await db.workflowStatus.findFirstOrThrow({
      where: scoped(orgId, { id: a.statusId }),
    });
    const done = await db.workflowStatus.create({
      data: scoped(orgId, { workflowId, name: 'Done', category: 'done' as const, position: 1 }),
    });
    const move = { action: 'status', statusId: done.id, version: 7 };
    await post(2, move).expect(403);
    await db.workflowTransition.create({
      data: scoped(orgId, { workflowId, fromStatusId: a.statusId, toStatusId: done.id }),
    });
    await post(2, move).expect(200);
    const updated = await client
      .get(base + 2)
      .set(headers)
      .expect(200);
    expect(updated.body.issue.children).toHaveLength(1);
    const list = await client.get(base).set(headers).expect(200);
    expect(list.body).toContainEqual(
      expect.objectContaining({
        id: updated.body.issue.children[0].id,
        type: 'subtask',
        parentId: body.issue.id,
      }),
    );
    expect(list.body).toContainEqual(expect.objectContaining({ key: 'TST-2', status: 'Done' }));
    expect(updated.body.issue.status.name).toBe('Done');
    expect(updated.body.issue.activities[0]).toMatchObject({
      field: 'status',
      fromValue: 'Todo',
      toValue: 'Done',
      actor: { name: 'Project test' },
    });
    await auth.api.signUpEmail({ body: { email: qaEmail, password, name: 'QA member' } });
    await auth.api.verifyEmail({ query: { token } });
    const { id: qaId } = await db.user.findUniqueOrThrow({ where: { email: qaEmail } });
    const qa = await db.member.create({
      data: scoped(orgId, { userId: qaId, role: 'member' as const }),
    });
    await db.projectMember.create({
      data: scoped(orgId, { projectId: a.ids.project, userId: qaId, role: 'viewer' as const }),
    });
    const qaLogin = await auth.api.signInEmail({
      body: { email: qaEmail, password },
      asResponse: true,
    });
    const qaPost = (command: object) =>
      client
        .post('/api/issues/' + qa.id + '/TST/1')
        .set({
          Origin: env.WEB_ORIGIN,
          Cookie: qaLogin.headers
            .getSetCookie()
            .map((c) => c.split(';')[0])
            .join('; '),
        })
        .send(command);
    const handoff = {
      action: 'handoff',
      note: '  Please test adding a second item to the cart.  ',
      version: 1,
      statusId: a.statusId,
      assigneeId: qaId,
    };
    await post(3, handoff).expect(403);
    await db.projectMember.create({ data: scoped(orgId, { userId, projectId: a.ids.project }) });
    await db.issue.update({
      where: scoped(orgId, { id: a.ids.issue }),
      data: { assigneeId: userId },
    });
    await post(1, handoff).expect(400);
    await db.projectMember.updateMany({
      where: scoped(orgId, { projectId: a.ids.project, userId: qaId }),
      data: { role: 'member' },
    });
    for (const note of [undefined, '', '   ', '@QA member', '\u200b']) {
      await post(1, { ...handoff, note }).expect(400);
    }
    await post(1, { ...handoff, assigneeId: b.auth.userId }).expect(400);
    await post(1, { ...handoff, statusId: done.id }).expect(400);
    await post(1, { ...handoff, version: 5 }).expect(409);
    const review = await db.workflowStatus.create({
      data: scoped(orgId, {
        workflowId,
        name: 'QA',
        category: 'in_progress' as const,
        position: 2,
      }),
    });
    await post(1, { ...handoff, statusId: review.id }).expect(403);
    await db.workflowTransition.createMany({
      data: [
        scoped(orgId, { workflowId, fromStatusId: a.statusId, toStatusId: review.id }),
        scoped(orgId, { workflowId, fromStatusId: review.id, toStatusId: done.id }),
      ],
    });
    await post(1, { ...handoff, statusId: review.id }).expect(200);
    const handed = await client
      .get(base + 1)
      .set(headers)
      .expect(200);
    expect(handed.body.issue).toMatchObject({
      assigneeId: qaId,
      statusId: review.id,
      handedOff: true,
      version: 2,
    });
    expect(handed.body.issue.activities).toContainEqual(
      expect.objectContaining({ type: 'Handed off', toValue: 'QA member' }),
    );
    expect(handed.body.issue.comments).toMatchObject([
      {
        body: '@QA member Please test adding a second item to the cart.',
        mentions: [qaId],
        mine: true,
      },
    ]);
    await post(1, { ...move, version: 2 }).expect(403);
    await post(1, {
      action: 'edit',
      fields: { version: 2, assigneeId: userId },
      labels: [],
    }).expect(403);
    await client
      .patch('/api/issues/' + a.ids.issue + '/move')
      .set(headers)
      .send({ toStatusId: done.id, version: 2, beforeId: null, afterId: null })
      .expect(403);
    expect(
      await db.notification.count({
        where: scoped(orgId, { userId: qaId, event: 'issue.assigned' }),
      }),
    ).toBe(1);
    await qaPost({
      ...handoff,
      note: '@Project test The quantity stays at one. Please fix the counter.',
      statusId: review.id,
      assigneeId: userId,
      version: 2,
    }).expect(200);
    await qaPost({ ...move, version: 3 }).expect(403);
    await post(1, { ...handoff, statusId: review.id, version: 3 }).expect(200);
    await qaPost({ ...move, version: 4 }).expect(200);
    const completed = await client
      .get(base + 1)
      .set(headers)
      .expect(200);
    expect(completed.body.issue.comments).toHaveLength(3);
    expect(completed.body.issue.comments[1]).toMatchObject({
      body: '@Project test The quantity stays at one. Please fix the counter.',
      mentions: [userId],
      mine: false,
    });
    await db.projectMember.deleteMany({
      where: scoped(orgId, { userId, projectId: a.ids.project }),
    });
    const png = { name: 'screen.png', content: 'iVBORw0KGgo=' };
    const jpg = { name: 'reference.jpg', content: '/9j/' };
    const withImages = { ...create, images: [png, jpg] };
    const count = () => db.issue.count({ where: scoped(orgId, {}) });
    const before = await count();
    await post(0, { ...create, images: [png, { ...jpg, content: 'YWJj' }] }).expect(400);
    await post(0, { ...create, images: [{ name: 'document.pdf', content: 'JVBERi0=' }] }).expect(
      400,
    );
    await post(0, { ...create, images: [{ ...png, name: '../bad.png' }] }).expect(400);
    await post(0, { ...create, images: Array(7).fill(png) }).expect(400);
    expect(await count()).toBe(before);
    const created = await post(0, withImages).expect(200);
    const n = Number(created.body.key.split('-')[1]);
    const issueFiles = () =>
      db.attachment.findMany({
        where: scoped(orgId, { issue: { projectId: a.ids.project, number: n } }),
      });
    try {
      expect(await issueFiles()).toHaveLength(2);
      const detail = await client
        .get(base + n)
        .set(headers)
        .expect(200);
      expect(
        detail.body.issue.attachments.map((f: { fileName: string }) => f.fileName).sort(),
      ).toEqual(['reference.jpg', 'screen.png']);
      expect(
        detail.body.issue.activities.filter((a: { type: string }) => a.type === 'File attached'),
      ).toHaveLength(2);
      const edit = {
        action: 'edit',
        fields: { version: 1, title: 'Updated issue' },
        labels: [],
        images: [{ ...png, name: 'updated.png' }],
      };
      await post(n, { ...edit, images: [png, { ...jpg, content: 'YWJj' }] }).expect(400);
      expect(await issueFiles()).toHaveLength(2);
      await post(n, edit).expect(200);
      await post(n, edit).expect(409);
      const saved = await client
        .get(base + n)
        .set(headers)
        .expect(200);
      expect(saved.body.issue.title).toBe('Updated issue');
      expect((await issueFiles()).map((file) => file.fileName).sort()).toEqual([
        'reference.jpg',
        'screen.png',
        'updated.png',
      ]);
    } finally {
      for (const file of await issueFiles())
        await rm(join(homedir(), '.waymark', 'attachments', file.storageKey), { force: true });
    }
    await db.member.update({ where: scoped(orgId, { id: actor.id }), data: { role: 'viewer' } });
    await client
      .get(base + 2)
      .set(headers)
      .expect(404);
    await db.projectMember.create({ data: scoped(orgId, { userId, projectId: a.ids.project }) });
    await client
      .get(base + 2)
      .set(headers)
      .expect(200);
    await post(0, create).expect(403);
    await post(0, withImages).expect(403);
  } finally {
    await a.cleanup();
    await b.cleanup();
  }
});

it('shows only authorized live viewers and counts duplicate tabs once', async () => {
  const a = await fixture(db),
    b = await fixture(db);
  const server = createServer();
  const sockets = attachSocket(server, env.WEB_ORIGIN, auth);
  const tabs: Socket[] = [];
  const emails = [randomUUID() + '@example.test', randomUUID() + '@example.test'];
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error();
    async function account(email: string, name: string) {
      const password = randomBytes(24).toString('hex') + 'Aa!';
      await auth.api.signUpEmail({ body: { email, password, name } });
      await auth.api.verifyEmail({ query: { token } });
      const { id: userId } = await db.user.findUniqueOrThrow({ where: { email } });
      const { id: membershipId } = await db.member.create({
        data: scoped(a.auth.orgId, { userId, role: 'viewer' as const }),
      });
      const login = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
      const Cookie = login.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .join('; ');
      return { Cookie, membershipId, userId };
    }
    const url = 'http://127.0.0.1:' + address.port;
    function open(person: Awaited<ReturnType<typeof account>>, issueId = a.ids.issue) {
      const socket = io(url, {
        forceNew: true,
        transports: ['websocket'],
        extraHeaders: { Cookie: person.Cookie, Origin: env.WEB_ORIGIN },
        auth: { issueId, membershipId: person.membershipId },
        reconnection: false,
      });
      tabs.push(socket);
      return socket;
    }
    const one = await account(emails[0]!, 'One'),
      two = await account(emails[1]!, 'Two');
    await new Promise((resolve) => open(one).once('connect_error', resolve));
    for (const { userId } of [one, two])
      await db.projectMember.create({
        data: scoped(a.auth.orgId, { projectId: a.ids.project, userId }),
      });
    await new Promise((resolve) => open(one, b.ids.issue).once('connect_error', resolve));
    const first = open(one);
    const updates: string[][] = [];
    first.on('issue.viewers', (names) => updates.push(names));
    await expect.poll(() => updates.at(-1)).toEqual(['One']);
    const duplicate = open(one);
    await expect.poll(() => updates.length).toBe(2);
    expect(updates.at(-1)).toEqual(['One']);
    const second = open(two);
    await expect.poll(() => updates.at(-1)).toEqual(['One', 'Two']);
    duplicate.disconnect();
    await expect.poll(() => updates.length).toBe(4);
    expect(updates.at(-1)).toEqual(['One', 'Two']);
    second.disconnect();
    await expect.poll(() => updates.at(-1)).toEqual(['One']);
    const issue = await db.issue.findFirstOrThrow({
      where: scoped(a.auth.orgId, { id: a.ids.issue }),
    });
    expect(issue.version).toBe(1);
  } finally {
    tabs.forEach((t) => t.close());
    await sockets.close();
    await a.cleanup();
    await b.cleanup();
    await db.user.deleteMany({ where: { email: { in: emails } } });
  }
}, 15000);
