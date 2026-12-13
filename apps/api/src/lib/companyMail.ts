import { retryMailTransaction } from './mailTransaction';
import { createHmac } from 'node:crypto';
import { getPrisma, scoped, type MailConfig } from '@waymark/db';
import { needsReverify, REVERIFY_FIELDS } from '@waymark/core';
import { mailConfigInputSchema, type MailConfigInput, type MailConfigView } from '@waymark/shared';
import type { Env } from '../env';
import { encryptSecret, decryptSecret, parseKey } from './crypto';
import { assertSafeSmtpTarget } from './smtpGuard';
import { badRequest, conflict } from './errors';

export const localMail = (env: Env) => env.NODE_ENV === 'development' && env.ALLOW_LOCAL_SMTP;

export async function checkTarget(form: MailConfigInput, env: Env) {
  const local = localMail(env) && form.host === 'localhost' && form.port === 1025;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ips = await Promise.race([
      assertSafeSmtpTarget(form.host, form.port, { allowLocal: local }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(reject, 10000);
      }),
    ]);
    return ips[0]!;
  } catch {
    throw badRequest('Check the SMTP host and port. Private network addresses are blocked.');
  } finally {
    clearTimeout(timer);
  }
}

export function mailView(row: MailConfig): MailConfigView {
  const {
    provider,
    host,
    port,
    secureMode,
    username,
    fromName,
    fromAddress,
    replyTo,
    status,
    lastVerifiedAt,
    lastErrorCode,
  } = row;
  return {
    provider,
    host,
    port,
    secureMode,
    username,
    fromName,
    fromAddress,
    replyTo,
    status,
    lastVerifiedAt: lastVerifiedAt?.toISOString() ?? null,
    lastErrorCode,
    hasSecret: !!row.secretEncrypted,
  };
}

export function savedInput(row: MailConfig, env: Env): MailConfigInput {
  const secret = row.secretEncrypted
    ? decryptSecret(row, parseKey(env.MAIL_ENCRYPTION_KEY))
    : undefined;
  return { ...mailView(row), replyTo: row.replyTo ?? undefined, secret };
}

// Only a keyed digest of the tested transport is retained in the test log.
export function transportId(orgId: string, input: MailConfigInput, env: Env) {
  return createHmac('sha256', parseKey(env.MAIL_ENCRYPTION_KEY))
    .update(JSON.stringify([orgId, ...REVERIFY_FIELDS.map((k) => input[k] || null)]))
    .digest('hex');
}

export function parseMail(body: unknown) {
  const parsed = mailConfigInputSchema.safeParse(body);
  if (!parsed.success) throw badRequest('Check your mail settings and sender address.');
  return parsed.data;
}

export function withCredential(
  input: MailConfigInput,
  row: MailConfig | null,
  env: Env,
): MailConfigInput {
  if (input.port === 1025) return { ...input, secret: undefined };
  if (input.secret) return input;
  if (!row?.secretEncrypted || row.provider !== input.provider)
    throw badRequest('Enter a password or connect your mailbox first.');
  // Never forward a stored credential to a different server.
  if (input.host !== row.host || input.port !== row.port || input.secureMode !== row.secureMode)
    throw badRequest('Re-enter the password when changing the SMTP destination.');
  return { ...input, secret: savedInput(row, env).secret };
}

export async function saveMail(orgId: string, userId: string, input: MailConfigInput, env: Env) {
  await checkTarget(input, env);
  const where = scoped(orgId, {});
  await retryMailTransaction(() =>
    getPrisma().$transaction(
      async (tx) => {
        const row = await tx.mailConfig.findUnique({ where });
        const full = withCredential(input, row, env);
        const previous = row ? savedInput(row, env) : null;
        const changed =
          !previous || needsReverify(REVERIFY_FIELDS.filter((k) => previous[k] !== full[k]));
        const proof = changed
          ? await tx.mailLog.findFirst({
              where: scoped(orgId, {
                template: 'testEmail',
                recipientUserId: userId,
                jobId: transportId(orgId, full, env),
                createdAt: {
                  gte: new Date(Math.max(Date.now() - 15 * 60000, row?.updatedAt.getTime() ?? 0)),
                },
              }),
              orderBy: { createdAt: 'desc' },
            })
          : null;
        const verified = proof?.status === 'SENT';
        const { secret, ...fields } = full;
        const keyVersion = env.MAIL_ENCRYPTION_KEY_VERSION;
        const encrypted = secret
          ? encryptSecret(secret, parseKey(env.MAIL_ENCRYPTION_KEY), keyVersion)
          : { secretEncrypted: '', secretIv: '', secretTag: '', keyVersion };
        const data = {
          ...fields,
          ...encrypted,
          replyTo: fields.replyTo ?? null,
          updatedById: userId,
          ...(changed
            ? {
                status: verified ? ('VERIFIED' as const) : ('UNVERIFIED' as const),
                lastVerifiedAt: verified ? proof.updatedAt : null,
                lastErrorCode: null,
              }
            : {}),
        };
        await tx.mailConfig.upsert({ where, create: scoped(orgId, data), update: data });
        await tx.organization.update({
          where: { id: orgId },
          data: { onboardingMailSkipped: false },
        });
        await tx.auditLog.create({
          data: scoped(orgId, { actorId: userId, action: 'mail_config.updated' }),
        });
      },
      { isolationLevel: 'Serializable' },
    ),
  );
}

export async function skipMail(orgId: string, userId: string) {
  await getPrisma().$transaction(
    async (tx) => {
      if (await tx.mailConfig.findUnique({ where: scoped(orgId, {}) }))
        throw conflict('Mail settings already exist.');
      await tx.organization.update({ where: { id: orgId }, data: { onboardingMailSkipped: true } });
      await tx.auditLog.create({
        data: scoped(orgId, { actorId: userId, action: 'mail_config.skipped' }),
      });
    },
    { isolationLevel: 'Serializable' },
  );
}
