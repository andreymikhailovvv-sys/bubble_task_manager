/** Global, reversible pause. Existing links, sessions and queue rows are retained. */
export function telegramIntegrationsEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.TELEGRAM_INTEGRATIONS_ENABLED === 'true';
}
