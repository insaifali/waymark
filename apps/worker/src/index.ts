import { cleanupCompany } from './privacy';
import { getPrisma } from '@waymark/db';
import { dailyForCompany } from './daily';
import { loadEnv } from '../../api/src/env';
import { sendTestMail } from './testMail';
import type { MailTestJob } from './jobs';
import { platformMailer } from './platform';
import type { EncryptedSecret } from '../../api/src/lib/crypto';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { PgBoss } from 'pg-boss';
import { pino } from 'pino';
import { deliverCompanyMail } from './companyMail';
import { companyQueue, openJob, scheduleMail } from '../../api/src/lib/mailQueue';
import { JOBS } from './jobs';

config({ path: fileURLToPath(new URL('../../../.env.local', import.meta.url)), quiet: true });

const logger = pino({
  redact: { paths: ['*.secret', '*.password', '*.html', '*.text'], censor: '[redacted]' },
});

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is missing in .env.local');

  // pg-boss keeps its queue tables in their own "pgboss" schema in the same database.
  const boss = new PgBoss({ connectionString: url });
  boss.on('error', () => logger.error('queue error'));
  await boss.start();
  for (const name of Object.values(JOBS)) await boss.createQueue(name);

  const env = loadEnv();
  await boss.work<MailTestJob>(JOBS.testMail, async (jobs) => {
    for (const job of jobs) {
      try {
        const result = await sendTestMail(job.data, env);
        if (result && !result.success)
          logger.warn({ errorCode: result.errorCode }, 'Company mail test failed');
      } catch {
        throw new Error('Mail test unavailable');
      }
    }
  });
  await boss.work(JOBS.dailyDigest, async () => {
    const now = new Date();
    const companies = await getPrisma().organization.findMany({
      where: { deletionRequestedAt: null },
      select: { id: true },
    });
    for (const { id } of companies) {
      try {
        await dailyForCompany(id, now, companyQueue(boss, env));
      } catch {
        logger.error('Daily summary unavailable');
      }
    }
  });
  await boss.schedule(JOBS.dailyDigest, '0 8 * * *', {}, { tz: 'Asia/Colombo', retryLimit: 0 });
  await boss.work(JOBS.chatRetention, async () => {
    const companies = await getPrisma().organization.findMany({
      where: { OR: [{ deletionRequestedAt: { not: null } }, { chatRetentionDays: { not: null } }] },
      select: { id: true },
    });
    const now = new Date();
    for (const { id } of companies)
      try {
        await cleanupCompany(id, now);
      } catch {
        logger.error('Company cleanup failed');
      }
  });
  await boss.schedule(JOBS.chatRetention, '0 2 * * *', {}, { tz: 'Asia/Colombo' });
  const sendAccountMail = platformMailer(process.env);
  await boss.work<EncryptedSecret>(JOBS.platformMail, async (jobs) => {
    for (const job of jobs) await sendAccountMail(job.data);
  });
  await boss.work<EncryptedSecret>(JOBS.companyMail, async (jobs) => {
    for (const job of jobs) {
      try {
        const delay = await deliverCompanyMail(openJob(job.data, env), env);
        if (delay) await scheduleMail(boss, job.data, delay);
      } catch {
        throw new Error('Company mail unavailable');
      }
    }
  });

  logger.info('Waymark worker running — waiting for jobs');

  const stop = async () => {
    await boss.stop({ graceful: true });
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch(() => {
  logger.error('worker failed to start');
  process.exit(1);
});
