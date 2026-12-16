export type PlannerWorkspaceMode = 'simple' | 'professional';

// Unknown or legacy values must never prevent access to the default workspace.
export function resolvePlannerWorkspaceMode(value: unknown): PlannerWorkspaceMode {
  return value === 'professional' ? 'professional' : 'simple';
}

// Existing special-purpose links (payment returns, invitations, notification
// deep links, auth callbacks) retain the original router and handlers.
export function isDefaultPlannerLocation(pathname: string, search: string, hash: string): boolean {
  if (pathname !== '/' || hash) return false;
  return Array.from(new URLSearchParams(search).keys()).every(key =>
    key === 'enter' || key === 'openCredits' || key === 'externalAuth' || key === 'yclid' || key === 'gclid' || key === 'fbclid' ||
    key === '_openstat' || key.startsWith('utm_'));
}

// Module navigation must use the authenticated default entry, not /professional
// or a stale copy of the account preference. enter=1 also bypasses the landing.
export const plannerModuleHref = '/?enter=1';
