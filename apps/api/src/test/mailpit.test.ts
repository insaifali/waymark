import { it, expect } from 'vitest';
import { PgBoss } from 'pg-boss';
import { scoped } from '@waymark/db';
import { loadEnv } from '../env';
import { companyQueue } from '../lib/mailQueue';
import { fixture, localDatabase } from './database';
import { localMailbox } from './localMailbox';

it.runIf(process.env.WAYMARK_MAILPIT_TEST === '1')(
  'delivers through the running development worker and unsubscribes the temporary recipient',
  async () => {
    const env = loadEnv();
    const db = localDatabase();
    if (!env.ALLOW_LOCAL_SMTP) throw new Error('Enable local Mailpit for this check');
    const boss = new PgBoss({ connectionString: env.DATABASE_URL });
    boss.on('error', () => {});
    const a = await fixture(db);
    const { orgId, userId } = a.auth;
    try {
      await boss.start();
      const user = await db.user.update({ where: { id: userId }, data: { emailVerified: true } });
      await localMailbox(a.auth);
      await db.mailConfig.update({ where: scoped(orgId, {}), data: { status: 'VERIFIED' } });
      const enqueueCompanyMail = companyQueue(boss, env);
      const id = await enqueueCompanyMail(orgId, 'issue.assigned', userId, {
        projectId: a.ids.project,
        link: '/',
        issueKey: 'TST-1',
        issueTitle: 'Mail engine check',
        actorName: 'Test admin',
      });
      await expect
        .poll(async () => (await db.mailLog.findUnique({ where: scoped(orgId, { id }) }))?.status, {
          timeout: 20000,
          interval: 500,
        })
        .toBe('SENT');
      const inbox = 'http://localhost:8025/api/v1/';
      const list = (await (
        await fetch(inbox + 'search?query=' + encodeURIComponent('to:' + user.email))
      ).json()) as { messages: { ID: string }[] };
      expect(list.messages.length).toBe(1);
      const message = (await (await fetch(inbox + 'message/' + list.messages[0]!.ID)).json()) as {
        From: { Address: string };
        HTML: string;
        Text: string;
      };
      expect(message.From.Address).toBe('team@example.test');
      expect(message.HTML.includes('/unsubscribe#')).toBe(true);
      const token = message.Text.split('/unsubscribe#')[1]?.trim();
      const result = await fetch('http://localhost:' + env.API_PORT + '/api/unsubscribe', {
        method: 'POST',
        headers: { Origin: env.WEB_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      expect(result.status).toBe(200);
      expect(
        (
          await db.notificationPreference.findUnique({
            where: { userId_event: { userId, event: 'issue.assigned' } },
          })
        )?.email,
      ).toBe(false);
    } finally {
      await boss.stop();
      await a.cleanup();
      await db.$disconnect();
    }
  },
  30000,
);
