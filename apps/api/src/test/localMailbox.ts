import { scoped } from '@waymark/db';
import { localDatabase } from './database';
export async function localMailbox({ orgId, userId }: { orgId: string; userId: string }) {
  return localDatabase().mailConfig.create({
    data: scoped(orgId, {
      host: 'localhost',
      port: 1025,
      secureMode: 'STARTTLS' as const,
      username: '',
      secretEncrypted: '',
      secretIv: '',
      secretTag: '',
      fromName: 'Test company',
      fromAddress: 'team@example.test',
      updatedById: userId,
    }),
  });
}
