import { mailers } from './lib/notifications';
import { companyQueue } from './lib/mailQueue';
import { PgBoss } from 'pg-boss';
import { createAuth } from './auth';
import { encryptSecret, parseKey } from './lib/crypto';
import { JOBS } from '../../worker/src/jobs';
import { createServer } from 'node:http';
import { getPrisma } from '@waymark/db';
import { loadEnv } from './env';
import { createApp } from './app';
import { logger } from './lib/logger';
import { attachSocket } from './socket';

const env = loadEnv();
const prisma = getPrisma(env.DATABASE_URL);

const key = parseKey(env.MAIL_ENCRYPTION_KEY);
const boss = new PgBoss({ connectionString: env.DATABASE_URL });
boss.on('error', () => logger.error('Account queue unavailable'));
await boss.start();
await boss.createQueue(JOBS.platformMail);
await boss.createQueue(JOBS.testMail);
await boss.createQueue(JOBS.companyMail);
export const enqueueCompanyMail = companyQueue(boss, env);
const auth = createAuth(
  env,
  async (mail) => {
    const payload = encryptSecret(JSON.stringify(mail), key, env.MAIL_ENCRYPTION_KEY_VERSION);
    if (
      !(await boss.send(JOBS.platformMail, payload, {
        retryLimit: 4,
        retryDelay: 30,
        retryBackoff: true,
      }))
    )
      throw new Error('Account queue unavailable');
  },
  enqueueCompanyMail,
);
const app = createApp({
  auth,
  mail: {
    env,
    enqueue: async (job) => {
      if (
        !(await boss.send(JOBS.testMail, job, {
          retryLimit: 0,
          expireInSeconds: 60,
          deleteAfterSeconds: 60,
        }))
      )
        throw new Error('Queue unavailable');
    },
  },
  webOrigin: env.WEB_ORIGIN,
  checkDb: async () => {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  },
});

mailers.set(app, enqueueCompanyMail);
const server = createServer(app);
attachSocket(server, env.WEB_ORIGIN, auth, app);

server.listen(env.API_PORT, () => {
  logger.info(`Waymark API on http://localhost:${env.API_PORT} (health: /health)`);
});

const shutdown = async () => {
  server.close();
  await boss.stop();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
