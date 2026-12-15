import { migrationStatus } from './personal-storage-migration.service.js';
import { personalAiWriteSettings } from '../lib/personal-ai-storage-mode.js';
import { readStoragePolicy } from '../lib/personal-storage-policy.js';
import { sharedStorageCapacity } from '../lib/shared-storage-capacity.js';
import { personalTaskWriteSettings } from '../lib/personal-task-storage-mode.js';
import { prisma } from '../db/prisma.js';
import { personalS3Configuration } from '../lib/personal-s3.js';

type PersonalUsageRow = { kind: string; count: bigint; logicalBytes: bigint; databaseBytes: bigint; s3Bytes: bigint; migratedCount: bigint; remainingCount: bigint; copiedCount: bigint; copiedBytes: bigint };
type ReservationUsageRow = { state: string; count: bigint; bytes: bigint };
type WorkUsageRow = { count: bigint; reservedBytes: bigint; readyBytes: bigint };
const safeNumber = (n: bigint) => {
  const value = Number(n);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid storage usage total');
  return value;
};

export async function getPersonalStorageAdminStatus() {
  // Aggregate in PostgreSQL; never load file contents into the application process.
  const [personalRows, workRows, reservations, migration] = await prisma.$transaction([
    prisma.$queryRaw<PersonalUsageRow[]>`
      SELECT 'attachments' AS kind, COUNT(*) AS count,
        COALESCE(SUM("size"),0) AS "logicalBytes",
        COALESCE(SUM("size") FILTER (WHERE "contentBase64" <> ''),0) AS "databaseBytes",
        COALESCE(SUM("size") FILTER (WHERE "objectKey" IS NOT NULL),0) AS "s3Bytes",
        COUNT(*) FILTER (WHERE "objectKey" IS NOT NULL) AS "migratedCount",
        COUNT(*) FILTER (WHERE "objectKey" IS NULL) AS "remainingCount",
        COUNT(*) FILTER (WHERE "objectKey" IS NOT NULL AND "contentBase64" <> '') AS "copiedCount",
        COALESCE(SUM("size") FILTER (WHERE "objectKey" IS NOT NULL AND "contentBase64" <> ''),0) AS "copiedBytes"
      FROM "TaskAttachment"
      UNION ALL
      SELECT 'ai-uploads', COUNT(*), COALESCE(SUM("size"),0),
        COALESCE(SUM("size") FILTER (WHERE "contentBase64" <> ''),0),
        COALESCE(SUM("size") FILTER (WHERE "objectKey" IS NOT NULL),0),
        COUNT(*) FILTER (WHERE "objectKey" IS NOT NULL),
        COUNT(*) FILTER (WHERE "objectKey" IS NULL),
        COUNT(*) FILTER (WHERE "objectKey" IS NOT NULL AND "contentBase64" <> ''),
        COALESCE(SUM("size") FILTER (WHERE "objectKey" IS NOT NULL AND "contentBase64" <> ''),0)
      FROM "AiConversationAttachment"
      UNION ALL
      SELECT 'ai-generated', COUNT(*), COALESCE(SUM("size"),0),
        COALESCE(SUM("size") FILTER (WHERE "contentBase64" <> ''),0),
        COALESCE(SUM("size") FILTER (WHERE "objectKey" IS NOT NULL),0),
        COUNT(*) FILTER (WHERE "objectKey" IS NOT NULL),
        COUNT(*) FILTER (WHERE "objectKey" IS NULL),
        COUNT(*) FILTER (WHERE "objectKey" IS NOT NULL AND "contentBase64" <> ''),
        COALESCE(SUM("size") FILTER (WHERE "objectKey" IS NOT NULL AND "contentBase64" <> ''),0)
      FROM "AiGeneratedDocument"`,
    prisma.$queryRaw<WorkUsageRow[]>`
      SELECT COUNT(*) AS count, COALESCE(SUM("sizeBytes"),0) AS "reservedBytes",
        COALESCE(SUM("sizeBytes") FILTER (WHERE state = 'READY'),0) AS "readyBytes"
      FROM "OrganizationStorageFile"`,
    prisma.$queryRaw<ReservationUsageRow[]>`
      SELECT "state", COUNT(*) AS count, COALESCE(SUM("size"),0) AS bytes
      FROM "PersonalTaskObjectReservation"
      GROUP BY "state"`,
    prisma.personalStorageMigration.findUnique({ where: { id: 'legacy-copy-v1' } })
  ], { isolationLevel: 'RepeatableRead' });
  const personal = personalRows.map(row => ({
    kind: row.kind, count: safeNumber(row.count), logicalBytes: safeNumber(row.logicalBytes),
    databaseBytes: safeNumber(row.databaseBytes), s3Bytes: safeNumber(row.s3Bytes),
    migratedCount: safeNumber(row.migratedCount), remainingCount: safeNumber(row.remainingCount), copiedCount: safeNumber(row.copiedCount), copiedBytes: safeNumber(row.copiedBytes)
  }));
  const work = workRows[0];
  const business = { count: safeNumber(work.count), reservedBytes: safeNumber(work.reservedBytes), readyBytes: safeNumber(work.readyBytes) };
  const pending = reservations.find(row => row.state === 'PENDING');
  const cleanup = reservations.find(row => row.state === 'CLEANUP');
  const pendingBytes = safeNumber(pending?.bytes ?? 0n);
  const cleanupBytes = safeNumber(cleanup?.bytes ?? 0n);
  const accountedS3Bytes = personal.reduce((n, row) => n + row.s3Bytes, business.reservedBytes + pendingBytes + cleanupBytes);
  const capacityBytes = (await readStoragePolicy(prisma)).capacityBytes ?? sharedStorageCapacity();
  const { mode, canaryUsers, unsupportedWriteMode } = personalTaskWriteSettings();
  const ai = personalAiWriteSettings();
  return {
    migration: migrationStatus(migration),
    aiWriteMode: ai.mode, aiCanaryCount: ai.canaryUsers.size, aiUnsupportedWriteMode: ai.unsupportedWriteMode,
    pendingBytes, cleanupBytes, pendingCount: safeNumber(pending?.count ?? 0n), cleanupCount: safeNumber(cleanup?.count ?? 0n),
    canaryCount: canaryUsers.size,
    personal, business, accountedS3Bytes, capacityBytes,
    projectedS3Bytes: accountedS3Bytes + personal.reduce((n, row) => n + row.logicalBytes - row.s3Bytes, 0),
    connection: personalS3Configuration().status,
    writeMode: mode,
    unsupportedWriteMode,
    checkedAt: new Date().toISOString()
  };
}
