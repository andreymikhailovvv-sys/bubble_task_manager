export type PersonalTaskWriteMode = 'database' | 'canary' | 's3' | 'paused';
export function personalTaskWriteSettings(env: NodeJS.ProcessEnv = process.env) {
  const requested = env.PERSONAL_STORAGE_WRITE_MODE?.trim() || 'database';
  const supported = ['database', 'canary', 's3', 'paused'].includes(requested);
  const mode = (supported ? requested : 'database') as PersonalTaskWriteMode;
  const canaryUsers = new Set((env.PERSONAL_STORAGE_CANARY_USER_IDS ?? '').split(',').map(s => s.trim()).filter(Boolean));
  return { mode, canaryUsers, unsupportedWriteMode: !supported };
}
export function personalTaskWriteTarget(userId: string, env: NodeJS.ProcessEnv = process.env): 'database' | 's3' | 'paused' {
  const { mode, canaryUsers } = personalTaskWriteSettings(env);
  if (mode === 'canary') return canaryUsers.has(userId) ? 's3' : 'database';
  return mode;
}
