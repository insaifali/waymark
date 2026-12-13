import { loadEnv } from '../../api/src/env';
import { sendTestMail } from './testMail';
import type { MailTestJob } from './jobs';
import { platformMailer } from './platform';
import type { EncryptedSecret } from '../../api/src/lib/crypto';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { PgBoss } from 'pg-boss';
import { pino } from 'pino';
import { routeCompanyMail } from '@waymark/core';
import { JOBS, type CompanyMailJob } from './jobs';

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
  const sendAccountMail = platformMailer(process.env);
  await boss.work<EncryptedSecret>(JOBS.platformMail, async (jobs) => {
    for (const job of jobs) await sendAccountMail(job.data);
  });
  await boss.work<CompanyMailJob>(JOBS.companyMail, async (jobs) => {
    for (const job of jobs) {
      // Phase 6: load MailConfig (scoped by job.data.organizationId), decide, send, write MailLog.
      const decision = routeCompanyMail(null, new Date(job.data.queuedAt), new Date());
      logger.info(
        { jobId: job.id, template: job.data.template, decision },
        'company mail job (stub)',
      );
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
