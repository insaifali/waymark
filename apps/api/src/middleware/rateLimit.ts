import { rateLimit } from 'express-rate-limit';

const base = {
  standardHeaders: 'draft-8' as const,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please wait a moment.' },
};

/** Sign-in, sign-up, password reset: 10 per 15 minutes per IP. */
export const authLimiter = rateLimit({ ...base, windowMs: 15 * 60_000, limit: 10 });
/** Keep logout available when account attempts have reached their limit. */
export const signOutLimiter = rateLimit({ ...base, windowMs: 60_000, limit: 30 });
/** General writes: 120 per minute per IP. */
export const writeLimiter = rateLimit({
  ...base,
  windowMs: 60_000,
  limit: 120,
  skip: (req) => req.method === 'GET' || req.method === 'HEAD',
});
/** Mail test-send: 5 per hour per IP (and per company in Phase 5). */
export const mailTestLimiter = rateLimit({ ...base, windowMs: 60 * 60_000, limit: 5 });
/** Invites: 50 per day per IP (and per company in Phase 7). */
export const inviteLimiter = rateLimit({ ...base, windowMs: 24 * 60 * 60_000, limit: 50 });

export const userLimiter = rateLimit({
  ...base,
  windowMs: 60000,
  limit: 300,
  keyGenerator: (req) => req.auth!.userId,
});
export const sensitiveLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60000,
  limit: 10,
  keyGenerator: (req) => req.auth!.userId + ':' + String(req.route.path),
});
