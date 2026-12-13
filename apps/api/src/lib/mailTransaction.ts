import { setTimeout as wait } from 'node:timers/promises';
import { Prisma } from '@waymark/db';

// Retry only rolled-back serializable transactions. Never wrap SMTP or queue operations.
export async function retryMailTransaction<T>(transaction: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await transaction();
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2034' ||
        attempt >= 3
      )
        throw error;
      await wait(25 * 2 ** attempt);
    }
  }
}
