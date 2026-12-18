import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { probeOpenAiProxy } from '../src/lib/openai-proxy-diagnostic.js';

for (const status of [407, 403, 429, 502, 200, 0]) {
  test('OpenAI CONNECT diagnostic: ' + (status || 'timeout'), async () => {
    const server = createServer();
    const seen: string[] = [];
    server.on('connect', (req, socket) => {
      seen.push(req.url ?? '', req.headers['proxy-authorization'] ?? '');
      assert.equal(req.headers.authorization, undefined);
      socket.on('error', () => {});
      if (!status) { socket.resume(); socket.once('end', () => socket.destroy()); return; }
      socket.end('HTTP/1.1 ' + status + ' private-message\r\n\r\n');
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    try {
      const address = server.address();
      assert.ok(address && typeof address !== 'string');
      const url = new URL('http://127.0.0.1:' + address.port);
      const result = await probeOpenAiProxy(url, 'Basic private-token', status ? 1500 : 250);
      assert.deepEqual(seen, ['api.openai.com:443', 'Basic private-token']);
      assert.equal(result.phase, status === 200 ? 'openai_tls' : 'proxy_connect');
      assert.doesNotMatch(JSON.stringify(result), /private/);
      if (status) assert.equal(result.status, status);
      else assert.equal(result.reason, 'timeout');
      if (status === 407) assert.equal(result.reason, 'proxy_auth_required_or_rejected');
      if (status === 200) assert.notEqual(result.reason, 'tls_verified');
    } finally { server.close(); }
  });
}
