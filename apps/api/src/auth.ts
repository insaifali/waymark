import { invitationService } from './lib/invitations';
import type { companyQueue } from './lib/mailQueue';
import { invitationSeconds } from '@waymark/core';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { organization } from 'better-auth/plugins';
import { getPrisma } from '@waymark/db';
import type { Env } from './env';

export type AccountMail = { kind: 'verify-email' | 'reset-password'; email: string; token: string };
export function createAuth(
  env: Env,
  enqueue: (mail: AccountMail) => Promise<void>,
  companyMail?: ReturnType<typeof companyQueue>,
) {
  const db = getPrisma(env.DATABASE_URL);
  const production = env.NODE_ENV === 'production';
  if (env.BETTER_AUTH_SECRET.length < 32)
    throw new Error('Configure BETTER_AUTH_SECRET before starting.');
  if (
    production &&
    [env.WEB_ORIGIN, env.BETTER_AUTH_URL].some((url) => new URL(url).protocol !== 'https:')
  )
    throw new Error('HTTPS is required in production.');
  const invitations = invitationService(env, companyMail);
  const auth = betterAuth({
    appName: 'Waymark',
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.WEB_ORIGIN],
    logger: { disabled: true },
    database: prismaAdapter(db, { provider: 'postgresql' }),
    plugins: [
      organization({
        invitationExpiresIn: invitationSeconds,
        sendInvitationEmail: invitations.sendInvitationEmail,
      }),
    ],
    advanced: {
      useSecureCookies: production,
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure: production },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) =>
        enqueue({ kind: 'reset-password', email: user.email, token }),
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, token }) =>
        enqueue({ kind: 'verify-email', email: user.email, token }),
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            // Only the authenticated user's own memberships can establish an initial company.
            const user = await db.user.findUnique({
              where: { id: session.userId, deletedAt: null },
              select: {
                memberships: {
                  orderBy: { createdAt: 'asc' },
                  take: 1,
                  select: { organizationId: true },
                },
              },
            });
            if (!user) return false;
            return {
              data: {
                ...session,
                activeOrganizationId: user.memberships[0]?.organizationId ?? null,
              },
            };
          },
        },
      },
    },
  });
  return Object.assign(auth, { invitations });
}
export type Auth = ReturnType<typeof createAuth>;
