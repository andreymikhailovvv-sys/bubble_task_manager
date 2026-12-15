import type { Prisma } from '@prisma/client';
import { readStoragePolicy } from './personal-storage-policy.js';

export function sharedStorageCapacity(env: NodeJS.ProcessEnv = process.env) {
  const value = env.PERSONAL_S3_SHARED_CAPACITY_BYTES?.trim() || '100000000000';
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) <= 0) return null;
  return Number(value);
}

export class SharedStorageCapacityError extends Error {
  constructor() { super('Недостаточно места в общем файловом хранилище. Обратитесь к администратору.'); }
}

// Must be called inside a SERIALIZABLE transaction before reserving bytes.
// All application upload paths that share this bucket read the same totals.
export async function assertSharedStorageCapacity(tx: Prisma.TransactionClient, size: number) {
  const capacity = (await readStoragePolicy(tx)).capacityBytes ?? sharedStorageCapacity();
  if (capacity === null || !Number.isSafeInteger(size) || size <= 0) throw new SharedStorageCapacityError();
  const [row] = await tx.$queryRaw<{ total: bigint }[]>`
    SELECT (
      (SELECT COALESCE(SUM("sizeBytes"),0) FROM "OrganizationStorageFile") +
      (SELECT COALESCE(SUM("size"),0) FROM "TaskAttachment" WHERE "objectKey" IS NOT NULL) +
      (SELECT COALESCE(SUM("size"),0) FROM "AiConversationAttachment" WHERE "objectKey" IS NOT NULL) +
      (SELECT COALESCE(SUM("size"),0) FROM "AiGeneratedDocument" WHERE "objectKey" IS NOT NULL) +
      (SELECT COALESCE(SUM("size"),0) FROM "PersonalTaskObjectReservation")
    )::bigint AS total`;
  if (!row || row.total + BigInt(size) > BigInt(capacity)) throw new SharedStorageCapacityError();
}

// Work installations that never configured shared storage retain their old quotas.
export async function assertWorkSharedStorageCapacity(tx: Prisma.TransactionClient, size: number) {
  if (process.env.PERSONAL_S3_BUCKET?.trim() || process.env.PERSONAL_S3_SHARED_CAPACITY_BYTES?.trim())
    await assertSharedStorageCapacity(tx, size);
}
