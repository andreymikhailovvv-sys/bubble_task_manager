import test from 'node:test';
import assert from 'node:assert/strict';
import { qwenPilotEnabledFor, qwenConfig, qwenUsage, transcribeQwenShort, submitQwenFile, queryQwenFile, QWEN_FILE_ASR, QWEN_SHORT_ASR } from '../src/lib/qwen-asr.js';
const config = { apiKey: 'sk-test', workspaceId: 'llm-test' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const mock = (fn: (url: string, init?: RequestInit) => Response) => (async (input: string | URL | Request, init?: RequestInit) => fn(String(input), init)) as typeof fetch;
test('Qwen pilot is opt-in and limited to exact owner ID', () => {
  assert.equal(qwenPilotEnabledFor('owner', {}), false);
  assert.equal(qwenPilotEnabledFor('other', { QWEN_ASR_PILOT_USER_ID: 'owner' }), false);
  assert.equal(qwenPilotEnabledFor('owner', { QWEN_ASR_PILOT_USER_ID: ' owner ' }), true);
  assert.throws(() => qwenConfig({ DASHSCOPE_API_KEY: 'sk-sp-token', DASHSCOPE_WORKSPACE_ID: 'llm-test' }));
  assert.throws(() => qwenConfig({ DASHSCOPE_API_KEY: 'sk-test', DASHSCOPE_WORKSPACE_ID: 'example.com/foo' }));
});
test('International Qwen rates round in millicredits without floats', () => {
  const usage = qwenUsage({ input_tokens: 47, output_tokens: 12, total_tokens: 59, duration: 4 });
  assert.equal(usage.providerCostNanoUsd, 12690n);
  assert.equal(usage.estimatedCreditsMilli, 22);
  assert.equal(usage.durationSeconds, 4);
  assert.throws(() => qwenUsage({ input_tokens: 47, output_tokens: 12, total_tokens: 400 }));
  assert.throws(() => qwenUsage({ duration: 4 }));
  assert.throws(() => qwenUsage({ input_tokens: -1, output_tokens: 12 }));
});
test('Short native audio keeps format and returns actual usage', async () => {
  const result = await transcribeQwenShort(config, { buffer: Buffer.alloc(100), mimeType: 'audio/mp4' }, mock((url, init) => {
    assert.equal(url, 'https://llm-test.ap-southeast-1.maas.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation');
    const req = JSON.parse(String(init?.body));
    assert.equal(req.model, QWEN_SHORT_ASR);
    assert.deepEqual(req.parameters, { format: 'mp4', language_hints: ['ru'] });
    assert.match(req.input.messages[0].content[0].input_audio.data, /^data:audio\/mp4;base64,/);
    assert.equal((init?.headers as Record<string,string>).Authorization, 'Bearer sk-test');
    assert.equal(init?.redirect, 'error');
    return json({ output: { text: 'Привет' }, usage: { input_tokens: 47, output_tokens: 12 } });
  }));
  assert.equal(result.text, 'Привет'); assert.equal(result.usage.estimatedCreditsMilli, 22);
});
test('Short diarization preserves speaker 0 and timestamps', async () => {
  const result = await transcribeQwenShort(config, { buffer: Buffer.alloc(100), mimeType: 'audio/webm', diarize: true }, mock((_, init) => {
    const req = JSON.parse(String(init?.body));
    assert.equal(req.parameters.speaker_diarization_enabled, true);
    assert.equal(req.parameters.language_hints, undefined);
    return json({ output: { sentences: [{ speaker_id: 0, begin_time: 0, end_time: 1000, text: 'Да' }, { speaker_id: 1, begin_time: 1200, end_time: 1500, text: 'Нет' }] }, usage: { input_tokens: 20, output_tokens: 5 } });
  }));
  assert.equal(result.text, 'Да Нет'); assert.equal(result.segments[0].speakerId, '0'); assert.equal(result.segments[1].startMs, 1200);
});
test('Short failures do not retry or pretend usage is free', async () => {
  let calls = 0;
  await assert.rejects(transcribeQwenShort(config, { buffer: Buffer.alloc(100), mimeType: 'audio/wav' }, mock(() => { calls++; return json({ code: 'InvalidApiKey' }, 401); })), /401/);
  assert.equal(calls, 1);
  await assert.rejects(transcribeQwenShort(config, { buffer: Buffer.alloc(100), mimeType: 'audio/wav' }, mock(() => json({ output: { text: 'hello' } }))), /токенов/);
});
test('File submit enables diarization; polling downloads without provider key', async () => {
  const id = await submitQwenFile(config, 'https://objects.example.test/private?signature=opaque', mock((url, init) => {
    assert.match(url, /\/services\/audio\/asr\/transcription$/);
    const req = JSON.parse(String(init?.body));
    assert.equal(req.model, QWEN_FILE_ASR); assert.equal(req.parameters.diarization_enabled, true);
    assert.equal((init?.headers as Record<string,string>)['X-DashScope-Async'], 'enable');
    return json({ output: { task_id: 'task-123' } });
  }));
  assert.equal(id, 'task-123');
  assert.deepEqual(await queryQwenFile(config,id,mock(() => json({ output: { task_status: 'RUNNING' } }))), { status: 'RUNNING' });
  const result = await queryQwenFile(config,id,mock((url, init) => {
    if (url.endsWith('/tasks/task-123')) return json({ output: { task_status: 'SUCCEEDED', results: [{ subtask_status: 'SUCCEEDED', transcription_url: 'https://objects.example.test/result' }] }, usage: { input_tokens: 100, output_tokens: 30, duration: 12 } });
    assert.equal(url,'https://objects.example.test/result'); assert.equal(init?.headers, undefined);
    return json({ transcripts: [{ text: 'Пример', sentences: [{ speaker_id: 0, begin_time: 0, end_time: 800, text: 'Пример' }] }] });
  }));
  assert.equal(result.status, 'SUCCEEDED');
  if (result.status === 'SUCCEEDED') { assert.equal(result.segments[0].speakerId, '0'); assert.equal(result.usage.providerCostNanoUsd, 29100n); }
});
test('Unsafe URL and failed task are rejected before result fetch', async () => {
  await assert.rejects(submitQwenFile(config,'http://example.test/a',mock(() => { throw Error('unexpected'); })), /HTTPS/);
  let calls = 0;
  await assert.rejects(queryQwenFile(config,'task-1',mock(() => { calls++; return json({ output: { task_status: 'FAILED' } }); })), /не обработан/);
  assert.equal(calls, 1);
});
