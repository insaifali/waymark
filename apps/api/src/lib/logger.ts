import { pino } from 'pino';

/**
 * Never log secrets or full personal data. These paths are replaced with "[redacted]".
 * If you add a new secret field anywhere, add it here too.
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  'currentPassword',
  'newPassword',
  'confirmPassword',
  '*.currentPassword',
  '*.newPassword',
  '*.confirmPassword',
  'req.body.currentPassword',
  'req.body.newPassword',
  'req.body.confirmPassword',
  '*.secret',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.secretEncrypted',
  '*.body.body', // chat / comment text
  '*.html',
  '*.text',
];

export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : (process.env.LOG_LEVEL ?? 'info'),
  redact: { paths: REDACT_PATHS, censor: '[redacted]' },
});
