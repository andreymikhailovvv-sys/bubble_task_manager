import { prisma } from '../db/prisma.js';
import { taskAccessWhere } from '../lib/task-access.js';
import { Prisma } from '@prisma/client';
import { personalTaskWriteTarget } from '../lib/personal-task-storage-mode.js';
import { createS3TaskAttachment, hydrateTaskAttachment, TaskStorageUnavailableError } from './personal-task-object.service.js';

import { DEFAULT_STORAGE_LIMITS, MIB } from '../lib/personal-storage-policy.js';
import { getPersonalStorageUsage, checkPersonalQuota, notifyStorageCrossing } from './personal-storage-quota.service.js';
export { TaskAttachmentQuotaError, isQuotaError } from './personal-storage-quota.service.js';

type CreateTaskAttachmentInput = {
  name: string;
  mimeType: string;
  size: number;
  contentBase64: string;
};

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
export const TASK_ATTACHMENT_STORAGE_LIMIT_MIB = DEFAULT_STORAGE_LIMITS;
export const taskAttachmentLimitBytes = (plan: string | null | undefined): number =>
  (TASK_ATTACHMENT_STORAGE_LIMIT_MIB[plan as keyof typeof TASK_ATTACHMENT_STORAGE_LIMIT_MIB] ?? TASK_ATTACHMENT_STORAGE_LIMIT_MIB.free) * MIB;

const SUPPORTED_TASK_ATTACHMENT_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain'
]);

const isSupportedByExtension = (fileName: string) => /\.(pdf|docx|xlsx?|png|jpe?g|webp|gif|txt)$/i.test(fileName);

const sanitizeName = (name: string) => name.trim().slice(0, 180);

const ensureTaskAccess = (taskId: string, userId: string) => prisma.task.findFirstOrThrow({
  where: {
    id: taskId,
    AND: [taskAccessWhere(userId)]
  },
  select: { id: true }
});

export const getTaskAttachmentStorage = getPersonalStorageUsage;

export const taskAttachmentService = {
  storage: getTaskAttachmentStorage,
  listOwned: async (userId: string) => {
    const files = await prisma.taskAttachment.findMany({
      where: { userId },
      select: {
        id: true, taskId: true, name: true, mimeType: true, size: true, createdAt: true,
        task: { select: { title: true, parentTask: { select: { title: true, id: true } } } }
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    });
    return files.map(({ task, ...file }) => ({
      ...file, taskTitle: task.title, parentTaskId: task.parentTask?.id ?? null,
      parentTaskTitle: task.parentTask?.title ?? null
    }));
  },
  /** Delete only task attachments owned by the current authenticated user.
   * Single DB operation; no N separate attachment DELETE requests.
   * Does not delete tasks, chat histories or attachments of collaborators.
   */
  removeAllOwned: async (userId: string) => {
    const result = await prisma.taskAttachment.deleteMany({ where: { userId } });
    return { ok: true, deletedCount: result.count };
  },
  removeOwned: async (attachmentId: string, userId: string) => {
    const deleted = await prisma.taskAttachment.deleteMany({ where: { id: attachmentId, userId } });
    if (!deleted.count) throw new Error('Вложение не найдено или недоступно для удаления.');
    return { ok: true };
  },
  list: async (taskId: string, userId: string) => {
    await ensureTaskAccess(taskId, userId);
    return prisma.taskAttachment.findMany({
      where: { taskId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        taskId: true,
        name: true,
        mimeType: true,
        size: true,
        createdAt: true,
        updatedAt: true
      }
    });
  },
  create: async (taskId: string, userId: string, input: CreateTaskAttachmentInput, trustedTelegram = false) => {
    const name = sanitizeName(input.name);
    if (!name) {
      throw new TypeError('Название файла обязательно');
    }

    const mimeType = String(input.mimeType ?? '').trim();
    const isSupportedMime = SUPPORTED_TASK_ATTACHMENT_TYPES.has(mimeType);
    if (!trustedTelegram && !isSupportedMime && !isSupportedByExtension(name)) {
      throw new TypeError('Поддерживаются PDF, DOCX, XLS/XLSX, TXT и изображения (PNG/JPG/WEBP/GIF)');
    }

    const size = Number(input.size);
    if (!Number.isSafeInteger(size) || size < 1 || size > MAX_ATTACHMENT_BYTES) {
      throw new TypeError('Некорректный размер файла (максимум 20MB)');
    }

    const contentBase64 = String(input.contentBase64 ?? '').trim();
    if (!contentBase64) {
      throw new TypeError('Пустое содержимое файла');
    }

    // Validate actual bytes before charging storage. A claimed size or
    // altered MIME header alone cannot bypass the quota.
    if (contentBase64.length > Math.ceil(MAX_ATTACHMENT_BYTES * 4 / 3) + 16 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(contentBase64) ||
        Buffer.byteLength(contentBase64, 'base64') !== size) {
      throw new TypeError('Некорректное содержимое вложения или несовпадение размера файла.');
    }

    const checkQuota = async (tx: Prisma.TransactionClient, ownReservationBytes = 0) => {
      const task = await tx.task.findFirst({
        where: { id: taskId, AND: [taskAccessWhere(userId)] }, select: { id: true }
      });
      if (!task) throw new Error('Задача недоступна');
      const usage = await checkPersonalQuota(tx,userId,size,ownReservationBytes);
      if (ownReservationBytes > 0 || personalTaskWriteTarget(userId)==='database') await notifyStorageCrossing(tx,userId,usage,size);
    };
    const target = personalTaskWriteTarget(userId);
    if (target === 'paused') throw new TaskStorageUnavailableError('Загрузка вложений временно приостановлена.');
    if (target === 's3') return createS3TaskAttachment({
      taskId, userId, name, mimeType: mimeType || 'application/octet-stream', size, contentBase64
    }, checkQuota);

    // Serializable prevents concurrent uploads from exceeding quota.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await prisma.$transaction(async (tx) => {
          await checkQuota(tx);
          return tx.taskAttachment.create({
            data: {
              taskId, userId, name, mimeType: mimeType || 'application/octet-stream',
              size, contentBase64
            },
            select: { id: true, taskId: true, name: true, mimeType: true, size: true, createdAt: true, updatedAt: true }
          });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034' && attempt < 2) continue;
        throw error;
      }
    }
    throw new Error('Не удалось сохранить файл. Повторите попытку.');
  },
  remove: async (taskId: string, attachmentId: string, userId: string) => {
    await ensureTaskAccess(taskId, userId);
    const deleted = await prisma.taskAttachment.deleteMany({ where: { id: attachmentId, taskId } });
    if (deleted.count === 0) {
      throw new Error('Файл не найден');
    }
  },
  getDownloadMetadata: async (taskId: string, attachmentId: string, userId: string) => {
    await ensureTaskAccess(taskId, userId);
    return prisma.taskAttachment.findFirstOrThrow({ where: { id: attachmentId, taskId }, select: { name: true } });
  },
  getContent: async (taskId: string, attachmentId: string, userId: string) => {
    await ensureTaskAccess(taskId, userId);
    const attachment = await prisma.taskAttachment.findFirst({
      where: { id: attachmentId, taskId },
      select: {
        name: true,
        mimeType: true,
        size: true,
        contentBase64: true,
        objectKey: true,
        objectSha256: true
      }
    });
    if (!attachment) {
      throw new Error('Файл не найден');
    }
    const hydrated = await hydrateTaskAttachment(attachment);
    // S3 reads can take longer than DB reads; check membership again before returning bytes.
    if (attachment.objectKey) await ensureTaskAccess(taskId, userId);
    return hydrated;
  },
  listForAi: async (taskId: string, userId: string) => {
    await ensureTaskAccess(taskId, userId);
    const files = await prisma.taskAttachment.findMany({
      where: { taskId },
      orderBy: { createdAt: 'asc' },
      select: {
        name: true,
        mimeType: true,
        size: true,
        contentBase64: true,
        objectKey: true,
        objectSha256: true
      }
    });
    const hydrated = [];
    for (const file of files) hydrated.push(await hydrateTaskAttachment(file));
    return hydrated;
  }
};
