import type { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { taskAccessWhere } from '../lib/task-access.js';
import { personalS3Configuration, personalObjectKey, putPersonalObject, readPersonalContent } from '../lib/personal-s3.js';
import { assertSharedStorageCapacity } from '../lib/shared-storage-capacity.js';
import { personalAiWriteTarget } from '../lib/personal-ai-storage-mode.js';
import { serializableStorage, TaskStorageUnavailableError } from './personal-task-object.service.js';

import { checkPersonalQuota, notifyStorageCrossing } from './personal-storage-quota.service.js';

type Kind = 'ai-uploads' | 'ai-generated';
type File = { size: number; contentBase64: string };
type Prepared = { objectKey: string; objectSha256: string };
const select = { id: true, fileName: true, mimeType: true, size: true } as const;

export async function assertAiFileScope(tx: Prisma.TransactionClient, userId: string, taskId?: string | null) {
  if (!await tx.user.findUnique({ where: { id: userId }, select: { id: true } })) throw new Error('Аккаунт недоступен');
  if (taskId && !await tx.task.findFirst({ where: { id: taskId, AND: [taskAccessWhere(userId)] }, select: { id: true } }))
    throw new Error('Недоступная задача');
}

// Reserve the whole batch before writing any object. No network IO inside DB transactions.
export async function prepareAiObjects(kind: Kind, userId: string, taskId: string | null | undefined, files: File[]): Promise<Prepared[]> {
  if (!files.length) return [];
  if (!personalS3Configuration().config) throw new TaskStorageUnavailableError();
  const keys = files.map(() => personalObjectKey(kind));
  await serializableStorage(async tx => {
    await assertAiFileScope(tx, userId, taskId);
    const size = files.reduce((n, file) => n + file.size, 0);
    await checkPersonalQuota(tx,userId,size);
    await assertSharedStorageCapacity(tx,size);
    await tx.personalTaskObjectReservation.createMany({ data: files.map((file, i) => ({
      objectKey: keys[i], userId, size: file.size, nextAttemptAt: new Date(Date.now() + 45 * 60_000)
    })) });
  });
  const result: Prepared[] = [];
  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const bytes = Buffer.from(file.contentBase64, 'base64');
      if (bytes.length !== file.size) throw new Error('File size mismatch');
      const object = await putPersonalObject(kind, keys[i], bytes);
      await readPersonalContent(kind, { ...object, size: file.size, contentBase64: null });
      result.push(object);
    }
    return result;
  } catch {
    // All reservations remain durable, including ambiguous PUTs.
    throw new TaskStorageUnavailableError();
  }
}

export async function assertAiReservation(tx: Prisma.TransactionClient, key: string, userId: string) {
  const row = await tx.personalTaskObjectReservation.findUnique({ where: { objectKey: key } });
  if (!row || row.userId !== userId || row.state !== 'PENDING' || row.nextAttemptAt <= new Date())
    throw new TaskStorageUnavailableError('Истекло время загрузки. Повторите попытку.');
}

export async function hydrateAiFile<T extends File & { objectKey: string | null; objectSha256: string | null }>(kind: Kind, file: T) {
  const { objectKey, objectSha256, ...metadata } = file;
  if (!objectKey) return { ...metadata, contentBase64: file.contentBase64 };
  try { return { ...metadata, contentBase64: await readPersonalContent(kind, file) }; }
  catch { throw new TaskStorageUnavailableError(); }
}

type GeneratedInput = File & { userId: string; taskId?: string | null; fileName: string; mimeType: string };
export async function createGeneratedAiFile({ data }: { data: GeneratedInput; select: typeof select }) {
  const target = personalAiWriteTarget(data.userId);
  if (target === 'paused') throw new TaskStorageUnavailableError('Сохранение файлов ИИ временно приостановлено.');
  if (target === 'database') return serializableStorage(async tx=>{
    await assertAiFileScope(tx,data.userId,data.taskId);
    const usage=await checkPersonalQuota(tx,data.userId,data.size);
    const saved=await tx.aiGeneratedDocument.create({data,select});
    await notifyStorageCrossing(tx,data.userId,usage,data.size);
    return saved;
  });
  const [object] = await prepareAiObjects('ai-generated', data.userId, data.taskId, [data]);
  return serializableStorage(async tx => {
    await assertAiFileScope(tx, data.userId, data.taskId);
    await assertAiReservation(tx, object.objectKey, data.userId);
    const usage=await checkPersonalQuota(tx,data.userId,data.size,data.size);
    const saved = await tx.aiGeneratedDocument.create({ data: { ...data, ...object, contentBase64: '' }, select });
    await notifyStorageCrossing(tx,data.userId,usage,data.size);
    await tx.personalTaskObjectReservation.delete({ where: { objectKey: object.objectKey } });
    return saved;
  });
}
