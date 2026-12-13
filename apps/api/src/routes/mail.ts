import { Router } from 'express';
import { z } from 'zod';
import { getPrisma, scoped } from '@waymark/db';
import { membershipSchema, mailTestIdSchema, type MailSettings } from '@waymark/shared';
import { overHourlyLimit, showMailReminder } from '@waymark/core';
import type { MailTestJob } from '../../../worker/src/jobs';
import type { Env } from '../env';
import { requireOrg } from '../middleware/auth';
import { mailTestLimiter } from '../middleware/rateLimit';
import { badRequest, notFound, tooMany, forbidden } from '../lib/errors';
import { encryptSecret, parseKey } from '../lib/crypto';
import {
  checkTarget,
  localMail,
  mailView,
  parseMail,
  saveMail,
  skipMail,
  transportId,
  withCredential,
} from '../lib/companyMail';
import { finishOAuth, oauthApp, startOAuth } from '../lib/mailOAuth';

export interface MailOptions {
  env: Env;
  enqueue: (job: MailTestJob) => Promise<void>;
}
const empty = z.strictObject({});
export function mailRoutes({ env, enqueue }: MailOptions) {
  const router = Router();
  const db = getPrisma(env.DATABASE_URL);
  router.use(requireOrg('org.mail.manage'));
  router.get('/oauth/callback', async (req, res) => {
    const { orgId, userId } = req.auth!;
    const destination = new URL('/settings/mail', env.WEB_ORIGIN);
    try {
      const onboarding = await finishOAuth(req.query, env, res.locals.sessionId, orgId!, userId);
      if (onboarding) destination.pathname = '/setup/mail';
      destination.search = 'connection=success';
    } catch {
      destination.search = 'connection=failed';
    }
    res.redirect(303, destination.href);
  });
  router.use('/:membershipId', async (req, _res, next) => {
    const parsed = membershipSchema.safeParse(req.params);
    if (!parsed.success) throw badRequest();
    const { userId, orgId } = req.auth!;
    const member = await db.member.findUnique({
      where: scoped(orgId!, { id: parsed.data.membershipId, userId }),
    });
    if (!member) throw notFound();
    next();
  });
  router.get('/:membershipId', async (req, res) => {
    const { userId, orgId } = req.auth!;
    const config = await db.mailConfig.findUnique({ where: scoped(orgId!, {}) });
    const dismissed = await db.auditLog.findFirst({
      where: scoped(orgId!, { actorId: userId, action: 'mail_banner.dismissed' }),
      orderBy: { createdAt: 'desc' },
    });
    const view: MailSettings = {
      config: config ? mailView(config) : null,
      local: localMail(env),
      reminder: showMailReminder(config?.status ?? null, dismissed?.createdAt ?? null, new Date()),
      oauth: {
        GOOGLE_OAUTH2: !!oauthApp('GOOGLE_OAUTH2', env),
        MICROSOFT_OAUTH2: !!oauthApp('MICROSOFT_OAUTH2', env),
      },
    };
    res.json(view);
  });
  router.put('/:membershipId', async (req, res) => {
    await saveMail(req.auth!.orgId!, req.auth!.userId, parseMail(req.body), env);
    res.sendStatus(204);
  });
  router.post('/:membershipId/oauth', async (req, res) => {
    const parsed = z.object({ input: z.unknown(), onboarding: z.boolean() }).safeParse(req.body);
    if (!parsed.success) throw badRequest();
    const url = await startOAuth(
      parseMail(parsed.data.input),
      env,
      res.locals.sessionId,
      req.auth!.orgId!,
      parsed.data.onboarding,
    );
    res.json({ url });
  });
  router.post('/:membershipId/skip', async (req, res) => {
    if (req.auth!.orgRole !== 'owner') throw forbidden();
    if (!empty.safeParse(req.body).success) throw badRequest();
    await skipMail(req.auth!.orgId!, req.auth!.userId);
    res.sendStatus(204);
  });
  router.post('/:membershipId/dismiss', async (req, res) => {
    if (!empty.safeParse(req.body).success) throw badRequest();
    await db.auditLog.create({
      data: scoped(req.auth!.orgId!, {
        actorId: req.auth!.userId,
        action: 'mail_banner.dismissed',
      }),
    });
    res.sendStatus(204);
  });
  router.post('/:membershipId/test', mailTestLimiter, async (req, res) => {
    const orgId = req.auth!.orgId!;
    const userId = req.auth!.userId;
    const input = parseMail(req.body);
    if (env.NODE_ENV !== 'production' && input.port !== 1025)
      throw badRequest('Development tests use local Mailpit only.');
    await checkTarget(input, env);
    const row = await db.mailConfig.findUnique({ where: scoped(orgId, {}) });
    const full = withCredential(input, row, env);
    const log = await db.$transaction(
      async (tx) => {
        const count = await tx.mailLog.count({
          where: scoped(orgId, {
            template: 'testEmail',
            createdAt: { gte: new Date(Date.now() - 3600000) },
          }),
        });
        if (overHourlyLimit(count, 5)) throw tooMany();
        return tx.mailLog.create({
          data: scoped(orgId, {
            template: 'testEmail',
            recipientUserId: userId,
            jobId: transportId(orgId, full, env),
          }),
        });
      },
      { isolationLevel: 'Serializable' },
    );
    try {
      const draft = encryptSecret(
        JSON.stringify(full),
        parseKey(env.MAIL_ENCRYPTION_KEY),
        env.MAIL_ENCRYPTION_KEY_VERSION,
      );
      await enqueue({ organizationId: orgId, logId: log.id, draft });
    } catch {
      await db.mailLog.update({ where: scoped(orgId, { id: log.id }), data: { status: 'FAILED' } });
      throw badRequest('Unable to queue the email. Please try again.');
    }
    res.status(202).json({ id: log.id });
  });
  router.get('/:membershipId/test/:id', async (req, res) => {
    const parsed = mailTestIdSchema.safeParse(req.params);
    if (!parsed.success) throw badRequest();
    const log = await db.mailLog.findFirstOrThrow({
      where: scoped(req.auth!.orgId!, {
        id: parsed.data.id,
        recipientUserId: req.auth!.userId,
        template: 'testEmail',
      }),
      select: { status: true },
    });
    res.json(log);
  });
  return router;
}
