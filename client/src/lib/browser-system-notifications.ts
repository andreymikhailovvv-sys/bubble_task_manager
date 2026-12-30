/**
 * Browser delivery mirrors the existing persisted system-notification feed.
 * No separate notification producer, push subscription or additional AI call.
 * This only works while the website remains open in a background tab.
 */

export type BrowserSystemNotification = {
  id: string;
  content: string;
  readAt?: string | null;
  eventKey?: string;
};

/** Android action-card alerts are redundant in website chats. Preserve every other event. */
export function isWebSystemNotification(notification: Pick<BrowserSystemNotification, 'eventKey'>): boolean {
  return !notification.eventKey?.startsWith('android-ai-proposal:');
}

const SEEN_LIMIT = 150;
const SEEN_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const memorySeen = new Set<string>();
const PRESENCE_TTL_MS = 15_000;
const presencePrefix = (userId: string) => 'btm:planner-visible:' + encodeURIComponent(userId) + ':';

/** One lease per visible workspace tab, regardless of its chosen UI mode.
 * Do not use a single shared boolean: two tabs could overwrite one another.
 * Expiry covers killed tabs; pagehide also handles the back/forward cache. */
export function registerVisiblePlannerWorkspace(userId: string): () => void {
  if(typeof window==='undefined'||typeof document==='undefined'||window.parent!==window)return()=>{};
  const key=presencePrefix(userId)+(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():Math.random().toString(36).slice(2));
  const clear=()=>{try{localStorage.removeItem(key);}catch{}};
  const sync=()=>{if(document.visibilityState!=='visible'){clear();return;}
    try{localStorage.setItem(key,String(Date.now()));}catch{}
  };
  sync();
  const timer=window.setInterval(sync,4000);
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',sync);
  return()=>{window.clearInterval(timer);document.removeEventListener('visibilitychange',sync);
    window.removeEventListener('pagehide',clear);window.removeEventListener('pageshow',sync);clear();};
}

export function hasVisiblePlannerWorkspace(userId:string,storage:Pick<Storage,'length'|'key'|'getItem'|'removeItem'>,now=Date.now()):boolean {
  const prefix=presencePrefix(userId);
  let visible=false;
  try{
    const stale:string[]=[];
    for(let i=0;i<storage.length;i++){
      const key=storage.key(i);if(!key?.startsWith(prefix))continue;
      const timestamp=Number(storage.getItem(key));
      if(Number.isFinite(timestamp)&&timestamp>0&&timestamp<=now&&now-timestamp<PRESENCE_TTL_MS)visible=true;
      else stale.push(key);
    }
    for(const key of stale)storage.removeItem(key);
  }catch{/* Restricted storage: retain the current tab's visibility gate. */}
  return visible;
}
function anotherPlannerWorkspaceVisible(userId:string):boolean{
  try{return hasVisiblePlannerWorkspace(userId,localStorage);}catch{return false;}
}

export function browserNotificationsSupported(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext === true
    && typeof Notification !== 'undefined';
}

export function browserNotificationPermission(): NotificationPermission | 'unsupported' {
  return browserNotificationsSupported() ? Notification.permission : 'unsupported';
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!browserNotificationsSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** A notification is an OS message ONLY when the Planivorych tab is hidden. */
export function shouldShowBrowserNotification(
  notification: BrowserSystemNotification,
  input: { enabled: boolean; pageHidden: boolean; permission: NotificationPermission | 'unsupported'; anotherWorkspaceVisible?: boolean }
): boolean {
  return input.enabled && input.pageHidden && !input.anotherWorkspaceVisible && input.permission === 'granted'
    && !notification.eventKey?.startsWith('nutrition-meal:') && isWebSystemNotification(notification) && notification.readAt == null && Boolean(notification.id?.trim()) && Boolean(notification.content?.trim());
}

const storageKey = (userId: string) => 'btm:browser-system-notifications:seen:' + userId;

function claimNotification(userId: string, id: string): boolean {
  const key = storageKey(userId);
  const memoryKey = userId + ':' + id;
  if (memorySeen.has(memoryKey)) return false;
  const now = Date.now();
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]') as unknown;
    const existing: Array<[string, number]> = Array.isArray(saved)
      ? saved.filter((row): row is [string, number] => Array.isArray(row) &&
          typeof row[0] === 'string' && typeof row[1] === 'number' &&
          now - row[1] < SEEN_TTL_MS && row[1] <= now)
      : [];
    if (existing.some(([seenId]) => seenId === id)) {
      memorySeen.add(memoryKey);
      return false;
    }
    const next = [...existing, [id, now] as [string, number]].slice(-SEEN_LIMIT);
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Incognito/storage disabled: retain at least this tab's in-memory dedupe.
  }
  memorySeen.add(memoryKey);
  return true;
}

export async function showBrowserSystemNotification(
  userId: string,
  notification: BrowserSystemNotification,
  onClick: () => void
): Promise<boolean> {
  if (!shouldShowBrowserNotification(notification, {
    enabled: true,
    pageHidden: typeof document !== 'undefined' && document.visibilityState === 'hidden',
    permission: browserNotificationPermission(),
    anotherWorkspaceVisible: anotherPlannerWorkspaceVisible(userId)
  })) return false;

  const deliver = (): boolean => {
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden' ||
        browserNotificationPermission() !== 'granted' || anotherPlannerWorkspaceVisible(userId)) return false;
    if (!claimNotification(userId, notification.id)) return false;
    try {
      const isMonitoring = notification.eventKey?.startsWith('monitoring:') === true;
      // Legacy monitoring rows may include the entire AI message after line 2.
      // OS notifications must never display that third line or later text.
      const [first, second] = notification.content.split(/\r?\n/);
      const headline = isMonitoring && first?.trim() ? first.trim() : 'Планировыч';
      const body = isMonitoring ? (second?.trim() || '') : notification.content;
      const instance = new Notification(headline, {
        body,
        tag: 'planirovych-system-' + notification.id
      });
      instance.onclick = () => {
        instance.close();
        window.focus();
        onClick();
      };
      return true;
    } catch {
      // Notification constructor can be restricted by browser/OS policy.
      return false;
    }
  };

  // Web Locks serializes claims across different tabs; localStorage remembers
  // deliveries over reloads. Unsupported browsers use the local fallback.
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    try {
      return await navigator.locks.request('planirovych-system-notifications-' + userId, () => deliver());
    } catch {
      return false;
    }
  }
  return deliver();
}
