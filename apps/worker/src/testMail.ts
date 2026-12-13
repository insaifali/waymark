import { createTransport } from 'nodemailer';
import { getPrisma, scoped } from '@waymark/db';
import { can, classifySmtpError } from '@waymark/core';
import { decryptSecret, parseKey } from '../../api/src/lib/crypto';
import { checkTarget, parseMail, savedInput, transportId } from '../../api/src/lib/companyMail';
import { exchange } from '../../api/src/lib/mailOAuth';
import type { Env } from '../../api/src/env';
import type { MailTestJob } from './jobs';

export async function sendTestMail({ organizationId: orgId, logId, draft }: MailTestJob, env: Env) {
  const db = getPrisma(env.DATABASE_URL);
  const where = scoped(orgId, { id: logId, template: 'testEmail', status: 'QUEUED' as const });
  const log = await db.mailLog.findFirst({ where });
  if (!log?.recipientUserId) return;
  let success = false;
  let errorCode: string | null = null;
  try {
    const admin = await db.member.findFirstOrThrow({
      where: scoped(orgId, { userId: log.recipientUserId }),
      select: {
        role: true,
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
    const local = form.port === 1025;
    if (!local && env.NODE_ENV !== 'production') throw new Error();
    const host = await checkTarget(form, env);
    const auth = local
      ? undefined
      : form.provider === 'SMTP'
        ? { user: form.username, pass: secret }
        : {
            type: 'OAuth2' as const,
            user: form.username,
            accessToken: (
              await exchange(form.provider, env, {
                grant_type: 'refresh_token',
                refresh_token: secret,
              })
            ).access_token,
          };
    const transport = createTransport({
      host,
      port: form.port,
      secure: form.secureMode === 'TLS',
      requireTLS: !local && form.secureMode === 'STARTTLS',
      ignoreTLS: local,
      tls: { servername: form.host, minVersion: 'TLSv1.2' },
      auth,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 10000,
      dnsTimeout: 10000,
    });
    try {
      await transport.verify();
      const text =
        'Your Waymark company mail settings work. You received this email because you requested a test in Settings > Mail.';
      await transport.sendMail({
        from: { name: form.fromName, address: form.fromAddress },
        to: admin.user.email,
        replyTo: form.replyTo,
        subject: 'Waymark company email test',
        text,
        html: '<h1>Waymark</h1><p>Your company email test succeeded.</p><p>You requested this test in Settings &gt; Mail.</p>',
      });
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
      data: { status: success ? 'SENT' : 'FAILED', errorCode, attempts: 1 },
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
