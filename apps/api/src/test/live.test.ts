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

it('sends committed updates to two teammates, isolates another company and rechecks access', async () => {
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
    expect(await other.join(rooms.board(a.ids.project))).toMatchObject({ ok: false });
    expect(await other.join(rooms.issue(a.ids.issue))).toMatchObject({ ok: false });
    expect(await other.join(rooms.chat(a.ids.chat))).toMatchObject({ ok: false });
    expect(await other.join(rooms.org(a.auth.orgId))).toMatchObject({ ok: false });
    expect(await other.join(rooms.user(one.member.userId))).toMatchObject({ ok: false });
    expect(await two.join(rooms.issue(a.ids.issue))).toMatchObject({ ok: true });
    const api = request(server);
    const issue = '/api/issues/' + one.member.id + '/TST/1';
    const comment = (version: number) =>
      api.post(issue).set(one.headers).send({ action: 'comment', body: 'Hello', version });
    await comment(44).expect(409);
    await comment(1).expect(200);
    await expect.poll(() => two.events).toEqual(['issue.updated', 'comment.added']);
    expect(one.events).toEqual(two.events);
    const move = { version: 2, toStatusId: a.statusId, beforeId: null, afterId: null };
    await api
      .patch('/api/issues/' + a.ids.issue + '/move')
      .set(one.headers)
      .send(move)
      .expect(200);
    await expect.poll(() => two.events.at(-1)).toBe('issue.moved');
    await db.projectMember.delete({ where: scoped(a.auth.orgId, { id: two.project.id }) });
    await comment(3).expect(200);
    await expect.poll(() => two.socket.connected).toBe(false);
    expect(two.events).toHaveLength(3);
    expect(other.events).toEqual([]);
    for (let n = 0; n < 32; n++) other.socket.emit('room.leave', { room: 'invalid' });
    await expect.poll(() => other.socket.connected).toBe(false);
  } finally {
    tabs.forEach((t) => t.close());
    await sockets.close();
    await a.cleanup();
    await b.cleanup();
    await db.user.deleteMany({ where: { email: { in: emails } } });
    await db.$disconnect();
  }
}, 20000);
