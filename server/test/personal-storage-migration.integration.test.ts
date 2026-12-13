import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/db/prisma.js';
import { controlPersonalMigration, tickPersonalMigration } from '../src/services/personal-storage-migration.service.js';
import { getPersonalStorageAdminStatus } from '../src/services/personal-storage-admin.service.js';
import { drainPersonalTaskCleanup, pendingTaskBytes } from '../src/services/personal-task-object.service.js';
import { readPersonalContent } from '../src/lib/personal-s3.js';

test('legacy migration is opt-in, resumable, checksum verified, non-destructive and safe on deletion', async () => {
  // This suite runs only in the disposable PostgreSQL CI database, sequentially.
  assert.ok(process.env.DATABASE_URL?.includes('economic_ci'));
  const id = 'legacy-copy-v1';
  const owner = await prisma.user.create({ data: { email: 'legacy-copy-'+randomUUID()+'@example.test' } });
  const task = await prisma.task.create({ data: { title: 'Legacy', userId: owner.id } });
  const common = { userId: owner.id, taskId: task.id, size: 3, mimeType: 'text/plain', contentBase64: 'YWJj' };
  const oldTask = await prisma.taskAttachment.create({ data: { ...common, name: 'task.txt' } });
  const oldChat = await prisma.aiConversationAttachment.create({ data: { ...common, messageId: randomUUID(), ordinal: 0, fileName: 'chat.txt' } });
  const oldDoc = await prisma.aiGeneratedDocument.create({ data: { ...common, fileName: 'doc.txt' } });
  const env = {
    WORK_S3_ENDPOINT: 'https://s3.example.test', WORK_S3_BUCKET: 'shared-bucket', WORK_S3_REGION: 'ru-1',
    WORK_S3_ACCESS_KEY: 'work-key', WORK_S3_SECRET_KEY: 'work-secret',
    PERSONAL_S3_ENDPOINT: 'https://s3.example.test', PERSONAL_S3_BUCKET: 'shared-bucket', PERSONAL_S3_REGION: 'ru-1',
    PERSONAL_S3_ACCESS_KEY: 'personal-key', PERSONAL_S3_SECRET_KEY: 'personal-secret',
    PERSONAL_S3_SHARED_CAPACITY_BYTES: '100000000000',
    PERSONAL_STORAGE_WRITE_MODE: 's3', PERSONAL_AI_STORAGE_WRITE_MODE: 'canary'
  };
  const oldEnv = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  const oldFetch = globalThis.fetch;
  const objects = new Map<string, Uint8Array>();
  let puts = 0, corrupt = false, deleteDuringPut: string | null = null;
  let quotaDuringCopy: number | null = null;
  globalThis.fetch = async (input, init) => {
    const url = String(input), method = init?.method ?? 'GET';
    assert.match(url, /^https:\/\/s3\.example\.test\/shared-bucket\/personal\/v1\/(attachments|ai-uploads|ai-generated)\//);
    if (method === 'PUT') {
      puts++;
      if (url.includes('/attachments/')) quotaDuringCopy = await prisma.$transaction(tx => pendingTaskBytes(tx, owner.id));
      objects.set(url, new Uint8Array(init?.body as Uint8Array));
      if (deleteDuringPut) {
        const removeId = deleteDuringPut; deleteDuringPut = null;
        await prisma.taskAttachment.delete({ where: { id: removeId } });
      }
      return new Response(null, { status: 204 });
    }
    if (method === 'GET') return corrupt ? new Response('bad') : objects.has(url) ? new Response(new Uint8Array(objects.get(url)!)) : new Response(null, { status: 404 });
    assert.equal(method, 'DELETE'); objects.delete(url); return new Response(null, { status: 204 });
  };
  try {
    assert.equal((await getPersonalStorageAdminStatus()).migration.status, 'IDLE');
    await tickPersonalMigration();
    assert.equal(puts, 0);
    await assert.rejects(controlPersonalMigration('start', false), /резервную копию/);
    await assert.rejects(controlPersonalMigration('start', true), /для всех пользователей/);
    process.env.PERSONAL_AI_STORAGE_WRITE_MODE = 's3';
    process.env.PERSONAL_S3_SHARED_CAPACITY_BYTES = '1';
    await controlPersonalMigration('start', true);
    await tickPersonalMigration();
    assert.equal((await getPersonalStorageAdminStatus()).migration.status, 'FAILED');
    assert.equal(puts, 0);
    process.env.PERSONAL_S3_SHARED_CAPACITY_BYTES = env.PERSONAL_S3_SHARED_CAPACITY_BYTES;
    await controlPersonalMigration('start', true);
    await tickPersonalMigration();
    const copiedTask = await prisma.taskAttachment.findUniqueOrThrow({ where: { id: oldTask.id } });
    assert.ok(copiedTask.objectKey);
    assert.equal(copiedTask.contentBase64, oldTask.contentBase64);
    assert.equal(copiedTask.updatedAt.getTime(), oldTask.updatedAt.getTime());
    assert.equal(quotaDuringCopy, 0);
    await controlPersonalMigration('pause', false);
    await tickPersonalMigration();
    assert.equal(puts, 1);
    assert.equal((await getPersonalStorageAdminStatus()).migration.status, 'PAUSED');
    await controlPersonalMigration('start', true);
    corrupt = true;
    await tickPersonalMigration();
    const failed = await getPersonalStorageAdminStatus();
    assert.equal(failed.migration.status, 'FAILED');
    assert.equal(failed.migration.lastFileId, oldChat.id);
    assert.equal((await prisma.aiConversationAttachment.findUniqueOrThrow({ where: { id: oldChat.id } })).objectKey, null);
    assert.equal(await readPersonalContent('attachments', copiedTask), 'YWJj');
    await assert.rejects(readPersonalContent('attachments', { ...copiedTask, contentBase64: null }));
    await assert.rejects(readPersonalContent('attachments', { ...copiedTask, contentBase64: 'eHl6' }));
    corrupt = false;
    await prisma.personalTaskObjectReservation.updateMany({ where: { userId: owner.id }, data: { nextAttemptAt: new Date(0) } });
    await drainPersonalTaskCleanup();
    assert.equal(objects.size, 1);
    await controlPersonalMigration('start', true);
    await tickPersonalMigration();
    await tickPersonalMigration();
    await tickPersonalMigration();
    const status = await getPersonalStorageAdminStatus();
    assert.equal(status.migration.status, 'COMPLETE');
    assert.equal(status.migration.copiedCount, 3);
    assert.equal(status.personal.reduce((n, row) => n + row.remainingCount, 0), 0);
    assert.equal(status.personal.reduce((n, row) => n + row.copiedCount, 0), 3);
    assert.equal(status.personal.reduce((n, row) => n + row.copiedBytes, 0), 9);
    const copiedChat = await prisma.aiConversationAttachment.findUniqueOrThrow({ where: { id: oldChat.id } });
    const copiedDoc = await prisma.aiGeneratedDocument.findUniqueOrThrow({ where: { id: oldDoc.id } });
    assert.equal(copiedChat.contentBase64, oldChat.contentBase64);
    assert.equal(copiedDoc.contentBase64, oldDoc.contentBase64);
    assert.equal(copiedDoc.updatedAt.getTime(), oldDoc.updatedAt.getTime());
    assert.equal(await readPersonalContent('ai-uploads', copiedChat), 'YWJj');
    assert.equal(await readPersonalContent('ai-generated', copiedDoc), 'YWJj');
    const before = puts;
    await tickPersonalMigration();
    assert.equal(puts, before);
    // Concurrent deletion during copy must not resurrect the row or leak the object.
    const removed = await prisma.taskAttachment.create({ data: { ...common, name: 'delete-race.txt' } });
    deleteDuringPut = removed.id;
    await controlPersonalMigration('start', true);
    await tickPersonalMigration();
    assert.equal(await prisma.taskAttachment.findUnique({ where: { id: removed.id } }), null);
    await drainPersonalTaskCleanup();
    assert.equal(objects.size, 3);
    await tickPersonalMigration();
    await prisma.user.delete({ where: { id: owner.id } });
    await drainPersonalTaskCleanup();
    assert.equal(objects.size, 0);
    assert.equal(await prisma.personalTaskObjectReservation.count({ where: { userId: owner.id } }), 0);
  } finally {
    globalThis.fetch = oldFetch;
    await prisma.user.deleteMany({ where: { id: owner.id } });
    await prisma.personalTaskObjectReservation.deleteMany({ where: { userId: owner.id } });
    await prisma.personalStorageMigration.deleteMany({ where: { id } });
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
