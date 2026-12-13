import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { personalS3Configuration, personalObjectKey, putPersonalObject, readPersonalContent, deletePersonalObject } from '../lib/personal-s3.js';
import { assertSharedStorageCapacity } from '../lib/shared-storage-capacity.js';

const RESERVATION_MS = 15 * 60_000;
const CLEANUP_LEASE_MS = 5 * 60_000;
const publicSelect = { id: true, taskId: true, name: true, mimeType: true, size: true, createdAt: true, updatedAt: true } as const;

export class TaskStorageUnavailableError extends Error {
  constructor(message = 'Файловое хранилище временно недоступно. Повторите попытку позже.') { super(message); }
}

export async function serializableStorage<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await prisma.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }); }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034' && attempt < 2) continue;
      throw error;
    }
  }
}

export async function pendingTaskBytes(tx: Prisma.TransactionClient, userId: string) {
  const aggregate = await tx.personalTaskObjectReservation.aggregate({ where: { userId, state: 'PENDING', purpose: 'upload', objectKey: { startsWith: 'personal/v1/attachments/' } }, _sum: { size: true } });
  return aggregate._sum.size ?? 0;
}

type FileInput = { taskId: string; userId: string; name: string; mimeType: string; size: number; contentBase64: string };
type CheckQuota = (tx: Prisma.TransactionClient, ownReservationBytes?: number) => Promise<void>;

export async function createS3TaskAttachment(input: FileInput, checkQuota: CheckQuota) {
  if (!personalS3Configuration().config) throw new TaskStorageUnavailableError();
  const key = personalObjectKey('attachments');
  const bytes = Buffer.from(input.contentBase64, 'base64');
  // No network calls in quota transactions. A durable reservation covers ambiguous PUT failures and restarts.
  await serializableStorage(async tx => {
    await checkQuota(tx);
    await assertSharedStorageCapacity(tx, input.size);
    await tx.personalTaskObjectReservation.create({ data: {
      objectKey: key, userId: input.userId, size: input.size, nextAttemptAt: new Date(Date.now() + RESERVATION_MS)
    } });
  });
  let object: Awaited<ReturnType<typeof putPersonalObject>>;
  try {
    object = await putPersonalObject('attachments', key, bytes);
    await readPersonalContent('attachments', { ...object, size: input.size, contentBase64: null });
  } catch {
    // Leave reservation until expiry: a failed HTTP request does not prove that S3 rejected PUT.
    throw new TaskStorageUnavailableError();
  }
  return serializableStorage(async tx => {
    const reservation = await tx.personalTaskObjectReservation.findUnique({ where: { objectKey: key } });
    if (!reservation || reservation.state !== 'PENDING' || reservation.nextAttemptAt <= new Date())
      throw new TaskStorageUnavailableError('Истекло время загрузки. Повторите попытку.');
    await checkQuota(tx, reservation.size);
    // Transfer reservation to a visible attachment in the same commit.
    const { contentBase64: _legacy, ...metadata } = input;
    const saved = await tx.taskAttachment.create({ data: { ...metadata, ...object, contentBase64: '' }, select: publicSelect });
    await tx.personalTaskObjectReservation.delete({ where: { objectKey: key } });
    return saved;
  });
}

export async function hydrateTaskAttachment<T extends { contentBase64: string; size: number; objectKey: string | null; objectSha256: string | null }>(file: T) {
  const { objectKey, objectSha256, ...metadata } = file;
  // Preserve exact historical behavior for database-backed attachments.
  if (!objectKey) return { ...metadata, contentBase64: file.contentBase64 };
  try { return { ...metadata, contentBase64: await readPersonalContent('attachments', file) }; }
  catch { throw new TaskStorageUnavailableError(); }
}

let cleaning = false;
export async function drainPersonalTaskCleanup() {
  if (cleaning || !personalS3Configuration().config) return;
  cleaning = true;
  try {
    const now = new Date();
    const jobs = await prisma.personalTaskObjectReservation.findMany({ where: { nextAttemptAt: { lte: now } }, orderBy: { nextAttemptAt: 'asc' }, take: 10 });
    for (const job of jobs) {
      // Atomic lease across instances. An expired PENDING upload can no longer finalize.
      const claimed = await prisma.personalTaskObjectReservation.updateMany({
        where: { objectKey: job.objectKey, nextAttemptAt: { lte: now } },
        data: { state: 'CLEANUP', nextAttemptAt: new Date(Date.now() + CLEANUP_LEASE_MS), attempts: { increment: 1 } }
      });
      if (!claimed.count) continue;
      try {
        // Defensive check: never delete an object still referenced by a live task.
        const kind = (['attachments', 'ai-uploads', 'ai-generated'] as const).find(k => job.objectKey.startsWith('personal/v1/' + k + '/'));
        if (!kind) throw new Error('Unknown personal namespace');
        const where = { objectKey: job.objectKey }, select = { id: true } as const;
        const refs = await prisma.$transaction([
          prisma.taskAttachment.findUnique({ where, select }),
          prisma.aiConversationAttachment.findUnique({ where, select }),
          prisma.aiGeneratedDocument.findUnique({ where, select })
        ]);
        if (refs.some(Boolean)) throw new Error('Referenced object');
        await deletePersonalObject(kind, job.objectKey);
        await prisma.personalTaskObjectReservation.deleteMany({ where: { objectKey: job.objectKey, state: 'CLEANUP' } });
      } catch {
        // Retry on a subsequent worker tick; keep the bytes reserved.
        console.warn('[personal-task-storage] object cleanup deferred');
      }
    }
  } finally { cleaning = false; }
}

export function startPersonalTaskCleanupWorker() {
  const tick = () => { void drainPersonalTaskCleanup().catch(() => console.warn('[personal-task-storage] cleanup iteration failed')); };
  tick();
  setInterval(tick, 60_000).unref();
}
