import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import { connect } from 'node:http2';
import { buildIosPushPayload, type IosPushEnvironment } from '../lib/ios-push-payload.js';

type Config = { team: string; keyId: string; key: KeyObject; topic: string };
let cached: Config | undefined;
let provider: { config: Config; token: string; issued: number } | undefined;

function configuration(): Config | undefined {
  if (cached) return cached;
  const team = process.env.APNS_TEAM_ID?.trim();
  const keyId = process.env.APNS_KEY_ID?.trim();
  const raw = process.env.APNS_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  const topic = process.env.APNS_TOPIC?.trim() || 'ru.planirovych.iosdemo';
  if (!team || !keyId || !raw || !/^[A-Z0-9]{10}$/.test(team) || !/^[A-Z0-9]{10}$/.test(keyId)) return;
  try {
    const key = createPrivateKey(raw);
    if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') return;
    cached = { team, keyId, key, topic };
    return cached;
  } catch { return; }
}

export function iosPushConfigured(): boolean { return Boolean(configuration()); }

function providerToken(config: Config): string {
  const issued = Math.floor(Date.now() / 1000);
  if (provider?.config === config && issued - provider.issued < 45 * 60) return provider.token;
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const input = encode({ alg: 'ES256', kid: config.keyId }) + '.' + encode({ iss: config.team, iat: issued });
  const token = input + '.' + sign('sha256', Buffer.from(input), { key: config.key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  provider = { config, token, issued };
  return token;
}

export async function sendIosPush(token: string, environment: string, event: {
  id: string; content: string; taskId: string | null;
}): Promise<'sent' | 'invalid' | 'retry'> {
  const config = configuration();
  if (!config || !/^(?:[0-9a-f]{2}){16,256}$/i.test(token)) return 'retry';
  if (environment !== 'development' && environment !== 'production') return 'invalid';
  const host = (environment as IosPushEnvironment) === 'development' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com';
  return new Promise(resolve => {
    const client = connect(host);
    let settled = false;
    const finish = (result: 'sent' | 'invalid' | 'retry') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      client.destroy();
      resolve(result);
    };
    const timer = setTimeout(() => finish('retry'), 8000);
    client.on('error', () => finish('retry'));
    try {
      const request = client.request({
        ':method': 'POST', ':path': '/3/device/' + token,
        authorization: 'bearer ' + providerToken(config),
        'apns-topic': config.topic, 'apns-push-type': 'alert', 'apns-priority': '10',
        'apns-expiration': String(Math.floor(Date.now() / 1000) + 3600),
        'apns-collapse-id': event.id.slice(0, 64),
        'content-type': 'application/json'
      });
      let status = 0, body = '';
      request.on('response', headers => { status = Number(headers[':status'] ?? 0); });
      request.setEncoding('utf8');
      request.on('data', chunk => { if (body.length < 4096) body += chunk; });
      request.on('error', () => finish('retry'));
      request.on('end', () => {
        let reason = '';
        try { reason = JSON.parse(body).reason ?? ''; } catch { /* APNs success has no body */ }
        if (status === 200) finish('sent');
        else if (status === 410 || (status === 400 && reason === 'BadDeviceToken')) finish('invalid');
        else finish('retry');
      });
      request.end(JSON.stringify(buildIosPushPayload(event)));
    } catch { finish('retry'); }
  });
}
