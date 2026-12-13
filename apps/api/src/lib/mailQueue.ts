import { randomUUID } from 'node:crypto';
import type { PgBoss } from 'pg-boss';
import { companyJob, type CompanyJob } from '@waymark/shared';
import { encryptSecret, decryptSecret, parseKey, type EncryptedSecret } from './crypto';
import { JOBS } from '../../../worker/src/jobs';
import type { Env } from '../env';
export type { CompanyJob };
export function openJob(payload: EncryptedSecret, env: Env) {
  return companyJob.parse(JSON.parse(decryptSecret(payload, parseKey(env.MAIL_ENCRYPTION_KEY))));
}
export async function scheduleMail(
  boss: Pick<PgBoss, 'send'>,
  payload: EncryptedSecret,
  seconds = 0,
) {
  if (
    !(await boss.send(JOBS.companyMail, payload, {
      startAfter: seconds,
      retryLimit: 4,
      retryDelay: 60,
      expireInSeconds: 120,
      deleteAfterSeconds: 60,
    }))
  )
    throw new Error('Company queue unavailable');
}
export function companyQueue(boss: Pick<PgBoss, 'send'>, env: Env) {
  return async function enqueueCompanyMail(
    orgId: string,
    template: CompanyJob['template'],
    recipientUserId: string | null,
    data: CompanyJob['data'],
  ) {
    const job = companyJob.parse({
      id: randomUUID(),
      organizationId: orgId,
      template,
      recipientUserId,
      data,
      queuedAt: new Date().toISOString(),
    });
    await scheduleMail(
      boss,
      encryptSecret(
        JSON.stringify(job),
        parseKey(env.MAIL_ENCRYPTION_KEY),
        env.MAIL_ENCRYPTION_KEY_VERSION,
      ),
    );
    return job.id;
  };
}
