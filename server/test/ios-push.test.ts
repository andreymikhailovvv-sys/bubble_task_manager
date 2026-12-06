import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIosPushPayload, validateIosPushRegistration } from '../src/lib/ios-push-payload.js';

test('iOS notification payload stays within APNs limits, with stable event ID', () => {
  const payload = buildIosPushPayload({ id: 'event-1', taskId: 'task-1', content: '🕒'.repeat(5000) });
  assert.equal(payload.notificationId, 'event-1');
  assert.equal(payload.taskId, 'task-1');
  assert.equal(payload.aps.sound, 'default');
  assert.ok(Buffer.byteLength(JSON.stringify(payload), 'utf8') <= 3900);
});

test('APNs registration is restricted to installation UUID, hex token, account and environment', () => {
  const data = { installationId: '2b77f022-4d80-482c-bc95-2214f765f3c1', token: 'ab'.repeat(32), environment: 'development', accountId: 'u1' };
  assert.equal(validateIosPushRegistration(data), true);
  assert.equal(validateIosPushRegistration({ ...data, token: '../invalid' }), false);
  assert.equal(validateIosPushRegistration({ ...data, environment: 'unknown' }), false);
  assert.equal(validateIosPushRegistration({ ...data, accountId: '' }), false);
});
