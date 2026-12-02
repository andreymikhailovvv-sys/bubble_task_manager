import assert from 'node:assert/strict';
import test from 'node:test';
import { Response, FormData } from 'undici';
import { createOpenAiImageFileTransport } from '../src/services/openai-image-file-transport.service.js';
import type { openAiFetch } from '../src/lib/openai-fetch.js';

const a = Buffer.alloc(4735230, 1);
const b = Buffer.alloc(3664284, 2);
const payload = { model: 'gpt-6-luna', input: [
  { role: 'user', content: 'Замени электрокар на 2 фото, электрокаром с 1 фото.' },
  { role: 'user', content: [
    { type: 'input_image', detail: 'auto', image_url: 'data:image/jpeg;base64,' + a.toString('base64') },
    { type: 'input_image', detail: 'auto', image_url: 'data:image/jpeg;base64,' + b.toString('base64') }
  ] }
], tools: [{ type: 'function', name: 'generate_image' }] };
const headers = { Authorization: 'Bearer test', 'Content-Type': 'application/json' };

test('production-size pair: input 400 retries once with private file IDs; preserves full context and bytes', async () => {
  const calls: string[] = [];
  const counted: unknown[] = [];
  const fetcher: typeof openAiFetch = async (url, init) => {
    calls.push(String(init?.method) + ' ' + String(url));
    if (String(url).endsWith('/input_tokens')) {
      const body = JSON.parse(String(init?.body));
      counted.push(body);
      if (counted.length === 1) return new Response(JSON.stringify({ error: { code: 'invalid_value', param: 'input' } }), { status: 400 });
      return new Response(JSON.stringify({ input_tokens: 123 }));
    }
    if (init?.method === 'DELETE') return new Response('{}');
    assert.ok(init?.body instanceof FormData);
    assert.equal(init.body.get('purpose'), 'vision');
    assert.equal(init.body.get('expires_after[seconds]'), '3600');
    const file = init.body.get('file');
    assert.ok(file && typeof file !== 'string');
    const bytes = Buffer.from(await file.arrayBuffer());
    const idx = bytes.length === a.length ? 1 : 2;
    assert.ok(bytes.equals(idx === 1 ? a : b));
    return new Response(JSON.stringify({ id: 'file-image-' + idx }));
  };
  const transport = createOpenAiImageFileTransport('test', fetcher);
  try {
    const result = await transport.count(payload, headers);
    assert.equal(result.response.status, 200);
    assert.deepEqual(await result.response.json(), { input_tokens: 123 });
    assert.deepEqual(result.providerInput, [payload.input[0], { role: 'user', content: [
      { type: 'input_image', detail: 'auto', file_id: 'file-image-1' },
      { type: 'input_image', detail: 'auto', file_id: 'file-image-2' }
    ] }]);
    assert.deepEqual(counted[1], { ...payload, input: result.providerInput });
    assert.equal(calls.filter(x => x.endsWith('/files')).length, 2);
    // Subsequent tool rounds in the same scope reuse the exact same IDs.
    const next = await transport.count(payload, headers);
    assert.deepEqual(next.providerInput, result.providerInput);
    assert.equal(calls.filter(x => x.endsWith('/files')).length, 2);
  } finally { await transport.dispose(); }
  assert.equal(calls.filter(x => x.startsWith('DELETE ')).length, 2);
});

test('ordinary successful vision preflight and non-input errors do not upload files', async () => {
  for (const status of [200, 400]) {
    let calls = 0;
    const transport = createOpenAiImageFileTransport('test', async () => {
      calls++;
      return new Response(JSON.stringify(status === 200 ? { input_tokens: 123 } : { error: { param: 'tools' } }), { status });
    });
    try {
      const result = await transport.count(payload, headers);
      assert.equal(result.response.status, status);
      assert.equal(result.providerInput, payload.input);
    } finally { await transport.dispose(); }
    assert.equal(calls, 1);
  }
});

test('cleanup after a partial upload failure; no paid response or further preflight', async () => {
  let uploads = 0, deletes = 0, counts = 0;
  const transport = createOpenAiImageFileTransport('test', async (url, init) => {
    if (String(url).endsWith('/input_tokens')) {
      counts++;
      return new Response(JSON.stringify({ error: { param: 'input' } }), { status: 400 });
    }
    if (init?.method === 'DELETE') { deletes++; return new Response('{}'); }
    uploads++;
    return uploads === 1 ? new Response(JSON.stringify({ id: 'file-partial' })) : new Response('{}', { status: 403 });
  });
  try {
    await assert.rejects(transport.count(payload, headers), /HTTP 403/);
  } finally { await transport.dispose(); }
  assert.equal(deletes, 1);
  assert.equal(counts, 1);
});

test('second rejected token count stops, not an infinite retry', async () => {
  let counts = 0, uploads = 0;
  const transport = createOpenAiImageFileTransport('test', async (url, init) => {
    if (String(url).endsWith('/input_tokens')) {
      counts++;
      return new Response(JSON.stringify({ error: { param: 'input' } }), { status: 400 });
    }
    if (init?.method === 'DELETE') return new Response('{}');
    return new Response(JSON.stringify({ id: 'file-test-' + (++uploads) }));
  });
  try {
    const result = await transport.count(payload, headers);
    assert.equal(result.response.status, 400);
    assert.equal(counts, 2);
    assert.equal(uploads, 2);
  } finally { await transport.dispose(); }
});
