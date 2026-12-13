import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';

export * from './generated/client';

let client: PrismaClient | undefined;

/** One shared Prisma client per process. Prisma 7 requires a driver adapter. */
export function getPrisma(connectionString = process.env.DATABASE_URL): PrismaClient {
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  if (!client) {
    const adapter = new PrismaPg({ connectionString });
    client = new PrismaClient({ adapter });
  }
  return client;
}

/**
 * Tenant guard. Every query on a tenant table must include the organizationId that
 * came from the SERVER SESSION (never from the request body, query string or socket payload).
 *
 *   const where = scoped(ctx.orgId, { id: req.params.id });
 *   const issue = await prisma.issue.findFirst({ where });
 *   if (!issue) throw notFound(); // other companies' ids look exactly like missing ids
 */
export function scoped<T extends object>(
  organizationId: string,
  where: T,
): T & { organizationId: string } {
  if (!organizationId) throw new Error('scoped(): organizationId missing — refusing to query');
  return { ...where, organizationId };
}
