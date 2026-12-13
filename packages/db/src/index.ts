import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';

export * from './generated/client';

const globalModels = new Set([
  'User',
  'Session',
  'Account',
  'Verification',
  'Organization',
  'NotificationPreference',
]);
const issueRelations = new Set(['IssueLabel', 'IssueWatcher']);

function requireScope(input: unknown) {
  if (
    input &&
    typeof input === 'object' &&
    'organizationId' in input &&
    typeof input.organizationId === 'string' &&
    input.organizationId.trim()
  )
    return input.organizationId;
  throw new Error('Missing company scope');
}

function checkUpdate(input: unknown) {
  if (
    input &&
    typeof input === 'object' &&
    ('organizationId' in input || 'organization' in input)
  ) {
    throw new Error('Cannot change company scope');
  }
}

// Backstop for top-level operations. Callers still derive scope from the server session.
function connect(connectionString: string) {
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter }).$extends({
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          if (issueRelations.has(model)) throw new Error('Access through a company scoped issue');
          if (!globalModels.has(model)) {
            if (
              operation === 'create' ||
              operation === 'createMany' ||
              operation === 'createManyAndReturn'
            ) {
              const rows = Array.isArray(args.data) ? args.data : [args.data];
              if (new Set(rows.map(requireScope)).size !== 1)
                throw new Error('Expected one company scope');
            } else {
              const orgId = requireScope(args.where);
              if (operation === 'upsert') {
                if (requireScope(args.create) !== orgId)
                  throw new Error('Mismatched company scope');
                checkUpdate(args.update);
              } else if ('data' in args) checkUpdate(args.data);
            }
          }
          return query(args);
        },
      },
    },
  });
}

let client: ReturnType<typeof connect> | undefined;

/** One shared Prisma client per process. Prisma 7 requires a driver adapter. */
export function getPrisma(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error('DATABASE_URL is not set');
  if (!client) {
    client = connect(connectionString);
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

// Require an interactive transaction client so a failed issue insert returns its number.
export async function allocateIssueNumber(
  tx: Pick<ReturnType<typeof connect>, 'project'>,
  organizationId: string,
  projectId: string,
): Promise<number> {
  if ('$connect' in tx) throw new Error('Issue allocation requires a transaction.');
  const project = await tx.project.update({
    where: scoped(organizationId, { id: projectId }),
    data: { nextIssueNumber: { increment: 1 } },
    select: { nextIssueNumber: true },
  });
  return project.nextIssueNumber - 1;
}
