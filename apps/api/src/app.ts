import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { writeLimiter } from './middleware/rateLimit';
import { healthRouter, type DbCheck } from './routes/health';

export interface AppOptions {
  webOrigin: string;
  checkDb: DbCheck;
}

export function createApp({ webOrigin, checkDb }: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind the host's proxy in production (for rate limits by IP)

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
  app.use(express.json({ limit: '100kb' }));
  app.use(pinoHttp({ logger, autoLogging: process.env.NODE_ENV !== 'test' }));

  app.use(healthRouter(checkDb));

  // Phase 3+: auth routes (with authLimiter), then every /api route below this line.
  app.use('/api', writeLimiter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
