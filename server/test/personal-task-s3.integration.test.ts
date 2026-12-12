import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/db/prisma.js';
import { taskAttachmentService, TaskAttachmentQuotaError } from '../src/services/task-attachment.service.js';
import { drainPersonalTaskCleanup } from '../src/services/personal-task-object.service.js';
import { personalTaskWriteTarget } from '../src/lib/personal-task-storage-mode.js';
import { SharedStorageCapacityError } from '../src/lib/shared-storage-capacity.js';

test('mode defaults to database and canary is strictly allowlisted', () => {
  assert.equal(personalTaskWriteTarget('a', {}), 'database');
  assert.equal(personalTaskWriteTarget('a', { PERSONAL_STORAGE_WRITE_MODE: 's3' }), 's3');
  assert.equal(personalTaskWriteTarget('a', { PERSONAL_STORAGE_WRITE_MODE: 'paused' }), 'paused');
  assert.equal(personalTaskWriteTarget('a', { PERSONAL_STORAGE_WRITE_MODE: 'typo' }), 'database');
  const env = { PERSONAL_STORAGE_WRITE_MODE: 'canary', PERSONAL_STORAGE_CANARY_USER_IDS: ' a, b ' };
  assert.equal(personalTaskWriteTarget('a', env), 's3');
  assert.equal(personalTaskWriteTarget('ab', env), 'database');
  assert.equal(personalTaskWriteTarget('a', { PERSONAL_STORAGE_WRITE_MODE: 'canary' }), 'database');
});

test('PostgreSQL + mock S3: canary, old/new reads, quotas, rollback, ambiguous PUT and cascade cleanup', async () => {
  assert.ok(process.env.DATABASE_URL?.startsWith('postgresql://'));
  const owner = await prisma.user.create({ data: { email: 's3-owner-' + randomUUID() + '@example.test' } });
  const other = await prisma.user.create({ data: { email: 's3-other-' + randomUUID() + '@example.test' } });
  const task = await prisma.task.create({ data: { title: 'S3 CI', userId: owner.id } });
  const sub = await prisma.task.create({ data: { title: 'S3 CI subtask', userId: owner.id, parentTaskId: task.id } });
  const env = {
    WORK_S3_ENDPOINT: 'https://s3.example.test', WORK_S3_BUCKET: 'shared-bucket', WORK_S3_REGION: 'ru-1',
    WORK_S3_ACCESS_KEY: 'work-key', WORK_S3_SECRET_KEY: 'work-secret',
    PERSONAL_S3_ENDPOINT: 'https://s3.example.test', PERSONAL_S3_BUCKET: 'shared-bucket', PERSONAL_S3_REGION: 'ru-1',
    PERSONAL_S3_ACCESS_KEY: 'personal-key', PERSONAL_S3_SECRET_KEY: 'personal-secret',
    PERSONAL_STORAGE_WRITE_MODE: 'database', PERSONAL_STORAGE_CANARY_USER_IDS: owner.id,
    PERSONAL_S3_SHARED_CAPACITY_BYTES: '100000000000'
  };
  const oldEnv = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  const oldFetch = globalThis.fetch;
  const objects = new Map<string, Uint8Array>();
  const calls: string[] = [];
  let failPut = false, failDelete = false;
  globalThis.fetch = async (input, init) => {
    const url = String(input); const method = init?.method ?? 'GET';
    assert.ok(url.startsWith('https://s3.example.test/shared-bucket/personal/v1/attachments/'));
    calls.push(method);
    if (method === 'PUT') {
      objects.set(url, new Uint8Array(init?.body as Uint8Array));
      if (failPut) throw new Error('network interrupted after write');
      return new Response(null, { status: 204 });
    }
    if (method === 'GET') return objects.has(url) ? new Response(new Uint8Array(objects.get(url)!)) : new Response(null, { status: 404 });
    if (failDelete) return new Response(null, { status: 503 });
    objects.delete(url); return new Response(null, { status: 204 });
  };
  const payload = { name: 'file.txt', mimeType: 'text/plain', size: 3, contentBase64: 'YWJj' };
  try {
    const legacy = await taskAttachmentService.create(task.id, owner.id, payload);
    assert.equal(calls.length, 0);
    process.env.PERSONAL_STORAGE_WRITE_MODE = 'canary';
    const fresh = await taskAttachmentService.create(sub.id, owner.id, payload);
    assert.deepEqual(calls, ['PUT', 'GET']);
    const stored = await prisma.taskAttachment.findUniqueOrThrow({ where: { id: fresh.id } });
    assert.equal(stored.contentBase64, '');
    assert.ok(stored.objectKey);
    assert.equal(await prisma.personalTaskObjectReservation.count({ where: { userId: owner.id } }), 0);
    assert.equal((await taskAttachmentService.getContent(task.id, legacy.id, owner.id)).contentBase64, payload.contentBase64);
    assert.equal((await taskAttachmentService.getContent(sub.id, fresh.id, owner.id)).contentBase64, payload.contentBase64);
    assert.equal((await taskAttachmentService.listForAi(sub.id, owner.id))[0].contentBase64, payload.contentBase64);
    const before = calls.length;
    await assert.rejects(taskAttachmentService.getContent(sub.id, fresh.id, other.id));
    assert.equal(calls.length, before);
    process.env.PERSONAL_S3_SHARED_CAPACITY_BYTES = '1';
    await assert.rejects(taskAttachmentService.create(task.id, owner.id, payload), SharedStorageCapacityError);
    assert.equal(calls.length, before);
    process.env.PERSONAL_S3_SHARED_CAPACITY_BYTES = env.PERSONAL_S3_SHARED_CAPACITY_BYTES;
    const filler = await prisma.taskAttachment.create({ data: { taskId: task.id, userId: owner.id, name: 'quota-fixture', mimeType: 'text/plain', size: 50 * 1024 * 1024 - 6, contentBase64: 'fixture' } });
    await assert.rejects(taskAttachmentService.create(task.id, owner.id, payload), TaskAttachmentQuotaError);
    await prisma.taskAttachment.delete({ where: { id: filler.id } });
    assert.equal(calls.length, before);
    process.env.PERSONAL_STORAGE_WRITE_MODE = 'database';
    const rollback = await taskAttachmentService.create(task.id, owner.id, payload);
    assert.equal((await prisma.taskAttachment.findUniqueOrThrow({ where: { id: rollback.id } })).objectKey, null);
    assert.equal((await taskAttachmentService.getContent(sub.id, fresh.id, owner.id)).contentBase64, payload.contentBase64);
    process.env.PERSONAL_STORAGE_WRITE_MODE = 's3';
    failPut = true;
    await assert.rejects(taskAttachmentService.create(task.id, owner.id, payload));
    failPut = false;
    assert.equal(await prisma.personalTaskObjectReservation.count({ where: { userId: owner.id, state: 'PENDING' } }), 1);
    // Expire only this test's abandoned reservation.
    await prisma.personalTaskObjectReservation.updateMany({ where: { userId: owner.id }, data: { nextAttemptAt: new Date(0) } });
    await drainPersonalTaskCleanup();
    assert.equal(objects.size, 1);
    // Direct DB cascade must queue the visible S3 file, including account/task cascades.
    await prisma.task.delete({ where: { id: task.id } });
    assert.equal(await prisma.taskAttachment.count({ where: { userId: owner.id } }), 0);
    assert.equal(await prisma.personalTaskObjectReservation.count({ where: { userId: owner.id, state: 'CLEANUP' } }), 1);
    failDelete = true;
    await drainPersonalTaskCleanup();
    assert.equal(objects.size, 1);
    assert.equal(await prisma.personalTaskObjectReservation.count({ where: { userId: owner.id, state: 'CLEANUP' } }), 1);
    failDelete = false;
    await prisma.personalTaskObjectReservation.updateMany({ where: { userId: owner.id }, data: { nextAttemptAt: new Date(0) } });
    await drainPersonalTaskCleanup();
    assert.equal(objects.size, 0);
    assert.equal(await prisma.personalTaskObjectReservation.count({ where: { userId: owner.id } }), 0);
  } finally {
    globalThis.fetch = oldFetch;
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, other.id] } } });
    await prisma.personalTaskObjectReservation.deleteMany({ where: { userId: owner.id } });
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
