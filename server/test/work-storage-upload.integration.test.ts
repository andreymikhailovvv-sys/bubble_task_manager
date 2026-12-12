import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { prisma } from '../src/db/prisma.js';
import { workProjectsRouter } from '../src/routes/business-projects.js';
import { workStorageRouter } from '../src/routes/business-storage.js';
import { workAiRouter } from '../src/routes/business-ai.js';

test('Work binary upload passes the earlier projects router; JSON and tenant guards remain enforced', async () => {
  assert.ok(process.env.DATABASE_URL?.startsWith('postgresql://'));
  const owner = await prisma.user.create({ data: { email: 'work-upload-owner-' + randomUUID() + '@example.test' } });
  const viewer = await prisma.user.create({ data: { email: 'work-upload-viewer-' + randomUUID() + '@example.test' } });
  const org = await prisma.organization.create({ data: {
    name: 'Work storage CI', enabledModules: ['projects', 'storage'], storageQuotaMiB: 10,
    members: { create: [{ userId: owner.id, role: 'OWNER' }, { userId: viewer.id, role: 'VIEWER' }] }
  } });
  const env = {
    WORK_S3_ENDPOINT: 'https://s3.example.test', WORK_S3_BUCKET: 'shared-bucket',
    WORK_S3_REGION: 'ru-1', WORK_S3_ACCESS_KEY: 'work-ci-key', WORK_S3_SECRET_KEY: 'work-ci-secret',
    PERSONAL_S3_BUCKET: 'shared-bucket', PERSONAL_S3_SHARED_CAPACITY_BYTES: '100000000000'
  };
  const oldEnv = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  const originalFetch = globalThis.fetch;
  const objects = new Map<string, Uint8Array>();
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (!url.startsWith('https://s3.example.test/')) return originalFetch(input, init);
    assert.ok(url.startsWith('https://s3.example.test/shared-bucket/work/v1/' + org.id + '/'));
    const method = init?.method ?? 'GET';
    calls.push(method);
    if (method === 'PUT') { objects.set(url, new Uint8Array(init?.body as Uint8Array)); return new Response(null, { status: 204 }); }
    if (method === 'GET') return objects.has(url) ? new Response(new Uint8Array(objects.get(url)!)) : new Response(null, { status: 404 });
    assert.equal(method, 'DELETE');
    objects.delete(url); return new Response(null, { status: 204 });
  };
  const app = express();
  app.use(express.json({limit: '1mb'}));
  // Test-only identity injection. Production uses authSession before the same routers.
  app.use((req, _res, next) => {
    const actor = req.header('x-test-actor');
    if (actor === owner.id || actor === viewer.id) req.user = { id: actor } as typeof req.user;
    next();
  });
  const mount = '/api/business/organizations';
  app.use(mount, workAiRouter);
  app.use(mount, workProjectsRouter);
  app.use(mount, workStorageRouter);
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + mount + '/' + org.id;
    const uploadUrl = base + '/storage/files?' + new URLSearchParams({ name: 'Тест (1).png' });
    const bytes = new Uint8Array([137,80,78,71,13,10,26,10,0,255,1]);
    const binary = (actor?: string) => ({
      method: 'POST', headers: { 'Content-Type': 'application/octet-stream', ...(actor ? {'x-test-actor': actor} : {}) }, body: bytes
    });
    const unauth = await originalFetch(uploadUrl, binary());
    assert.equal(unauth.status, 401);
    const denied = await originalFetch(uploadUrl, binary(viewer.id));
    assert.equal(denied.status, 403);
    const project = await originalFetch(base + '/projects', binary(owner.id));
    assert.equal(project.status, 415);
    assert.equal((await project.json() as {error:string}).error, 'Нужен Content-Type: application/json');
    const assignment = await originalFetch(base + '/assignments', binary(owner.id));
    assert.equal(assignment.status, 415);
    const wrongType = await originalFetch(uploadUrl, { method:'POST', headers:{'Content-Type':'application/json','x-test-actor':owner.id},body:'{}' });
    assert.equal(wrongType.status, 415);
    assert.equal((await wrongType.json() as {error:string}).error, 'Нужен двоичный файл');
    assert.equal(calls.length, 0);
    const uploaded = await originalFetch(uploadUrl, binary(owner.id));
    const result = await uploaded.json() as {file:{id:string;name:string;state:string;sizeBytes:number}};
    assert.equal(uploaded.status, 201, JSON.stringify(result));
    assert.equal(result.file.name, 'Тест (1).png');
    assert.equal(result.file.state, 'READY');
    assert.equal(result.file.sizeBytes, bytes.length);
    assert.deepEqual(calls, ['PUT']);
    const downloaded = await originalFetch(base + '/storage/files/' + result.file.id + '/download', {headers:{'x-test-actor':owner.id}});
    assert.equal(downloaded.status, 200);
    assert.deepEqual(new Uint8Array(await downloaded.arrayBuffer()), bytes);
    const removed = await originalFetch(base + '/storage/files/' + result.file.id, {method:'DELETE',headers:{'x-test-actor':owner.id}});
    assert.equal(removed.status, 200);
    assert.deepEqual(calls, ['PUT','GET','DELETE']);
    assert.equal(objects.size, 0);
    assert.equal(await prisma.organizationStorageFile.count({where:{organizationId:org.id}}), 0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    globalThis.fetch = originalFetch;
    for (const [key,value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await prisma.organization.delete({where:{id:org.id}});
    await prisma.user.deleteMany({where:{id:{in:[owner.id,viewer.id]}}});
  }
});
