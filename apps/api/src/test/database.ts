import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { getPrisma, scoped } from '@waymark/db';
import { initialRanks } from '@waymark/core';

export function localDatabase() {
  const url =
    process.env.DATABASE_URL ??
    parseEnv(readFileSync(new URL('../../../../.env.local', import.meta.url), 'utf8')).DATABASE_URL;
  if (
    process.env.NODE_ENV !== 'test' ||
    !url ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)
  ) {
    throw new Error('Integration tests require a local test database.');
  }
  return getPrisma(url);
}

// Independent of demo data so the same tests run on a freshly migrated CI database.
export async function fixture(db: ReturnType<typeof localDatabase>) {
  const slug = 'test-' + randomUUID();
  const email = slug + '@example.invalid';
  return db.$transaction(async (tx) => {
    const { id: orgId } = await tx.organization.create({ data: { name: 'Test company', slug } });
    const { id: userId } = await tx.user.create({ data: { name: 'Test user', email } });
    await tx.member.create({ data: scoped(orgId, { userId, role: 'owner' as const }) });
    const { id: projectId } = await tx.project.create({
      data: scoped(orgId, { key: 'TST', name: 'Test', nextIssueNumber: 2 }),
    });
    await tx.projectMember.create({ data: scoped(orgId, { userId, projectId }) });
    const workflow = await tx.workflow.create({ data: scoped(orgId, { projectId, name: 'Test' }) });
    const { id: statusId } = await tx.workflowStatus.create({
      data: scoped(orgId, {
        workflowId: workflow.id,
        name: 'Todo',
        category: 'todo' as const,
        position: 0,
      }),
    });
    const issue = await tx.issue.create({
      data: scoped(orgId, {
        projectId,
        statusId,
        reporterId: userId,
        number: 1,
        title: 'Test',
        rank: initialRanks(1)[0]!,
      }),
    });
    const chat = await tx.chatChannel.create({ data: scoped(orgId, { projectId }) });
    await tx.chatMember.create({ data: scoped(orgId, { userId, channelId: chat.id }) });
    return {
      auth: { userId, orgId },
      ids: { project: projectId, issue: issue.id, chat: chat.id },
      statusId,
      async cleanup() {
        // Only remove records created by this invocation, including their dependent fixtures.
        await db.$transaction([
          db.organization.delete({ where: { id: orgId, slug } }),
          db.user.delete({ where: { id: userId, email } }),
        ]);
      },
    };
  });
}
