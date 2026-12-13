import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Load the root .env.local (this file lives in apps/api/src).
config({ path: fileURLToPath(new URL('../../../.env.local', import.meta.url)), quiet: true });

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is missing in .env.local'),
  WEB_ORIGIN: z.url().default('http://localhost:5173'),
  API_PORT: z.coerce.number().int().default(4000),
  BETTER_AUTH_URL: z.url().default('http://localhost:4000'),
  BETTER_AUTH_SECRET: z.string().default(''),
  MAIL_ENCRYPTION_KEY: z.string().default(''),
  MAIL_ENCRYPTION_KEY_VERSION: z.coerce.number().int().min(1).default(1),
  ALLOW_LOCAL_SMTP: bool,
  GOOGLE_MAIL_CLIENT_ID: z.string().optional(),
  GOOGLE_MAIL_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_MAIL_CLIENT_ID: z.string().optional(),
  MICROSOFT_MAIL_CLIENT_SECRET: z.string().optional(),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    // Names only — never print values.
    const names = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Invalid environment settings: ${names}. Check .env.local.`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && env.ALLOW_LOCAL_SMTP) {
    throw new Error('ALLOW_LOCAL_SMTP must be false in production.');
  }
  return env;
}
