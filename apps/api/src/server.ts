import { createServer } from 'node:http';
import { getPrisma } from '@waymark/db';
import { loadEnv } from './env';
import { createApp } from './app';
import { logger } from './lib/logger';
import { attachSocket } from './socket';

const env = loadEnv();
const prisma = getPrisma(env.DATABASE_URL);

const app = createApp({
  webOrigin: env.WEB_ORIGIN,
  checkDb: async () => {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  },
});

const server = createServer(app);
attachSocket(server, env.WEB_ORIGIN);

server.listen(env.API_PORT, () => {
  logger.info(`Waymark API on http://localhost:${env.API_PORT} (health: /health)`);
});

const shutdown = async () => {
  server.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
