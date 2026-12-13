import { testEmail } from './templates';
import { buildCompanyTransport } from './companyTransport';
import { getPrisma, scoped } from '@waymark/db';
import { can, classifySmtpError } from '@waymark/core';
import { decryptSecret, parseKey } from '../../api/src/lib/crypto';
import { parseMail, savedInput, transportId } from '../../api/src/lib/companyMail';

import type { Env } from '../../api/src/env';
import type { MailTestJob } from './jobs';

export async function sendTestMail({ organizationId: orgId, logId, draft }: MailTestJob, env: Env) {
  const db = getPrisma(env.DATABASE_URL);
  const where = scoped(orgId, { id: logId, template: 'testEmail', status: 'QUEUED' as const });
  const log = await db.mailLog.findFirst({ where });
  if (!log?.recipientUserId) return;
  let providerMessageId: string | null = null;
  let success = false;
  let errorCode: string | null = null;
  try {
    const admin = await db.member.findFirstOrThrow({
      where: scoped(orgId, { userId: log.recipientUserId }),
      select: {
        role: true,
        organization: { select: { name: true } },
        user: { select: { email: true, emailVerified: true, deletedAt: true } },
      },
    });
    if (
      !can(admin.role, 'org.mail.manage') ||
      !admin.user.emailVerified ||
      admin.user.deletedAt ||
      Date.now() - log.createdAt.getTime() > 600000
    )
      throw new Error();
    const { secret, ...fields } = JSON.parse(
      decryptSecret(draft, parseKey(env.MAIL_ENCRYPTION_KEY)),
    );
    const form = parseMail(fields);
    if (transportId(orgId, { ...form, secret }, env) !== log.jobId) throw new Error();
    const transport = await buildCompanyTransport(form, secret, env);
    try {
      await transport.verify();
      const result = await transport.sendMail({
        ...testEmail({
          companyName: admin.organization.name,
          link: new URL('/settings/mail', env.WEB_ORIGIN).href,
        }),
        from: { name: form.fromName, address: form.fromAddress },
        to: admin.user.email,
        replyTo: form.replyTo,
      });
      providerMessageId = result?.messageId ?? null;
      success = true;
    } finally {
      transport.close();
    }
  } catch (error) {
    errorCode = classifySmtpError(
      error instanceof Error ? (error as Error & { code?: string; responseCode?: number }) : {},
    );
  }
  await db.$transaction(async (tx) => {
    await tx.mailLog.update({
      where,
      data: { status: success ? 'SENT' : 'FAILED', errorCode, providerMessageId, attempts: 1 },
    });
    const row = await tx.mailConfig.findUnique({ where: scoped(orgId, {}) });
    if (row && log.jobId === transportId(orgId, savedInput(row, env), env)) {
      await tx.mailConfig.updateMany({
        where: scoped(orgId, { updatedAt: row.updatedAt }),
        data: {
          status: success ? 'VERIFIED' : 'FAILING',
          lastVerifiedAt: success ? new Date() : null,
          lastErrorCode: errorCode,
        },
      });
    }
    await tx.auditLog.create({
      data: scoped(orgId, {
        actorId: log.recipientUserId,
        action: success ? 'mail_config.test_sent' : 'mail_config.test_failed',
      }),
    });
  });
  return { success, errorCode };
}
