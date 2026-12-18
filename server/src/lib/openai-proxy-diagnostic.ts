import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { connect as secureConnect, type TLSSocket } from 'node:tls';
import type { Duplex } from 'node:stream';

type Phase = 'proxy_connection' | 'proxy_connect' | 'openai_tls';
type Result = { phase: Phase; reason: string; status?: number; code?: string };
const target = 'api.openai.com';

function safeCode(error: unknown) {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{2,60}$/.test(code) ? code : undefined;
}

// A separate, bounded CONNECT probe. No model request, API key or user data.
export function probeOpenAiProxy(proxy: URL, token?: string, timeoutMs = 5000): Promise<Result> {
  return new Promise(resolve => {
    let phase: Phase = 'proxy_connection';
    let tunnel: Duplex | undefined;
    let tls: TLSSocket | undefined;
    let done = false;
    const secure = proxy.protocol === 'https:';
    const request = secure ? httpsRequest : httpRequest;
    const authority = target + ':443';
    const req = request(proxy.origin, {
      method: 'CONNECT', path: authority, agent: false,
      headers: { Host: authority, ...(token ? { 'Proxy-Authorization': token } : {}) }
    });
    const timer = setTimeout(() => finish('timeout'), timeoutMs);
    function finish(reason: string, status?: number, error?: unknown) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      tls?.destroy();
      tunnel?.destroy();
      req.destroy();
      resolve({ phase, reason, status, code: safeCode(error) });
    }
    req.on('error', error => finish('connection_error', undefined, error));
    req.once('socket', socket => {
      socket.once(secure ? 'secureConnect' : 'connect', () => { phase = 'proxy_connect'; });
    });
    req.once('connect', (response, socket, head) => {
      if (done) { socket.destroy(); return; }
      tunnel = socket;
      phase = 'proxy_connect';
      const status = response.statusCode;
      if (status !== 200) {
        const reason = status === 407 ? 'proxy_auth_required_or_rejected'
          : status === 403 ? 'proxy_forbidden'
          : status === 429 ? 'proxy_rate_limit'
          : status && status >= 500 ? 'proxy_gateway_error' : 'proxy_connect_rejected';
        finish(reason, status);
        return;
      }
      phase = 'openai_tls';
      socket.on('error', error => finish('tunnel_error', 200, error));
      if (head.length) socket.unshift(head);
      try {
        tls = secureConnect({ socket, servername: target, rejectUnauthorized: true });
        tls.once('secureConnect', () => finish('tls_verified', 200));
        tls.once('error', error => finish('tls_error', 200, error));
        tls.once('close', () => finish('tls_closed', 200));
      } catch (error) { finish('tls_error', 200, error); }
    });
    req.end();
  });
}

export function proxyDiagnostics(proxy: URL, token: string | undefined, partialCredentials: boolean) {
  let nextProbe = 0;
  return () => {
    if (Date.now() < nextProbe) return;
    nextProbe = Date.now() + 60000;
    const credentials = token ? 'configured' : partialCredentials ? 'incomplete' : 'absent';
    void probeOpenAiProxy(proxy, token).then(result => {
      console.info('[AI] OpenAI proxy diagnostic ' + JSON.stringify({
        protocol: proxy.protocol, credentials, ...result
      }));
    }).catch(() => console.warn('[AI] OpenAI proxy diagnostic probe_unavailable'));
  };
}
