import { workspaceEvents, workspaceChanges, workspaceMutationMiddleware } from './lib/workspace-changes.js';
import { telegramIntegrationsEnabled } from './lib/telegram-integrations-enabled.js';
import { marketingRedirect } from './services/marketing-links.service.js';
import { plannerDataLimitError } from './lib/planner-data-limits.js';
import { startPersonalCleanupWorker } from './services/personal-storage-cleanup.service.js';
import { startStorageBackupWorker } from './services/storage-backup.service.js';
import { startPersonalMigrationWorker } from './services/personal-storage-migration.service.js';
import { startPersonalTaskCleanupWorker, TaskStorageUnavailableError } from './services/personal-task-object.service.js';
import { isQuotaError } from './services/personal-storage-quota.service.js';
import { SharedStorageCapacityError } from './lib/shared-storage-capacity.js';
import { SubscriptionAccessError } from './services/subscription-access.service.js';
import { startSubscriptionWelcomeWorker } from './services/subscription-welcome-worker.service.js';
import 'dotenv/config';
import './lib/timestamp-console.js';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRouter } from './routes/api.js';
import {runWorkDirectorySnapshots,WORK_DIRECTORY_REFRESH_MS} from './services/work-directory-snapshots.service.js';
import {runWorkGoogleScheduleSync} from './routes/business-schedule.js';
import { authSession, requireAuth } from './middleware/auth.js';
import { accountMailConfigurationIssues } from './services/account-email.service.js';
import { dispatchOneLegacyVerificationReminder } from './services/legacy-email-outreach.service.js';
import { dispatchOneTelegramEmailVerificationOutreach } from './services/telegram-email-outreach.service.js';
import { passport } from './auth/passport.js';
import { telegramService } from './services/telegram.service.js';
import { dispatchEconomicOperationRepeats } from './services/economic-operation-recurrence.service.js';
import { sendEconomicLoanPaymentReminders } from './services/economic-loan-reminder.service.js';
import { prisma } from './db/prisma.js';
import { reconcilePendingCreditPurchases } from './services/credit-purchase-recovery.service.js';
import { reconcilePendingSubscriptionPurchases } from './services/subscription-purchase-recovery.service.js';
import { createAiCheckup } from './services/ai-checkup-delivery.service.js';
import { taskAccessWhere } from './lib/task-access.js';
import { resolveAiCheckupSchedules } from './lib/ai-checkup-schedules.js';
import { Prisma } from '@prisma/client';
import { telegramUpdateQueue, TelegramUpdateWorker } from './services/telegram-update-queue.service.js';
import { telegramQuickShare } from './services/telegram-quick-share.service.js';
import { telegramAiMonitorWorker } from './services/telegram-ai-monitor-worker.service.js';
import { mailAssistantWorker } from './services/mail-assistant.service.js';
import { deliverMailAiBotNotifications } from './services/mail-assistant-inbox.service.js';
import { deliverTelegramAiBotNotifications } from './services/telegram-ai-inbox.service.js';
import { createPublicSeoPagesMiddleware } from './lib/public-seo-pages.js';
import { startNutritionPlanWorker } from './services/nutrition-plan-worker.service.js';
import { startTaskMonitoringWorker } from './services/task-monitoring-worker.service.js';
import { startAndroidPushWorker } from './services/android-push-worker.service.js';
import { startIosPushWorker } from './services/ios-push-worker.service.js';
import { handleLiveVoiceUpgrade } from './services/ai-live-voice.service.js';
import { performanceHttpMiddleware, startPerformanceDiagnostics, measureBackground } from './lib/performance-diagnostics.js';

const app = express();
// Register first to include auth, API, and failed requests in latency measurements.
app.use(performanceHttpMiddleware);
const port = Number(process.env.PORT ?? 4000);
const requestBodyLimit = process.env.REQUEST_BODY_LIMIT?.trim() || '15mb';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_CORS_ORIGINS = [
  'https://planirovych.ru',
  'https://www.planirovych.ru',
  'https://work.planirovych.ru',
  'https://bubble-task-manager.onrender.com'
];
const URL_ENV_KEYS = ['APP_URL', 'PUBLIC_APP_URL', 'CLIENT_URL', 'CORS_ORIGIN'] as const;
const parseOriginList = (value: string | undefined) => (value ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedCorsOrigins = new Set([
  ...DEFAULT_CORS_ORIGINS,
  ...URL_ENV_KEYS.flatMap((key) => parseOriginList(process.env[key]))
]);

app.use(cors((req, callback) => {
  callback(null, {
    credentials: true,
    origin(originValue, originCallback) {
      if (!originValue || allowedCorsOrigins.has(originValue)) {
        originCallback(null, true);
        return;
      }

      console.warn(`[Auth/CORS] blocked origin=${originValue} method=${req.method} path=${req.originalUrl} host=${req.get('host') ?? 'unknown-host'} allowed=${Array.from(allowedCorsOrigins).join(',')}`);
      originCallback(new Error(`Origin ${originValue} is not allowed by CORS`));
    }
  });
}));
app.use((req, res, next) => {
  if (req.hostname.toLowerCase() === 'work.planirovych.ru') res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
});
// Eight 20 MiB files become ~214 MiB of base64. Only upload endpoints need the larger parser.
const uploadJson = express.json({ limit: '225mb' });
const normalJson = express.json({ limit: requestBodyLimit });
const isUploadRequest=(req:express.Request)=>req.method==='POST' && /^\/api\/(?:ai-chat|ai-general-chat|tasks\/ai-generate|tasks\/[^/]+\/(?:ai-chat|attachments))\/?$/.test(req.path);
app.use((req,res,next)=>isUploadRequest(req)?next():normalJson(req,res,next));
app.use(express.urlencoded({ extended: true, limit: requestBodyLimit }));
app.use(cookieParser());
app.use(passport.initialize());
const authMailIssues = accountMailConfigurationIssues();
if (authMailIssues.length) {
  console.warn('[AuthEmail] transactional mail unavailable; issues=' + authMailIssues.join(',') +
    '; add SMTP_USER and SMTP_PASSWORD to Timeweb backend environment and redeploy.');
} else {
  console.info('[AuthEmail] transactional SMTP settings present (delivery not yet tested).');
}
// Dedicated public navigation route, independent of auth and SPA routing.
app.get('/r/:slug', marketingRedirect);
app.get('/api/features', (_req, res) => res.json({ telegramIntegrations: telegramIntegrationsEnabled() }));
app.use(authSession);
app.get('/api/workspace/events', requireAuth, workspaceEvents);
app.get('/api/workspace/changes', requireAuth, workspaceChanges);
app.use(workspaceMutationMiddleware);
app.use((req,res,next)=>isUploadRequest(req)?requireAuth(req,res,()=>uploadJson(req,res,next)):next());
app.use('/api', (req, res, next) => {
  if (telegramIntegrationsEnabled()) { next(); return; }
  if (req.path === '/telegram/webhook' || req.path === '/telegram-relay') {
    // Acknowledge paused webhook traffic without enqueueing it or triggering retries.
    res.status(200).json({ ok: true }); return;
  }
  if (/^\/(?:telegram-user-client(?:\/|$)|telegram\/link-token(?:\/|$)|telegram-bot-api-relay(?:\/|$))/.test(req.path)) {
    res.status(503).json({ code: 'TELEGRAM_PAUSED', error: 'Интеграции Telegram временно отключены.' }); return;
  }
  next();
});
app.use('/api', apiRouter);

app.use('/api', (error: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const plannerLimit=plannerDataLimitError(error);
  if(plannerLimit){const {status,...payload}=plannerLimit;res.status(status).json(payload);return;}
  if(typeof error==='object'&&error!==null&&'type' in error&&error.type==='entity.too.large'){
    res.status(413).json({code:'REQUEST_TOO_LARGE',error:'Запрос слишком большой.'});return;
  }
  if (isQuotaError(error)) { res.status(413).json({error:error.message,code:error.code,usedBytes:error.usedBytes,limitBytes:error.limitBytes}); return; }
  if (error instanceof TaskStorageUnavailableError || error instanceof SharedStorageCapacityError) {
    res.status(error instanceof SharedStorageCapacityError ? 409 : 503).json({ error: error.message }); return;
  }
  if (error instanceof SubscriptionAccessError) { res.status(403).json({error:error.message,code:error.code,requiredPlan:error.requiredPlan}); return; }
  if (error instanceof Error && error.message.includes('BTM_GUEST_CREATION_LIMIT')) {
    res.status(403).json({ code: 'GUEST_CREATION_LIMIT', error: 'Достигнут лимит пробного режима. Войдите или подтвердите почту, чтобы продолжить.' }); return;
  }
  const errorCode = typeof error === 'object' && error !== null && 'code' in error
    ? String(error.code)
    : '';
  const status = errorCode === 'P2025' ? 404 : 500;
  const message = status === 404
    ? 'Запрошенный объект не найден или уже изменён'
    : 'Не удалось выполнить запрос. Попробуйте ещё раз';

  console.error(`[API] ${req.method} ${req.originalUrl} failed`, error);
  res.status(status).json({ error: message });
});

const clientDist = process.env.CLIENT_DIST_PATH
  ? path.resolve(__dirname, process.env.CLIENT_DIST_PATH)
  : path.resolve(__dirname, '../../client/dist');

// Serve public HTML landing pages before the SPA fallback (static uses index:false).
app.use(createPublicSeoPagesMiddleware(clientDist));

// HTML must be revalidated after each Timeweb deployment. Bundled JS/CSS
// filenames carry content hashes and may keep their ordinary static caching.
// Route-specific HTML avoids loading main.tsx, workspace stores, animations or chat modules.
app.get(['/nutrition', '/nutrition/'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, must-revalidate');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.sendFile(path.join(clientDist, 'nutrition.html'));
});

app.get(['/economic', '/economic/'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, must-revalidate');
  res.sendFile(path.join(clientDist, 'economic.html'));
});

app.get(['/android-mascot', '/android-mascot/'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, must-revalidate');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.sendFile(path.join(clientDist, 'android-mascot.html'));
});

app.get('/auth/email', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, must-revalidate');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.sendFile(path.join(clientDist, 'auth-email.html'));
});

app.use(express.static(clientDist, {
  index: false,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-store, must-revalidate');
  }
}));
app.get('*', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, must-revalidate');
  // Separate Work entry excludes the personal app, its task stores and Mini App
  // from the initial login page. The existing personal HTML remains unchanged.
  res.sendFile(path.join(clientDist, req.hostname.toLowerCase() === 'work.planirovych.ru' ? 'work.html' : 'index.html'));
});


// Payment confirmation may arrive while the customer has closed the page.
// Background recovery is deliberately independent of user requests and webhooks.
let paymentRecoveryRunning = false;
const runPaymentRecovery = async () => {
  if (paymentRecoveryRunning) return;
  paymentRecoveryRunning = true;
  try {
    const result = await measureBackground('payments.recovery', async () => {
      const packs = await reconcilePendingCreditPurchases();
      const subscriptions = await reconcilePendingSubscriptionPurchases();
      return { scanned: packs.scanned + subscriptions.scanned, confirmed: packs.confirmed + subscriptions.confirmed, failed: packs.failed + subscriptions.failed };
    });
    if (result.scanned) console.info('[Payments] pending purchase recovery cycle', result);
  } catch (error) {
    console.error('[Payments] pending purchase recovery cycle failed', {
      name: error instanceof Error ? error.name : 'UnknownError'
    });
  } finally {
    paymentRecoveryRunning = false;
  }
};
setTimeout(() => { void runPaymentRecovery(); }, 15_000).unref();
setInterval(() => { void runPaymentRecovery(); }, 60_000).unref();

// Durable, once-per-month per loan; respects the owner's local calendar day.
let economicReminderRunning = false;
const runEconomicReminders = async () => {
  if (economicReminderRunning) return;
  economicReminderRunning = true;
  try { await measureBackground('economic.loan_reminders', () => sendEconomicLoanPaymentReminders()); }
  catch (err) { console.error('[Economic] reminder scheduler failed', err); }
  finally { economicReminderRunning = false; }
};
setTimeout(runEconomicReminders, 15_000).unref();
setInterval(runEconomicReminders, 60_000).unref();
const runOperationRepeats = () => { void measureBackground('economic.operation_repeats', () => dispatchEconomicOperationRepeats()).catch(err => console.error('[Economic] operation repeat scheduler failed', err)); };
setTimeout(runOperationRepeats, 20_000).unref();
setInterval(runOperationRepeats, 60_000).unref();

const telegramPollIntervalMs = Number(process.env.TELEGRAM_POLL_INTERVAL_MS ?? 60_000);
setInterval(() => {
  measureBackground('planner.scheduled_notifications', () => telegramService.notifyShiningTasks()).catch((error) => {
    console.error('[Notifications] notifyShiningTasks failed', error);
  });
}, telegramPollIntervalMs).unref();

// Event-driven queue: each monitored task owns an absolute persisted deadline.
// A lightweight safety tick watches the queue, never scans all overdue tasks.
startTaskMonitoringWorker();
startNutritionPlanWorker();
startAndroidPushWorker();
startIosPushWorker();
startSubscriptionWelcomeWorker();
startPersonalTaskCleanupWorker();
startPersonalMigrationWorker();
startStorageBackupWorker();
startPersonalCleanupWorker();

const CHECKUP_POLL_INTERVAL_MS = Number(process.env.AI_CHECKUP_POLL_INTERVAL_MS ?? 60_000);
const formatLocalCheckupSlot = (date: Date, timeZone: string) => {
  const format = (targetTimeZone: string) => new Intl.DateTimeFormat('en-CA', {
    timeZone: targetTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(timeZone);
  } catch {
    parts = format('Europe/Moscow');
  }
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour');
  const minute = get('minute');
  return { dateKey: `${year}-${month}-${day}`, time: `${hour}:${minute}` };
};

setInterval(() => {
  void measureBackground('ai.checkup_scheduler', async () => {
    const now = new Date();
    const users = await prisma.user.findMany({
      where: { morningAiCheckupEnabled: true },
      select: { id: true, timeZone: true, morningAiCheckupTime: true, lastMorningAiCheckupDate: true, aiCheckupSchedules: true }
    });

    for (const user of users) {
      const timeZone = user.timeZone || 'Europe/Moscow';
      const local = formatLocalCheckupSlot(now, timeZone);
      const schedules = resolveAiCheckupSchedules(user.aiCheckupSchedules, user.morningAiCheckupTime);
      for (const schedule of schedules) {
        if (schedule.time !== local.time) continue;
        // Preserve the legacy one-per-day claim for users whose settings have
        // not yet migrated to the multi-checkup editor.
        if (schedule.id === 'legacy' && user.lastMorningAiCheckupDate === local.dateKey) continue;
        try {
          await prisma.aiCheckupRun.create({
            data: { userId: user.id, scheduleId: schedule.id, dateKey: local.dateKey }
          });
        } catch (error) {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') continue;
          throw error;
        }
        try {
          // Skip scheduled reports without active tasks on the user's local calendar day.
          const candidates = await prisma.task.findMany({
            where: { AND: [taskAccessWhere(user.id)], taskType: 'TASK', status: { not: 'DONE' },
              dueDate: { gte: new Date(now.getTime() - 36 * 60 * 60_000), lt: new Date(now.getTime() + 36 * 60 * 60_000) } },
            select: { dueDate: true }
          });
          if (!candidates.some(task => task.dueDate && formatLocalCheckupSlot(task.dueDate, timeZone).dateKey === local.dateKey)) continue;
          await createAiCheckup({
            userId: user.id,
            requestId: 'daily-checkup:' + local.dateKey + ':' + schedule.id,
            instructions: schedule.instructions,
            sendTelegram: true
          });
        } catch (error) {
          // Retain the unique claim if generation fails. An automatic retry
          // in the same minute could otherwise duplicate paid AI requests.
          console.error(`[AI] scheduled checkup failed for userId=${user.id} scheduleId=${schedule.id}`, error);
        }
      }
    }
  }).catch((error) => {
    console.error('[AI] daily checkup failed', error);
  });
}, CHECKUP_POLL_INTERVAL_MS).unref();

const httpServer = app.listen(port, '0.0.0.0', () => {
  console.log(`Server started on http://0.0.0.0:${port}`);
});
startPerformanceDiagnostics();

httpServer.on('upgrade', (request, socket, head) => {
  // A one-time authenticated ticket is required. Do not expose a generic
  // WebSocket proxy or accept untrusted paths.
  if (!handleLiveVoiceUpgrade(request, socket, head)) socket.destroy();
});

if (telegramIntegrationsEnabled()) {
const telegramUpdateWorker = new TelegramUpdateWorker(
  telegramUpdateQueue,
  (payload) => telegramService.processWebhookUpdate(payload as Parameters<typeof telegramService.processWebhookUpdate>[0])
);
const runTelegramWorker = () => measureBackground('telegram.update_queue', () => telegramUpdateWorker.drain()).catch((error) => {
  console.error('[TelegramWorker] polling failed', error);
});
telegramUpdateQueue.recoverStaleJobs()
  .then((count) => {
    if (count > 0) console.info(`[TelegramWorker] recovered jobs=${count}`);
    return runTelegramWorker();
  })
  .catch((error) => console.error('[TelegramWorker] recovery failed', error));
setInterval(runTelegramWorker, Number(process.env.TELEGRAM_WORKER_POLL_INTERVAL_MS ?? 1_000)).unref();

}

// One-time legacy account email reminder, snapshotted by the additive
// migration. One attempt every 15s, idempotently claimed in PostgreSQL.
// No re-send after an uncertain SMTP result, even across server replicas.
const runLegacyEmailReminder = () =>
  measureBackground('auth_email.legacy_outreach', () => dispatchOneLegacyVerificationReminder())
    .catch(() => console.warn('[AuthEmail] legacy reminder worker iteration failed'));
setTimeout(runLegacyEmailReminder, 18_000).unref();
setInterval(runLegacyEmailReminder, 15_000).unref();

// One-time Telegram reminder for users without a verified email. The migration
// snapshots recipients once. PostgreSQL atomically claims each recipient;
// even multiple replicas/restarts cannot send a duplicate.
// One user is processed per tick, without any recurring re-enrolment.
if (telegramIntegrationsEnabled()) {
const runTelegramEmailOutreach = () =>
  measureBackground('telegram.email_verification_outreach',
    () => dispatchOneTelegramEmailVerificationOutreach())
    .catch(() => console.warn('[TelegramEmailOutreach] worker iteration failed'));
setTimeout(runTelegramEmailOutreach, 25_000).unref();
setInterval(runTelegramEmailOutreach, 15_000).unref();

// Durable personal-Telegram quick-share worker. Jobs survive closing the web
// window and container restarts; per-recipient audit makes delivery at-most-once.
const runTelegramQuickShare = () => measureBackground('telegram.quick_share', () => telegramQuickShare.drain()).catch(() => {
  console.warn('[TelegramQuickShare] queue poll failed');
});
setTimeout(runTelegramQuickShare, 3_000).unref();
setInterval(runTelegramQuickShare, 2_500).unref();

// Database-leased chat monitoring: at most one worker owns a chat at a time,
// even when the application runs in multiple replicas. Disabled by default
// per chat; no environment variable or separate Telegram connection required.
const runTelegramAiMonitor = () => measureBackground('telegram.ai_monitor', () => telegramAiMonitorWorker.drain()).catch(() => {
  console.warn('[TelegramMonitor] scheduler iteration failed');
});
setTimeout(runTelegramAiMonitor, 8_000).unref();
setInterval(runTelegramAiMonitor, 10_000).unref();

// Durable outgoing summaries to the linked Telegram bot, distinct from
// monitored peers. Each event is claimed at most once across replicas.
const sendTelegramAssistantInbox = () => measureBackground('telegram.ai_inbox_delivery', () => deliverTelegramAiBotNotifications()).catch(() => {
  console.warn('[TelegramAIInbox] delivery iteration failed');
});
setTimeout(sendTelegramAssistantInbox, 10_000).unref();
setInterval(sendTelegramAssistantInbox, 20_000).unref();

}

// Database-leased, consent-only email monitoring. No separate process required.
const runEmailMonitor = () => measureBackground('mail.monitor', () => mailAssistantWorker.drain()).catch(() => console.warn('[MailAssistant] monitoring failed'));
setTimeout(runEmailMonitor, 12_000).unref();
setInterval(runEmailMonitor, 15_000).unref();
const runMailBot = () => measureBackground('mail.bot_delivery', () => deliverMailAiBotNotifications()).catch(() => console.warn('[MailAssistant] notification delivery failed'));
if (telegramIntegrationsEnabled()) {
  setTimeout(runMailBot, 18_000).unref();
  setInterval(runMailBot, 20_000).unref();
}

const runGoogleSchedule=()=>{void runWorkGoogleScheduleSync().catch(()=>console.warn('[Work] Google schedule sync failed'));};
setTimeout(runGoogleSchedule,15000).unref();
setInterval(runGoogleSchedule,15000).unref();

const runWorkDirectory=()=>{void runWorkDirectorySnapshots().catch(()=>console.warn('[Work] directory snapshots failed'));};
setTimeout(runWorkDirectory,20000).unref();
setInterval(runWorkDirectory,WORK_DIRECTORY_REFRESH_MS).unref();
