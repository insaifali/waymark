import { retryMailTransaction } from '../../api/src/lib/mailTransaction';
import { getPrisma, scoped } from '@waymark/db';
import {
  classifySmtpError,
  defaultPreference,
  MAX_MAIL_ATTEMPTS,
  overHourlyLimit,
  retryDelaySeconds,
  routeCompanyMail,
} from '@waymark/core';
import type { Env } from '../../api/src/env';
import type { CompanyJob } from '../../api/src/lib/mailQueue';
import { parseMail, savedInput } from '../../api/src/lib/companyMail';
import { unsubscribeLink } from '../../api/src/lib/unsubscribe';
import { buildCompanyTransport } from './companyTransport';
import { inviteEmail, notificationEmail } from './templates';
import { safeAppLink } from './templates/escape';

async function recipient(
  { organizationId: orgId, recipientUserId: userId, template, data }: CompanyJob,
  env: Env,
) {
  const db = getPrisma(env.DATABASE_URL);
  const link = safeAppLink(data.link, env.WEB_ORIGIN);
  if (template === 'org.invited') {
    if (!data.invitationId || userId !== null) return;
    const invite = await db.invitation.findFirst({
      where: scoped(orgId, {
        id: data.invitationId,
        status: 'pending' as const,
        expiresAt: { gt: new Date() },
      }),
      include: { organization: true, inviter: true },
    });
    if (!invite) return;
    return {
      to: invite.email,
      render: () =>
        inviteEmail({
          companyName: invite.organization.name,
          link,
          inviterName: invite.inviter.name,
          role: invite.role,
        }),
    };
  }
  if (!userId) return;
  const member = await db.member.findFirst({
    where: scoped(orgId, { userId }),
    include: { user: true, organization: true },
  });
  if (!member?.user.emailVerified || member.user.deletedAt) return;
  if (template !== 'daily.digest' && !data.projectId) return;
  if (
    data.projectId &&
    !(await db.projectMember.findFirst({
      where: scoped(orgId, { userId, projectId: data.projectId }),
    }))
  )
    return;
  if ((template === 'chat.mentioned' || template === 'chat.message') && !data.channelId) return;
  if (
    data.channelId &&
    !(await db.chatMember.findFirst({
      where: scoped(orgId, {
        userId,
        channelId: data.channelId,
        channel: { projectId: data.projectId },
      }),
    }))
  )
    return;
  const pref = await db.notificationPreference.findUnique({
    where: { userId_event: { userId, event: template } },
  });
  if (!(pref ?? defaultPreference(template)).email) return;
  return {
    to: member.user.email,
    render: () =>
      notificationEmail(
        {
          companyName: member.organization.name,
          link,
          preferencesLink: unsubscribeLink(userId, template, env),
        },
        template,
        data,
      ),
  };
}

// Reserve capacity and one attempt together, before opening an SMTP connection.
async function reserve(job: CompanyJob) {
  const { organizationId: orgId, id, template, recipientUserId } = job;
  const where = scoped(orgId, { id });
  return retryMailTransaction(() =>
    getPrisma().$transaction(
      async (tx) => {
        const config = await tx.mailConfig.findUnique({ where: scoped(orgId, {}) });
        const log =
          (await tx.mailLog.findUnique({ where })) ??
          (await tx.mailLog.create({
            data: scoped(orgId, { id, jobId: id, template, recipientUserId }),
          }));
        if (['SENT', 'FAILED', 'DROPPED'].includes(log.status)) return;
        if (
          log.status === 'QUEUED' &&
          log.attempts &&
          Date.now() - log.updatedAt.getTime() < 120000
        )
          return { delay: 60 };
        const decision = routeCompanyMail(config, new Date(job.queuedAt), new Date());
        if (decision.action === 'DROP' || log.attempts >= MAX_MAIL_ATTEMPTS) {
          await tx.mailLog.update({
            where,
            data: {
              status: 'DROPPED',
              errorCode: decision.action === 'DROP' ? decision.reason : 'ATTEMPT_LIMIT',
            },
          });
          return;
        }
        if (decision.action === 'HOLD' || !config) {
          await tx.mailLog.update({
            where,
            data: {
              status: 'BLOCKED_NO_CONFIG',
              errorCode: decision.action === 'HOLD' ? decision.reason : 'NO_CONFIG',
            },
          });
          return { delay: 60 };
        }
        const used = await tx.mailLog.count({
          where: scoped(orgId, {
            OR: [
              { status: 'SENT' as const, updatedAt: { gt: new Date(Date.now() - 3600000) } },
              {
                status: 'QUEUED' as const,
                updatedAt: { gt: new Date(Date.now() - 120000) },
                id: { not: id },
              },
            ],
          }),
        });
        if (overHourlyLimit(used, config.hourlyLimit)) {
          await tx.mailLog.update({
            where,
            data: { status: 'RETRYING', errorCode: 'HOURLY_LIMIT' },
          });
          return { delay: 60 };
        }
        const { attempts } = await tx.mailLog.update({
          where,
          data: { status: 'QUEUED', attempts: { increment: 1 }, errorCode: null },
        });
        return { config, attempts };
      },
      { isolationLevel: 'Serializable' },
    ),
  );
}

export async function deliverCompanyMail(job: CompanyJob, env: Env) {
  const { organizationId: orgId, id } = job;
  const db = getPrisma(env.DATABASE_URL);
  const reservation = await reserve(job);
  if (!reservation || !reservation.config) return reservation?.delay;
  const { config, attempts } = reservation;
  const where = scoped(orgId, { id, attempts, status: 'QUEUED' as const });
  let messageId: string;
  try {
    const target = await recipient(job, env);
    if (!target) {
      await db.mailLog.update({
        where,
        data: { status: 'DROPPED', errorCode: 'NOT_ELIGIBLE', attempts: { decrement: 1 } },
      });
      return;
    }
    const { secret, ...fields } = savedInput(config, env);
    const form = parseMail(fields);
    const transport = await buildCompanyTransport(form, secret, env);
    try {
      const result = await transport.sendMail({
        ...target.render(),
        from: { name: form.fromName, address: form.fromAddress },
        replyTo: form.replyTo,
        to: { name: '', address: target.to },
        messageId: '<' + id + '@waymark.local>',
      });
      messageId = result.messageId;
    } finally {
      transport.close();
    }
  } catch (error) {
    const kind = classifySmtpError(
      error instanceof Error ? (error as Error & { code?: string; responseCode?: number }) : {},
    );
    const retry = kind !== 'permanent' && attempts < MAX_MAIL_ATTEMPTS;
    await db.$transaction(async (tx) => {
      await tx.mailLog.update({
        where,
        data: { status: retry ? 'RETRYING' : 'FAILED', errorCode: kind },
      });
      if (kind !== 'auth') return;
      const changed = await tx.mailConfig.updateMany({
        where: scoped(orgId, {
          id: config.id,
          updatedAt: config.updatedAt,
          status: 'VERIFIED' as const,
        }),
        data: { status: 'FAILING', lastErrorCode: 'auth', lastVerifiedAt: null },
      });
      if (!changed.count) return;
      const admins = await tx.member.findMany({
        where: scoped(orgId, { role: { in: ['admin' as const, 'owner' as const] } }),
      });
      if (admins.length)
        await tx.notification.createMany({
          data: admins.map(({ userId }) =>
            scoped(orgId, {
              userId,
              event: 'mail.failed',
              title: 'Company email sign-in failed. Check your mail settings.',
              link: '/settings/mail',
            }),
          ),
        });
    });
    return retry ? retryDelaySeconds(attempts) : undefined;
  }
  await db.mailLog.update({ where, data: { status: 'SENT', providerMessageId: messageId } });
}
