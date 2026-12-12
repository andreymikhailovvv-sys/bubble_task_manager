import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { personalS3Configuration, personalObjectKey, assertPersonalObjectKey, probePersonalS3, readPersonalContent, deletePersonalObject } from '../src/lib/personal-s3.js';

const env = {
  WORK_S3_ENDPOINT: 'https://s3.example.test', WORK_S3_BUCKET: 'shared-bucket', WORK_S3_REGION: 'ru-1',
  WORK_S3_ACCESS_KEY: 'work-key', WORK_S3_SECRET_KEY: 'work-secret',
  PERSONAL_S3_ENDPOINT: 'https://s3.example.test', PERSONAL_S3_BUCKET: 'shared-bucket', PERSONAL_S3_REGION: 'ru-1',
  PERSONAL_S3_ACCESS_KEY: 'personal-key', PERSONAL_S3_SECRET_KEY: 'personal-secret'
};

test('personal config requires same target and a distinct user; no implicit Work credentials', () => {
  assert.equal(personalS3Configuration(env).status, 'configured');
  assert.equal(personalS3Configuration({ ...env, PERSONAL_S3_BUCKET: 'other-bucket' }).status, 'target_mismatch');
  assert.equal(personalS3Configuration({ ...env, PERSONAL_S3_ACCESS_KEY: 'work-key' }).status, 'shared_credentials');
  assert.equal(personalS3Configuration({ ...env, PERSONAL_S3_SECRET_KEY: '' }).status, 'not_configured');
  assert.equal(personalS3Configuration({ ...env, PERSONAL_S3_ENDPOINT: 'http://s3.example.test' }).config, null);
});

test('personal object operations reject Work, traversal, health and other personal file categories', async () => {
  const key = personalObjectKey('attachments');
  assert.equal(assertPersonalObjectKey(key, 'attachments'), key);
  for (const bad of ['work/v1/org/file', '../work/v1/file', personalObjectKey('health'), personalObjectKey('ai-uploads'), key + '/..', key + '\n']) {
    assert.throws(() => assertPersonalObjectKey(bad, 'attachments'));
    await assert.rejects(deletePersonalObject('attachments', bad), /Invalid personal storage object key/);
  }
  assert.equal(await readPersonalContent('attachments', { size: 3, contentBase64: 'YWJj', objectKey: null, objectSha256: null }), 'YWJj');
  await assert.rejects(readPersonalContent('attachments', { size: 4, contentBase64: 'YWJj', objectKey: null, objectSha256: null }), /Invalid legacy file/);
});

test('probe performs private PUT, GET and DELETE only on its own generated key and verifies content', async () => {
  const original = globalThis.fetch;
  const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  try {
    let bytes = new Uint8Array();
    const calls: { method: string; url: string }[] = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input); const method = init?.method ?? 'GET';
      calls.push({ method, url });
      if (method === 'PUT') bytes = new Uint8Array(init?.body as Uint8Array);
      if (method === 'GET') return new Response(new Uint8Array(bytes));
      return new Response(null, { status: 204 });
    };
    assert.equal((await probePersonalS3()).ok, true);
    assert.deepEqual(calls.map(c => c.method), ['PUT', 'GET', 'DELETE']);
    assert.equal(new Set(calls.map(c => c.url)).size, 1);
    assert.match(calls[0].url, /^https:\/\/s3\.example\.test\/shared-bucket\/personal\/v1\/health\/[a-f0-9-]+$/);
    calls.length = 0;
    globalThis.fetch = async (input, init) => {
      calls.push({ url: String(input), method: init?.method ?? 'GET' });
      if (init?.method === 'GET') return new Response('wrong content');
      return new Response(null, { status: 204 });
    };
    const failed = await probePersonalS3();
    assert.equal(failed.ok, false);
    assert.equal(failed.stage, 'read');
    assert.deepEqual(calls.map(c => c.method), ['PUT', 'GET', 'DELETE']);
  } finally {
    globalThis.fetch = original;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});

test('foundation remains additive and admin-only; AI file rollout is independently gated', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const migration = read('../prisma/migrations/20261212190000_personal_s3_foundation/migration.sql');
  assert.doesNotMatch(migration, /\b(DROP|DELETE|UPDATE|TRUNCATE)\b/i);
  const routes = read('../src/routes/api.ts');
  for (const route of ['/admin/storage/status', '/admin/storage/probe']) {
    const start = routes.indexOf("apiRouter.post('" + route + "'");
    assert.ok(start >= 0);
    assert.match(routes.slice(start, start + 300), /if \(!requireAdminPassword\(req, res\)\) return;/);
  }
  assert.match(read('../src/services/ai-conversation-attachments.service.ts'), /personalAiWriteTarget/);
  assert.match(read('../src/services/word-document.service.ts'), /createGeneratedAiFile/);
  assert.match(read('../src/services/personal-ai-object.service.ts'), /personalAiWriteTarget/);
  assert.match(read('../src/services/personal-storage-admin.service.ts'), /personalTaskWriteSettings/);
  assert.match(read('../../client/src/AdminPage.tsx'), /workView==='storage'/);
});
