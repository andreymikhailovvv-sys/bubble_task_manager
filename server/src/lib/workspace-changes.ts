import { randomUUID } from 'node:crypto';
import type { RequestHandler, Response } from 'express';

// Account-scoped invalidation only: no user data or SQL is sent on the stream.
// A reconnect re-reads authoritative state; a new process has a different epoch.
const epoch = randomUUID();
let sequence = 0;
const revisions = new Map<string,string>();
const listeners = new Map<string, Set<() => void>>();
const MAX_REVISIONS = 2000;
export const workspaceRevision = (id: string) => revisions.get(id) ?? epoch + ':0';
export function publishWorkspaceChange(id: string): void {
  if (!id) return;
  revisions.delete(id);
  revisions.set(id, epoch + ':' + (++sequence));
  if (revisions.size > MAX_REVISIONS) revisions.delete(revisions.keys().next().value!);
  for (const listener of [...(listeners.get(id) ?? [])]) {
    try { listener(); } catch { /* a disconnected client must not fail a committed mutation */ }
  }
}
function subscribe(id: string, listener: () => void): (() => void) | null {
  const set = listeners.get(id) ?? new Set<() => void>();
  if (set.size >= 24) return null;
  set.add(listener); listeners.set(id,set);
  return () => { set.delete(listener); if (!set.size) listeners.delete(id); };
}
const noCache = (res:Response) => res.setHeader('Cache-Control','private, no-store');
export const workspaceEvents: RequestHandler = (req,res) => {
  const id = req.user?.id;
  if (!id) {res.sendStatus(401);return;}
  noCache(res);
  let closed = false;
  const send = () => {
    if (!closed && !res.destroyed && !res.writableEnded) {
      // Disconnect a stalled consumer rather than growing a write buffer.
      if (!res.write('event: change\ndata: {}\n\n')) res.end();
    }
  };
  const unsubscribe = subscribe(id,send);
  if (!unsubscribe) {res.sendStatus(429);return;}
  res.setHeader('Content-Type','text/event-stream');
  res.setHeader('X-Accel-Buffering','no');
  res.flushHeaders();
  const heartbeat = setInterval(() => {if (!res.destroyed && !res.writableEnded && !res.write(': heartbeat\n\n')) res.end();},20_000);
  // Periodically reauthenticate, also recovering from missed invalidation after a replica switch.
  const expiry = setTimeout(() => res.end(),300_000);
  const cleanup = () => {if(closed)return;closed=true;clearInterval(heartbeat);clearTimeout(expiry);unsubscribe();};
  res.once('close',cleanup);res.once('finish',cleanup);
  send();
};
// Native clients use an interruptible long request, not repeated expensive profile reads.
// One auth check on reconnect; timeout responses do not trigger data reloads.
export const workspaceChanges: RequestHandler = (req,res) => {
  const id = req.user?.id;
  if (!id) {res.sendStatus(401);return;}
  noCache(res);
  const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : '';
  const reply = () => {if (!res.destroyed && !res.writableEnded) res.json({revision:workspaceRevision(id)});};
  if (cursor !== workspaceRevision(id)) {reply();return;}
  const unsubscribe = subscribe(id,reply);
  if (!unsubscribe) {res.sendStatus(429);return;}
  const timer = setTimeout(reply,50_000);
  const cleanup = () => {clearTimeout(timer);unsubscribe();};
  res.once('close',cleanup);res.once('finish',cleanup);
};

export function affectsWorkspace(method:string, path:string):boolean {
  if (!['POST','PATCH','PUT','DELETE'].includes(method)) return false;
  return /^\/api\/(?:efficiency\/events|planner\/achievements\/focus|training\/(?:basic\/claim|windows\/[^/]+\/claim|lessons\/[^/]+\/complete)|tasks(?:\/[^/]+(?:\/(?:bubble-action|ai-chat|ai-subtasks|collaboration(?:\/members\/[^/]+)?|attachments(?:\/[^/]+)?))?)?|habits(?:\/[^/]+(?:\/(?:complete|uncomplete|finish))?)?|goals(?:\/[^/]+(?:\/(?:adjust|tasks(?:\/[^/]+)?))?)?|notes(?:\/[^/]+)?|user\/(?:profile|settings)|ai-chat|ai-general-chat(?:\/undo)?|ai\/(?:checkup\/generate|audio\/(?:transcribe|speak)|parse-recurrence|task-proposals\/[^/]+\/(?:approve|undo))|android\/notification-analysis)$/.test(path);
}
export const workspaceMutationMiddleware: RequestHandler = (req,res,next) => {
  const id=req.user?.id;
  const path=req.path;
  const relevant=affectsWorkspace(req.method,path);
  // Admin routes verify their password themselves; notify only after success.
  const admin=req.method==='POST' ? /^\/api\/admin\/users\/([^/]+)\/(?:credits|subscription|subscription-allowance|subscription-daily-reset)$/.exec(path) : null;
  if ((id&&relevant)||admin) res.once('finish',()=>{
    if(res.statusCode>=200&&res.statusCode<300) {
      if(id&&relevant) publishWorkspaceChange(id);
      if(admin) publishWorkspaceChange(admin[1]);
    }
  });
  next();
};
