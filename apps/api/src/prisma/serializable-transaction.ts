import { ConflictException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

const MAX_SERIALIZATION_RETRIES = 3;

/**
 * Runs a state-changing workflow at PostgreSQL's strongest isolation level.
 * A concurrent write may cause PostgreSQL to abort one transaction (P2034); in
 * that case retrying lets the workflow validate its business rules using the
 * latest committed values instead of writing stale balances.
 */
export async function serializableTransaction<T>(
  prisma: PrismaClient,
  action: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < MAX_SERIALIZATION_RETRIES; attempt += 1) {
    try {
      return await prisma.$transaction(action, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5_000,
        timeout: 10_000,
      });
    } catch (error) {
      const isSerializationConflict = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
      if (!isSerializationConflict || attempt === MAX_SERIALIZATION_RETRIES - 1) {
        if (isSerializationConflict) {
          throw new ConflictException('La operación fue modificada simultáneamente. Intente de nuevo.');
        }
        throw error;
      }
    }
  }

  throw new ConflictException('La operación fue modificada simultáneamente. Intente de nuevo.');
}
