import { randomBytes } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { getPrisma } from '@waymark/db';
import { loadEnv } from './env';
import { createAuth } from './auth';

async function main() {
  const env = loadEnv();
  if (
    env.NODE_ENV !== 'development' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(env.DATABASE_URL).hostname)
  )
    throw new Error();
  const db = getPrisma(env.DATABASE_URL);
  try {
    let token: string | undefined;
    const auth = createAuth(env, async (mail) => {
      if (mail.kind === 'reset-password') token = mail.token;
    });
    const emails = ['kamal', 'nimal', 'sara', 'ravi']
      .map((n) => n + '@lankatrails.example')
      .concat(['dilani', 'ashan'].map((n) => n + '@ceylonbuild.example'));
    const users = await db.user.findMany({
      where: { email: { in: emails }, emailVerified: true, deletedAt: null },
      select: {
        email: true,
        accounts: { select: { providerId: true } },
        memberships: { select: { organization: { select: { slug: true } } } },
      },
    });
    if (users.length !== emails.length) throw new Error();
    let password = process.env.WAYMARK_DEMO_PASSWORD;
    if (password === undefined) {
      password = randomBytes(20).toString('base64url');
      appendFileSync(
        new URL('../../../.env.local', import.meta.url),
        '\nWAYMARK_DEMO_PASSWORD=' + password + '\n',
        { mode: 0o600 },
      );
    }
    if (password.length < 8 || password.length > 128) throw new Error();
    let count = 0;
    for (const user of users) {
      const slug = user.email.endsWith('@lankatrails.example') ? 'lanka-trails' : 'ceylon-build';
      if (user.memberships.length !== 1 || user.memberships[0]?.organization.slug !== slug)
        throw new Error();
      if (user.accounts.length) continue;
      token = undefined;
      await auth.api.requestPasswordReset({ body: { email: user.email } });
      if (!token) throw new Error();
      await auth.api.resetPassword({ body: { token, newPassword: password } });
      count++;
    }
    console.log('Created %d demo logins. Existing accounts unchanged.', count);
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error('Demo setup failed. Check local development settings and demo data.');
  process.exitCode = 1;
});
