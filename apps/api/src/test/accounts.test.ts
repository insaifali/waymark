import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import { it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { scoped } from '@waymark/db';
import { fixture, localDatabase } from './database';
import { createApp } from '../app';
import { createAuth, type AccountMail } from '../auth';
import { loadEnv } from '../env';
import { attachSocket } from '../socket';

const db = localDatabase();
const env = loadEnv({ ...process.env, BETTER_AUTH_SECRET: randomBytes(32).toString('hex') });
const mail: AccountMail[] = [];
const auth = createAuth(env, async (job) => {
  mail.push(job);
});
const origin = env.WEB_ORIGIN;
const app = createApp({ auth, webOrigin: origin, checkDb: async () => true });
const client = request(app);
const post = (path: string) => client.post('/api/auth/' + path).set('Origin', origin);
const slug = 'auth-test-' + randomUUID();
const email = slug + '@example.test';
const password = randomBytes(18).toString('hex') + 'Aa!';
afterAll(async () => {
  await db.organization.deleteMany({ where: { slug } });
  await db.user.deleteMany({ where: { email } });
  await db.$disconnect();
});

it('rejects anonymous sessions, cross-origin writes and malformed signup data', async () => {
  await client.get('/api/session').expect(401);
  await client.post('/api/auth/sign-out').send({}).expect(403);
  await post('sign-out').set('Origin', 'https://other.example').send({}).expect(403);
  await post('sign-up/email').send({ email, password: 'x' }).expect(400);
});

it('requires verification, scopes HTTP and socket sessions, revokes sessions on reset', async () => {
  await post('sign-up/email').send({ name: 'Test', email, password, role: 'owner' }).expect(204);
  expect(mail.map((m) => m.kind)).toEqual(['verify-email']);
  await post('sign-in/email').send({ email, password }).expect(400);
  await post('verify-email').send({ token: mail[0]?.token }).expect(204);
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const org = await db.organization.create({ data: { slug, name: 'Test' } });
  await db.member.create({ data: scoped(org.id, { userId: user.id, role: 'viewer' as const }) });
  const login = await post('sign-in/email').send({ email, password }).expect(204);
  const cookies = login.headers['set-cookie'] as unknown as string[];
  expect(cookies.some((c) => /httponly/i.test(c) && /samesite=lax/i.test(c))).toBe(true);
  const cookie = cookies.map((c) => c.split(';')[0]).join('; ');
  const session = () => client.get('/api/session').set('Cookie', cookie);
  const other = await fixture(db);
  try {
    const result = await session()
      .query({
        name: 'Someone else',
        orgId: other.auth.orgId,
        userId: other.auth.userId,
        orgRole: 'owner',
      })
      .expect(200);
    expect(result.body).toEqual({
      name: user.name,
      userId: user.id,
      orgId: org.id,
      orgRole: 'viewer',
    });
  } finally {
    await other.cleanup();
  }
  const prod = createAuth(
    {
      ...env,
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://app.example.test',
      BETTER_AUTH_URL: 'https://api.example.test',
    },
    async () => {},
  );
  const secure = await prod.api.signInEmail({ body: { email, password }, asResponse: true });
  expect(
    secure.headers
      .getSetCookie()
      .some((c) => /; Secure/i.test(c) && /httponly/i.test(c) && /samesite=lax/i.test(c)),
  ).toBe(true);
  const server = createServer(app);
  const sockets = attachSocket(server, origin, auth);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error();
  const connect = (Cookie: string, Origin = origin) =>
    new Promise<boolean>((resolve) => {
      const socket = io('http://127.0.0.1:' + address.port, {
        transports: ['websocket'],
        extraHeaders: { Cookie, Origin },
        reconnection: false,
        timeout: 2000,
      });
      socket.on('system.ping', () => {
        socket.close();
        resolve(true);
      });
      socket.on('connect_error', () => {
        socket.close();
        resolve(false);
      });
    });
  try {
    expect(await connect('')).toBe(false);
    expect(await connect(cookie, 'https://other.example')).toBe(false);
    expect(await connect(cookie)).toBe(true);
    await db.member.delete({
      where: scoped(org.id, { organizationId_userId: { organizationId: org.id, userId: user.id } }),
    });
    expect((await session().expect(200)).body.orgId).toBeNull();
    await post('request-password-reset').send({ email }).expect(204);
    expect(mail.map((m) => m.kind)).toEqual(['verify-email', 'reset-password']);
    const reset = { token: mail[1]?.token, newPassword: randomBytes(18).toString('hex') + 'Aa!' };
    await post('reset-password').send(reset).expect(204);
    await session().expect(401);
    expect(await connect(cookie)).toBe(false);
    await post('reset-password').send(reset).expect(400);
    await post('sign-in/email').send({ email, password }).expect(400);
    const fresh = await post('sign-in/email')
      .send({ email, password: reset.newPassword })
      .expect(204);
    expect(fresh.text).toBe('');
    const freshCookie = (fresh.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0])
      .join('; ');
    const active = () => client.get('/api/session').set('Cookie', freshCookie);
    await active().expect(200);
    // Exhaust the sign-in budget without sending valid credentials.
    for (let attempt = 0; attempt < 11; attempt++) {
      const response = await post('sign-in/email').send({});
      if (response.status === 429) break;
    }
    await post('sign-in/email').send({}).expect(429);
    await post('sign-out').set('Cookie', freshCookie).send({}).expect(204);
    await active().expect(401);
    expect(await connect(freshCookie)).toBe(false);
  } finally {
    await sockets.close();
  }
}, 20000);
