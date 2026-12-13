import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { personalS3Configuration, personalObjectKey, putPersonalObject, readPersonalContent, type PersonalFileKind } from '../lib/personal-s3.js';
import { WORK_STORAGE_MAX_FILE } from '../lib/work-s3.js';
import { assertSharedStorageCapacity, SharedStorageCapacityError } from '../lib/shared-storage-capacity.js';
import { personalTaskWriteSettings } from '../lib/personal-task-storage-mode.js';
import { personalAiWriteSettings } from '../lib/personal-ai-storage-mode.js';
import { serializableStorage } from './personal-task-object.service.js';

const ID = 'legacy-copy-v1';
const LEASE_MS = 10 * 60_000;
const RESERVATION_MS = 20 * 60_000;
const tables = [
  { kind: 'attachments', table: Prisma.sql`"TaskAttachment"` },
  { kind: 'ai-uploads', table: Prisma.sql`"AiConversationAttachment"` },
  { kind: 'ai-generated', table: Prisma.sql`"AiGeneratedDocument"` }
] as const;
type Candidate = { id: string; userId: string; size: number; contentBase64: string };
type Job = { status: string; copiedCount: number; lastError: string | null; lastKind: string | null; lastFileId: string | null; leaseUntil: Date | null; startedAt: Date | null; updatedAt: Date };
export class MigrationControlError extends Error {}

export function migrationPrerequisiteError() {
  if (!personalS3Configuration().config) return 'Личное S3 не настроено';
  if (personalTaskWriteSettings().mode !== 's3' || personalAiWriteSettings().mode !== 's3')
    return 'Сначала включите запись новых вложений задач и файлов ИИ в S3 для всех пользователей';
  return null;
}

export function migrationStatus(job: Job | null) {
  return {
    status: job?.status ?? 'IDLE', copiedCount: job?.copiedCount ?? 0,
    lastError: job?.lastError ?? null, lastKind: job?.lastKind ?? null, lastFileId: job?.lastFileId ?? null,
    inFlight: Boolean(job?.leaseUntil && job.leaseUntil > new Date()),
    startedAt: job?.startedAt?.toISOString() ?? null, updatedAt: job?.updatedAt?.toISOString() ?? null,
    prerequisiteError: migrationPrerequisiteError()
  };
}

export async function controlPersonalMigration(action: 'start' | 'pause', backupConfirmed: boolean) {
  if (action === 'start') {
    if (!backupConfirmed) throw new MigrationControlError('Подтвердите резервную копию PostgreSQL и независимое резервное копирование S3.');
    const blocker = migrationPrerequisiteError();
    if (blocker) throw new MigrationControlError(blocker);
  }
  return serializableStorage(async tx => {
    await tx.personalStorageMigration.upsert({ where: { id: ID }, create: { id: ID }, update: {} });
    if (action === 'pause') {
      await tx.personalStorageMigration.updateMany({ where: { id: ID, status: 'RUNNING' }, data: { status: 'PAUSED' } });
    } else {
      await tx.personalStorageMigration.updateMany({ where: { id: ID, status: { not: 'RUNNING' } },
        data: { status: 'RUNNING', lastError: null, lastKind: null, lastFileId: null, startedAt: new Date() } });
    }
    return migrationStatus(await tx.personalStorageMigration.findUnique({ where: { id: ID } }));
  });
}

function decodeLegacy(file: Candidate) {
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > WORK_STORAGE_MAX_FILE ||
      file.contentBase64.length > Math.ceil(WORK_STORAGE_MAX_FILE / 3) * 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(file.contentBase64)) throw new MigrationControlError('Некорректный исходный файл или размер');
  const bytes = Buffer.from(file.contentBase64, 'base64');
  if (bytes.length !== file.size) throw new MigrationControlError('Размер исходного файла не совпадает с метаданными');
  return bytes;
}

let ticking = false;
export async function tickPersonalMigration() {
  if (ticking) return;
  ticking = true;
  const token = randomUUID();
  let claimed = false;
  let kind: PersonalFileKind | null = null, fileId: string | null = null;
  let failure: string | null = null;
  try {
    const now = new Date();
    const lease = await prisma.personalStorageMigration.updateMany({
      where: { id: ID, status: 'RUNNING', OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] },
      data: { leaseToken: token, leaseUntil: new Date(now.getTime() + LEASE_MS) }
    });
    if (!lease.count) return;
    claimed = true;
    const blocker = migrationPrerequisiteError();
    if (blocker) throw new MigrationControlError(blocker);
    // One file at a time; no content loaded for the other categories.
    for (const entry of tables) {
      const [file] = await prisma.$queryRaw<Candidate[]>`
        SELECT "id","userId","size","contentBase64" FROM ${entry.table}
        WHERE "objectKey" IS NULL ORDER BY "id" LIMIT 1`;
      if (!file) continue;
      kind = entry.kind; fileId = file.id;
      const bytes = decodeLegacy(file);
      const key = personalObjectKey(entry.kind);
      await serializableStorage(async tx => {
        await assertSharedStorageCapacity(tx, file.size);
        await tx.personalTaskObjectReservation.create({ data: {
          objectKey: key, userId: file.userId, size: file.size, purpose: 'migration',
          nextAttemptAt: new Date(Date.now() + RESERVATION_MS)
        } });
      });
      const object = await putPersonalObject(entry.kind, key, bytes);
      await readPersonalContent(entry.kind, { ...object, size: file.size, contentBase64: null });
      await serializableStorage(async tx => {
        // Lock/fence the lease before publishing; a stale worker must never publish.
        const active = await tx.personalStorageMigration.updateMany({
          where: { id: ID, leaseToken: token, leaseUntil: { gt: new Date() }, status: { in: ['RUNNING','PAUSED'] } },
          data: { updatedAt: new Date() }
        });
        if (!active.count) throw new MigrationControlError('Истекла аренда миграции');
        const reservation = await tx.personalTaskObjectReservation.findUnique({ where: { objectKey: key } });
        if (!reservation || reservation.state !== 'PENDING' || reservation.nextAttemptAt <= new Date())
          throw new MigrationControlError('Истекла резервация файла');
        // Compare original content and metadata; concurrent deletion wins. Raw SQL
        // deliberately preserves updatedAt and never changes the original Base64.
        const count = await tx.$executeRaw`
          UPDATE ${entry.table} SET "objectKey" = ${object.objectKey}, "objectSha256" = ${object.objectSha256}
          WHERE "id" = ${file.id} AND "userId" = ${file.userId} AND "size" = ${file.size}
            AND "objectKey" IS NULL AND "contentBase64" = ${file.contentBase64}`;
        if (count === 1) {
          await tx.personalTaskObjectReservation.delete({ where: { objectKey: key } });
          await tx.personalStorageMigration.update({ where: { id: ID }, data: { copiedCount: { increment: 1 }, lastKind: entry.kind, lastFileId: file.id } });
        } else {
          await tx.personalTaskObjectReservation.update({ where: { objectKey: key }, data: { state: 'CLEANUP', nextAttemptAt: new Date() } });
        }
      });
      return;
    }
    await prisma.personalStorageMigration.updateMany({ where: { id: ID, status: 'RUNNING', leaseToken: token }, data: { status: 'COMPLETE', lastError: null } });
  } catch (error) {
    failure = error instanceof MigrationControlError || error instanceof SharedStorageCapacityError ? error.message : 'Ошибка копирования или проверки S3/БД. Исходный файл сохранён.';
    if (!claimed) throw error;
  } finally {
    try {
      if (claimed) {
        if (failure) await prisma.personalStorageMigration.updateMany({ where: { id: ID, leaseToken: token, status: 'RUNNING' }, data: { status: 'FAILED', lastError: failure, lastKind: kind, lastFileId: fileId } });
        await prisma.personalStorageMigration.updateMany({ where: { id: ID, leaseToken: token }, data: { leaseToken: null, leaseUntil: null } });
      }
    } finally { ticking = false; }
  }
}

export function startPersonalMigrationWorker() {
  // Durable state survives process restarts. No job starts on deployment alone.
  const tick = () => { void tickPersonalMigration().catch(() => console.warn('[personal-storage-migration] iteration failed')); };
  tick();
  setInterval(tick, 5000).unref();
}
