import { unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { getPrisma, scoped } from '@waymark/db';
import { deletionDate, retentionCutoff } from '@waymark/core';

export async function cleanupCompany(id: string, now: Date) {
  const files = await getPrisma().$transaction(
    async (tx) => {
      const org = await tx.organization.findUnique({
        where: { id },
        select: { chatRetentionDays: true, deletionRequestedAt: true },
      });
      if (!org) return [];
      const requested = org.deletionRequestedAt;
      if (requested && deletionDate(requested) <= now) {
        const keys = await tx.attachment.findMany({
          where: scoped(id, {}),
          select: { storageKey: true },
        });
        await tx.session.updateMany({
          where: { activeOrganizationId: id },
          data: { activeOrganizationId: null },
        });
        await tx.issue.deleteMany({ where: scoped(id, {}) });
        await tx.organization.delete({ where: { id, deletionRequestedAt: requested } });
        return keys;
      }
      const cutoff = retentionCutoff(now, org.chatRetentionDays);
      if (cutoff) {
        const { count } = await tx.chatMessage.deleteMany({
          where: scoped(id, { createdAt: { lt: cutoff } }),
        });
        await tx.notification.deleteMany({
          where: scoped(id, {
            event: { in: ['chat.message', 'chat.mentioned'] },
            createdAt: { lt: cutoff },
          }),
        });
        if (count)
          await tx.auditLog.create({ data: scoped(id, { action: 'chat.retention_applied' }) });
      }
      return [];
    },
    { isolationLevel: 'Serializable', timeout: 60000 },
  );
  for (const { storageKey } of files) {
    if (!z.uuid().safeParse(storageKey).success) continue;
    await unlink(join(homedir(), '.waymark', 'attachments', storageKey)).catch(
      (e: NodeJS.ErrnoException) => {
        if (e.code !== 'ENOENT') throw e;
      },
    );
  }
}
