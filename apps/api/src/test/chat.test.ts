import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomBytes, randomUUID } from 'node:crypto';
import { io, type Socket } from 'socket.io-client';
import { expect, it } from 'vitest';
import request from 'supertest';
import { scoped } from '@waymark/db';
import { rooms } from '@waymark/shared';
import { createApp } from '../app';
import { createAuth } from '../auth';
import { loadEnv } from '../env';
import { attachSocket } from '../socket';
import { fixture, localDatabase } from './database';

it('isolates project chat, deduplicates retries, delivers mentions and enforces message permissions', async () => {
  const db = localDatabase();
  const a = await fixture(db),
    b = await fixture(db);
  const env = loadEnv({ ...process.env, BETTER_AUTH_SECRET: randomBytes(32).toString('hex') });
  let token = '';
  const auth = createAuth(env, async (mail) => {
    token = mail.token;
  });
  const app = createApp({ auth, webOrigin: env.WEB_ORIGIN, checkDb: async () => true });
  const server = createServer(app);
  const sockets = attachSocket(server, env.WEB_ORIGIN, auth, app);
  const tabs: Socket[] = [],
    emails: string[] = [];
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error();
    const url = 'http://127.0.0.1:' + addr.port;
    async function login(f: typeof a) {
      const email = randomUUID() + '@example.test',
        password = randomBytes(24).toString('hex') + 'Aa!';
      emails.push(email);
      await auth.api.signUpEmail({ body: { email, password, name: 'Test ' + emails.length } });
      await auth.api.verifyEmail({ query: { token } });
      const { id: userId } = await db.user.findUniqueOrThrow({ where: { email } });
      const org = f.auth.orgId;
      const member = await db.member.create({
        data: scoped(org, { userId, role: 'member' as const }),
      });
      const project = await db.projectMember.create({
        data: scoped(org, { userId, projectId: f.ids.project }),
      });
      const response = await auth.api.signInEmail({ body: { email, password }, asResponse: true });
      const headers = {
        Origin: env.WEB_ORIGIN,
        Cookie: response.headers
          .getSetCookie()
          .map((c) => c.split(';')[0])
          .join('; '),
      };
      const socket = io(url, {
        forceNew: true,
        transports: ['websocket'],
        extraHeaders: headers,
        reconnection: false,
      });
      tabs.push(socket);
      const events: string[] = [];
      socket.onAny((event) => {
        if (event !== 'issue.viewers' && event !== 'presence.update' && event !== 'system.ping')
          events.push(event);
      });
      await new Promise<void>((ok, fail) => {
        socket.once('connect', ok);
        socket.once('connect_error', fail);
      });
      const join = (room: string) => socket.timeout(2000).emitWithAck('room.join', { room });
      expect(await join(rooms.board(f.ids.project))).toMatchObject({ ok: true });
      return { headers, socket, join, events, project, member };
    }
    const one = await login(a),
      two = await login(a),
      other = await login(b);
    const channelId = a.ids.chat,
      org = a.auth.orgId;
    const room = rooms.chat(channelId);
    const api = request(server),
      path = '/api/chat/' + channelId;
    const send = (
      clientMessageId = randomUUID(),
      body = 'hello',
      replyToId: string | null = null,
    ) =>
      one.socket
        .timeout(3000)
        .emitWithAck('chat.send', { channelId, clientMessageId, body, replyToId });
    await api.get(path).expect(401);
    await api.get(path).set(one.headers).expect(404);
    expect(await one.join(room)).toMatchObject({ ok: false });
    for (const person of [one, two]) {
      await db.chatMember.create({
        data: scoped(org, { channelId, userId: person.member.userId }),
      });
      expect(await person.join(room)).toMatchObject({ ok: true });
    }
    expect(await other.join(room)).toMatchObject({ ok: false });
    expect(await two.join(rooms.user(two.member.userId))).toMatchObject({ ok: true });
    const key = randomUUID();
    expect((await send(randomUUID(), 'x'.repeat(4001))).ok).toBe(false);
    const sent = await send(key, 'Hello @test.2 <b>plain</b> TST-1');
    expect(sent.ok).toBe(true);
    const id = sent.data.id;
    expect(await send(key)).toEqual(sent);
    await expect.poll(() => two.events).toContain('chat.message');
    expect(
      await db.notification.count({
        where: scoped(org, { userId: two.member.userId, event: 'chat.mentioned' }),
      }),
    ).toBe(1);
    await expect.poll(() => two.events).toContain('notification.new');
    const inbox = '/api/notifications';
    const listing = (await api.get(inbox).set(two.headers).expect(200)).body;
    expect(listing.unread).toBe(1);
    const mark = { id: listing.items[0].id };
    await api.patch(inbox).set(other.headers).send(mark).expect(404);
    await api.patch(inbox).set(one.headers).send(mark).expect(404);
    await api.patch(inbox).set(two.headers).send({}).expect(400);
    const route = path + '/' + id;
    await api.get(path).set(other.headers).expect(404);
    await api.patch(route).set(other.headers).send({ body: 'changed' }).expect(404);
    await api.delete(route).send({}).set(other.headers).expect(404);
    await api.patch(route).set(two.headers).send({ body: 'changed' }).expect(403);
    await api.delete(route).send({}).set(two.headers).expect(403);
    await api.patch(route).set(one.headers).send({ body: 'Revised' }).expect(200);
    expect((await send(randomUUID(), 'reply', id)).ok).toBe(true);
    const page = (
      await api
        .get(path + '?limit=1')
        .set(two.headers)
        .expect(200)
    ).body;
    expect(page.messages[0].sender).toEqual({ name: 'Test 1' });
    expect(page.messages[0].replyTo.sender).toEqual({ name: 'Test 1' });
    expect(page.messages[0].replyTo.body).toBe('Revised');
    expect(page.firstUnread).toBe(id);
    expect(
      (
        await api
          .get(path + '?before=' + page.before)
          .set(two.headers)
          .expect(200)
      ).body.messages[0].id,
    ).toBe(id);
    expect(
      (
        await api
          .get(path + '?query=Revised')
          .set(two.headers)
          .expect(200)
      ).body.messages,
    ).toHaveLength(1);
    const updates = (await api.get(inbox).set(two.headers)).body;
    expect(updates.unread).toBe(2);
    expect(updates.items[0].event).toBe('chat.message');
    two.socket.emit('chat.read', { channelId, messageId: page.messages[0].id });
    await expect.poll(() => one.events).toContain('chat.receipt');
    expect((await api.get(inbox).set(two.headers)).body.unread).toBe(0);
    await api.patch(inbox).set(two.headers).send(mark).expect(204);
    await api.patch(inbox).set(two.headers).send({ all: true }).expect(204);
    two.socket.emit('chat.typing', { channelId });
    two.socket.emit('chat.typing', { channelId });
    await expect.poll(() => one.events).toContain('chat.typing');
    await api.delete(route).send({}).set(one.headers).expect(200);
    expect((await api.get(path).set(two.headers)).body.messages[1].replyTo.body).toBe('');
    await api
      .patch('/api/preferences')
      .set(two.headers)
      .send({ event: 'chat.message', channel: 'inApp', enabled: false })
      .expect(204);
    for (let i = 0; i < 8; i++) expect((await send()).ok).toBe(true);
    expect((await send()).ok).toBe(false);
    expect(one.events.filter((e) => e === 'chat.typing')).toHaveLength(1);
    expect(other.events).toEqual([]);
    expect((await api.get(inbox).set(two.headers)).body.unread).toBe(0);
    const file = {
      name: 'plan.pdf',
      content: Buffer.from('%PDF-1.4').toString('base64'),
      clientMessageId: randomUUID(),
      body: 'Plan',
    };
    const upload = path + '/files';
    await api.post(upload).set(other.headers).send(file).expect(404);
    await api
      .post(upload)
      .set(two.headers)
      .send({ ...file, name: 'plan.png' })
      .expect(400);
    await api
      .post(upload)
      .set(two.headers)
      .send({ ...file, name: '../plan.pdf' })
      .expect(400);
    const saved = (await api.post(upload).set(two.headers).send(file).expect(200)).body;
    expect((await api.post(upload).set(two.headers).send(file).expect(200)).body).toEqual(saved);
    const download = path + '/' + saved.id + '/file';
    await api.get(download).set(other.headers).expect(404);
    await api
      .get(download)
      .set(one.headers)
      .expect('Content-Disposition', /attachment/)
      .expect(200);
    const attachment = (await api.get(path).set(one.headers)).body.messages.at(-1);
    expect(attachment.fileName).toBe(file.name);
    expect(attachment.sender).toEqual({ name: 'Test 2' });
    await api
      .delete(path + '/' + saved.id)
      .set(two.headers)
      .send({})
      .expect(200);
    await api.get(download).set(one.headers).expect(404);
    await db.chatMember.deleteMany({
      where: scoped(org, { channelId, userId: one.member.userId }),
    });
    expect((await send()).ok).toBe(false);
    await api.get(path).set(one.headers).expect(404);
  } finally {
    tabs.forEach((t) => t.close());
    await sockets.close();
    await a.cleanup();
    await b.cleanup();
    await db.user.deleteMany({ where: { email: { in: emails } } });
    await db.$disconnect();
  }
}, 20000);
