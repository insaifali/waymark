import { Router, type RequestHandler } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { z } from 'zod';
import {
  signUpSchema,
  signInSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '@waymark/shared';
import type { Auth } from '../auth';
import { authLimiter, signOutLimiter } from '../middleware/rateLimit';
import { badRequest, forbidden } from '../lib/errors';

export function csrf(origin: string): RequestHandler {
  return (req, _res, next) => {
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      (req.get('origin') !== origin || !req.is('application/json'))
    )
      throw forbidden();
    next();
  };
}

// Expose only the account operations. Never return Better Auth's raw session/token payloads.
export function accountRoutes({ api }: Auth) {
  const router = Router();
  function post<T>(
    path: string,
    schema: z.ZodType<T>,
    run: (body: T, headers: Headers) => Promise<Response>,
  ) {
    const limiter = path === '/sign-out' ? signOutLimiter : authLimiter;
    router.post(path, limiter, async (req, res) => {
      const input = schema.safeParse(req.body);
      if (!input.success) throw badRequest();
      const response = await run(input.data, fromNodeHeaders(req.headers));
      if (!response.ok) {
        if (response.status >= 500)
          return res.status(503).json({ error: 'Account service unavailable.' });
        return res.status(400).json({ error: 'Unable to complete this request.' });
      }
      for (const cookie of response.headers.getSetCookie()) res.append('Set-Cookie', cookie);
      res.status(204).end();
    });
  }
  post('/sign-up/email', signUpSchema, (body, headers) =>
    api.signUpEmail({ body, headers, asResponse: true }),
  );
  post('/sign-in/email', signInSchema, (body, headers) =>
    api.signInEmail({ body, headers, asResponse: true }),
  );
  post('/sign-out', z.object({}), (_, headers) => api.signOut({ headers, asResponse: true }));
  post('/request-password-reset', forgotPasswordSchema, (body, headers) =>
    api.requestPasswordReset({ body, headers, asResponse: true }),
  );
  post('/reset-password', resetPasswordSchema, (body, headers) =>
    api.resetPassword({ body, headers, asResponse: true }),
  );
  post('/verify-email', verifyEmailSchema, (query, headers) =>
    api.verifyEmail({ query, headers, asResponse: true }),
  );
  post('/send-verification-email', forgotPasswordSchema, (body, headers) =>
    api.sendVerificationEmail({ body, headers, asResponse: true }),
  );
  return router;
}
