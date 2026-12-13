import { privacyRoutes } from './routes/privacy';
import { notifications } from './routes/notifications';
import { chats } from './routes/chat';
import { boardRoutes } from './routes/board';
import { planning } from './routes/planning';
import { workflows } from './routes/workflows';
import { issues } from './routes/issues';
import { projects } from './routes/projects';
import { workspace } from './routes/workspace';
import { inviteRoutes } from './routes/invites';
import { preferences, unsubscribe } from './routes/preferences';
import { mailRoutes, type MailOptions } from './routes/mail';
import { companies } from './routes/companies';
import type { Auth } from './auth';
import { accountRoutes, csrf } from './routes/accounts';
import { loadSession } from './middleware/session';
import { requireAuth } from './middleware/auth';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { writeLimiter, userLimiter } from './middleware/rateLimit';
import { healthRouter, type DbCheck } from './routes/health';

export interface AppOptions {
  webOrigin: string;
  checkDb: DbCheck;
  auth?: Auth;
  mail?: MailOptions;
}

export function createApp({ webOrigin, checkDb, auth, mail }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

  // Security headers. The API serves JSON only, so the CSP is locked right down.
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      strictTransportSecurity: { maxAge: 63072000, includeSubDomains: true, preload: true },
    }),
  );
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    next();
  });

  // Only our web app may call the API with cookies.
  app.use(cors({ origin: (origin, cb) => cb(null, origin === webOrigin), credentials: true }));
  const json = express.json({ limit: '100kb' });
  app.use((req, res, next) =>
    req.path.startsWith('/api/issues/') ||
    (req.method === 'POST' && /^[/]api[/]chat[/][^/]+[/]files$/.test(req.path))
      ? next()
      : json(req, res, next),
  );
  app.use(
    pinoHttp({
      logger,
      autoLogging: process.env.NODE_ENV !== 'test',
      serializers: {
        req: (r) => ({ id: r.id, method: r.method }),
        res: (r) => ({ statusCode: r.statusCode }),
      },
    }),
  );

  app.use(healthRouter(checkDb));

  app.use('/api', csrf(webOrigin), (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  if (auth) {
    if (mail) app.post('/api/unsubscribe', writeLimiter, unsubscribe(mail.env));
    app.use('/api/auth', accountRoutes(auth));
    app.use('/api', writeLimiter, loadSession(auth), requireAuth, userLimiter);
    app.use('/api/privacy', privacyRoutes(auth));
    app.use('/api/notifications', notifications);
    app.use('/api/preferences', preferences);
    app.use('/api', companies);
    app.use('/api/workspace', workspace);
    app.use('/api/projects', projects);
    app.use('/api/workflows', workflows);
    app.use('/api/planning', planning);
    app.use('/api/chat', chats);
    app.use('/api/issues', express.json({ limit: '3mb' }), boardRoutes, issues);
    app.use('/api/invites', inviteRoutes(auth.invitations));
    if (mail) app.use('/api/mail', mailRoutes(mail));
    app.get('/api/session', (req, res) => res.json(req.auth));
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
