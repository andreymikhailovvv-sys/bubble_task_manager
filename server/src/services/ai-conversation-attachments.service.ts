import { personalAiWriteTarget } from '../lib/personal-ai-storage-mode.js';
import { assertAiFileScope, assertAiReservation, prepareAiObjects } from './personal-ai-object.service.js';
import { serializableStorage, TaskStorageUnavailableError } from './personal-task-object.service.js';
import { prisma } from '../db/prisma.js';
import { taskAccessWhere } from '../lib/task-access.js';
import { Prisma } from '@prisma/client';

export type ConversationUpload = { name: string; mimeType: string; size: number; contentBase64: string };
type UploadScope = { userId: string; messageId?: string; taskId?: string; projectId?: string; chatId?: string };
const MAX_UPLOADS = 8;
const MAX_BYTES = 20 * 1024 * 1024;
export const QUICK_AI_CHAT_ID = 'quick-ai-requests';
export const AI_CHAT_ATTACHMENT_RETENTION_BYTES = 160 * 1024 * 1024;
export function getExpiredAiChatUploadIds(recordsNewestFirst: Array<{ id: string; size: number }>, maxBytes = AI_CHAT_ATTACHMENT_RETENTION_BYTES): string[] {
  let used = 0;
  const expired: string[] = [];
  for (const record of recordsNewestFirst) {
    if (used + record.size <= maxBytes) used += record.size;
    else expired.push(record.id);
  }
  return expired;
}

const isUuid = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const scopedId = (value: unknown) => typeof value === 'string' && value.length > 0 && value.length <= 128;

export function validateConversationUploads(files: ConversationUpload[]): ConversationUpload[] {
  if (!Array.isArray(files) || files.length > MAX_UPLOADS) throw new TypeError('В одно сообщение можно прикрепить не более восьми файлов.');
  return files.map((file) => {
    if (!file || typeof file.name !== 'string' || typeof file.mimeType !== 'string' || typeof file.contentBase64 !== 'string' ||
      file.name.length < 1 || file.name.length > 180 || file.mimeType.length > 128 ||
      !Number.isSafeInteger(file.size) || file.size < 1 || file.size > MAX_BYTES ||
      file.contentBase64.length > Math.ceil(MAX_BYTES * 4 / 3) + 16 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(file.contentBase64)) throw new TypeError('Некорректное вложение или превышен лимит 20 МБ.');
    const bytes = Buffer.from(file.contentBase64, 'base64');
    if (bytes.length !== file.size) throw new TypeError('Размер вложения не совпадает с содержимым.');
    return file;
  });
}

/**
 * Persist after a successful request, before marking it replayable. User and
 * task scoping are never derived from client-provided attachment metadata.
 * Fails closed on storage errors to prevent claiming that a file was saved.
 */
export async function saveConversationUploads(input: UploadScope & { files?: ConversationUpload[] }): Promise<boolean> {
  if (!input.files?.length || !isUuid(input.messageId)) return false;
  const files = validateConversationUploads(input.files);
  const quick = !input.taskId && input.chatId === QUICK_AI_CHAT_ID;
  const projectId = input.taskId || quick ? null : input.projectId!;
  if (input.taskId) {
    const task = await prisma.task.findFirst({ where: { id: input.taskId, AND: [taskAccessWhere(input.userId)] }, select: { id: true } });
    if (!task) throw new Error('Недоступная задача');
  } else if (!quick && (!scopedId(input.projectId) || !scopedId(input.chatId))) {
    // Only the canonical quick dialog may omit a project. Other unscoped chats remain transient.
    return false;
  }
  const target = personalAiWriteTarget(input.userId);
  if (target === 'paused') throw new TaskStorageUnavailableError('Сохранение файлов ИИ временно приостановлено.');
  if (target === 's3') {
    // Retries of the same message do not upload existing ordinals again.
    const existing = await prisma.aiConversationAttachment.findMany({ where: { userId: input.userId, messageId: input.messageId! }, select: { ordinal: true } });
    const present = new Set(existing.map(row => row.ordinal));
    const missing = files.map((file, ordinal) => ({ file, ordinal })).filter(row => !present.has(row.ordinal));
    const objects = await prepareAiObjects('ai-uploads', input.userId, input.taskId, missing.map(row => row.file));
    await serializableStorage(async tx => {
      await assertAiFileScope(tx, input.userId, input.taskId);
      for (let i = 0; i < missing.length; i++) {
        const { file, ordinal } = missing[i], object = objects[i];
        await assertAiReservation(tx, object.objectKey, input.userId);
        const inserted = await tx.aiConversationAttachment.createMany({ data: [{
          userId: input.userId, taskId: input.taskId ?? null,
          projectId, chatId: input.taskId ? null : input.chatId!,
          messageId: input.messageId!, ordinal, fileName: file.name, mimeType: file.mimeType,
          size: file.size, contentBase64: '', ...object
        }], skipDuplicates: true });
        if (inserted.count) await tx.personalTaskObjectReservation.delete({ where: { objectKey: object.objectKey } });
        else await tx.personalTaskObjectReservation.update({ where: { objectKey: object.objectKey }, data: { state: 'CLEANUP', nextAttemptAt: new Date() } });
      }
      const records = await tx.aiConversationAttachment.findMany({ where: { userId: input.userId }, select: { id: true, size: true }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
      const expired = getExpiredAiChatUploadIds(records);
      if (expired.length) await tx.aiConversationAttachment.deleteMany({ where: { userId: input.userId, id: { in: expired } } });
    });
    return true;
  }
  // One 160 MiB budget across all AI chat uploads of this account,
  // separate from permanent task attachments. Keep newest bytes first.
  // Serializable transaction also protects parallel chats from exceeding it.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.aiConversationAttachment.createMany({
          data: files.map((file, ordinal) => ({
            userId: input.userId, taskId: input.taskId ?? null,
            projectId,
            chatId: input.taskId ? null : input.chatId!,
            messageId: input.messageId!, ordinal,
            fileName: file.name, mimeType: file.mimeType, size: file.size,
            contentBase64: file.contentBase64
          })),
          skipDuplicates: true
        });
        // Oldest files are purged first; neither the task storage counter nor
        // previously generated documents is touched.
        const records = await tx.aiConversationAttachment.findMany({
          where: { userId: input.userId },
          select: { id: true, size: true },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
        });
        const expired = getExpiredAiChatUploadIds(records);
        if (expired.length) await tx.aiConversationAttachment.deleteMany({
          where: { userId: input.userId, id: { in: expired } }
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return true;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034' && attempt < 2) continue;
      throw error;
    }
  }
  return false;
}
