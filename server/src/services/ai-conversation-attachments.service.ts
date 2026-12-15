import { personalAiWriteTarget } from '../lib/personal-ai-storage-mode.js';
import { assertAiFileScope, assertAiReservation, prepareAiObjects } from './personal-ai-object.service.js';
import { serializableStorage, TaskStorageUnavailableError } from './personal-task-object.service.js';
import { prisma } from '../db/prisma.js';
import { taskAccessWhere } from '../lib/task-access.js';
import { checkPersonalQuota, notifyStorageCrossing } from './personal-storage-quota.service.js';

export type ConversationUpload = { name: string; mimeType: string; size: number; contentBase64: string };
type UploadScope = { userId: string; messageId?: string; taskId?: string; projectId?: string; chatId?: string };
const MAX_UPLOADS = 8;
const MAX_BYTES = 20 * 1024 * 1024;
export const QUICK_AI_CHAT_ID = 'quick-ai-requests';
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
      for (const object of objects) await assertAiReservation(tx,object.objectKey,input.userId);
      const size=missing.reduce((n,row)=>n+row.file.size,0);
      const usage=await checkPersonalQuota(tx,input.userId,size,size);
      let insertedBytes=0;
      for (let i = 0; i < missing.length; i++) {
        const { file, ordinal } = missing[i], object = objects[i];
        await assertAiReservation(tx, object.objectKey, input.userId);
        const inserted = await tx.aiConversationAttachment.createMany({ data: [{
          userId: input.userId, taskId: input.taskId ?? null,
          projectId, chatId: input.taskId ? null : input.chatId!,
          messageId: input.messageId!, ordinal, fileName: file.name, mimeType: file.mimeType,
          size: file.size, contentBase64: '', ...object
        }], skipDuplicates: true });
        if (inserted.count) {
          insertedBytes+=file.size;
          await tx.personalTaskObjectReservation.delete({ where: { objectKey: object.objectKey } });
        }
        else await tx.personalTaskObjectReservation.update({ where: { objectKey: object.objectKey }, data: { state: 'CLEANUP', nextAttemptAt: new Date() } });
      }
      await notifyStorageCrossing(tx,input.userId,usage,insertedBytes);
    });
    return true;
  }
  await serializableStorage(async tx=>{
    await assertAiFileScope(tx,input.userId,input.taskId);
    const existing=await tx.aiConversationAttachment.findMany({where:{userId:input.userId,messageId:input.messageId!},select:{ordinal:true}});
    const present=new Set(existing.map(row=>row.ordinal));
    const missing=files.map((file,ordinal)=>({file,ordinal})).filter(row=>!present.has(row.ordinal));
    if(!missing.length)return;
    const size=missing.reduce((n,row)=>n+row.file.size,0);
    const usage=await checkPersonalQuota(tx,input.userId,size);
    await tx.aiConversationAttachment.createMany({data:missing.map(({file,ordinal})=>({
      userId:input.userId,taskId:input.taskId??null,projectId,chatId:input.taskId?null:input.chatId!,
      messageId:input.messageId!,ordinal,fileName:file.name,mimeType:file.mimeType,size:file.size,contentBase64:file.contentBase64
    }))});
    await notifyStorageCrossing(tx,input.userId,usage,size);
  });
  return true;
}
