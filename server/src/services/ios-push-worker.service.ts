import { prisma } from '../db/prisma.js';
import { iosPushConfigured, sendIosPush } from './ios-apns.service.js';
import { describeAndroidNotification } from './android-notification-actions.service.js';

let busy = false;
export async function dispatchPendingIosPush(): Promise<void> {
  if (busy || !iosPushConfigured()) return;
  busy = true;
  try {
    const now = new Date();
    const stale = new Date(now.getTime() - 3 * 60_000);
    const since = new Date(now.getTime() - 24 * 60 * 60_000);
    const pending = await prisma.systemNotification.findMany({
      where: {
        iosPushDispatchedAt: null, iosPushNextAttemptAt: { lte: now }, createdAt: { gte: since },
        OR: [{ iosPushClaimedAt: null }, { iosPushClaimedAt: { lt: stale } }]
      },
      orderBy: { createdAt: 'asc' }, take: 20
    });
    for (const event of pending) {
      const claimedAt = new Date();
      const claim = await prisma.systemNotification.updateMany({
        where: {
          id: event.id, iosPushDispatchedAt: null, iosPushNextAttemptAt: { lte: now },
          OR: [{ iosPushClaimedAt: null }, { iosPushClaimedAt: { lt: stale } }]
        },
        data: { iosPushClaimedAt: claimedAt, iosPushAttempts: { increment: 1 } }
      });
      if (!claim.count) continue;
      let retry = false;
      try {
        if (!event.readAt && !(await describeAndroidNotification(event)).hide) {
          const devices = await prisma.iosPushDevice.findMany({
            where: {
              userId: event.userId, createdAt: { lte: event.createdAt },
              lastSeenAt: { gte: new Date(Date.now() - 60 * 24 * 60 * 60_000) }
            }
          });
          for (const device of devices) {
            // Revalidate ownership before sending; account switches revoke the old row.
            const current = await prisma.iosPushDevice.findFirst({
              where: { id: device.id, userId: event.userId, token: device.token, environment: device.environment }
            });
            if (!current) continue;
            const result = await sendIosPush(current.token, current.environment, event);
            if (result === 'invalid') await prisma.iosPushDevice.deleteMany({ where: { id: current.id, token: current.token, environment: current.environment } });
            if (result === 'retry') retry = true;
          }
        }
      } catch { retry = true; }
      const where = { id: event.id, iosPushClaimedAt: claimedAt, iosPushDispatchedAt: null };
      if (retry) {
        const delay = Math.min(900, 10 * 2 ** Math.min(event.iosPushAttempts + 1, 6));
        await prisma.systemNotification.updateMany({ where, data: { iosPushClaimedAt: null, iosPushNextAttemptAt: new Date(Date.now() + delay * 1000) } });
      } else {
        await prisma.systemNotification.updateMany({ where, data: { iosPushClaimedAt: null, iosPushDispatchedAt: new Date() } });
      }
    }
  } catch (error) {
    console.warn('[IosPush] worker failure', { errorType: error instanceof Error ? error.name : 'unknown' });
  } finally { busy = false; }
}

export function startIosPushWorker(): void {
  if (!iosPushConfigured()) {
    console.info('[IosPush] APNs credentials not configured; local iOS reminders remain available');
    return;
  }
  setInterval(() => { void dispatchPendingIosPush(); }, 5000).unref();
  setTimeout(() => { void dispatchPendingIosPush(); }, 2000).unref();
}
