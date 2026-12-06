export type IosPushEnvironment = 'development' | 'production';
export const isInstallationId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export function validateIosPushRegistration(value: unknown): value is {
  installationId: string; token: string; environment: IosPushEnvironment; accountId: string;
} {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return isInstallationId(v.installationId)
    && typeof v.token === 'string' && /^(?:[0-9a-f]{2}){16,256}$/i.test(v.token)
    && (v.environment === 'development' || v.environment === 'production')
    && typeof v.accountId === 'string' && v.accountId.length > 0 && v.accountId.length < 200;
}

export function buildIosPushPayload(event: {
  id: string; content: string; taskId: string | null;
}) {
  const payload = {
    aps: { alert: { title: 'Планировыч', body: [...event.content].slice(0, 900).join('') }, sound: 'default' },
    notificationId: event.id,
    taskId: event.taskId ?? ''
  };
  while (Buffer.byteLength(JSON.stringify(payload), 'utf8') > 3900 && payload.aps.alert.body.length) {
    payload.aps.alert.body = [...payload.aps.alert.body].slice(0, -32).join('');
  }
  return payload;
}
