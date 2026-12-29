import { acceptDeviceResult } from '../services/android-device-tools.service.js';
import { analyzeNotifications, validBatch, models as notificationModels } from '../services/android-notifications.service.js';
import { createMarketingLink, getMarketingAnalytics } from '../services/marketing-links.service.js';
import { getDatabaseMonitoring } from '../services/database-monitoring.service.js';
import { validatePlannerAiText } from '../lib/planner-data-limits.js';
import { listPersonalFiles, deletePersonalFiles, getPersonalQuickFileContext } from '../services/personal-file-manager.service.js';
import { getStoragePolicyAdmin, updateStoragePolicyAdmin } from '../services/personal-storage-policy-admin.service.js';
import { getCleanupStatus, controlCleanup, CleanupControlError } from '../services/personal-storage-cleanup.service.js';
import { getStorageBackupStatus, controlStorageBackup, configureIncrementalBackup, StorageBackupControlError } from '../services/storage-backup.service.js';
import { controlPersonalMigration, MigrationControlError } from '../services/personal-storage-migration.service.js';
import { hydrateAiFile } from '../services/personal-ai-object.service.js';
import { getPersonalStorageAdminStatus } from '../services/personal-storage-admin.service.js';
import { probePersonalS3 } from '../lib/personal-s3.js';
import { plannerGoalsService } from '../services/planner-goals.service.js';
import { getAssistantSettingsProposal, applyAssistantSettingsProposal } from '../services/assistant-settings-proposal.service.js';
import { getMascotWardrobe, equipMascotSkin } from '../services/mascot-wardrobe.service.js';
import { requireSubscriptionFeature, SubscriptionAccessError, type PremiumFeature } from '../services/subscription-access.service.js';
import { setAdminSubscription, setAdminSubscriptionAllowance, resetAdminDailySubscriptionLimit, AdminSubscriptionError } from '../services/admin-subscription.service.js';
import { getSubscriptionPlanByKey as getLimitPlan } from '../config/subscription-plans.js';
import { createLiveVoiceTicket } from '../services/ai-live-voice.service.js';
import { mergeChatProjectSnapshots, canonicalizeTelegramAssistantProjects, canonicalizeMailAssistantProjects } from '../lib/ai-chat-project-sync.js';
import { aiAssistantService } from '../services/ai-assistant.service.js';
import { transcribeWebAudio, readMessageAloud, WebAudioError } from '../services/ai-web-audio.service.js';
import { createAiCheckup } from '../services/ai-checkup-delivery.service.js';
import { resolveAiCheckupSchedules, validateAiCheckupSchedules } from '../lib/ai-checkup-schedules.js';
import { getTaskProposal, applyTaskProposal, rejectTaskProposal, undoTaskProposal, editTaskProposal, taskChipOptions } from '../services/ai-task-proposal.service.js';
import { Router, type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import {getPlannerStrike} from '../services/planner-strike.service.js';
import {getPlannerAchievements} from '../services/planner-achievements.service.js';
import {recordAchievementFocus} from '../services/planner-achievement-focus.service.js';
import { sphereController } from '../controllers/sphere.controller.js';
import { taskController } from '../controllers/task.controller.js';
import { bubblePlacementService } from '../services/bubble-placement.service.js';
import { addMonitoringStatus, listMonitoringStatuses, requireMonitoredTask, getMonitoringStatusUnread, markMonitoringStatusesSeen } from '../services/task-monitoring.service.js';
import { getMonitoringTriggers, cancelMonitoringTrigger } from '../services/task-monitoring-trigger.service.js';
import { monitoringIntroEventKey } from '../services/task-monitoring-schedule.service.js';
import { taskParticipantMessageController } from '../controllers/task-participant-message.controller.js';
import { taskCommentController } from '../controllers/task-comment.controller.js';
import { habitController } from '../controllers/habit.controller.js';
import { habitService } from '../services/habit.service.js';
import { taskService } from '../services/task.service.js';
import { describeAndroidNotification, currentNotificationTask, originalAndroidEventKey, notificationReplyHash } from '../services/android-notification-actions.service.js';
import { applyEconomicProposal, rejectEconomicProposal } from '../services/economic-ai-proposals.service.js';
import { standaloneNoteController, sendNoteInputError } from '../controllers/standalone-note.controller.js';
import { standaloneNoteGroupController, sendGroupConflict } from '../controllers/standalone-note-group.controller.js';
import { taskAttachmentController } from '../controllers/task-attachment.controller.js';
import { insightService } from '../services/insight.service.js';
import { aiController } from '../controllers/ai.controller.js';
import { aiGeneratedDocumentController } from '../controllers/ai-generated-document.controller.js';
import { exportTaskWord } from '../services/task-word-export.js';
import { WORD_DOCUMENT_MIME } from '../services/word-document.service.js';
import { generateTaskCompletionReport } from '../services/task-completion-report.service.js';
import { telegramController } from '../controllers/telegram.controller.js';
import { telegramRelayController } from '../controllers/telegram-relay.controller.js';
import { telegramBotApiRelayController } from '../controllers/telegram-bot-api-relay.controller.js';
import { telegramService } from '../services/telegram.service.js';
import { isGoogleAuthEnabled, passport } from '../auth/passport.js';
import { createGoogleOAuthState, verifyGoogleOAuthState, googleOAuthStateCookieOptions, GOOGLE_OAUTH_STATE_COOKIE_NAME, GoogleEmailConflictError, GoogleEmailNotVerifiedError } from '../lib/google-oauth-security.js';
import { AUTH_COOKIE_NAME, DEVICE_COOKIE_NAME, authService } from '../auth/auth.service.js';
import { requireAuth } from '../middleware/auth.js';
import { prisma } from '../db/prisma.js';
import { onboardingService } from '../services/onboarding.service.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { calendarExportController } from '../controllers/calendar-export.controller.js';
import { AccountRegistrationError, PERSONAL_DATA_CONSENT_VERSION, accountRegistrationService, normalizeAccountLogin, validatePersonalDataConsent } from '../services/account-registration.service.js';
import { EFFICIENCY_GAIN_MULTIPLIER, EFFICIENCY_BUCKET_ORDER, projectEfficiencyScores, type EfficiencyBucketKey, type EfficiencyBucketScores } from '../services/efficiency-rating.service.js';
import { creditsToMilli, currentAiCreditsPeriod, getAiCreditWallet, getSubscriptionWindowSnapshot, grantBonusCreditsMilli, grantBonusCreditsMilliInTransaction } from '../services/ai-credit-wallet.service.js';
import { isProvider, providerEnabled, makeFlow, sealFlow, readFlow, authorizationUrl, fetchIdentity, finishIdentity } from '../services/russian-id.service.js';
import { isGuestAccount } from '../lib/guest-account.js';
import { isBusinessAdmin } from '../lib/business-admin-access.js';
import { businessOrganizationsRouter } from './business-organizations.js';
import { workCompanyRouter } from './business-company-management.js';
import {workStorageRouter} from './business-storage.js';
import {workSocialRouter} from './business-social.js';
import {workScheduleRouter} from './business-schedule.js';
import {workConfigurationRouter} from './business-configuration.js';
import {normalizeOrganizationName} from '../lib/organization-access.js';
import {applySchedulePreset} from '../lib/work-schedule-presets.js';
import {changeManagedCredentials,newWorkLogin,newWorkPassword,workServiceUserId} from '../lib/work-managed-account.js';
import {createInvitationToken,invitationTokenHash,INVITATION_LIFETIME_MS} from '../lib/work-company-roles.js';
import {recordWorkAudit} from '../lib/work-audit.js';
import {parseWorkKeys,WORK_MODULES,WORK_OPTIONAL_TABS,workModuleEnabled,workPolicyFields} from '../lib/work-modules.js';
import { workProjectsRouter } from './business-projects.js';
import { workAiRouter } from './business-ai.js';
import { economicRouter } from './economic.js';
import { nutritionRouter } from './nutrition.js';
import { grantCompanyCredits, validateCompanyCreditAmount } from '../services/work-ai-wallet.service.js';
import { workInvitationRouter } from './business-invitations.js';
import { validateTelegramWebAppInitData } from '../lib/telegram-webapp-auth.js';
import { FixedWindowRateLimiter, type RateLimitDecision } from '../lib/security-rate-limiter.js';
import { validateAndroidPushRegistration } from '../lib/android-push-payload.js';
import { isInstallationId, validateIosPushRegistration } from '../lib/ios-push-payload.js';
import { iosPushConfigured } from '../services/ios-apns.service.js';
import { CREDIT_PACKS, type CreditPackKey } from '../config/credit-packs.js';
import { creditPacksResponse, yookassaPaymentsRouter } from './yookassa-payments.js';
import { subscriptionPaymentsRouter } from './subscription-payments.js';
import { SUBSCRIPTION_PLANS } from '../config/subscription-plans.js';
import { isYooKassaConfigured } from '../services/yookassa.service.js';
import { buildCreditUsageExcelXml, getCreditUsageStatistics, getMonthlyCreditUsageExport } from '../services/ai-credit-statistics.service.js';
import { telegramUserClientAuth, TelegramUserClientError } from '../services/telegram-user-client-auth.service.js';
import { TelegramUserProxyConfigurationError } from '../lib/telegram-user-client-network.js';
import { telegramUserClientSend } from '../services/telegram-user-client-send.service.js';
import { telegramUserClientDraft } from '../services/telegram-user-client-draft.service.js';
import { telegramUserClientRead } from '../services/telegram-user-client-read.service.js';
import { telegramUserClientDialogAssistant } from '../services/telegram-user-client-dialog-assistant.service.js';
import { telegramUserChatCapability } from '../services/telegram-user-client-chat-access.service.js';
import { telegramAiChatPolicyService } from '../services/telegram-ai-chat-policy.service.js';
import { telegramAiMonitorControl } from '../services/telegram-ai-monitor-worker.service.js';
import { telegramAiInboxFeed, approveTelegramAiSuggestedTask, sendTelegramAiSuggestedReply } from '../services/telegram-ai-inbox.service.js';
import { telegramQuickShare } from '../services/telegram-quick-share.service.js';
import { rewriteNotesQuickText } from '../services/telegram-quick-share-ai.service.js';
import { telegramChatRequestIsSameOrigin } from '../lib/telegram-chat-origin.js';
import { mailAssistant, MailAssistantError } from '../services/mail-assistant.service.js';
import { mailAssistantInboxFeed, deliverMailReply } from '../services/mail-assistant-inbox.service.js';
import { rewriteMailQuickText } from '../services/telegram-quick-share-ai.service.js';
import { getOwnerMailDraft, sendOwnerMailDraft } from '../services/ai-mail-tools.service.js';
import { latestAndroidRelease } from '../services/android-release-catalog.service.js';
import { emailAddress } from '../services/mail-smtp.service.js';
import { accountEmailService, normalizeEmail, accountMailConfigurationIssues, accountMailFailureDiagnostic } from '../services/account-email.service.js';


import { codeModeLabRouter } from './code-mode-lab.js';

export const apiRouter = Router();
apiRouter.use('/code-mode', codeModeLabRouter);
// Personal finance workspace shares login but not planner or Work data.
apiRouter.use('/economic', economicRouter);
apiRouter.use('/nutrition', nutritionRouter);

// Public, read-only catalog. Binaries are not stored on this server: Timeweb
// deploys cannot remove a published APK. Never accept external URLs from users.
apiRouter.get('/android/latest', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const release = await latestAndroidRelease();
    res.json(release?.public ?? { available: false });
  } catch (error) {
    console.warn('[AndroidRelease] catalog unavailable', error instanceof Error ? error.message : 'unknown');
    res.status(503).json({ error: 'Проверка Android-версии временно недоступна' });
  }
});
apiRouter.get('/android/download', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const release = await latestAndroidRelease();
    if (!release) { res.status(404).json({ error: 'APK ещё не опубликована' }); return; }
    res.redirect(302, release.assetUrl);
  } catch {
    res.status(503).json({ error: 'Загрузка Android-приложения временно недоступна' });
  }
});
const mailOrigin = (req: Request, res: Response, next: NextFunction) => {
  if (!telegramChatRequestIsSameOrigin(req.get('origin'), req.get('host'), req.get('sec-fetch-site'))) {
    res.status(403).json({ error: 'Недопустимый источник запроса' }); return;
  }
  next();
};
const enforcePremium = (feature: PremiumFeature) => asyncHandler(async (req, res, next) => {
  try { await requireSubscriptionFeature(req.user!.id, feature); next(); }
  catch (error) {
    if (error instanceof SubscriptionAccessError) { res.status(403).json({error:error.message,code:error.code,requiredPlan:error.requiredPlan}); return; }
    throw error;
  }
});
const mailFailure = (res: Response, error: unknown) => {
  if (error instanceof SubscriptionAccessError) res.status(403).json({error:error.message,code:error.code,requiredPlan:error.requiredPlan});
  else if (error instanceof MailAssistantError) res.status(error.statusCode).json({ error: error.message });
  else res.status(500).json({ error: 'Не удалось выполнить действие с почтой' });
};

apiRouter.get('/assistant-settings-proposals/:id',requireAuth,asyncHandler(async(req,res)=>{
  res.set('Cache-Control','no-store, private');
  const proposal=await getAssistantSettingsProposal(req.user!.id,req.params.id);
  if(!proposal){res.status(404).json({error:'Предложение не найдено'});return;}
  res.json(proposal);
}));
apiRouter.post('/assistant-settings-proposals/:id/apply',requireAuth,mailOrigin,asyncHandler(async(req,res)=>{
  res.set('Cache-Control','no-store, private');
  try{
    const proposal=await applyAssistantSettingsProposal(req.user!.id,req.params.id);
    if(!proposal){res.status(404).json({error:'Предложение не найдено'});return;}
    res.json(proposal);
  }catch(error){res.status(409).json({error:error instanceof Error?error.message:'Не удалось применить настройки'});}
}));
apiRouter.get('/mail-assistant/recent-recipients', requireAuth, async(req,res)=>{
  res.set('Cache-Control','no-store, private');
  const rows=await prisma.emailAnalysis.findMany({where:{userId:req.user!.id,folder:'INBOX'},
    select:{sender:true},orderBy:{createdAt:'desc'},take:100});
  const addresses=[...new Set(rows.map(x=>{
    // IMAP From may contain a display name in addition to the actual email address.
    const raw=x.sender?.match(/<([^<>]+)>/)?.[1]??x.sender;
    return emailAddress(raw);
  }).filter((x):x is string=>Boolean(x)))].slice(0,40);
  res.json({addresses});
});
apiRouter.post('/mail-assistant/quick-rewrite',requireAuth, mailOrigin, enforcePremium('mail'),async(req,res)=>{
  res.set('Cache-Control','no-store, private');
  try {
    const data = await rewriteMailQuickText(req.user!.id,req.body?.text,req.body?.instruction);
    res.json(data);
  } catch(error){
    res.status(400).json({error:error instanceof Error?error.message:'Не удалось изменить письмо'});
  }
});
apiRouter.get('/mail-assistant/drafts/:id', requireAuth, async (req,res)=>{
  res.set('Cache-Control','no-store, private');
  const draft = await getOwnerMailDraft(req.user!.id,req.params.id);
  if (!draft) { res.status(404).json({error:'Черновик не найден'}); return; }
  res.json({draft});
});
apiRouter.post('/mail-assistant/drafts/:id/send', requireAuth, mailOrigin, enforcePremium('mail'), async (req,res)=>{
  res.set('Cache-Control','no-store, private');
  try {
    const result=await sendOwnerMailDraft(req.user!.id,req.params.id,req.body);
    // Expected FAILED/UNKNOWN outcomes are data, not transport errors: preserve the SMTP diagnosis for the client.
    res.status(result.status==='NOT_FOUND' ? 404 : 200).json(result);
  } catch {
    res.status(500).json({ok:false,status:'UNKNOWN',message:'Не удалось проверить результат отправки. Проверьте папку «Отправленные».'});
  }
});
apiRouter.get('/mail-assistant/inbox', requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await mailAssistantInboxFeed(req.user!.id)); } catch { res.status(500).json({ error: 'Не удалось загрузить почтовые сводки' }); }
});
apiRouter.post('/mail-assistant/inbox/:eventId/send-reply', requireAuth, mailOrigin, enforcePremium('mail'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    if (typeof req.body?.text !== 'string') { res.status(400).json({ error: 'Укажите текст ответа' }); return; }
    res.json(await deliverMailReply(req.user!.id, req.params.eventId, req.body.text));
  } catch { res.status(409).json({ error: 'Предложение ответа недоступно или изменено' }); }
});

apiRouter.get('/mail-assistant/accounts', requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await mailAssistant.list(req.user!.id)); } catch (error) { mailFailure(res, error); }
});
apiRouter.post('/mail-assistant/accounts', requireAuth, mailOrigin, enforcePremium('mail'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.status(201).json(await mailAssistant.connect(req.user!.id, req.body)); } catch (error) { mailFailure(res, error); }
});
apiRouter.patch('/mail-assistant/accounts/:id', requireAuth, mailOrigin, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await mailAssistant.update(req.user!.id, req.params.id, req.body)); } catch (error) { mailFailure(res, error); }
});
apiRouter.delete('/mail-assistant/accounts/:id', requireAuth, mailOrigin, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await mailAssistant.disconnect(req.user!.id, req.params.id)); } catch (error) { mailFailure(res, error); }
});
apiRouter.post('/mail-assistant/accounts/:id/check', requireAuth, mailOrigin, enforcePremium('mail'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await mailAssistant.check(req.user!.id, req.params.id)); } catch (error) { mailFailure(res, error); }
});
apiRouter.get('/mail-assistant/accounts/:id/events', requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await mailAssistant.events(req.user!.id, req.params.id)); } catch (error) { mailFailure(res, error); }
});

apiRouter.use('/business/invitations', workInvitationRouter);
apiRouter.use('/business/organizations', workAiRouter);
apiRouter.use('/business/organizations', workProjectsRouter);
apiRouter.use('/business/organizations', workStorageRouter);
apiRouter.use('/business/organizations', workSocialRouter);
apiRouter.use('/business/organizations', workScheduleRouter);
apiRouter.use('/business/organizations', workConfigurationRouter);
apiRouter.use('/business/organizations', workCompanyRouter);
apiRouter.use('/business/organizations', businessOrganizationsRouter);
apiRouter.use('/payments/yookassa', yookassaPaymentsRouter);
apiRouter.use('/payments/yookassa', subscriptionPaymentsRouter);
const ADMIN_PANEL_PASSWORD_ENV = 'ADMIN_PANEL_PASSWORD';
const SUBSCRIPTION_PLAN_KEYS = ['start', 'pro', 'max'] as const;
const ADMIN_SUBSCRIPTION_PLAN_KEYS = ['free', ...SUBSCRIPTION_PLAN_KEYS] as const;
type SubscriptionPlanKey = typeof SUBSCRIPTION_PLAN_KEYS[number];
type AdminSubscriptionPlanKey = typeof ADMIN_SUBSCRIPTION_PLAN_KEYS[number];
const ADMIN_BROADCAST_TARGETS = ['user', 'all', 'paid', 'free'] as const;
const ADMIN_BROADCAST_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const ADMIN_BROADCAST_MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const sanitizeLogin = normalizeAccountLogin;

// In-memory limits apply per server process. Avoid treating the IP as a unique
// person: many users can share one reverse-proxy address.
const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000;
const accountLoginLimiter = new FixedWindowRateLimiter(15, AUTH_RATE_WINDOW_MS);
const ipLoginLimiter = new FixedWindowRateLimiter(300, AUTH_RATE_WINDOW_MS);
const registrationLimiter = new FixedWindowRateLimiter(60, 60 * 60 * 1000);
const emailVerificationLimiter = new FixedWindowRateLimiter(3, 60 * 60 * 1000);
const emailPasswordResetIpLimiter = new FixedWindowRateLimiter(12, 60 * 60 * 1000);
const emailPasswordResetAccountLimiter = new FixedWindowRateLimiter(3, 60 * 60 * 1000);
const emailTokenUseLimiter = new FixedWindowRateLimiter(30, 15 * 60 * 1000);
const emailCodeAttemptLimiter = new FixedWindowRateLimiter(8, 15 * 60 * 1000);
const adminRequestLimiter = new FixedWindowRateLimiter(240, AUTH_RATE_WINDOW_MS);
const notesRewriteLimiter = new FixedWindowRateLimiter(15, 10 * 60 * 1000);
const adminPasswordFailureLimiter = new FixedWindowRateLimiter(8, AUTH_RATE_WINDOW_MS);

const rateLimitIpKey = (req: { ip?: string; socket?: { remoteAddress?: string } }) =>
  `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;

// Account keys never contain the literal username; the hash also bounds key size.
const accountRateLimitKey = (login: string) =>
  `login:${crypto.createHash('sha256').update(login).digest('hex')}`;

const rejectOnRateLimit = (res: any, decision: RateLimitDecision): boolean => {
  if (decision.allowed) return false;
  res.set('Retry-After', String(decision.retryAfterSeconds));
  res.status(429).json({ error: 'Слишком много попыток. Повторите позже' });
  return true;
};

const allowPasswordLoginAttempt = (req: any, res: any, login: string): boolean => {
  const ipResult = ipLoginLimiter.consume(rateLimitIpKey(req));
  if (rejectOnRateLimit(res, ipResult)) return false;
  const accountResult = accountLoginLimiter.consume(accountRateLimitKey(login));
  return !rejectOnRateLimit(res, accountResult);
};
const DEFAULT_TIMEZONE = 'Europe/Moscow';
const CHECKUP_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const normalizeTimeZone = (candidate: string): string | null => {
  const normalized = candidate.trim();
  if (!normalized) return null;
  try {
    Intl.DateTimeFormat('ru-RU', { timeZone: normalized }).format(new Date());
    return normalized;
  } catch {
    return null;
  }
};
const EFFICIENCY_RESET_AT_ISO = '1970-01-01T00:00:00.000Z';
const EFFICIENCY_BUCKET_KEYS = EFFICIENCY_BUCKET_ORDER;
const EFFICIENCY_BONUSES = {
  doneTask: 4,
  doneSubtask: 1.5,
  doneHabit: 3,
  createdHabit: 3.35,
  completedHabit: 20.1,
  createdTask: 1
} as const;
const LOCAL_TRAINING_IDS = ['window-ai', 'window-task', 'window-focus', 'window-integrations'] as const;
const LOCAL_TRAINING_DISABLED = 'window-training-disabled-v1';
const TRAINING_LESSON_IDS = ['workspace', 'tasks', 'basic', 'ai', 'features', ...LOCAL_TRAINING_IDS] as const;
const BASIC_TRAINING_OFFER_MARKER = 'basic-onboarding-v1-seen';
const TRAINING_LESSON_REWARD = 5;

const toAuthUser = async (user: {
  id: string;
  email?: string | null;
  emailVerifiedAt?: Date | null;
  pendingEmail?: string | null;
  username?: string | null;
  name?: string | null;
  avatarUrl?: string | null;
  googleSub?: string | null;
  yandexSub?: string | null;
  vkSub?: string | null;
  trialCreditsPendingEmailVerification?: boolean;
  deviceId?: string | null;
  aiCredits?: number;
  aiCreditsPeriod?: string;
  subscriptionPlan?: string;
  subscriptionExpiresAt?: Date | null;
  subscriptionAllowanceMilli?: number;
  aiIncludedCreditsMilli?: number;
  aiBonusCreditsMilli?: number;
  aiPurchasedCreditsMilli?: number;
  aiEfficiencyCreditsSpent?: number;
  aiEfficiencyCreditsPeriod?: string;
  timeZone?: string | null;
  morningAiCheckupEnabled?: boolean;
  browserNotificationsEnabled?: boolean;
  plannerWorkspaceMode?: string;
  professionalAiModelSelection?:boolean;
  offerTaskCompletionReport?: boolean;
  morningAiCheckupTime?: string;
  aiCheckupSchedules?: unknown;
  efficiencyResetAt?: string;
  efficiencyScore?: number;
  efficiencyTaskScore?: number;
  efficiencyHabitScore?: number;
  efficiencyAiScore?: number;
  efficiencyFocusScore?: number;
  efficiencyLastActivityAt?: Date | string | null;
  completedLessonIds?: string[];
  passwordHash?: string | null;
  telegramChatId?: string | null;
}) => {
  const snapshot = user.subscriptionExpiresAt && user.subscriptionExpiresAt.getTime() > Date.now() && !isGuestAccount(user)
    ? await getSubscriptionWindowSnapshot(user.id) : null;
  if (snapshot) user = { ...user, ...snapshot.wallet };
  const aiCreditsMilli = isGuestAccount(user) ? 0 : (user.aiIncludedCreditsMilli ?? creditsToMilli(user.aiCredits ?? 100))
    + (user.aiBonusCreditsMilli ?? 0)
    + (user.aiPurchasedCreditsMilli ?? 0);
  const plan = getLimitPlan(user.subscriptionPlan ?? 'free');
  const active = plan && user.subscriptionExpiresAt && user.subscriptionExpiresAt.getTime() > Date.now() && !isGuestAccount(user);
  const allowanceMilli = user.subscriptionAllowanceMilli || (plan?.creditsAmount ?? 0) * 1000;
  const windows = active ? snapshot?.windows ?? null : null;
  const subscriptionLimit = active && plan && user.subscriptionExpiresAt && user.aiIncludedCreditsMilli != null ? {
    usedPercent: Math.max(0, Math.min(100, Math.floor((1 - user.aiIncludedCreditsMilli / allowanceMilli) * 100 + 1e-9))),
    expiresAt: user.subscriptionExpiresAt.toISOString(), planName: plan.name, allowanceMilli, ...windows,
  } : null;
  const rating=projectEfficiencyScores({task:Math.max(0,user.efficiencyTaskScore??0),habit:Math.max(0,user.efficiencyHabitScore??0),ai:Math.max(0,user.efficiencyAiScore??0),focus:Math.max(0,user.efficiencyFocusScore??0)},user.efficiencyLastActivityAt,new Date(),user.timeZone??DEFAULT_TIMEZONE);
  return ({
  id: user.id,
  email: user.email,
  emailVerified: Boolean(user.emailVerifiedAt),
  pendingEmail: user.pendingEmail ?? null,
  username: user.username,
  name: user.name,
  avatarUrl: user.avatarUrl,
  googleSub: user.googleSub,
  yandexLinked: Boolean(user.yandexSub),
  vkLinked: Boolean(user.vkSub),
  registrationPending: Boolean(user.trialCreditsPendingEmailVerification && !user.emailVerifiedAt && !user.yandexSub && !user.vkSub),
  deviceId: user.deviceId,
  isGuest: isGuestAccount(user),
  aiCredits: Math.floor(aiCreditsMilli / 1000),
  aiCreditsMilli,
  aiCreditsPeriod: user.aiCreditsPeriod ?? '',
  subscriptionPlan: user.subscriptionPlan ?? 'free',
  subscriptionExpiresAt: user.subscriptionExpiresAt ?? null,
  subscriptionLimit,
  aiEfficiencyCreditsSpent: user.aiEfficiencyCreditsSpent ?? 0,
  aiEfficiencyCreditsPeriod: user.aiEfficiencyCreditsPeriod ?? '',
  timeZone: user.timeZone ?? DEFAULT_TIMEZONE,
  morningAiCheckupEnabled: user.morningAiCheckupEnabled ?? false,
  browserNotificationsEnabled: user.browserNotificationsEnabled ?? true,
  plannerWorkspaceMode: user.plannerWorkspaceMode === 'professional' ? 'professional' : 'simple',
  professionalAiModelSelection: false,
  offerTaskCompletionReport: user.offerTaskCompletionReport ?? true,
  morningAiCheckupTime: CHECKUP_TIME_PATTERN.test(user.morningAiCheckupTime ?? '') ? user.morningAiCheckupTime : '10:00',
  aiCheckupSchedules: resolveAiCheckupSchedules(user.aiCheckupSchedules, user.morningAiCheckupTime),
  efficiencyResetAt: user.efficiencyResetAt ?? EFFICIENCY_RESET_AT_ISO,
  efficiencyScore: Math.max(0,Math.min(100,Number((rating.task+rating.habit+rating.ai+rating.focus).toFixed(6)))),
  efficiencyTaskScore: rating.task,
  efficiencyHabitScore: rating.habit,
  efficiencyAiScore: rating.ai,
  efficiencyFocusScore: rating.focus,
  efficiencyLastActivityAt: user.efficiencyLastActivityAt ?? null,
  completedLessonIds: user.completedLessonIds ?? [],
  hasPassword: Boolean(user.passwordHash)
  });
};



const normalizeEfficiencyBucket = (value: unknown): EfficiencyBucketKey | null => (
  typeof value === 'string' && (EFFICIENCY_BUCKET_KEYS as readonly string[]).includes(value) ? value as EfficiencyBucketKey : null
);

const clampEfficiency = (value: number) => Math.max(0, Math.min(100, Number(value.toFixed(6))));
const clampBucketScore = (value: number) => Math.max(0, Number(value.toFixed(6)));
const sumEfficiencyBuckets = (scores: EfficiencyBucketScores) => clampEfficiency(
  scores.task + scores.habit + scores.ai + scores.focus
);

type EfficiencyUserState = {
  efficiencyTaskScore: number;
  efficiencyHabitScore: number;
  efficiencyAiScore: number;
  efficiencyFocusScore: number;
  efficiencyLastActivityAt: Date | null;
  timeZone: string | null;
};

const getEfficiencyBuckets = (user: EfficiencyUserState): EfficiencyBucketScores => ({
  task: Math.max(0, user.efficiencyTaskScore ?? 0),
  habit: Math.max(0, user.efficiencyHabitScore ?? 0),
  ai: Math.max(0, user.efficiencyAiScore ?? 0),
  focus: Math.max(0, user.efficiencyFocusScore ?? 0)
});

const applyEfficiencyPenalty = (scores:EfficiencyBucketScores,fromMs:number,toMs:number,timeZone:string) =>
  projectEfficiencyScores(scores,new Date(fromMs),new Date(toMs),timeZone);

const buildEfficiencyUpdateData = (scores: EfficiencyBucketScores, activityAt: Date) => ({
  efficiencyTaskScore: scores.task,
  efficiencyHabitScore: scores.habit,
  efficiencyAiScore: scores.ai,
  efficiencyFocusScore: scores.focus,
  efficiencyScore: sumEfficiencyBuckets(scores),
  efficiencyLastActivityAt: activityAt
});

export const persistEfficiencyDelta = async (userId: string, delta: number, bucket: EfficiencyBucketKey = 'task') => prisma.$transaction(async tx => {
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { efficiencyTaskScore: true, efficiencyHabitScore: true, efficiencyAiScore: true, efficiencyFocusScore: true, efficiencyLastActivityAt: true, timeZone: true }
  });
  if (!user) return null;

  const now = new Date();
  const lastActivityAt = user.efficiencyLastActivityAt ?? now;
  const timeZone = user.timeZone ?? DEFAULT_TIMEZONE;
  const scores = applyEfficiencyPenalty(getEfficiencyBuckets(user), lastActivityAt.getTime(), now.getTime(), timeZone);
  if (delta > 0 && sumEfficiencyBuckets(scores) < 100) {
    const available = 100 - sumEfficiencyBuckets(scores);
    scores[bucket] = clampBucketScore(scores[bucket] + Math.min(delta * EFFICIENCY_GAIN_MULTIPLIER, available));
  }

  if(delta===0)return {...buildEfficiencyUpdateData(scores,lastActivityAt),efficiencyLastActivityAt:user.efficiencyLastActivityAt};
  const updated = await tx.user.update({
    where: { id: userId },
    data: buildEfficiencyUpdateData(scores, now),
    select: { efficiencyScore: true, efficiencyTaskScore: true, efficiencyHabitScore: true, efficiencyAiScore: true, efficiencyFocusScore: true, efficiencyLastActivityAt: true }
  });
  return updated;
});


const authRequestContext = (req: any) => {
  const origin = req.get?.('origin') ?? 'no-origin';
  const host = req.get?.('host') ?? 'unknown-host';
  const forwardedHost = req.get?.('x-forwarded-host') ?? 'no-forwarded-host';
  const userAgent = req.get?.('user-agent') ?? 'unknown-user-agent';
  return `host=${host} forwardedHost=${forwardedHost} origin=${origin} ip=${req.ip ?? 'unknown-ip'} userAgent="${userAgent}"`;
};

const setAuthCookies = (
  res: Pick<Response, 'cookie' | 'clearCookie'>,
  user: {
    id: string;
    email?: string | null;
    username?: string | null;
    name?: string | null;
    avatarUrl?: string | null;
    googleSub?: string | null;
    deviceId?: string | null;
    telegramChatId?: string | null;
    passwordHash?: string | null;
    authVersion?: number;
  }
) => {
  const token = authService.sign({
    sub: user.id,
    authVersion: user.authVersion ?? 0,
    email: user.email,
    username: user.username,
    name: user.name,
    avatarUrl: user.avatarUrl,
    googleSub: user.googleSub,
    deviceId: user.deviceId
  });
  res.cookie(AUTH_COOKIE_NAME, token, authService.cookieOptions());
  // A signed device cookie is a guest credential only. Never mint/reissue it
  // for a registered account that retains a deviceId after guest conversion.
  const signedDeviceCookie = isGuestAccount(user) && user.deviceId
    ? authService.signDeviceCookie(user.deviceId)
    : null;
  if (signedDeviceCookie) {
    res.cookie(DEVICE_COOKIE_NAME, signedDeviceCookie, authService.deviceCookieOptions());
  } else {
    res.clearCookie(DEVICE_COOKIE_NAME, { ...authService.deviceCookieOptions(), maxAge: undefined });
  }
};

const validateTelegramMiniAppInitData = (initDataRaw: string) => {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) {
    throw new Error('TELEGRAM_BOT_TOKEN is required for mini app auth');
  }

  return validateTelegramWebAppInitData(initDataRaw, botToken);
};

const ensureDeviceUser = async (req: any, res: any) => {
  // Only an HMAC-verified device cookie can restore an anonymous account.
  // A client-supplied legacy cookie or matching IP/User-Agent must never do so.
  const verifiedDeviceId = authService.resolveDeviceId(req);
  let user = verifiedDeviceId
    ? await prisma.user.findUnique({ where: { deviceId: verifiedDeviceId } })
    : null;

  // After a guest signs up, its row retains deviceId to preserve workspace
  // ownership. The same old guest cookie must NOT authenticate that registered
  // account when the JWT is cleared or expires.
  if (user && !isGuestAccount(user)) {
    console.info('[Auth] device cookie belongs to registered account; creating fresh guest', { userId: user.id });
    user = null;
  }

  if (!user) {
    const deviceId = authService.createDeviceId();
    user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          deviceId,
          name: 'Локальный пользователь',
          aiCredits: 0,
          aiIncludedCreditsMilli: 0,
          aiBonusCreditsMilli: 0,
          aiPurchasedCreditsMilli: 0,
          aiCreditsPeriod: currentAiCreditsPeriod()
        }
      });
      await onboardingService.ensureDefaultsForNewUser(createdUser.id, createdUser.createdAt, tx);
      return createdUser;
    });
  }

  setAuthCookies(res, user);
  return user;
};

apiRouter.get('/health', (_, res) => res.json({ ok: true, service: 'bubble-task-manager', date: new Date().toISOString() }));

// Separate Work bootstrap gate: never reuse the global admin password.
apiRouter.get('/business/bootstrap', requireAuth, asyncHandler(async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const allowlist = process.env.BUSINESS_ADMIN_USER_IDS?.trim();
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: { id: true, name: true, username: true, email: true, deviceId: true, passwordHash: true, googleSub: true, telegramChatId: true }
  });
  if (!user || isGuestAccount(user)) {
    res.status(403).json({ error: 'Нет доступа к бизнес-панели' });
    return;
  }
  // An invited company member may enter Work without being a platform admin.
  // The allowlist continues to protect the creation of new organizations.
  if (!isBusinessAdmin(user.id, allowlist)) {
    const membership = await prisma.organizationMember.findFirst({
      where: { userId: user.id }, select: { id: true }
    });
    if (!membership) {
      res.status(allowlist ? 403 : 503).json({ error: allowlist ? 'Нет доступа к бизнес-панели' : 'Бизнес-панель пока не настроена' });
      return;
    }
  }
  res.json({ user: { id: user.id, name: user.name, username: user.username, canCreateWorkOrganization:isBusinessAdmin(user.id,allowlist) }, status: 'company-shell' });
}));

// Bounded, anonymised browser-main-thread diagnostics. Unlike PerfDiag (Node.js),
// these samples measure the short pauses users actually feel when opening panels.
// Never accept DOM content, URLs, task IDs, messages or stack traces here.
const uiPerfLimiter = new FixedWindowRateLimiter(8, 60_000);
apiRouter.post('/client-performance', requireAuth, mailOrigin, (req, res) => {
  const body = req.body as Record<string, unknown> | undefined;
  const surface = body?.surface;
  const allowedSurface = ['desktop', 'compact', 'telegram', 'android-web'].includes(String(surface));
  const entries = body?.samples;
  if (!allowedSurface || !Array.isArray(entries) || entries.length > 16) {
    res.status(400).json({ error: 'Недопустимые данные диагностики' });
    return;
  }
  const samples = entries.map((item: unknown) => {
    if (!item || typeof item !== 'object') return null;
    const value = item as Record<string, unknown>;
    const kind = value.kind;
    const action = value.action;
    const ms = value.ms;
    if (!['interaction', 'longtask'].includes(String(kind))
      || !['task', 'chat', 'navigation', 'dialog', 'other'].includes(String(action))
      || typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0 || ms > 10_000) return null;
    return { kind, action, ms: Math.round(ms) };
  });
  if (samples.some(item => item === null)) {
    res.status(400).json({ error: 'Недопустимые данные диагностики' });
    return;
  }
  if (samples.length > 0 && uiPerfLimiter.consume(req.user!.id).allowed) {
    console.info('[UiPerf] browser-interaction', JSON.stringify({
      surface, samples, sampleCount: samples.length
    }));
  }
  res.status(204).end();
});

apiRouter.post('/client-errors', async (req, res) => {
  const source = typeof req.body?.source === 'string' ? req.body.source : 'unknown';
  const message = typeof req.body?.message === 'string' ? req.body.message : 'empty-message';
  const stack = typeof req.body?.stack === 'string' ? req.body.stack : '';
  const details = typeof req.body?.details === 'string' ? req.body.details : '';
  const url = typeof req.body?.url === 'string' ? req.body.url : '';
  const userId = req.user?.id ?? 'anonymous';
  const userAgent = req.get('user-agent') ?? 'unknown';
  const ip = req.ip ?? 'unknown';

  console.error(
    `[client-error] source=${source} userId=${userId} ip=${ip} userAgent="${userAgent}" url="${url}" message="${message}" details="${details}" stack="${stack.slice(0, 4000)}"`
  );

  res.json({ ok: true });
});

apiRouter.post('/auth/register', async (req, res) => {
  if (rejectOnRateLimit(res, registrationLimiter.consume(rateLimitIpKey(req)))) return;
  const loginRaw = String(req.body?.login ?? '');
  const passwordRaw = String(req.body?.password ?? '');
  const nameRaw = String(req.body?.name ?? '').trim();
  const requestedEmail = req.body?.email === undefined ? '' : String(req.body.email).trim();
  const email = normalizeEmail(requestedEmail);
  if (!email) {
    res.status(400).json({ error: 'Для регистрации необходимо указать корректную электронную почту' });
    return;
  }
  if (!accountEmailService.accountMailConfigured()) {
    res.status(503).json({ error: 'Регистрация по почте временно недоступна. Попробуйте позже.' });
    return;
  }
  // A new account has no trial credits before email verification.
  const login = sanitizeLogin(loginRaw);
  let user;
  try {
    validatePersonalDataConsent(req.body?.consentAccepted);
    // Use only server-verified credentials to convert the current anonymous
    // device account. Never accept a guest ID from the JSON body.
    const verifiedGuestDeviceId = authService.resolveDeviceId(req);
    const guestUser = req.user?.id && verifiedGuestDeviceId
      ? await prisma.user.findFirst({
          where: {
            id: req.user.id, deviceId: verifiedGuestDeviceId,
            username: null, passwordHash: null, email: null,
            googleSub: null, telegramChatId: null
          }, select: { id: true }
        })
      : null;
    user = await accountRegistrationService.register({
      login,
      email,
      password: passwordRaw,
      name: nameRaw,
      ...(guestUser ? { guestUserId: guestUser.id, verifiedGuestDeviceId: verifiedGuestDeviceId! } : {}),
      personalDataConsent: {
        version: PERSONAL_DATA_CONSENT_VERSION,
        ipAddress: req.ip
      }
    });
  } catch (error) {
    if (!(error instanceof AccountRegistrationError)) throw error;
    const response = error.code === 'INVALID_LOGIN'
      ? { status: 400, message: 'Логин должен содержать минимум 3 символа' }
      : error.code === 'INVALID_PASSWORD'
        ? { status: 400, message: 'Пароль должен содержать минимум 6 символов' }
        : error.code === 'CONSENT_REQUIRED'
          ? { status: 400, message: 'Необходимо согласие на обработку персональных данных' }
          : error.code === 'GUEST_SESSION_INVALID'
            ? { status: 409, message: 'Гостевая сессия устарела. Перезагрузите страницу и повторите регистрацию.' }
            : error.code === 'INVALID_EMAIL'
              ? { status: 400, message: 'Укажите корректную электронную почту' }
              : error.code === 'EMAIL_TAKEN'
                ? { status: 409, message: 'Этот адрес почты уже используется другим аккаунтом' }
                : { status: 409, message: 'Логин уже занят' };
    console.warn(`[Auth] register failed reason=${error.code.toLowerCase()} login=${login || 'empty'} ${authRequestContext(req)}`);
    res.status(response.status).json({ error: response.message });
    return;
  }

  setAuthCookies(res, user);
  let emailDelivery: 'SENT' | 'FAILED' | 'NOT_REQUESTED' = 'NOT_REQUESTED';
  if (email) {
    try {
      await accountEmailService.requestVerification(user.id);
      emailDelivery = 'SENT';
    } catch (error) {
      emailDelivery = 'FAILED';
      console.warn('[AuthEmail] registration mail delivery failed; ' + accountMailFailureDiagnostic(error));
    }
  }
  console.info(`[Auth] register success userId=${user.id} ${authRequestContext(req)}`);
  res.json({ user: await toAuthUser(user), emailDelivery });
});


/** A verified email may be used as login; unverified profile emails never can. */
const findPasswordIdentity = async (login: string) => {
  if (login.includes('@')) {
    const byEmail = await prisma.user.findUnique({ where: { email: login } });
    if (byEmail?.emailVerifiedAt) return byEmail;
  }
  return prisma.user.findUnique({ where: { username: login } });
};

// Lightweight profile-field sync: no task, chat, wallet reconciliation or page reload.
apiRouter.get('/auth/email/status', requireAuth, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const user = await prisma.user.findUnique({ where: { id: req.user!.id }, select: {
    email: true, pendingEmail: true, emailVerifiedAt: true,
    aiIncludedCreditsMilli: true, aiBonusCreditsMilli: true, aiPurchasedCreditsMilli: true,
    aiCreditsPeriod: true
  } });
  if (!user) { res.status(404).json({ error: 'Аккаунт не найден' }); return; }
  const aiCreditsMilli = user.aiIncludedCreditsMilli + user.aiBonusCreditsMilli + user.aiPurchasedCreditsMilli;
  res.json({
    email: user.email,
    pendingEmail: user.pendingEmail,
    emailVerified: Boolean(user.emailVerifiedAt),
    aiCreditsMilli,
    aiCredits: Math.floor(aiCreditsMilli / 1000),
    aiCreditsPeriod: user.aiCreditsPeriod
  });
}));

apiRouter.post('/auth/email/request-verification', requireAuth, mailOrigin, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!accountEmailService.accountMailConfigured()) {
    console.warn('[AuthEmail] request-verification blocked; configIssues=' + accountMailConfigurationIssues().join(','));
    res.status(503).json({ error: 'Системная почта пока не настроена на сервере (SMTP_USER / SMTP_PASSWORD в Timeweb Cloud)', code: 'SMTP_NOT_CONFIGURED' }); return;
  }
  if (rejectOnRateLimit(res, emailVerificationLimiter.consume(accountRateLimitKey(req.user!.id)))) return;
  try {
    const status = await accountEmailService.requestVerification(req.user!.id);
    res.json({ status });
  } catch (error) {
    console.warn('[AuthEmail] verification email delivery failed; ' + accountMailFailureDiagnostic(error));
    res.status(503).json({ error: 'Не удалось отправить письмо. Проверьте настройки системной почты на сервере.' });
  }
});

apiRouter.post('/auth/email/verify-code', requireAuth, mailOrigin, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (rejectOnRateLimit(res, emailCodeAttemptLimiter.consume(accountRateLimitKey(req.user!.id)))) return;
  if (rejectOnRateLimit(res, emailTokenUseLimiter.consume(rateLimitIpKey(req)))) return;
  const ok = await accountEmailService.verifyCode(req.user!.id, req.body?.code);
  if (ok) emailCodeAttemptLimiter.reset(accountRateLimitKey(req.user!.id));
  res.status(ok ? 200 : 400).json({ ok, error: ok ? undefined : 'Неверный или просроченный код. Проверьте письмо либо запросите новый код.' });
});

apiRouter.post('/auth/email/verify', mailOrigin, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (rejectOnRateLimit(res, emailTokenUseLimiter.consume(rateLimitIpKey(req)))) return;
  const ok = await accountEmailService.verify(req.body?.token);
  res.status(ok ? 200 : 400).json({ ok, error: ok ? undefined : 'Ссылка недействительна или устарела' });
});

apiRouter.post('/auth/email/forgot', mailOrigin, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!accountEmailService.accountMailConfigured()) {
    console.warn('[AuthEmail] password reset blocked; configIssues=' + accountMailConfigurationIssues().join(','));
    res.status(503).json({ error: 'Системная почта пока не настроена на сервере (SMTP_USER / SMTP_PASSWORD в Timeweb Cloud)', code: 'SMTP_NOT_CONFIGURED' }); return;
  }
  const generic = { ok: true, message: 'Если подтверждённый адрес найден, мы отправим письмо с инструкцией.' };
  const email = normalizeEmail(req.body?.email);
  // Both limits have the same response, whether or not the address exists.
  const ip = emailPasswordResetIpLimiter.consume(rateLimitIpKey(req));
  const acct = emailPasswordResetAccountLimiter.consume(accountRateLimitKey(email ?? 'invalid'));
  if (!ip.allowed || !acct.allowed || !email) { res.json(generic); return; }
  try { await accountEmailService.requestPasswordReset(email); }
  catch (error) { console.warn('[AuthEmail] password reset delivery failed; ' + accountMailFailureDiagnostic(error)); }
  res.json(generic);
});

apiRouter.post('/auth/email/reset', mailOrigin, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (rejectOnRateLimit(res, emailTokenUseLimiter.consume(rateLimitIpKey(req)))) return;
  if (typeof req.body?.password !== 'string' || req.body.password.length < 8 || req.body.password.length > 128) {
    res.status(400).json({ error: 'Новый пароль должен содержать от 8 до 128 символов' }); return;
  }
  const result = await accountEmailService.resetPassword(req.body?.token, req.body.password);
  if (result === 'SAME_PASSWORD') {
    res.status(400).json({ error: 'Новый пароль должен отличаться от предыдущего' }); return;
  }
  if (result !== 'SUCCESS') {
    res.status(400).json({ error: 'Ссылка недействительна или устарела' }); return;
  }
  res.clearCookie(AUTH_COOKIE_NAME, { ...authService.cookieOptions(), maxAge: undefined });
  res.clearCookie(DEVICE_COOKIE_NAME, { ...authService.deviceCookieOptions(), maxAge: undefined });
  res.json({ ok: true });
});

apiRouter.post('/auth/login', async (req, res) => {
  const login = sanitizeLogin(String(req.body?.login ?? ''));
  const password = String(req.body?.password ?? '');
  if (!allowPasswordLoginAttempt(req, res, login)) return;
  if (!login || !password) {
    console.warn(`[Auth] login validation failed reason=missing_credentials login=${login || 'empty'} ${authRequestContext(req)}`);
    res.status(400).json({ error: 'Укажите логин и пароль' });
    return;
  }

  const user = await findPasswordIdentity(login);
  if (!user?.passwordHash || !authService.verifyPassword(password, user.passwordHash)) {
    console.warn(`[Auth] login failed login=${login} reason=invalid_credentials ${authRequestContext(req)}`);
    res.status(401).json({ error: 'Неверный логин или пароль' });
    return;
  }

  if(user.workManagedOrganizationId&&process.env.NODE_ENV==='production'&&req.hostname.toLowerCase()!=='work.planirovych.ru'){res.status(403).json({error:'Корпоративный аккаунт доступен только на work.planirovych.ru'});return;}
  accountLoginLimiter.reset(accountRateLimitKey(login));
  setAuthCookies(res, user);
  console.info(`[Auth] login success userId=${user.id} login=${login} ${authRequestContext(req)}`);
  res.json({ user: await toAuthUser(user) });
});

apiRouter.get('/auth/providers', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ yandex: providerEnabled('yandex'), vk: providerEnabled('vk') });
});
const russianIdCookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/api/auth', maxAge: 600_000 };
const russianIdLimiter = new FixedWindowRateLimiter(20, 600_000);
apiRouter.post('/auth/:provider/start', mailOrigin, asyncHandler(async (req, res) => {
  const provider = req.params.provider;
  if (!isProvider(provider) || !providerEnabled(provider)) { res.status(503).json({error:'Способ входа пока недоступен'}); return; }
  if (rejectOnRateLimit(res, russianIdLimiter.consume(rateLimitIpKey(req)))) return;
  if (req.body?.consentAccepted !== true) { res.status(400).json({error:'Необходимо согласие на обработку персональных данных'}); return; }
  const current = req.user?.id ? await prisma.user.findUnique({where:{id:req.user.id}}) : null;
  const link = req.body?.link === true;
  if (current?.workManagedOrganizationId || (link && (!current || isGuestAccount(current))) || (!link && current && !isGuestAccount(current))) {
    res.status(409).json({error:'Для привязки используйте настройки своего аккаунта'}); return;
  }
  const flow = makeFlow(provider, current?.id ?? null, current?.authVersion ?? null, link);
  res.cookie('btm_oauth_'+provider, sealFlow(flow), russianIdCookieOptions);
  res.set('Cache-Control', 'no-store');
  res.json({ url: authorizationUrl(flow) });
}));
apiRouter.get(['/auth/yandex/callback','/auth/vk/callback'], asyncHandler(async (req, res) => {
  const provider = req.path.includes('/yandex/') ? 'yandex' : 'vk';
  const cookie = 'btm_oauth_'+provider;
  const raw = req.cookies?.[cookie];
  res.clearCookie(cookie, {...russianIdCookieOptions,maxAge:undefined});
  res.set('Cache-Control', 'no-store');
  res.set('Referrer-Policy', 'no-referrer');
  try {
    const flow = readFlow(raw, provider, req.query.state);
    const identity = await fetchIdentity(flow, req.query.code, req.query.device_id);
    const user = await finishIdentity(flow, identity, req.user?.id ?? null, authService.resolveDeviceId(req), req.ip);
    setAuthCookies(res, user);
    res.redirect('/?enter=1&externalAuth=success');
  } catch (error) {
    const reason = error instanceof Error && ['email_conflict','account_conflict','use_link','session_changed','invalid_state'].includes(error.message) ? error.message : 'unavailable';
    console.warn('[Auth/RussianID] callback rejected', provider, reason);
    res.redirect('/?enter=1&externalAuth='+reason);
  }
}));
apiRouter.get('/auth/google', (req, res, next) => {
  if (!isGoogleAuthEnabled) {
    res.status(503).json({ error: 'Google авторизация временно отключена' });
    return;
  }
  const state = createGoogleOAuthState();
  res.cookie(GOOGLE_OAUTH_STATE_COOKIE_NAME, state, googleOAuthStateCookieOptions());
  passport.authenticate('google', { scope: ['openid', 'email', 'profile'], session: false, state })(req, res, next);
});

apiRouter.get('/auth/google/callback', (req, res, next) => {
  if (!isGoogleAuthEnabled) {
    res.redirect('/');
    return;
  }

  const expectedState = req.cookies?.[GOOGLE_OAUTH_STATE_COOKIE_NAME];
  const returnedState = req.query?.state;
  res.clearCookie(GOOGLE_OAUTH_STATE_COOKIE_NAME, { ...googleOAuthStateCookieOptions(), maxAge: undefined });
  if (!verifyGoogleOAuthState(expectedState, returnedState)) {
    console.warn('[Auth/Google] denied callback without a matching recent OAuth state');
    res.redirect('/?googleAuthError=invalid_state');
    return;
  }

  passport.authenticate('google', { session: false }, (error: unknown, user: any) => {
    if (error || !user) {
      const reason = error instanceof GoogleEmailConflictError
        ? 'email_conflict'
        : error instanceof GoogleEmailNotVerifiedError
          ? 'email_unverified'
          : 'google_unavailable';
      console.warn(`[Auth/Google] callback failed reason=${reason}`);
      res.redirect(`/?googleAuthError=${reason}`);
      return;
    }

    setAuthCookies(res, user);
    res.redirect('/');
  })(req, res, next);
});


apiRouter.get('/subscription-links', async (_req, res) => {
  const links = await prisma.subscriptionLink.findMany({
    where: { planKey: { in: [...SUBSCRIPTION_PLAN_KEYS] } },
    select: { planKey: true, url: true }
  });
  res.json({ links: Object.fromEntries(SUBSCRIPTION_PLAN_KEYS.map((key) => [key, links.find((link) => link.planKey === key)?.url ?? ''])) });
});

apiRouter.get('/subscription-plans', (_req, res) => {
  res.json({
    plans: SUBSCRIPTION_PLANS.map(({ amountKopecks: _, ...plan }) => plan),
    paymentProvider: isYooKassaConfigured() ? 'yookassa' : null,
    purchaseAvailable: isYooKassaConfigured(),
    automaticRenewal: false
  });
});

apiRouter.get('/credit-packs', async (_req, res) => {
  res.json(await creditPacksResponse());
});

apiRouter.get('/planner/task-completion-rewards',requireAuth,asyncHandler(async(req,res)=>{
 const userId=req.user!.id;res.set('Cache-Control','no-store');
 const grants=await prisma.aiRequestRatingGrant.findMany({where:{userId,requestKey:{startsWith:'tasks-completed:'},createdAt:{gte:new Date(Date.now()-86400000)}},select:{id:true,requestKey:true},orderBy:{createdAt:'asc'}});
 const habitCompletions=await habitService.recentCompletionNotices(userId).catch(error=>{console.warn('[Habit completion notices]',error);return [];});
 res.json({userId,habitCompletions,rewards:grants.map(grant=>({id:grant.id,scope:grant.requestKey.startsWith('tasks-completed:daily:')?'daily':'all',bonus:grant.requestKey.startsWith('tasks-completed:daily:')?5:10}))});
}));
apiRouter.get('/planner/strike',requireAuth,asyncHandler(async(req,res)=>{res.set('Cache-Control','no-store');res.json(await getPlannerStrike(req.user!.id));}));
apiRouter.get('/planner/achievements',requireAuth,asyncHandler(async(req,res)=>{res.json(await getPlannerAchievements(req.user!.id));}));
apiRouter.post('/planner/achievements/focus',requireAuth,asyncHandler(async(req,res)=>{
 const {sessionId,action}=req.body??{};
 if(typeof sessionId!=='string'||!(/^[a-zA-Z0-9-]{16,80}$/).test(sessionId)||!(action==='start'||action==='tick'||action==='stop')){res.status(400).json({error:'Некорректная фокус-сессия'});return;}
 res.json(await recordAchievementFocus(req.user!.id,sessionId,action));
}));

apiRouter.get('/credits/statistics', requireAuth, asyncHandler(async (req, res) => {
  res.json({ statistics: await getCreditUsageStatistics(req.user!.id) });
}));

apiRouter.post('/auth/logout', (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, { ...authService.cookieOptions(), maxAge: undefined });
  // Critical for sessions upgraded from guest to registered in-place.
  // Clearing JWT alone allowed /auth/me to immediately restore the same user
  // through a still-valid signed btm_device cookie.
  res.clearCookie(DEVICE_COOKIE_NAME, { ...authService.deviceCookieOptions(), maxAge: undefined });
  res.json({ ok: true });
});

apiRouter.patch('/user/profile', requireAuth, async (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  const emailRaw = String(req.body?.email ?? '').trim().toLowerCase();
  const currentPassword = String(req.body?.currentPassword ?? '');
  const newPassword = String(req.body?.newPassword ?? '');
  const usernameProvided = Object.prototype.hasOwnProperty.call(req.body ?? {}, 'username');
  const requestedUsername = usernameProvided && typeof req.body.username === 'string'
    ? normalizeAccountLogin(req.body.username) : null;
  // Registration and profile edits use the same canonical lowercase login.
  if (usernameProvided && (!requestedUsername || requestedUsername.length < 3 || requestedUsername.length > 50)) {
    res.status(400).json({ error: 'Логин должен содержать от 3 до 50 символов' });
    return;
  }

  if (name.length > 100) {
    res.status(400).json({ error: 'Имя должно содержать не более 100 символов' });
    return;
  }
  if (emailRaw.length > 254 || (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw))) {
    res.status(400).json({ error: 'Укажите корректную почту' });
    return;
  }
  if (newPassword && newPassword.length < 6) {
    res.status(400).json({ error: 'Новый пароль должен содержать минимум 6 символов' });
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
  // A Telegram-linked account is an authenticated account as well, even
  // when it was created before we required an email/username.
  // Telegram Mini App logs in via signed initData and receives the same JWT.
  if (!user || !(user.username || user.email || user.googleSub || user.telegramChatId || user.yandexSub || user.vkSub)) {
    res.status(403).json({ error: 'Настройки профиля доступны только для аккаунта' });
    return;
  }
  if (user.trialCreditsPendingEmailVerification && !user.emailVerifiedAt && !user.yandexSub && !user.vkSub && !emailRaw) {
    res.status(400).json({error:'Для завершения регистрации подтвердите почту или привяжите Яндекс ID / VK ID'}); return;
  }
  const usernameChanged = requestedUsername !== null && requestedUsername !== user.username;
  if (usernameChanged && user.passwordHash && !authService.verifyPassword(currentPassword, user.passwordHash)) {
    res.status(400).json({ error: 'Для изменения логина укажите текущий пароль' });
    return;
  }
  if (usernameChanged) {
    const owner = await prisma.user.findFirst({
      where: { username: { equals: requestedUsername!, mode: 'insensitive' } },
      select: { id: true }
    });
    if (owner && owner.id !== user.id) {
      res.status(409).json({ error: 'Этот логин уже занят другим пользователем' });
      return;
    }
  }
  if (newPassword && user.passwordHash && !authService.verifyPassword(currentPassword, user.passwordHash)) {
    res.status(400).json({ error: 'Текущий пароль указан неверно' });
    return;
  }
  if (emailRaw !== (user.pendingEmail ?? user.email ?? '') &&
      user.passwordHash && !authService.verifyPassword(currentPassword, user.passwordHash)) {
    res.status(400).json({ error: 'Для изменения почты укажите текущий пароль' });
    return;
  }


  try {
    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        name: name || null,
        ...(usernameChanged ? { username: requestedUsername } : {}),
        // The existing verified address remains active until the replacement is proven.
        ...(emailRaw === (user.pendingEmail ?? user.email ?? '') ? {} : emailRaw
          ? { pendingEmail: emailRaw }
          : { email: null, pendingEmail: null, emailVerifiedAt: null }),
        ...(newPassword ? {
          passwordHash: authService.hashPassword(newPassword),
          passwordChangedAt: new Date(),
          authVersion: { increment: 1 }
        } : {})
      }
    });
    setAuthCookies(res, updatedUser);
    let emailDelivery: 'SENT' | 'FAILED' | 'NOT_REQUESTED' = 'NOT_REQUESTED';
    if (updatedUser.pendingEmail && updatedUser.pendingEmail !== user.pendingEmail && accountEmailService.accountMailConfigured()) {
      try {
        await accountEmailService.requestVerification(updatedUser.id);
        emailDelivery = 'SENT';
      } catch (error) {
        emailDelivery = 'FAILED';
        console.warn('[AuthEmail] profile verification mail delivery failed; ' + accountMailFailureDiagnostic(error));
      }
    }
    res.json({ user: await toAuthUser(updatedUser), emailDelivery });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const fields = Array.isArray(error.meta?.target) ? error.meta.target : [];
      res.status(409).json({ error: fields.includes('username') ? 'Этот логин уже занят другим пользователем' : 'Эта почта уже используется' });
      return;
    }
    throw error;
  }
});

apiRouter.delete('/user/account', requireAuth, asyncHandler(async (req, res) => {
  const userId=req.user!.id;
  try {
    const deleted=await prisma.$transaction(async tx=>{
      const memberships=await tx.organizationMember.findMany({where:{userId},select:{id:true,organizationId:true,role:true}});
      for(const membership of memberships){
        if(membership.role!=='OWNER')continue;
        const owners=await tx.organizationMember.count({where:{organizationId:membership.organizationId,role:'OWNER'}});
        if(owners<=1)return false;
      }
      for(const membership of memberships){
        await recordWorkAudit(tx,membership.organizationId,userId,'ACCOUNT_REMOVED',membership.id,{role:membership.role});
      }
      await tx.user.delete({where:{id:userId}});
      return true;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(!deleted){res.status(409).json({error:'Вы последний владелец организации Work. Перед удалением аккаунта назначьте другого владельца.'});return;}
  }catch(error){
    if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2034'){
      res.status(409).json({error:'Данные организации изменились. Повторите действие.'});return;
    }
    throw error;
  }
  res.clearCookie(AUTH_COOKIE_NAME, { ...authService.cookieOptions(), maxAge: undefined });
  res.clearCookie(DEVICE_COOKIE_NAME, { ...authService.deviceCookieOptions(), maxAge: undefined });
  res.json({ ok: true });
}));

const requireAdminPassword = (req: any, res: any): boolean => {
  const ip = rateLimitIpKey(req);
  if (rejectOnRateLimit(res, adminRequestLimiter.consume(ip))) return false;
  if (rejectOnRateLimit(res, adminPasswordFailureLimiter.inspect(ip))) return false;

  const configuredPassword = process.env[ADMIN_PANEL_PASSWORD_ENV]?.trim();
  if (!configuredPassword) {
    res.status(503).json({ error: `Переменная окружения ${ADMIN_PANEL_PASSWORD_ENV} не задана` });
    return false;
  }
  const providedPassword = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!providedPassword) {
    adminPasswordFailureLimiter.record(ip);
    res.status(400).json({ error: 'Введите пароль администратора' });
    return false;
  }

  // Compare fixed-length digests so a malformed password cannot introduce
  // a length-dependent comparison, while retaining the existing admin API.
  const actual = crypto.createHash('sha256').update(providedPassword).digest();
  const expected = crypto.createHash('sha256').update(configuredPassword).digest();
  if (!crypto.timingSafeEqual(actual, expected)) {
    adminPasswordFailureLimiter.record(ip);
    res.status(401).json({ error: 'Неверный пароль администратора' });
    return false;
  }
  return true;
};

apiRouter.post('/admin/marketing/stats',asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!requireAdminPassword(req,res))return;
  res.json(await getMarketingAnalytics(req.body?.period,req.body?.slug));
}));
apiRouter.post('/admin/marketing/links',asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!requireAdminPassword(req,res))return;
  try {res.status(201).json(await createMarketingLink(req.body));}
  catch(error){if(error instanceof TypeError){res.status(400).json({error:error.message});return;}throw error;}
}));
apiRouter.post('/admin/storage/personal-policy', asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!requireAdminPassword(req,res))return;
  try {
    res.json(req.body?.policy===undefined?await getStoragePolicyAdmin():await updateStoragePolicyAdmin(req.body.policy));
  } catch(error) {
    if(error instanceof TypeError){res.status(400).json({error:error.message});return;}
    throw error;
  }
}));
apiRouter.post('/admin/storage/database', asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!requireAdminPassword(req,res))return;
  res.json(await getDatabaseMonitoring());
}));
apiRouter.post('/admin/storage/status', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  if (!requireAdminPassword(req, res)) return;
  res.json(await getPersonalStorageAdminStatus());
}));
apiRouter.post('/admin/storage/cleanup/status', asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!requireAdminPassword(req,res))return;
  res.json(await getCleanupStatus());
}));
apiRouter.post('/admin/storage/cleanup/control', asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!requireAdminPassword(req,res))return;
  const action=req.body?.action;
  if(action!=='audit'&&action!=='clear'&&action!=='pause'){res.status(400).json({error:'Неизвестная операция'});return;}
  try{res.json(await controlCleanup(action,req.body));}
  catch(e){if(e instanceof CleanupControlError){res.status(409).json({error:e.message});return;}throw e;}
}));
apiRouter.post('/admin/storage/backup/status', asyncHandler(async (req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!requireAdminPassword(req,res)) return;
  res.json(await getStorageBackupStatus());
}));
apiRouter.post('/admin/storage/backup/policy', asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!requireAdminPassword(req,res))return;
  if(typeof req.body?.incremental!=='boolean'){res.status(400).json({error:'Некорректный режим копирования'});return;}
  try{res.json(await configureIncrementalBackup(req.body.incremental,req.body.lifecycleConfirmed===true));}
  catch(e){if(e instanceof StorageBackupControlError){res.status(409).json({error:e.message});return;}throw e;}
}));
apiRouter.post('/admin/storage/backup/control', asyncHandler(async (req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!requireAdminPassword(req,res)) return;
  const action=req.body?.action;
  if(action!=='start' && action!=='pause' && action!=='resume' && action!=='abandon') {res.status(400).json({error:'Неизвестная операция'});return;}
  try {res.json(await controlStorageBackup(action));}
  catch(error) {
    if(error instanceof StorageBackupControlError){res.status(409).json({error:error.message});return;}
    throw error;
  }
}));
apiRouter.post('/admin/storage/probe', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  if (!requireAdminPassword(req, res)) return;
  res.json(await probePersonalS3());
}));

apiRouter.post('/admin/storage/migration/control', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  if (!requireAdminPassword(req, res)) return;
  const action = req.body?.action;
  if (action !== 'start' && action !== 'pause') { res.status(400).json({ error: 'Неизвестная операция миграции' }); return; }
  try {
    res.json(await controlPersonalMigration(action, req.body?.backupConfirmed === true));
  } catch (error) {
    if (error instanceof MigrationControlError) { res.status(409).json({ error: error.message }); return; }
    throw error;
  }
}));

apiRouter.post('/admin/organizations', asyncHandler(async(req,res)=>{
  if(!requireAdminPassword(req,res))return;
  const organizations=await prisma.organization.findMany({
    orderBy:{createdAt:'desc'},take:500,
    select:{id:true,name:true,aiCreditsMilli:true,aiModel:true,createdAt:true,storageQuotaMiB:true,...workPolicyFields,
      _count:{select:{members:true,projects:true}}}
  });
  res.set('Cache-Control','no-store');
  res.json({organizations:organizations.map(({_count,...item})=>({...item,membersCount:_count.members,projectsCount:_count.projects}))});
}));
// The service identity is unique to a tenant, never a personal or owner account.
async function ensureWorkServiceIdentity(tx:Prisma.TransactionClient,organizationId:string){
 const userId=workServiceUserId(organizationId);
 const user=await tx.user.upsert({where:{id:userId},create:{id:userId,name:'Администратор сервиса',username:newWorkLogin(),passwordHash:authService.hashPassword(newWorkPassword()),workManagedOrganizationId:organizationId},update:{name:'Администратор сервиса'},select:{id:true,workManagedOrganizationId:true}});
 if(user.workManagedOrganizationId!==organizationId)throw new Error('Invalid service identity');
 await tx.organizationMember.upsert({where:{organizationId_userId:{organizationId,userId}},create:{organizationId,userId,role:'OWNER',socialRole:'editor'},update:{role:'OWNER',customRoleId:null,socialRole:'editor'}});
 return userId;
}
async function issuePlatformWorkLink(tx:Prisma.TransactionClient,organizationId:string,purpose:'owner'|'service'){
 const userId=await ensureWorkServiceIdentity(tx,organizationId);
 await tx.organizationInvitation.updateMany({where:{organizationId,createdById:userId,purpose,usedAt:null,revokedAt:null},data:{revokedAt:new Date()}});
 const token=createInvitationToken();
 const invitation=await tx.organizationInvitation.create({data:{organizationId,createdById:userId,tokenHash:invitationTokenHash(token),purpose,role:'OWNER',expiresAt:new Date(Date.now()+(purpose==='service'?120000:INVITATION_LIFETIME_MS))}});
 await recordWorkAudit(tx,organizationId,'platform-admin','INVITATION_CREATED',invitation.id,{purpose});
 return purpose==='owner'?'https://work.planirovych.ru/join/'+token:'https://work.planirovych.ru/service-entry#'+token;
}
apiRouter.post('/admin/organizations/create',asyncHandler(async(req,res)=>{
  if(!requireAdminPassword(req,res))return;
  const name=normalizeOrganizationName(req.body?.name),ownerUserId=req.body?.ownerUserId??'';
  const enabledModules=parseWorkKeys(req.body?.enabledModules??['projects'],WORK_MODULES);
  const hiddenTabs=parseWorkKeys(req.body?.hiddenTabs??['ai'],WORK_OPTIONAL_TABS);
  if(!name||typeof ownerUserId!=='string'||ownerUserId.length>128||!enabledModules||!hiddenTabs){res.status(400).json({error:'Укажите название и корректные модули'});return;}
  if(!enabledModules.includes('ai')&&!hiddenTabs.includes('ai'))hiddenTabs.push('ai');
  const result=await prisma.$transaction(async tx=>{
    const owner=ownerUserId?await tx.user.findUnique({where:{id:ownerUserId},select:{id:true,deviceId:true,username:true,passwordHash:true,googleSub:true,email:true,telegramChatId:true,workManagedOrganizationId:true}}):null;
    if(ownerUserId&&(!owner||isGuestAccount(owner)||owner.workManagedOrganizationId))return null;
    const created=await tx.organization.create({data:{name,enabledModules,hiddenTabs,...(owner?{members:{create:{userId:owner.id,role:'OWNER' as const}}}:{})},select:{id:true,name:true,aiCreditsMilli:true,aiModel:true,createdAt:true,storageQuotaMiB:true,...workPolicyFields}});
    const invitationUrl=owner?null:await issuePlatformWorkLink(tx,created.id,'owner');
    await recordWorkAudit(tx,created.id,'platform-admin','ORGANIZATION_CREATED',created.id,{ownerUserId:owner?.id??null});
    return {organization:{...created,membersCount:1,projectsCount:0},invitationUrl};
  },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  if(!result){res.status(400).json({error:'Выберите личный зарегистрированный аккаунт или приглашение по ссылке'});return;}
  res.set('Cache-Control','private, no-store');res.status(201).json(result);
}));
apiRouter.post('/admin/organizations/:id/access-link',asyncHandler(async(req,res)=>{
 if(!requireAdminPassword(req,res))return;
 const purpose=req.body?.purpose;if(purpose!=='owner'&&purpose!=='service'){res.status(400).json({error:'Некорректный вид ссылки'});return;}
 const url=await prisma.$transaction(async tx=>{
  if(!await tx.organization.findUnique({where:{id:req.params.id},select:{id:true}}))return null;
  return issuePlatformWorkLink(tx,req.params.id,purpose);
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 if(!url){res.status(404).json({error:'Организация не найдена'});return;}
 res.set('Cache-Control','private, no-store');res.json({url});
}));
apiRouter.post('/admin/organizations/:id/modules',asyncHandler(async(req,res)=>{
  if(!requireAdminPassword(req,res))return;
  const enabledModules=parseWorkKeys(req.body?.enabledModules,WORK_MODULES);
  const hiddenTabs=parseWorkKeys(req.body?.hiddenTabs,WORK_OPTIONAL_TABS);
  if(!enabledModules||!hiddenTabs){res.status(400).json({error:'Некорректная конфигурация модулей'});return;}
  if(!enabledModules.includes('ai')&&!hiddenTabs.includes('ai'))hiddenTabs.push('ai');
  try{
    const policy=await prisma.$transaction(async tx=>{
      const previous=await tx.organization.findUnique({where:{id:req.params.id},select:workPolicyFields});
      if(!previous)return null;
      const policy=await tx.organization.update({where:{id:req.params.id},data:{enabledModules,hiddenTabs},select:workPolicyFields});
      if(workModuleEnabled(previous.enabledModules,'ai')&&!workModuleEnabled(enabledModules,'ai')){
        await tx.organizationAiMonitoringJob.updateMany({where:{organizationId:req.params.id,state:'PENDING'},data:{state:'CANCELLED'}});
        await tx.organizationWorkTask.updateMany({where:{project:{organizationId:req.params.id},aiMonitoringEnabled:true},data:{aiMonitoringEnabled:false,aiMonitoringRevision:{increment:1}}});
      }
      await recordWorkAudit(tx,req.params.id,'platform-admin','MODULES_UPDATED',req.params.id,{enabledModules,hiddenTabs});
      return policy;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(!policy){res.status(404).json({error:'Организация не найдена'});return;}
    res.set('Cache-Control','no-store');res.json({policy});
  }catch(error){
    if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==='P2034'){res.status(409).json({error:'Настройки изменились одновременно. Обновите список организаций.'});return;}
    throw error;
  }
}));
apiRouter.post('/admin/organizations/:id/schedule-preset',asyncHandler(async(req,res)=>{
 if(!requireAdminPassword(req,res))return;
 const preset=req.body?.preset;if(preset!=='cosmos'&&preset!=='territory'){res.status(400).json({error:'Неизвестный шаблон'});return;}
 const result=await prisma.$transaction(async tx=>{
  const org=await tx.organization.findUnique({where:{id:req.params.id},select:{id:true,enabledModules:true}});if(!org)return 'missing';
  if(!workModuleEnabled(org.enabledModules,'schedule'))return 'disabled';
  await applySchedulePreset(tx,org.id,preset);await recordWorkAudit(tx,org.id,'platform-admin','CATALOG_TEMPLATE_APPLIED',org.id,{template:preset});return 'ok';
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 if(result!=='ok'){res.status(result==='missing'?404:409).json({error:result==='missing'?'Организация не найдена':'Сначала включите расписание'});return;}res.json({ok:true});
}));
apiRouter.post('/admin/organizations/:id/managed-members',asyncHandler(async(req,res)=>{
 if(!requireAdminPassword(req,res))return;res.set('Cache-Control','private, no-store');
 const members=await prisma.organizationMember.findMany({where:{organizationId:req.params.id,user:{workManagedOrganizationId:req.params.id},userId:{not:workServiceUserId(req.params.id)}},select:{id:true,user:{select:{name:true,username:true}}}});res.json({members:members.map(m=>({id:m.id,name:m.user.name,login:m.user.username}))});
}));
apiRouter.post('/admin/organizations/:id/members/:memberId/credentials',asyncHandler(async(req,res)=>{
 if(!requireAdminPassword(req,res))return;res.set('Cache-Control','private, no-store');
 const result=await prisma.$transaction(tx=>changeManagedCredentials(tx,req.params.id,req.params.memberId,'platform-admin',req.body?.login,req.body?.resetPassword===true),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 if(result.status!=='ok'){res.status(result.status==='missing'?404:409).json({error:'Недоступный корпоративный аккаунт или логин (формат work_...)'});return;}
 res.json({login:result.login,password:result.password});
}));
apiRouter.post('/admin/organizations/:id/storage-quota',asyncHandler(async(req,res)=>{
 if(!requireAdminPassword(req,res))return;
 const quotaMiB=req.body?.quotaMiB;
 if(!Number.isInteger(quotaMiB)||quotaMiB<0||quotaMiB>1048576){res.status(400).json({error:'Квота от 0 до 1048576 МиБ'});return;}
 const result=await prisma.$transaction(async tx=>{
  const org=await tx.organization.findUnique({where:{id:req.params.id},select:{id:true}});if(!org)return null;
  const updated=await tx.organization.update({where:{id:org.id},data:{storageQuotaMiB:quotaMiB},select:{storageQuotaMiB:true}});
  await recordWorkAudit(tx,org.id,'platform-admin','STORAGE_UPDATED',org.id,{quotaMiB});return updated;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 if(!result){res.status(404).json({error:'Организация не найдена'});return;}res.set('Cache-Control','no-store');res.json(result);
}));
apiRouter.post('/admin/organizations/:id/credits',asyncHandler(async(req,res)=>{
  if(!requireAdminPassword(req,res))return;
  const amountMilli=validateCompanyCreditAmount(req.body?.creditsToAdd);
  if(!amountMilli){res.status(400).json({error:'Введите от 1 до 100000 целых кредитов'});return;}
  const org=await prisma.organization.findUnique({where:{id:req.params.id},select:{id:true}});
  if(!org){res.status(404).json({error:'Организация не найдена'});return;}
  const balanceMilli=await grantCompanyCredits(org.id,amountMilli,null);
  res.set('Cache-Control','no-store');
  res.json({organizationId:org.id,aiCreditsMilli:balanceMilli});
}));
apiRouter.post('/admin/organizations/:id/credit-history',asyncHandler(async(req,res)=>{
  if(!requireAdminPassword(req,res))return;
  const history=await prisma.organizationAiCreditLedger.findMany({where:{organizationId:req.params.id},
    orderBy:{createdAt:'desc'},take:100,select:{id:true,kind:true,deltaMilli:true,createdAt:true}});
  res.set('Cache-Control','no-store');
  res.json({history});
}));

apiRouter.post('/admin/users', async (req, res) => {
  if (!requireAdminPassword(req, res)) return;

  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      email: true,
      username: true,
      telegramChatId: true,
      deviceId: true, passwordHash: true, googleSub: true,
      subscriptionPlan: true,
      professionalAiModelSelection:true,
      subscriptionExpiresAt: true,
      subscriptionAllowanceMilli: true,
      aiCredits: true,
      aiCreditsPeriod: true,
      aiIncludedCreditsMilli: true,
      aiBonusCreditsMilli: true,
      aiPurchasedCreditsMilli: true,
      createdAt: true
    }
  });

  res.set('Cache-Control', 'no-store');
  res.json({ users: users.map(({ telegramChatId, deviceId, passwordHash, googleSub, ...user }) => ({
    ...user,
    isGuest: isGuestAccount({ ...user, telegramChatId, deviceId, passwordHash, googleSub }),
    telegramLinked: Boolean(telegramChatId)
  })) });
});


apiRouter.post('/admin/users/:userId/professional-model-selection',asyncHandler(async(req,res)=>{
  if(!requireAdminPassword(req,res))return;
  if(typeof req.body?.enabled!=='boolean'){res.status(400).json({error:'enabled must be boolean'});return;}
  const user=await prisma.user.updateMany({where:{id:req.params.userId},data:{professionalAiModelSelection:false}});
  if(!user.count){res.status(404).json({error:'Пользователь не найден'});return;}
  res.set('Cache-Control','no-store');
  res.json({user:{id:req.params.userId,professionalAiModelSelection:false}});
}));

const telegramAuthError = (res: Response, error: unknown) => {
  if (error instanceof SubscriptionAccessError) res.status(403).json({error:error.message,code:error.code,requiredPlan:error.requiredPlan});
  else if (error instanceof TelegramUserClientError) {
    res.status(error.statusCode).json({ error: error.message });
  } else if (error instanceof TelegramUserProxyConfigurationError) {
    console.error('[TelegramUserClient] invalid MTProto proxy configuration');
    res.status(503).json({ error: 'Некорректная настройка прокси для Telegram MTProto на сервере' });
  } else {
    res.status(503).json({ error: 'Не удалось выполнить операцию с Telegram. Повторите позже' });
  }
};

apiRouter.post('/admin/subscription-links', async (req, res) => {
  if (!requireAdminPassword(req, res)) return;

  const rawLinks = req.body?.links ?? {};
  const links: Record<SubscriptionPlanKey, string> = { start: '', pro: '', max: '' };
  for (const key of SUBSCRIPTION_PLAN_KEYS) {
    const value = String(rawLinks?.[key] ?? '').trim();
    if (value && !/^https?:\/\//i.test(value)) {
      res.status(400).json({ error: `Ссылка для тарифа ${key} должна начинаться с http:// или https://` });
      return;
    }
    links[key] = value;
  }

  await Promise.all(SUBSCRIPTION_PLAN_KEYS.map((key) => prisma.subscriptionLink.upsert({
    where: { planKey: key },
    create: { planKey: key, url: links[key] },
    update: { url: links[key] }
  })));

  res.json({ links });
});

apiRouter.post('/admin/credit-packs', async (req, res) => {
  if (!requireAdminPassword(req, res)) return;

  const rawLinks = req.body?.links ?? {};
  const links = Object.fromEntries(CREDIT_PACKS.map((pack) => [pack.key, ''])) as Record<CreditPackKey, string>;
  for (const pack of CREDIT_PACKS) {
    const value = String(rawLinks?.[pack.key] ?? '').trim();
    if (value && !/^https?:\/\//i.test(value)) {
      res.status(400).json({ error: `Ссылка для пакета ${pack.name} должна начинаться с http:// или https://` });
      return;
    }
    links[pack.key] = value;
  }

  await Promise.all(CREDIT_PACKS.map((pack) => prisma.creditPack.upsert({
    where: { key: pack.key },
    create: { key: pack.key, name: pack.name, creditsAmount: pack.creditsAmount, price: pack.price, paymentUrl: links[pack.key] },
    update: { name: pack.name, creditsAmount: pack.creditsAmount, price: pack.price, paymentUrl: links[pack.key] }
  })));

  res.json({ links });
});

apiRouter.post('/admin/users/:userId/subscription', asyncHandler(async (req, res) => {
  if (!requireAdminPassword(req, res)) return;
  const userId = String(req.params.userId ?? '').trim();
  const subscriptionPlan = String(req.body?.subscriptionPlan ?? '').trim() as AdminSubscriptionPlanKey;
  if (!userId || !(ADMIN_SUBSCRIPTION_PLAN_KEYS as readonly string[]).includes(subscriptionPlan)) {
    res.status(400).json({ error: 'Не указан пользователь или неизвестный тариф' });
    return;
  }
  try {
    const result = await setAdminSubscription({
      userId, subscriptionPlan, requestId: String(req.body?.requestId ?? ''),
      expectedPeriod: req.body?.expectedPeriod, expectedPlan: req.body?.expectedPlan,
      expectedExpiresAt: req.body?.expectedExpiresAt, reason: req.body?.reason ?? ''
    });
    res.set('Cache-Control', 'no-store');
    res.json(result);
  } catch (error) {
    if (error instanceof AdminSubscriptionError) {
      res.status(error.status).json({ error: error.message }); return;
    }
    throw error;
  }
}));

apiRouter.post('/admin/users/:userId/subscription-allowance', asyncHandler(async (req,res)=>{
  if(!requireAdminPassword(req,res))return;
  try{
    const result=await setAdminSubscriptionAllowance({userId:req.params.userId,credits:req.body?.credits,expectedPeriod:req.body?.expectedPeriod,expectedAllowanceMilli:req.body?.expectedAllowanceMilli,requestId:String(req.body?.requestId??''),reason:req.body?.reason??''});
    res.set('Cache-Control','no-store');res.json(result);
  }catch(error){if(error instanceof AdminSubscriptionError){res.status(error.status).json({error:error.message});return;}throw error;}
}));

apiRouter.post('/admin/users/:userId/subscription-daily-reset',asyncHandler(async(req,res)=>{
 if(!requireAdminPassword(req,res))return;
 try{const result=await resetAdminDailySubscriptionLimit({userId:req.params.userId,expectedPeriod:req.body?.expectedPeriod,requestId:String(req.body?.requestId??''),reason:req.body?.reason??''});res.set('Cache-Control','no-store');res.json(result);}
 catch(error){if(error instanceof AdminSubscriptionError){res.status(error.status).json({error:error.message});return;}throw error;}
}));
apiRouter.post('/admin/users/:userId/subscription-history', asyncHandler(async (req, res) => {
  if (!requireAdminPassword(req, res)) return;
  const history = await prisma.adminSubscriptionChange.findMany({
    where: { userId: req.params.userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 50
  });
  res.set('Cache-Control', 'no-store');
  res.json({ history });
}));

apiRouter.post('/admin/broadcasts', async (req, res) => {
  if (!requireAdminPassword(req, res)) return;
  const target = String(req.body?.target ?? '').trim();
  const text = String(req.body?.text ?? '').trim();
  const userId = String(req.body?.userId ?? '').trim();
  if (!(ADMIN_BROADCAST_TARGETS as readonly string[]).includes(target)) {
    res.status(400).json({ error: 'Неизвестная аудитория рассылки' });
    return;
  }

  let image: { fileName: string; mimeType: string; contentBase64: string } | null = null;
  if (req.body?.image) {
    const mimeType = String(req.body.image.mimeType ?? '').trim();
    const fileName = String(req.body.image.fileName ?? 'broadcast-image').trim().slice(0, 160) || 'broadcast-image';
    const contentBase64 = String(req.body.image.contentBase64 ?? '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!(ADMIN_BROADCAST_IMAGE_TYPES as readonly string[]).includes(mimeType)) {
      res.status(400).json({ error: 'Для рассылки поддерживаются JPG, PNG и WEBP' });
      return;
    }
    let bytes: Buffer;
    try {
      bytes = Buffer.from(contentBase64, 'base64');
    } catch {
      res.status(400).json({ error: 'Не удалось прочитать изображение' });
      return;
    }
    if (!contentBase64 || bytes.byteLength === 0) {
      res.status(400).json({ error: 'Изображение пустое' });
      return;
    }
    if (bytes.byteLength > ADMIN_BROADCAST_MAX_IMAGE_BYTES) {
      res.status(413).json({ error: 'Изображение должно быть не больше 8 МБ' });
      return;
    }
    image = { fileName, mimeType, contentBase64 };
  }

  if (!text && !image) {
    res.status(400).json({ error: 'Введите текст или прикрепите изображение' });
    return;
  }
  if (text.length > 20_000) {
    res.status(400).json({ error: 'Текст рассылки слишком длинный' });
    return;
  }
  if (target === 'user' && !userId) {
    res.status(400).json({ error: 'Выберите пользователя' });
    return;
  }

  if (target === 'user') {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, telegramChatId: true }
    });
    if (!user) {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    if (!user.telegramChatId) {
      res.status(409).json({ error: 'У пользователя не подключён Telegram-бот' });
      return;
    }
  }

  const where: Prisma.UserWhereInput = target === 'user'
    ? { id: userId, telegramChatId: { not: null } }
    : target === 'paid'
      ? { telegramChatId: { not: null }, subscriptionPlan: { in: [...SUBSCRIPTION_PLAN_KEYS] }, subscriptionExpiresAt: { gt: new Date() } }
      : target === 'free'
        ? { telegramChatId: { not: null }, OR: [{ subscriptionPlan: 'free' }, { subscriptionExpiresAt: null }, { subscriptionExpiresAt: { lte: new Date() } }] }
        : { telegramChatId: { not: null } };

  const recipients = await prisma.user.findMany({
    where,
    orderBy: { createdAt: 'asc' },
    select: { id: true, telegramChatId: true }
  });

  let sent = 0;
  let failed = 0;
  for (const recipient of recipients) {
    if (!recipient.telegramChatId) continue;
    const delivered = await telegramService.sendAdminBroadcast(recipient.telegramChatId, { text, image });
    if (delivered) sent += 1;
    else failed += 1;
    if (recipients.length > 1) await new Promise((resolve) => setTimeout(resolve, 50));
  }

  res.json({ requested: recipients.length, sent, failed });
});

apiRouter.post('/admin/users/:userId/credit-statistics', async (req, res) => {
  if (!requireAdminPassword(req, res)) return;
  const userId = String(req.params.userId ?? '').trim();
  if (!userId) {
    res.status(400).json({ error: 'Не указан пользователь' });
    return;
  }
  try {
    const [statistics,config,usage]=await Promise.all([
      getCreditUsageStatistics(userId), prisma.notificationAnalysisSettings.findUnique({where:{id:1}}),
      prisma.aiUsageEvent.aggregate({where:{userId,feature:'android_notifications',createdAt:{gte:new Date(Date.now()-30*86400000)}},_sum:{totalTokens:true}})
    ]);
    res.json({statistics:{...statistics,notificationAnalysis:{models:notificationModels,model:config?.model??notificationModels[0],tokens:usage._sum.totalTokens??0}}});
  } catch (error) {
    if (error instanceof Error && error.message === 'User not found') {
      res.status(404).json({ error: 'Пользователь не найден' });
      return;
    }
    throw error;
  }
});

apiRouter.post('/admin/users/:userId/credit-usage-export', async (req, res) => {
  if (!requireAdminPassword(req, res)) return;
  const userId = String(req.params.userId ?? '').trim();
  const month = String(req.body?.month ?? '').trim();
  if (!userId) {
    res.status(400).json({ error: 'Не указан пользователь' });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { name: true, username: true, email: true }
  });
  if (!user) {
    res.status(404).json({ error: 'Пользователь не найден' });
    return;
  }

  try {
    const usage = await getMonthlyCreditUsageExport(userId, month);
    const userLabel = user.name || user.username || user.email || userId;
    const xml = buildCreditUsageExcelXml({ userLabel, month, timeZone: usage.timeZone, rows: usage.rows });
    const safeLabel = userLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 48) || 'user';
    res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="credit-usage-${safeLabel}-${month}.xls"`);
    res.send('\uFEFF' + xml);
  } catch (error) {
    if (error instanceof TypeError) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
});


apiRouter.post('/admin/users/:userId/credits', async (req, res) => {
  if (!requireAdminPassword(req, res)) return;

  const userId = String(req.params.userId ?? '').trim();
  const creditsToAdd = Number(req.body?.creditsToAdd);
  if (!userId) {
    res.status(400).json({ error: 'Не указан пользователь' });
    return;
  }
  if (!Number.isFinite(creditsToAdd) || !Number.isInteger(creditsToAdd)) {
    res.status(400).json({ error: 'Укажите целое количество кредитов' });
    return;
  }
  if (creditsToAdd <= 0) {
    res.status(400).json({ error: 'Количество кредитов должно быть больше нуля' });
    return;
  }

  const updatedUser = await grantBonusCreditsMilli(userId, creditsToMilli(creditsToAdd));

  res.json({ user: {
    id: updatedUser.id,
    aiCredits: updatedUser.aiCredits,
    aiCreditsMilli: updatedUser.aiIncludedCreditsMilli + updatedUser.aiBonusCreditsMilli + updatedUser.aiPurchasedCreditsMilli,
    aiCreditsPeriod: updatedUser.aiCreditsPeriod,
    subscriptionPlan: updatedUser.subscriptionPlan,
    subscriptionExpiresAt: updatedUser.subscriptionExpiresAt,
    aiIncludedCreditsMilli: updatedUser.aiIncludedCreditsMilli,
    aiBonusCreditsMilli: updatedUser.aiBonusCreditsMilli,
    aiPurchasedCreditsMilli: updatedUser.aiPurchasedCreditsMilli
  } });
});


apiRouter.patch('/user/settings', requireAuth, async (req, res) => {
  const data: {
    timeZone?: string;
    morningAiCheckupEnabled?: boolean;
    browserNotificationsEnabled?: boolean;
  plannerWorkspaceMode?: string;
    offerTaskCompletionReport?: boolean;
    morningAiCheckupTime?: string;
    aiCheckupSchedules?: ReturnType<typeof validateAiCheckupSchedules>;
  } = {};

  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'timeZone')) {
    const normalizedTimeZone = normalizeTimeZone(String(req.body?.timeZone ?? ''));
    if (!normalizedTimeZone) {
      res.status(400).json({ error: 'Некорректный часовой пояс' });
      return;
    }
    data.timeZone = normalizedTimeZone;
  }

  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'morningAiCheckupEnabled')) {
    data.morningAiCheckupEnabled = req.body?.morningAiCheckupEnabled === true;
  }

  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'browserNotificationsEnabled')) {
    if (typeof req.body?.browserNotificationsEnabled !== 'boolean') {
      res.status(400).json({ error: 'Укажите логическое значение для уведомлений браузера' });
      return;
    }
    data.browserNotificationsEnabled = req.body.browserNotificationsEnabled;
  }

  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'plannerWorkspaceMode')) {
    if (req.body?.plannerWorkspaceMode !== 'simple' && req.body?.plannerWorkspaceMode !== 'professional') {
      res.status(400).json({ error: 'Некорректный режим Планировыча' });
      return;
    }
    data.plannerWorkspaceMode = req.body.plannerWorkspaceMode;
  }

  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'offerTaskCompletionReport')) {
    if (typeof req.body?.offerTaskCompletionReport !== 'boolean') {
      res.status(400).json({ error: 'Настройка отчёта должна быть логическим значением.' });
      return;
    }
    data.offerTaskCompletionReport = req.body.offerTaskCompletionReport;
  }
  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'morningAiCheckupTime')) {
    const checkupTime = String(req.body?.morningAiCheckupTime ?? '').trim();
    if (!CHECKUP_TIME_PATTERN.test(checkupTime)) {
      res.status(400).json({ error: 'Укажите время чекапа в формате HH:mm' });
      return;
    }
    data.morningAiCheckupTime = checkupTime;
  }

  if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'aiCheckupSchedules')) {
    try { data.aiCheckupSchedules = validateAiCheckupSchedules(req.body.aiCheckupSchedules); }
    catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : 'Некорректное расписание чекапа' }); return; }
  }

  const updatedUser = await prisma.user.update({
    where: { id: req.user!.id },
    data,
    select: {
      id: true,
      email: true,
      username: true,
      name: true,
      avatarUrl: true,
      googleSub: true,
      yandexSub: true,
      vkSub: true,
      emailVerifiedAt: true,
      pendingEmail: true,
      trialCreditsPendingEmailVerification: true,
      passwordHash: true,
      telegramChatId: true,
      deviceId: true,
      aiCredits: true,
      aiCreditsPeriod: true,
      subscriptionPlan: true,
      subscriptionExpiresAt: true,
      subscriptionAllowanceMilli: true,
      aiIncludedCreditsMilli: true,
      aiBonusCreditsMilli: true,
      aiPurchasedCreditsMilli: true,
      aiEfficiencyCreditsSpent: true,
      aiEfficiencyCreditsPeriod: true,
      timeZone: true,
      morningAiCheckupEnabled: true,
      browserNotificationsEnabled: true,
      plannerWorkspaceMode: true,
      offerTaskCompletionReport: true,
      morningAiCheckupTime: true,
      aiCheckupSchedules: true,
      efficiencyScore: true,
      efficiencyTaskScore: true,
      efficiencyHabitScore: true,
      efficiencyAiScore: true,
      efficiencyFocusScore: true,
      efficiencyLastActivityAt: true,
      completedLessonIds: true
    }
  });

  res.json({ user: await toAuthUser(updatedUser) });
});


apiRouter.post('/efficiency/events', requireAuth, async (req, res) => {
  const delta = Number(req.body?.delta ?? 0);
  if (!Number.isFinite(delta) || delta <= 0 || delta > 100) {
    res.status(400).json({ error: 'Некорректное изменение рейтинга' });
    return;
  }

  const bucket = normalizeEfficiencyBucket(req.body?.bucket);
  if (!bucket) {
    res.status(400).json({ error: 'Некорректная категория рейтинга' });
    return;
  }

  const efficiencyState = await persistEfficiencyDelta(req.user!.id, delta, bucket);
  if (efficiencyState === null) {
    res.status(404).json({ error: 'Пользователь не найден' });
    return;
  }

  res.json(efficiencyState);
});

// Claim once per account, including existing accounts. This is not a completed
// lesson and never changes credits, ratings, or task data.
apiRouter.post('/training/basic/claim', requireAuth, async (req, res) => {
  const show = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${req.user!.id}))`;
    const user = await tx.user.findUnique({ where: { id: req.user!.id }, select: { completedLessonIds: true } });
    if (!user || user.completedLessonIds.includes(BASIC_TRAINING_OFFER_MARKER)) return false;
    await tx.user.update({ where: { id: req.user!.id }, data: { completedLessonIds: [...user.completedLessonIds, BASIC_TRAINING_OFFER_MARKER] } });
    return true;
  });
  res.json({ show });
});

// First visits and opt-out are account-level markers, not rewardable lessons.
apiRouter.post('/training/windows/:lessonId/claim', requireAuth, async (req, res) => {
  const lessonId = req.params.lessonId;
  if (!(LOCAL_TRAINING_IDS as readonly string[]).includes(lessonId)) {
    res.status(400).json({ error: 'Неизвестный урок' }); return;
  }
  const result = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${req.user!.id}))`;
    const user = await tx.user.findUnique({ where: { id: req.user!.id }, select: { completedLessonIds: true } });
    const markers = user?.completedLessonIds ?? [];
    const marker = lessonId + '-seen-v1';
    const legacy = lessonId === 'window-ai' || lessonId === 'window-task' ? 'ai' : 'features';
    if (!user || [marker, lessonId, legacy, LOCAL_TRAINING_DISABLED].some(id => markers.includes(id))) return { show: false, markers };
    const next = [...markers, marker];
    await tx.user.update({ where: { id: req.user!.id }, data: { completedLessonIds: next } });
    return { show: true, markers: next };
  });
  res.json(result);
});
apiRouter.post('/training/windows/disable', requireAuth, async (req, res) => {
  const markers = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${req.user!.id}))`;
    const user = await tx.user.findUnique({ where: { id: req.user!.id }, select: { completedLessonIds: true } });
    if (!user) return [];
    if (user.completedLessonIds.includes(LOCAL_TRAINING_DISABLED)) return user.completedLessonIds;
    const next = [...user.completedLessonIds, LOCAL_TRAINING_DISABLED];
    await tx.user.update({ where: { id: req.user!.id }, data: { completedLessonIds: next } });
    return next;
  });
  res.json({ markers });
});

apiRouter.post('/training/lessons/:lessonId/complete', requireAuth, async (req, res) => {
  const lessonId = req.params.lessonId;
  if (!(TRAINING_LESSON_IDS as readonly string[]).includes(lessonId)) {
    res.status(400).json({ error: 'Неизвестный урок' });
    return;
  }

  const result = await prisma.$transaction(async (tx) => {
    // Сериализуем награждения пользователя, чтобы параллельные запросы не дали награду дважды.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${req.user!.id}))`;
    const user = await tx.user.findUnique({ where: { id: req.user!.id } });
    if (!user) return null;
    if (user.completedLessonIds.includes(lessonId)) return { awarded: false, user };

    const now = new Date();
    const scores = applyEfficiencyPenalty(getEfficiencyBuckets(user), (user.efficiencyLastActivityAt ?? now).getTime(), now.getTime(), user.timeZone ?? DEFAULT_TIMEZONE);
    const available = 100 - sumEfficiencyBuckets(scores);
    scores.task = clampBucketScore(scores.task + Math.min(TRAINING_LESSON_REWARD, Math.max(0, available)));
    await grantBonusCreditsMilliInTransaction(user.id, creditsToMilli(TRAINING_LESSON_REWARD), tx);
    const updated = await tx.user.update({
      where: { id: user.id },
      data: { ...buildEfficiencyUpdateData(scores, now), completedLessonIds: [...user.completedLessonIds, lessonId] }
    });
    return { awarded: true, user: updated };
  });

  if (!result) {
    res.status(404).json({ error: 'Пользователь не найден' });
    return;
  }
  res.json({ awarded: result.awarded, reward: result.awarded ? TRAINING_LESSON_REWARD : 0, user: await toAuthUser(result.user) });
});

apiRouter.get('/auth/me', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.user?.id) {
    // Reading the profile must never reset the inactivity grace period.
    // toAuthUser projects the rating at the time of this read.
    await getAiCreditWallet(req.user.id);
    const freshUser = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (freshUser) {
      // The existing JWT remains valid. Refresh only the legacy device cookie,
      // so guest sessions survive JWT expiry without trusting unsigned cookies.
      if (isGuestAccount(freshUser) && freshUser.deviceId && authService.resolveDeviceId(req) !== freshUser.deviceId) {
        const signedDeviceCookie = authService.signDeviceCookie(freshUser.deviceId);
        if (signedDeviceCookie) {
          res.cookie(DEVICE_COOKIE_NAME, signedDeviceCookie, authService.deviceCookieOptions());
        }
      }
      console.info(`[Auth] me success userId=${freshUser.id} source=cookie ${authRequestContext(req)}`);
      res.json({ user: await toAuthUser(freshUser) });
      return;
    }
  }

  if (req.user) {
    console.warn(`[Auth] me stale user userId=${req.user.id} ${authRequestContext(req)}`);
    res.json({ user: await toAuthUser(req.user) });
    return;
  }

  const user = await ensureDeviceUser(req, res);
  console.info(`[Auth] me created_or_loaded_device_user userId=${user.id} ${authRequestContext(req)}`);
  res.json({ user: await toAuthUser(user) });
});


apiRouter.post('/telegram/link-token', requireAuth, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({where:{id:req.user!.id}});
  if (!user || isGuestAccount(user) || (user.trialCreditsPendingEmailVerification && !user.emailVerifiedAt && !user.yandexSub && !user.vkSub)) {
    res.status(403).json({error:'Сначала войдите через Яндекс ID, VK ID или подтвердите электронную почту'}); return;
  }
  console.info(`[TelegramLink] link-token requested userId=${req.user!.id}`);
  const tokenData = telegramService.createTelegramLinkToken(req.user!.id);
  if (!tokenData) {
    console.warn(`[TelegramLink] link-token request failed: not configured userId=${req.user!.id}`);
    res.status(503).json({ error: 'Telegram link login is not configured' });
    return;
  }

  console.info(`[TelegramLink] link-token response created userId=${req.user!.id} expiresInSeconds=${tokenData.expiresInSeconds}`);
  res.json(tokenData);
}));

apiRouter.post('/miniapp/client-log', (req, res) => {
  const event = typeof req.body?.event === 'string' ? req.body.event.trim().slice(0, 80) : 'unknown';
  const data = req.body?.data && typeof req.body.data === 'object' ? req.body.data : {};
  const userAgent = req.get('user-agent') ?? 'unknown';
  const safeData = JSON.stringify(data).slice(0, 1500);
  console.info(`[MiniAppClient] event=${event} userId=${req.user?.id ?? 'anonymous'} userAgent="${userAgent.slice(0, 180)}" data=${safeData}`);
  res.json({ ok: true });
});

apiRouter.post('/auth/telegram-miniapp', async (req, res) => {
  const initDataRaw = typeof req.body?.initData === 'string' ? req.body.initData.trim() : '';
  const userAgent = req.get('user-agent') ?? 'unknown';
  const ip = req.ip ?? 'unknown';
  console.info(`[MiniApp] auth attempt ip=${ip} userAgent="${userAgent.slice(0, 180)}" initDataLength=${initDataRaw.length}`);

  if (!initDataRaw) {
    console.warn('[MiniApp] auth failed: initData is empty');
    res.status(400).json({ error: 'initData is required' });
    return;
  }

  let telegramUserId: string;
  try {
    const telegramUser = validateTelegramMiniAppInitData(initDataRaw);
    telegramUserId = String(telegramUser.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown validation error';
    console.warn(`[MiniApp] auth failed: invalid initData (${message})`);
    res.status(401).json({ error: 'Invalid Telegram init data' });
    return;
  }

  const user = await prisma.user.findUnique({ where: { telegramChatId: telegramUserId } });
  if (!user) {
    console.warn(`[MiniApp] auth failed: no user linked for telegramChatId=${telegramUserId}`);
    res.status(403).json({ error: 'Telegram account is not linked. Open bot and login first.' });
    return;
  }

  setAuthCookies(res, user);
  console.info(`[MiniApp] auth success userId=${user.id} telegramChatId=${telegramUserId}`);
  res.json({ user: await toAuthUser(user) });
});

apiRouter.post('/auth/telegram-web-login', async (req, res) => {
  const initDataRaw = typeof req.body?.initData === 'string' ? req.body.initData.trim() : '';
  const login = sanitizeLogin(String(req.body?.login ?? ''));
  const password = String(req.body?.password ?? '');
  if (!allowPasswordLoginAttempt(req, res, login)) return;
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken || !initDataRaw) {
    res.status(400).json({ error: 'Откройте форму входа кнопкой в Telegram-боте' });
    return;
  }
  if (!login || !password) {
    res.status(400).json({ error: 'Укажите логин и пароль' });
    return;
  }

  let telegramChatId: string;
  try {
    telegramChatId = String(validateTelegramWebAppInitData(initDataRaw, botToken).id);
  } catch (error) {
    console.warn(`[TelegramWebLogin] invalid init data: ${error instanceof Error ? error.message : 'unknown error'}`);
    res.status(401).json({ error: 'Сессия Telegram устарела. Откройте форму заново' });
    return;
  }

  const user = await findPasswordIdentity(login);
  if (!user?.passwordHash || !authService.verifyPassword(password, user.passwordHash)) {
    console.warn(`[TelegramWebLogin] invalid credentials chatId=${telegramChatId} login=${login}`);
    res.status(401).json({ error: 'Неверный логин или пароль' });
    return;
  }

  accountLoginLimiter.reset(accountRateLimitKey(login));
  await telegramService.completeWebLogin(telegramChatId, user);
  setAuthCookies(res, user);
  console.info(`[TelegramWebLogin] success chatId=${telegramChatId} userId=${user.id}`);
  res.json({ user: await toAuthUser(user) });
});

apiRouter.post('/auth/telegram-web-register', async (req, res) => {
  const initDataRaw = typeof req.body?.initData === 'string' ? req.body.initData.trim() : '';
  const login = sanitizeLogin(String(req.body?.login ?? ''));
  const password = String(req.body?.password ?? '');
  const name = String(req.body?.name ?? '').trim();
  const email = normalizeEmail(req.body?.email);
  if (!email) {
    res.status(400).json({ error: 'Для регистрации необходимо указать корректную электронную почту' });
    return;
  }
  if (!accountEmailService.accountMailConfigured()) {
    res.status(503).json({ error: 'Регистрация по почте временно недоступна. Попробуйте позже.' });
    return;
  }
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken || !initDataRaw) {
    res.status(400).json({ error: 'Откройте форму регистрации кнопкой в Telegram-боте' });
    return;
  }

  let telegramChatId: string;
  try {
    telegramChatId = String(validateTelegramWebAppInitData(initDataRaw, botToken).id);
  } catch (error) {
    console.warn(`[TelegramWebRegister] invalid init data: ${error instanceof Error ? error.message : 'unknown error'}`);
    res.status(401).json({ error: 'Сессия Telegram устарела. Откройте форму заново' });
    return;
  }

  let user;
  try {
    validatePersonalDataConsent(req.body?.consentAccepted);
    user = await accountRegistrationService.register({
      login,
      email,
      password,
      name,
      personalDataConsent: { version: PERSONAL_DATA_CONSENT_VERSION, ipAddress: req.ip }
    });
  } catch (error) {
    if (!(error instanceof AccountRegistrationError)) throw error;
    const response = error.code === 'INVALID_LOGIN'
      ? { status: 400, message: 'Логин должен содержать минимум 3 символа' }
      : error.code === 'INVALID_PASSWORD'
        ? { status: 400, message: 'Пароль должен содержать минимум 6 символов' }
        : error.code === 'CONSENT_REQUIRED'
          ? { status: 400, message: 'Необходимо согласие на обработку персональных данных' }
          : error.code === 'GUEST_SESSION_INVALID'
            ? { status: 409, message: 'Гостевая сессия устарела. Перезагрузите страницу и повторите регистрацию.' }
            : error.code === 'INVALID_EMAIL'
              ? { status: 400, message: 'Укажите корректную электронную почту' }
              : error.code === 'EMAIL_TAKEN'
                ? { status: 409, message: 'Этот адрес почты уже используется другим аккаунтом' }
                : { status: 409, message: 'Логин уже занят' };
    res.status(response.status).json({ error: response.message });
    return;
  }

  await telegramService.completeWebLogin(telegramChatId, user, true);
  setAuthCookies(res, user);
  let emailDelivery: 'SENT' | 'FAILED' = 'FAILED';
  try {
    await accountEmailService.requestVerification(user.id);
    emailDelivery = 'SENT';
  } catch (error) {
    console.warn('[AuthEmail] telegram registration mail delivery failed; ' + accountMailFailureDiagnostic(error));
  }
  console.info(`[TelegramWebRegister] success chatId=${telegramChatId} userId=${user.id}`);
  res.json({ user: await toAuthUser(user), emailDelivery });
});

apiRouter.get('/spheres', requireAuth, sphereController.list);
apiRouter.post('/spheres', requireAuth, sphereController.create);
apiRouter.patch('/spheres/:id', requireAuth, sphereController.update);
apiRouter.delete('/spheres/:id', requireAuth, sphereController.remove);
apiRouter.get('/goals', requireAuth, asyncHandler(async(req,res)=>{res.json(await plannerGoalsService.list(req.user!.id));}));
apiRouter.post('/goals', requireAuth, asyncHandler(async(req,res)=>{res.status(201).json(await plannerGoalsService.create(req.user!.id,req.body));}));
apiRouter.patch('/goals/:id', requireAuth, asyncHandler(async(req,res)=>{res.json(await plannerGoalsService.update(req.user!.id,req.params.id,req.body));}));
apiRouter.delete('/goals/:id', requireAuth, asyncHandler(async(req,res)=>{res.json(await plannerGoalsService.remove(req.user!.id,req.params.id));}));
apiRouter.post('/goals/:id/adjust', requireAuth, asyncHandler(async(req,res)=>{res.json(await plannerGoalsService.adjust(req.user!.id,req.params.id,req.body?.delta));}));
apiRouter.post('/goals/:id/tasks', requireAuth, asyncHandler(async(req,res)=>{res.json(await plannerGoalsService.add(req.user!.id,req.params.id,req.body));}));
apiRouter.delete('/goals/:id/tasks/:taskId', requireAuth, asyncHandler(async(req,res)=>{res.json(await plannerGoalsService.detach(req.user!.id,req.params.id,req.params.taskId));}));
apiRouter.get('/tasks', requireAuth, asyncHandler(taskController.list));
apiRouter.post('/tasks', requireAuth, asyncHandler(taskController.create));
apiRouter.patch('/tasks/:id', requireAuth, asyncHandler(taskController.update));
apiRouter.post('/tasks/:id/bubble-action', requireAuth, asyncHandler(async (req, res) => {
  if (!telegramChatRequestIsSameOrigin(req.get('origin'), req.get('host'), req.get('sec-fetch-site'))) {
    res.status(403).json({ error: 'Недопустимый источник запроса' });
    return;
  }
  try {
    res.json(await bubblePlacementService.apply(req.params.id, req.user!.id, req.body));
  } catch (error) {
    if (error instanceof TypeError) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
}));
apiRouter.get('/tasks/:id/export.docx', requireAuth, asyncHandler(async (req, res) => {
  const file = await exportTaskWord(req.user!.id, req.params.id);
  if (!file) {
    res.status(404).json({ error: 'Задача не найдена или доступ к ней закрыт.' });
    return;
  }
  res.set('Cache-Control', 'private, no-store').attachment('task.docx').type(WORD_DOCUMENT_MIME).send(file);
}));
apiRouter.post('/tasks/:id/completion-report', requireAuth, asyncHandler(async (req, res) => {
  const result = await generateTaskCompletionReport({ userId: req.user!.id, taskId: req.params.id });
  res.json(result);
}));
apiRouter.delete('/tasks/:id', requireAuth, asyncHandler(taskController.remove));
apiRouter.get('/tasks/:id/comments', requireAuth, asyncHandler(taskCommentController.list));
apiRouter.post('/tasks/:id/comments', requireAuth, asyncHandler(taskCommentController.create));
apiRouter.post('/tasks/:id/comments/read', requireAuth, asyncHandler(taskCommentController.markRead));
apiRouter.post('/tasks/:id/comments/read-all', requireAuth, asyncHandler(taskCommentController.markAllRead));
apiRouter.post('/tasks/:id/share', requireAuth, asyncHandler(taskController.createShareLink));
apiRouter.patch('/tasks/:id/collaboration', requireAuth, asyncHandler(taskController.updateCollaboration));
apiRouter.delete('/tasks/:id/collaboration/members/:userId', requireAuth, asyncHandler(taskController.removeCollaborator));
apiRouter.delete('/tasks/:id/collaboration', requireAuth, asyncHandler(taskController.disableCollaboration));
apiRouter.get('/task-shares/:token', requireAuth, asyncHandler(taskController.sharePreview));
apiRouter.post('/task-shares/:token/accept', requireAuth, asyncHandler(taskController.acceptShare));
apiRouter.post('/tasks/:id/calendar/ics-link', requireAuth, asyncHandler(calendarExportController.createLink));
apiRouter.get('/calendar/ics/export', asyncHandler(calendarExportController.exportIcs));
// Notes are private to the signed-in user, independent of tasks and sectors.
// No AI tools receive these records in stage one.
apiRouter.get('/note-groups', requireAuth, asyncHandler(standaloneNoteGroupController.list));
apiRouter.post('/note-groups', requireAuth, asyncHandler(async (req, res) => {
  try { await standaloneNoteGroupController.create(req, res); }
  catch (error) { if (!sendNoteInputError(error, res) && !sendGroupConflict(error, res)) throw error; }
}));
apiRouter.patch('/note-groups/:id', requireAuth, asyncHandler(async (req, res) => {
  try { await standaloneNoteGroupController.update(req, res); }
  catch (error) { if (!sendNoteInputError(error, res) && !sendGroupConflict(error, res)) throw error; }
}));
apiRouter.delete('/note-groups/:id', requireAuth, asyncHandler(standaloneNoteGroupController.remove));

apiRouter.get('/notes', requireAuth, asyncHandler(standaloneNoteController.list));
// Notes rewriting needs only the signed-in user. Never require a connected Telegram account.
apiRouter.post('/notes/quick-rewrite', requireAuth, async (req, res) => {
  if (rejectOnRateLimit(res, notesRewriteLimiter.consume(req.user!.id))) return;
  try {
    const rewritten = await rewriteNotesQuickText(req.user!.id, req.body?.text, req.body?.instruction);
    res.json(rewritten);
  } catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/notes', requireAuth, asyncHandler(async (req, res) => {
  try { await standaloneNoteController.create(req, res); }
  catch (error) { if (!sendNoteInputError(error, res)) throw error; }
}));
apiRouter.patch('/notes/:id', requireAuth, asyncHandler(async (req, res) => {
  try { await standaloneNoteController.update(req, res); }
  catch (error) { if (!sendNoteInputError(error, res)) throw error; }
}));
apiRouter.delete('/notes/:id', requireAuth, asyncHandler(standaloneNoteController.remove));

apiRouter.get('/habits', requireAuth, asyncHandler(habitController.list));
apiRouter.get('/habits/:id/history', requireAuth, asyncHandler(habitController.history));
apiRouter.post('/habits', requireAuth, asyncHandler(habitController.create));
apiRouter.patch('/habits/:id', requireAuth, asyncHandler(habitController.update));
apiRouter.post('/habits/:id/complete', requireAuth, asyncHandler(habitController.complete));
apiRouter.post('/habits/:id/uncomplete', requireAuth, asyncHandler(habitController.uncomplete));
apiRouter.post('/habits/:id/finish', requireAuth, asyncHandler(habitController.finish));
apiRouter.delete('/habits/:id', requireAuth, asyncHandler(habitController.remove));
// Download only the requesting user's still-retained chat uploads.
apiRouter.get('/ai-chat/uploaded-attachments/:messageId/:ordinal/download', requireAuth, asyncHandler(async (req, res) => {
  const ordinal = Number(req.params.ordinal);
  if (!/^[0-9a-z_-]{8,128}$/i.test(req.params.messageId) || !Number.isInteger(ordinal) || ordinal < 0 || ordinal > 7) {
    res.status(400).json({ error: 'Некорректный идентификатор вложения' }); return;
  }
  const file = await prisma.aiConversationAttachment.findFirst({
    where: { userId: req.user!.id, messageId: req.params.messageId, ordinal },
    select: { fileName: true, mimeType: true, size: true, contentBase64: true, objectKey: true, objectSha256: true }
  });
  if (!file) { res.status(404).json({ error: 'Вложение больше не хранится на сервере. Прикрепите его заново.' }); return; }
  const hydrated = await hydrateAiFile('ai-uploads', file);
  const safeName = file.fileName.replace(/[^\\x20-\\x7e]|["\\\\]/g, '_') || 'attachment';
  res.set({
    'Content-Type': file.mimeType || 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
    'Cache-Control': 'private, no-store, max-age=0', 'X-Content-Type-Options': 'nosniff'
  });
  res.send(Buffer.from(hydrated.contentBase64, 'base64'));
}));
apiRouter.get('/user/files', requireAuth, asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  try{res.json(await listPersonalFiles(req.user!.id,req.query));}
  catch(error){if(error instanceof TypeError){res.status(400).json({error:error.message});return;}throw error;}
}));
apiRouter.get('/user/files/:kind/:id/quick-context',requireAuth,asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  try{res.json(await getPersonalQuickFileContext(req.user!.id,req.params.kind,req.params.id));}
  catch(error){if(error instanceof TypeError){res.status(400).json({error:error.message});return;}throw error;}
}));
apiRouter.post('/user/files/delete',requireAuth,mailOrigin,asyncHandler(async(req,res)=>{
  try{res.json(await deletePersonalFiles(req.user!.id,req.body));}
  catch(error){if(error instanceof TypeError){res.status(400).json({error:error.message});return;}throw error;}
}));
apiRouter.get('/user/attachments/storage', requireAuth, asyncHandler(taskAttachmentController.storage));
apiRouter.get('/user/attachments', requireAuth, asyncHandler(taskAttachmentController.listOwned));
apiRouter.delete('/user/attachments', requireAuth, mailOrigin, asyncHandler(taskAttachmentController.removeAllOwned));
apiRouter.delete('/user/attachments/:attachmentId', requireAuth, asyncHandler(taskAttachmentController.removeOwned));
apiRouter.get('/tasks/:id/attachments', requireAuth, asyncHandler(taskAttachmentController.list));
apiRouter.get('/tasks/:id/attachments/:attachmentId/download', requireAuth, asyncHandler(taskAttachmentController.download));
apiRouter.post('/tasks/:id/attachments/:attachmentId/download-link', requireAuth, asyncHandler(taskAttachmentController.createDownloadLink));
apiRouter.get('/task-attachments/download', asyncHandler(taskAttachmentController.downloadWithToken));
apiRouter.post('/tasks/:id/attachments', requireAuth, asyncHandler(taskAttachmentController.create));
apiRouter.delete('/tasks/:id/attachments/:attachmentId', requireAuth, asyncHandler(taskAttachmentController.remove));
apiRouter.get('/dashboard/insights', requireAuth, async (req, res) => res.json(await insightService.list(req.user!.id)));

// PR7: the normal AI chat is available to a signed-in Telegram account owner.
// No admin password or userId from the browser. All side effects continue to
// enforce the existing per-user pilot, MTProto account binding and send limits.
// Reject cross-site requests to these cookie-authenticated, sensitive routes.
const requireTelegramChatOrigin = (req: Request, res: Response, next: NextFunction) => {
  if (!telegramChatRequestIsSameOrigin(
    req.get('origin') || undefined, req.get('host') || undefined, req.get('sec-fetch-site') || undefined
  )) {
    res.status(403).json({ error: 'Запрос Telegram разрешён только из самого Планировыча' });
    return;
  }
  next();
};
const setTelegramChatNoCache = (res: Response) => {
  res.set('Cache-Control', 'no-store, private');
  res.set('Pragma', 'no-cache');
};
// One-click quick sharing from any AI message. User identity is always
// the signed-in cookie principal. No admin password and no arbitrary userId.
apiRouter.get('/telegram-user-client/integrations/status', requireAuth, async (req, res) => {
  setTelegramChatNoCache(res);
  try {
    const [owner, status, capability] = await Promise.all([
      prisma.user.findUnique({ where: { id: req.user!.id }, select: { telegramChatId: true } }),
      telegramUserClientAuth.getStatus(req.user!.id),
      telegramUserChatCapability(req.user!.id)
    ]);
    res.json({ botConnected: Boolean(owner?.telegramChatId), ...status,
      connected: capability.connected, sendEnabled: capability.sendEnabled });
  } catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/integrations/configure', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramUserClientAuth.configure(req.user!.id, req.body?.apiId, req.body?.apiHash)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/integrations/start', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramUserClientAuth.begin(req.user!.id)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/integrations/password', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramUserClientAuth.submitPassword(req.user!.id, req.body?.attemptId, req.body?.telegramPassword)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/integrations/cancel', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramUserClientAuth.cancel(req.user!.id, req.body?.attemptId)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/integrations/disconnect', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramUserClientAuth.disconnect(req.user!.id)); }
  catch (error) { telegramAuthError(res, error); }
});

// Owner-scoped chat settings, inbox and explicit, revocable monitoring consent.
apiRouter.get('/telegram-user-client/assistant/inbox', requireAuth, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramAiInboxFeed(req.user!.id)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/assistant/inbox/:eventId/send-reply', requireAuth, requireTelegramChatOrigin, enforcePremium('telegram'), async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await sendTelegramAiSuggestedReply(req.user!.id, req.params.eventId, req.body?.text)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/assistant/inbox/:eventId/tasks/:index', requireAuth, requireTelegramChatOrigin, enforcePremium('telegram'), async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await approveTelegramAiSuggestedTask(req.user!.id, req.params.eventId, Number(req.params.index))); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.get('/telegram-user-client/assistant/chats', requireAuth, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramAiChatPolicyService.list(req.user!.id)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.put('/telegram-user-client/assistant/chats/:chatId', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramAiChatPolicyService.save(req.user!.id, req.params.chatId, req.body)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.delete('/telegram-user-client/assistant/chats/:chatId', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramAiChatPolicyService.remove(req.user!.id, req.params.chatId)); }
  catch (error) { telegramAuthError(res, error); }
});

apiRouter.post('/telegram-user-client/assistant/chats/:chatId/start', requireAuth, requireTelegramChatOrigin, enforcePremium('telegram'), async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramAiMonitorControl.start(req.user!.id, req.params.chatId)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/assistant/chats/:chatId/stop', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramAiMonitorControl.stop(req.user!.id, req.params.chatId)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/assistant/chats/:chatId/summarize', requireAuth, requireTelegramChatOrigin, enforcePremium('telegram'), async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.status(202).json(await telegramAiMonitorControl.requestSummary(req.user!.id, req.params.chatId)); }
  catch (error) { telegramAuthError(res, error); }
});

apiRouter.post('/telegram-user-client/chat/quick-send', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try {
    if (req.body?.mode === 'REWRITE_AND_SEND') await requireSubscriptionFeature(req.user!.id,'telegram');
    const result = await telegramQuickShare.enqueue(req.user!.id, {
      recipientIds: req.body?.recipientIds, text: req.body?.text,
      instruction: req.body?.instruction, mode: req.body?.mode, requestId: req.body?.requestId
    });
    res.status(202).json(result);
  } catch (error) { telegramAuthError(res, error); }
});
apiRouter.get('/telegram-user-client/chat/quick-send/:jobId', requireAuth, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramQuickShare.status(req.user!.id, req.params.jobId)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/chat/quick-rewrite', requireAuth, requireTelegramChatOrigin, enforcePremium('telegram'), async (req, res) => {
  setTelegramChatNoCache(res);
  try {
    res.json(await telegramQuickShare.rewritePreview(req.user!.id, req.body?.text, req.body?.instruction));
  } catch (error) { telegramAuthError(res, error); }
});

apiRouter.get('/telegram-user-client/chat/status', requireAuth, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramUserChatCapability(req.user!.id)); }
  catch (error) { telegramAuthError(res, error); }
});
// Send recipients are broader than private history: DMs + groups/supergroups.
// Never re-use this list for read/history or expose conversation previews.
apiRouter.post('/telegram-user-client/chat/send-targets', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramUserClientRead.listSendTargets(req.user!.id)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/chat/dialogs', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramUserClientRead.list(req.user!.id)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/chat/history', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramUserClientRead.history(req.user!.id, req.body?.dialogId)); }
  catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/chat/analyze', requireAuth, requireTelegramChatOrigin, enforcePremium('telegram'), async (req, res) => {
  setTelegramChatNoCache(res);
  try {
    res.json(await telegramUserClientDialogAssistant.analyze(req.user!.id, {
      dialogId: req.body?.dialogId, fingerprint: req.body?.fingerprint,
      consent: req.body?.consent, instruction: req.body?.instruction, tone: req.body?.tone
    }));
  } catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/chat/send-preview', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try {
    res.json(await telegramUserClientSend.preview(
      req.user!.id, req.body?.recipientKind, req.body?.username, req.body?.text
    ));
  } catch (error) { telegramAuthError(res, error); }
});
apiRouter.post('/telegram-user-client/chat/send-confirm', requireAuth, requireTelegramChatOrigin, async (req, res) => {
  setTelegramChatNoCache(res);
  try { res.json(await telegramUserClientSend.confirm(req.user!.id, req.body?.confirmationId)); }
  catch (error) { telegramAuthError(res, error); }
});

// Like task-AI chat history: read only the *open* conversation, never
// replace the full project tree just to deliver another assistant message.
apiRouter.get('/ai-chat/projects/:projectId/chats/:chatId/messages', requireAuth, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store, private');
  const userId = req.user!.id;
  const { projectId, chatId } = req.params;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { aiChatProjects: true } });
  const allowedPolicies = await prisma.telegramAiChatPolicy.findMany({
    where: { userId }, select: { id: true, chatTitle: true }, orderBy: { createdAt: 'asc' }
  });
  const ownedMailboxes = await prisma.emailMailbox.findMany({ where: { userId },
    select: { id: true, email: true, provider: true }, orderBy: { createdAt: 'asc' } });
  const projects = canonicalizeMailAssistantProjects(
    canonicalizeTelegramAssistantProjects(user?.aiChatProjects, allowedPolicies), ownedMailboxes);
  const outline = projects.filter((entry) =>
    entry != null && typeof entry === 'object' && !Array.isArray(entry) &&
    typeof (entry as { id?: unknown }).id === 'string')
    .map(entry => ({
      id: String(entry.id), title: String(entry.title ?? ''), color: String(entry.color ?? '#8b5cf6'),
      icon: String(entry.icon ?? '✨'),
      chats: (Array.isArray(entry.chats) ? entry.chats : [])
        .filter((item) =>
          item != null && typeof item === 'object' && !Array.isArray(item) &&
          typeof (item as { id?: unknown }).id === 'string')
        .map(item => ({ id: String(item.id), title: String(item.title ?? ''),
          ...(typeof item.model === 'string' ? { model: item.model } : {}),
          ...(typeof item.modelChangedAt === 'string' ? { modelChangedAt: item.modelChangedAt } : {}) }))
    }));
  if (chatId === 'quick-ai-requests') {
    const messages = await aiAssistantService.listGeneralDialog({ userId });
    res.json({ messages, projectsOutline: outline });
    return;
  }
  const project = projects.find((entry: unknown) =>
    entry !== null && typeof entry === 'object' && !Array.isArray(entry) &&
    (entry as { id?: unknown }).id === projectId) as { chats?: unknown } | undefined;
  const chats = Array.isArray(project?.chats) ? project.chats : [];
  const chat = chats.find((entry: unknown) =>
    entry !== null && typeof entry === 'object' && !Array.isArray(entry) &&
    (entry as { id?: unknown }).id === chatId) as { messages?: unknown } | undefined;
  if (!chat || !Array.isArray(chat.messages)) {
    res.status(404).json({ error: 'Диалог не найден' });
    return;
  }
  let messages = chat.messages as Array<{id?:string;createdAt?:string}>;
  if(projectId==='mail-ai-assistant-project'||projectId==='telegram-ai-assistant-project'){
    const inbox=projectId==='mail-ai-assistant-project'?await mailAssistantInboxFeed(userId):await telegramAiInboxFeed(userId);
    if(!inbox.chats.some(x=>x.id===chatId)){res.status(404).json({error:'Диалог не найден'});return;}
    const merged=new Map(messages.map(m=>[m.id,m]));
    for(const m of inbox.messages.filter(m=>m.chatId===chatId))merged.set(m.id,m);
    messages=[...merged.values()].sort((a,b)=>(a.createdAt??'').localeCompare(b.createdAt??''));
  }
  res.json({ messages: messages.slice(-300), projectsOutline: outline });
}));

apiRouter.get('/ai-chat/projects', requireAuth, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: { aiChatProjects: true }
  });
  const policies = await prisma.telegramAiChatPolicy.findMany({
    where: { userId: req.user!.id }, select: { id: true, chatTitle: true }, orderBy: { createdAt: 'asc' }
  });
  const mailboxes = await prisma.emailMailbox.findMany({ where: { userId: req.user!.id },
    select: { id: true, email: true, provider: true }, orderBy: { createdAt: 'asc' } });
  let canonical = canonicalizeMailAssistantProjects(
    canonicalizeTelegramAssistantProjects(user?.aiChatProjects, policies), mailboxes);
  // Repair historical browser-generated ghost chats in the persisted snapshot.
  // Lock the row and re-read to avoid overwriting messages saved concurrently.
  if (JSON.stringify(user?.aiChatProjects ?? []) !== JSON.stringify(canonical)) {
    canonical = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${req.user!.id} FOR UPDATE`;
      const current = await tx.user.findUniqueOrThrow({
        where: { id: req.user!.id }, select: { aiChatProjects: true }
      });
      const currentPolicies = await tx.telegramAiChatPolicy.findMany({
        where: { userId: req.user!.id }, select: { id: true, chatTitle: true }, orderBy: { createdAt: 'asc' }
      });
      const currentMail = await tx.emailMailbox.findMany({ where: { userId: req.user!.id },
        select: { id: true, email: true, provider: true }, orderBy: { createdAt: 'asc' } });
      const clean = canonicalizeMailAssistantProjects(
        canonicalizeTelegramAssistantProjects(current.aiChatProjects, currentPolicies), currentMail);
      if (JSON.stringify(current.aiChatProjects ?? []) !== JSON.stringify(clean)) {
        await tx.user.update({ where: { id: req.user!.id },
          data: { aiChatProjects: clean as Prisma.InputJsonValue } });
      }
      return clean;
    });
  }
  res.json({ projects: canonical });
}));

// An installation can belong to only one account at a time. The application
// authenticates with the same secure session cookie as the rest of the API.
apiRouter.post('/system-notifications/android-devices', requireAuth, asyncHandler(async (req, res) => {
  if (!validateAndroidPushRegistration(req.body)) {
    res.status(400).json({ error: 'Некорректные параметры устройства' });
    return;
  }
  const { installationId, token } = req.body;
  const userId = req.user!.id;
  await prisma.$transaction(async tx => {
    const current = await tx.androidPushDevice.findUnique({ where: { installationId } });
    if (current?.userId === userId && current.token === token) {
      await tx.androidPushDevice.update({
        where: { id: current.id },
        data: { lastSeenAt: new Date() }
      });
      return;
    }
    // Token rotation and account switching must revoke the former registration.
    await tx.androidPushDevice.deleteMany({
      where: { OR: [{ installationId }, { token }] }
    });
    await tx.androidPushDevice.create({
      data: { userId, installationId, token }
    });
  });
  res.json({ ok: true });
}));

apiRouter.delete('/system-notifications/android-devices', requireAuth, asyncHandler(async (req, res) => {
  const installationId = req.body?.installationId;
  if (typeof installationId !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(installationId)) {
    res.status(400).json({ error: 'Некорректный идентификатор установки' });
    return;
  }
  await prisma.androidPushDevice.deleteMany({
    where: { userId: req.user!.id, installationId }
  });
  res.json({ ok: true });
}));

// iOS has an independent outbox; enabling it cannot consume Android deliveries.
apiRouter.post('/system-notifications/ios-devices', requireAuth, mailOrigin, asyncHandler(async (req, res) => {
  if (!validateIosPushRegistration(req.body) || req.body.accountId !== req.user!.id) {
    res.status(400).json({ error: 'Некорректные параметры устройства' }); return;
  }
  const { installationId, environment } = req.body;
  const token = req.body.token.toLowerCase();
  const userId = req.user!.id;
  if (!iosPushConfigured()) { res.json({ enabled: false }); return; }
  await prisma.$transaction(async tx => {
    const current = await tx.iosPushDevice.findUnique({ where: { installationId } });
    if (current?.userId === userId && current.token === token && current.environment === environment) {
      await tx.iosPushDevice.update({ where: { id: current.id }, data: { lastSeenAt: new Date() } });
      return;
    }
    await tx.iosPushDevice.deleteMany({ where: { OR: [{ installationId }, { token }] } });
    await tx.iosPushDevice.create({ data: { userId, installationId, token, environment } });
  });
  res.json({ enabled: true });
}));

apiRouter.delete('/system-notifications/ios-devices', requireAuth, mailOrigin, asyncHandler(async (req, res) => {
  const installationId = req.body?.installationId;
  if (!isInstallationId(installationId)) {
    res.status(400).json({ error: 'Некорректный идентификатор установки' }); return;
  }
  await prisma.iosPushDevice.deleteMany({ where: { userId: req.user!.id, installationId } });
  res.json({ ok: true });
}));

apiRouter.get('/system-notifications', requireAuth, asyncHandler(async (req, res) => {
  const identity = await prisma.user.findUnique({
    where: { id: req.user!.id },
    select: { username: true, googleSub: true, emailVerifiedAt: true, yandexSub: true, vkSub: true }
  });
  const reminderEventKey = 'account-email-verification-required:' + req.user!.id;
  if (identity && (identity.username || identity.googleSub) && !identity.emailVerifiedAt && !identity.yandexSub && !identity.vkSub) {
    // A single permanent eventKey prevents duplicate notifications on polls,
    // reloads and concurrent app servers. Reading it never creates another.
    await prisma.systemNotification.createMany({
      data: [{
        userId: req.user!.id,
        eventKey: reminderEventKey,
        content: 'Подтвердите электронную почту. Откройте настройки аккаунта, укажите или проверьте адрес и подтвердите его по коду или ссылке из письма.'
      }],
      skipDuplicates: true
    });
  } else if (identity?.emailVerifiedAt || identity?.yandexSub || identity?.vkSub) {
    // An already completed step should not linger as an unread warning.
    await prisma.systemNotification.updateMany({
      where: { userId: req.user!.id, eventKey: reminderEventKey, readAt: null },
      data: { readAt: new Date() }
    });
  }
  const [notifications, unreadCount] = await Promise.all([
    prisma.systemNotification.findMany({
      where: { userId: req.user!.id, createdAt: { lte: new Date() } },
      orderBy: { createdAt: 'desc' },
      take: 50
    }),
    prisma.systemNotification.count({ where: { userId: req.user!.id, readAt: null, createdAt: { lte: new Date() } } })
  ]);
  if (req.query.android === '1') {
    const enriched = await Promise.all(notifications.map(async event => ({ ...event, androidActions: event.readAt ? undefined : JSON.stringify(await describeAndroidNotification(event)) })));
    res.json({ notifications: enriched.reverse(), unreadCount }); return;
  }
  res.json({ notifications: notifications.reverse(), unreadCount });
}));

// Only the owner's persisted notification can authorize an Android action.
apiRouter.post('/system-notifications/:id/android-action', requireAuth, asyncHandler(async (req, res) => {
  if (!telegramChatRequestIsSameOrigin(req.get('origin') || undefined, req.get('host') || undefined, req.get('sec-fetch-site') || undefined)) {
    res.status(403).json({ error: 'Недопустимый источник запроса' }); return;
  }
  const userId = req.user!.id;
  if (req.body?.account !== userId) { res.status(403).json({ error: 'Аккаунт изменился' }); return; }
  const event = await prisma.systemNotification.findFirst({ where: { id: req.params.id, userId, createdAt: { lte: new Date() } } });
  if (!event) { res.status(404).json({ error: 'Уведомление недоступно' }); return; }
  const key = originalAndroidEventKey(event.eventKey);
  const parts = key.split(':');
  const isHabit = parts[0] === 'habit-reminder' && parts.length >= 3;
  const isTask = Boolean(event.taskId && (key.startsWith('reminder:') || key.endsWith(':upcoming') || key.endsWith(':overdue')));
  const isLoan = key.startsWith('economic-loan:');
  const command = req.body?.command;
  const finish = async (message: string) => {
    await prisma.systemNotification.updateMany({ where: { id: event.id, userId }, data: { readAt: new Date() } });
    res.json({ message });
  };
  if (command === 'habit_done' && isHabit) {
    const completionId = 'android-notification-' + event.id;
    const existing = await prisma.habitCompletion.findFirst({ where: { id: completionId, userId, habitId: parts[1] } });
    if (existing) { await finish('Привычка уже отмечена'); return; }
    try {
      await habitService.complete(parts[1], userId, { dateKey: parts[2], amount: 1 }, completionId);
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' &&
        await prisma.habitCompletion.findFirst({ where: { id: completionId, userId, habitId: parts[1] } }))) throw error;
    }
    const spec = await describeAndroidNotification(event);
    await prisma.systemNotification.updateMany({ where: { id: event.id, userId }, data: { readAt: new Date() } });
    res.json({ message: 'Привычка отмечена', progress: spec.progress, max: spec.max }); return;
  }
  if (command === 'task_done' && isTask && event.taskId) {
    if (event.androidActionTaken) { await finish('Действие уже обработано'); return; }
    const task = await currentNotificationTask(event);
    if (!task) { res.status(409).json({ error: 'Задача изменилась или уже выполнена' }); return; }
    const claimed = await prisma.systemNotification.updateMany({ where: { id: event.id, userId, androidActionTaken: null }, data: { androidActionTaken: 'task_done' } });
    if (!claimed.count) { res.status(409).json({ error: 'Действие уже обработано' }); return; }
    // On an uncertain failure, do not advance a recurring task twice.
    await taskService.update(task.id, userId, { status: 'DONE', collaborationScope: 'me' }, { source: 'api:android-notification', requestId: event.id });
    await finish('Задача выполнена'); return;
  }
  if (command === 'snooze' && (isHabit || isTask || isLoan)) {
    if (isHabit) {
      const habit = await prisma.habit.findFirst({ where: { id: parts[1], userId, isArchived: false, isAutoCompleted: false } });
      if (!habit) { res.status(409).json({ error: 'Привычка недоступна' }); return; }
    }
    if (isLoan && !(await describeAndroidNotification(event)).commands.includes('snooze')) { res.status(409).json({ error: 'Кредит недоступен' }); return; }
    if (isTask && !await currentNotificationTask(event)) { res.status(409).json({ error: 'Задача изменилась или уже выполнена' }); return; }
    const at = new Date(Date.now() + 30 * 60_000);
    // Defer a new notification, never alter the task's real deadline.
    await prisma.systemNotification.upsert({
      where: { eventKey: 'android-snooze:' + event.id + ':' + key },
      update: {},
      create: { userId, taskId: event.taskId, eventKey: 'android-snooze:' + event.id + ':' + key,
        androidActionRef: event.androidActionRef, content: event.content, createdAt: at, pushNextAttemptAt: at }
    });
    await finish('Напомним через 30 минут'); return;
  }
  if ((command === 'proposal_approve' || command === 'proposal_reject') && (key.startsWith('telegram-ai-task:') || key.startsWith('mail-ai-task:') || key.startsWith('ai-checkup:') || key.startsWith('android-ai-proposal:'))) {
    const telegram = key.startsWith('telegram-ai-task:');
    const assistant = telegram || key.startsWith('mail-ai-task:');
    const report = key.startsWith('ai-checkup:') ? await prisma.generalAiMessage.findFirst({ where: { id: parts[1], userId }, select: { aiTaskProposalId: true } }) : null;
    const ref = event.androidActionRef ?? report?.aiTaskProposalId;
    const proposal = assistant ? await prisma.aiTaskProposal.findFirst({ where: { userId, requestId: key.substring(key.indexOf(':') + 1), source: telegram ? 'telegram_assistant' : 'email_assistant' } }) :
      ref ? await prisma.aiTaskProposal.findFirst({ where: { id: ref, userId } }) : null;
    if (!proposal) { res.status(404).json({ error: 'Предложение недоступно' }); return; }
    if (proposal.status === 'APPLIED') { await finish('Изменения уже применены'); return; }
    if (proposal.status !== 'PENDING') { res.status(409).json({ error: 'Предложение уже обработано' }); return; }
    const spec = await describeAndroidNotification(event);
    if (!spec.commands.includes(command) || !spec.actionHash || req.body?.actionHash !== spec.actionHash) { res.status(409).json({ error: 'Предложение или настройки изменились. Откройте чат.' }); return; }
    const result = command === 'proposal_approve' ? await applyTaskProposal(userId, proposal.id) : await rejectTaskProposal(userId, proposal.id);
    if (result.status !== (command === 'proposal_approve' ? 'APPLIED' : 'REJECTED')) { res.status(409).json({ error: 'Не удалось обработать предложение' }); return; }
    await finish(command === 'proposal_approve' ? 'Изменения применены' : 'Предложение отклонено'); return;
  }
  if (command === 'reply_send' && key.startsWith('telegram-ai-reply:')) {
    const row = await prisma.telegramAiInboxEvent.findFirst({ where: { id: key, userId } });
    if (!row?.suggestedReplyText || row.suggestedReplyStatus !== 'PENDING') { res.status(409).json({ error: 'Ответ уже обработан или недоступен' }); return; }
    const spec = await describeAndroidNotification(event);
    if (!spec.commands.includes(command) || req.body?.replyHash !== notificationReplyHash(row.suggestedReplyText)) { res.status(409).json({ error: 'Ответ изменился. Откройте чат для проверки.' }); return; }
    const result = await sendTelegramAiSuggestedReply(userId, key, row.suggestedReplyText);
    if (!result.ok) { res.status(409).json({ error: 'Статус отправки требует проверки' }); return; }
    await finish('Ответ отправлен'); return;
  }
  if (command === 'reply_send' && key.startsWith('mail-ai-reply:') && !key.endsWith(':sent')) {
    const row = await prisma.emailAnalysis.findFirst({ where: { id: parts[1], userId, suggestedReplyStatus: 'PENDING' } });
    if (!row?.suggestedReplyText) { res.status(409).json({ error: 'Ответ недоступен' }); return; }
    const spec = await describeAndroidNotification(event);
    if (!spec.commands.includes(command) || req.body?.replyHash !== notificationReplyHash(row.suggestedReplyText)) { res.status(409).json({ error: 'Ответ изменился. Откройте чат для проверки.' }); return; }
    const result = await deliverMailReply(userId, row.id, row.suggestedReplyText);
    if (!result.ok) { res.status(409).json({ error: 'Статус отправки требует проверки' }); return; }
    await finish('Ответ отправлен'); return;
  }
  if ((command === 'economic_approve' || command === 'economic_reject') && key.startsWith('economic-repeat:') && event.androidActionRef) {
    const spec = await describeAndroidNotification(event);
    if (!spec.commands.includes(command) || !spec.actionHash || req.body?.actionHash !== spec.actionHash) { res.status(409).json({ error: 'Предложение изменилось. Откройте чат.' }); return; }
    const result = command === 'economic_approve' ? await applyEconomicProposal(userId, event.androidActionRef) : await rejectEconomicProposal(userId, event.androidActionRef);
    if (result.status !== (command === 'economic_approve' ? 'APPLIED' : 'REJECTED')) { res.status(409).json({ error: 'Не удалось обработать операцию' }); return; }
    await finish(command === 'economic_approve' ? 'Операция записана' : 'Операция пропущена'); return;
  }
  res.status(400).json({ error: 'Действие недоступно для этого уведомления' });
}));

apiRouter.post('/system-notifications/read', requireAuth, asyncHandler(async (req, res) => {
  await prisma.systemNotification.updateMany({
    where: { userId: req.user!.id, readAt: null, createdAt: { lte: new Date() } },
    data: { readAt: new Date() }
  });
  res.json({ ok: true });
}));

apiRouter.put('/ai-chat/projects', requireAuth, asyncHandler(async (req, res) => {
  const projects = req.body?.projects;
  if (!Array.isArray(projects)) {
    res.status(400).json({ error: 'Список проектов должен быть массивом' });
    return;
  }
  const serialized = JSON.stringify(projects);
  if (Buffer.byteLength(serialized, 'utf8') > 2_000_000) {
    res.status(413).json({ error: 'История чатов слишком большая' });
    return;
  }
  // Serialize concurrent website / Mini App saves for one account.
  // Without row locking, an older full snapshot can erase new messages.
  const mergedProjects = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${req.user!.id} FOR UPDATE`;
    const user = await tx.user.findUniqueOrThrow({
      where: { id: req.user!.id }, select: { aiChatProjects: true }
    });
    const policies = await tx.telegramAiChatPolicy.findMany({
      where: { userId: req.user!.id }, select: { id: true, chatTitle: true }, orderBy: { createdAt: 'asc' }
    });
    const currentMail = await tx.emailMailbox.findMany({ where: { userId: req.user!.id },
      select: { id: true, email: true, provider: true }, orderBy: { createdAt: 'asc' } });
    const cleanPrevious = canonicalizeMailAssistantProjects(
      canonicalizeTelegramAssistantProjects(user.aiChatProjects, policies), currentMail);
    const cleanIncoming = canonicalizeMailAssistantProjects(
      canonicalizeTelegramAssistantProjects(projects, policies), currentMail);
    const merged = canonicalizeMailAssistantProjects(
      canonicalizeTelegramAssistantProjects(mergeChatProjectSnapshots(cleanPrevious, cleanIncoming), policies), currentMail
    );
    if (Buffer.byteLength(JSON.stringify(merged), 'utf8') > 2_000_000) {
      throw new Error('История чатов слишком большая');
    }
    await tx.user.update({
      where: { id: req.user!.id }, data: { aiChatProjects: merged as Prisma.InputJsonValue }
    });
    return merged;
  });
  const existingPairs = mergedProjects.flatMap((project: unknown) => {
    if (!project || typeof project !== 'object' || typeof (project as { id?: unknown }).id !== 'string' || !Array.isArray((project as { chats?: unknown }).chats)) return [];
    const projectId = (project as { id: string }).id;
    return ((project as { chats: unknown[] }).chats).flatMap((chat) => chat && typeof chat === 'object' && typeof (chat as { id?: unknown }).id === 'string' ? [{ projectId, chatId: (chat as { id: string }).id }] : []);
  });
  await prisma.aiChatConversationMemory.deleteMany({
    where: {
      userId: req.user!.id,
      ...(existingPairs.length ? { NOT: { OR: existingPairs } } : {})
    }
  });
  await prisma.aiPinnedChatMemory.deleteMany({where:{userId:req.user!.id,scope:{startsWith:'general:[',notIn:existingPairs.map(pair=>'general:'+JSON.stringify([pair.projectId,pair.chatId]))}}});
  res.json({ projects: mergedProjects });
}));

apiRouter.get('/ai-documents/download', asyncHandler(aiGeneratedDocumentController.downloadWithToken));
apiRouter.get('/ai-documents/:id/metadata', requireAuth, asyncHandler(aiGeneratedDocumentController.metadata));
apiRouter.post('/ai-documents/:id/download-link', requireAuth, asyncHandler(aiGeneratedDocumentController.createDownloadLink));
apiRouter.get('/ai-documents/:id/download', requireAuth, asyncHandler(aiGeneratedDocumentController.download));

const taskProposalSameOrigin = (req: Request, res: Response, next: NextFunction) => {
  if (!telegramChatRequestIsSameOrigin(req.get('origin') || undefined, req.get('host') || undefined, req.get('sec-fetch-site') || undefined)) {
    res.status(403).json({ error: 'Запрос разрешён только из Планировыча' });
    return;
  }
  next();
};
// The order is owned by the authenticated account, not a browser or device.
const primarySidebarWidgetIds = ['achievements', 'upcoming', 'completed', 'habits', 'progress', 'sectors', 'notes'];
apiRouter.get('/user/primary-sidebar-order', requireAuth, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { primarySidebarOrder: true } });
  res.set('Cache-Control', 'private, no-store').json({ order: user.primarySidebarOrder });
}));
apiRouter.put('/user/primary-sidebar-order', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  const supplied:unknown=req.body?.order;
  const order=Array.isArray(supplied)&&!supplied.includes('achievements')?['achievements',...supplied]:supplied;
  if (!Array.isArray(order) || order.length !== primarySidebarWidgetIds.length ||
      new Set(order).size !== primarySidebarWidgetIds.length ||
      !order.every(id => typeof id === 'string' && primarySidebarWidgetIds.includes(id))) {
    res.status(400).json({ error: 'Некорректный порядок блоков.' }); return;
  }
  if (req.body?.initialize === true) {
    await prisma.user.updateMany({ where: { id: req.user!.id, primarySidebarOrder: { equals: [] } }, data: { primarySidebarOrder: order } });
  } else {
    await prisma.user.update({ where: { id: req.user!.id }, data: { primarySidebarOrder: order } });
  }
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { primarySidebarOrder: true } });
  res.set('Cache-Control', 'private, no-store').json({ order: user.primarySidebarOrder });
}));
// A deliberately independent, user-initiated checkup. It neither requires
// automatic checkups to be enabled nor consumes their daily scheduling slot.
apiRouter.get('/mascot-wardrobe', requireAuth, asyncHandler(async (req,res) => {
  res.set('Cache-Control','private, no-store').json(await getMascotWardrobe(req.user!.id));
}));
apiRouter.put('/mascot-wardrobe', requireAuth, taskProposalSameOrigin, asyncHandler(async (req,res) => {
  try {
    const state = await equipMascotSkin(req.user!.id,req.body?.variant,req.body?.skinId,req.body?.accessories);
    if (!state) { res.status(409).json({error:'Подписка изменилась. Откройте гардероб заново.'}); return; }
    res.set('Cache-Control','private, no-store').json(state);
  } catch(error) {
    if(error instanceof TypeError) { res.status(400).json({error:error.message}); return; }
    throw error;
  }
}));

// The same-origin check protects the authenticated cookie from cross-site POSTs.
apiRouter.post('/android/tool-result', requireAuth, taskProposalSameOrigin, (req,res)=>{
  res.set('Cache-Control','private, no-store');
  res.status(acceptDeviceResult(req.user!.id, req.body) ? 200 : 404).json({});
});
apiRouter.post('/android/notification-analysis', requireAuth, taskProposalSameOrigin, asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store');
  if(!validBatch(req.body,req.user!.id)){res.status(400).json({error:'Некорректный пакет'});return;}
  try {
    const result=await analyzeNotifications(req.user!.id,req.body);
    res.status(result.status).json({ok:result.status===200,...result});
  } catch(error) {
    if(error instanceof Error && error.message==='Недостаточно AI кредитов'){res.status(402).json({error:error.message});return;}
    res.status(503).json({error:'Анализ временно недоступен'});
  }
}));

apiRouter.post('/admin/notification-analysis',asyncHandler(async(req,res)=>{
  if(!requireAdminPassword(req,res))return;
  const model=req.body?.model;
  if(!notificationModels.includes(model)){res.status(400).json({error:'Неизвестная модель'});return;}
  await prisma.notificationAnalysisSettings.upsert({where:{id:1},create:{id:1,model},update:{model}});
  res.json({model});
}));

apiRouter.post('/ai/checkup/generate', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  try {
    const result = await createAiCheckup({ userId: req.user!.id });
    res.set('Cache-Control', 'no-store, private').status(201).json(result);
  } catch (error) {
    console.error('[AiCheckup] manual generation failed', {
      userId: req.user!.id, reason: error instanceof Error ? error.message.slice(0, 150) : 'unknown'
    });
    const message = error instanceof Error ? error.message : 'Не удалось сформировать ИИ-чекап';
    const insufficient = /Недостаточно (?:AI|ИИ) кредитов/i.test(message);
    res.status(insufficient ? 402 : 503).json({
      error: insufficient ? 'Недостаточно AI кредитов' : 'Не удалось сформировать ИИ-чекап. Попробуйте ещё раз.'
    });
  }
}));

apiRouter.get('/ai/task-proposals/preferences', requireAuth, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: { aiTaskAutoApply: true } });
  res.set('Cache-Control', 'no-store, private').json({ autoApply: user.aiTaskAutoApply });
}));
apiRouter.patch('/ai/task-proposals/preferences', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  if (typeof req.body?.autoApply !== 'boolean') { res.status(400).json({ error: 'autoApply должен быть boolean' }); return; }
  const user = await prisma.user.update({ where: { id: req.user!.id }, data: { aiTaskAutoApply: req.body.autoApply }, select: { aiTaskAutoApply: true } });
  res.json({ autoApply: user.aiTaskAutoApply });
}));
apiRouter.get('/ai/task-proposals/options', requireAuth, asyncHandler(async(req,res)=>{
  res.set('Cache-Control','private, no-store').json(await taskChipOptions(req.user!.id));
}));
apiRouter.get('/ai/task-proposals/:id', requireAuth, asyncHandler(async (req, res) => {
  try { res.set('Cache-Control', 'no-store, private').json(await getTaskProposal(req.user!.id, req.params.id)); }
  catch { res.status(404).json({ error: 'Предложение не найдено' }); }
}));
apiRouter.patch('/ai/task-proposals/:id', requireAuth, taskProposalSameOrigin, asyncHandler(async(req,res)=>{
  try{
    res.set('Cache-Control','private, no-store').json(
      await editTaskProposal(req.user!.id,req.params.id,req.body)
    );
  }catch(cause){
    const message=cause instanceof Error?cause.message:'Не удалось изменить карточку.';
    res.status(message==='Предложение не найдено.'?404:
      /изменил|изменилось|недоступна|актуальную/.test(message)?409:400).json({error:message});
  }
}));
apiRouter.post('/ai/task-proposals/:id/approve', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  try {
    const selectedIndices = req.body?.selectedIndices;
    res.set('Cache-Control', 'no-store, private').json(await applyTaskProposal(req.user!.id, req.params.id, selectedIndices));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Ошибка подтверждения.';
    res.status(message === 'Предложение не найдено.' ? 404 : 400).json({ error: message });
  }
}));
apiRouter.post('/ai/task-proposals/:id/undo', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  try { res.set('Cache-Control', 'no-store, private').json(await undoTaskProposal(req.user!.id, req.params.id)); }
  catch { res.status(404).json({ error: 'Предложение не найдено' }); }
}));
apiRouter.post('/ai/task-proposals/:id/reject', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  try { res.json(await rejectTaskProposal(req.user!.id, req.params.id)); }
  catch { res.status(404).json({ error: 'Предложение не найдено' }); }
}));

apiRouter.post('/ai/audio/live/ticket', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store').json(await createLiveVoiceTicket(req.user!.id, req.body?.context, req.body?.voice));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не удалось открыть голосовой диалог.';
    if (error instanceof SubscriptionAccessError) { res.status(403).json({error:message,code:error.code,requiredPlan:error.requiredPlan}); return; }
    res.status(429).json({ error: message });
  }
}));

const webAudioFailure = (res: Response, error: unknown) => {
  const message = error instanceof Error ? error.message : 'Не удалось обработать аудио.';
  const status = error instanceof WebAudioError ? error.status
    : /Недостаточно (?:AI|ИИ) кредитов/.test(message) ? 402 : 502;
  res.set('Cache-Control', 'no-store, private').status(status).json({
    error: status === 502 ? 'Ошибка сервиса обработки аудио. Попробуйте позже.' : message
  });
};
apiRouter.post('/ai/audio/transcribe', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  try {
    const result = await transcribeWebAudio(req.user!.id, req.body ?? {});
    res.set('Cache-Control', 'no-store, private').json(result);
  } catch (error) { webAudioFailure(res, error); }
}));
apiRouter.post('/ai/audio/speak', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  try {
    const result = await readMessageAloud(req.user!.id, req.body?.text);
    res.set('Content-Type', 'audio/wav');
    res.set('Cache-Control', 'no-store, private');
    res.set('X-AI-Credits-Spent-Milli', String(result.creditsSpentMilli));
    res.send(result.wav);
  } catch (error) { webAudioFailure(res, error); }
}));

apiRouter.post('/ai-chat', requireAuth, validatePlannerAiText, aiController.askAiChat);
apiRouter.get('/ai-general-chat', requireAuth, aiController.getGeneralAssistantHistory);
apiRouter.post('/ai-general-chat', requireAuth, validatePlannerAiText, aiController.askGeneralAssistant);
apiRouter.post('/ai-general-chat/undo', requireAuth, aiController.undoGeneralAssistantAction);
// Lightweight, owner-scoped status of the ONE welcome request for this
// monitoring generation. Shared by desktop and mobile progress indicators.
apiRouter.get('/tasks/:id/monitoring/intro-state', requireAuth, asyncHandler(async (req, res) => {
  try {
    const task = await requireMonitoredTask(req.user!.id, req.params.id);
    const run = await prisma.taskMonitoringRun.findUnique({
      where: { eventKey: monitoringIntroEventKey(task.id, task.aiMonitoringGeneration) },
      select: { state: true }
    });
    res.set('Cache-Control', 'private, no-store').json({
      state: run?.state === 'scheduled' || run?.state === 'processing' ? run.state : null
    });
  } catch {
    res.status(404).json({ error: 'Автомониторинг недоступен' });
  }
}));
apiRouter.get('/tasks/:id/monitoring/diagnostics', requireAuth, asyncHandler(async (req, res) => {
  try {
    const task = await requireMonitoredTask(req.user!.id, req.params.id);
    const [subtasks, runs, pendingTriggers] = await Promise.all([
      prisma.task.findMany({
        where: { parentTaskId: task.id, userId: req.user!.id },
        select: { id: true, status: true, dueDate: true },
        orderBy: { dueDate: 'asc' }, take: 100
      }),
      prisma.taskMonitoringRun.findMany({
        where: { taskId: task.id, kind: 'overdue' },
        select: { sourceTaskId: true, dueAt: true, state: true, updatedAt: true, eventKey: true },
        orderBy: [{ createdAt: 'desc' }], take: 100
      }),
      prisma.taskMonitoringTrigger.count({
        where: { taskId: task.id, state: 'pending' }
      })
    ]);
    const now = new Date();
    res.set('Cache-Control', 'private, no-store').json({
      monitoringEnabled: true, taskId: task.id,
      generation: task.aiMonitoringGeneration,
      task: { status: task.status, dueAt: task.dueDate },
      subtasks,
      queue: runs.map(run => ({
        sourceTaskId: run.sourceTaskId, dueAt: run.dueAt, state: run.state,
        updatedAt: run.updatedAt,
        generationMatches: run.eventKey.includes(':g' + task.aiMonitoringGeneration + ':'),
        isDue: Boolean(run.dueAt && run.dueAt <= now)
      })),
      pendingTriggers
    });
  } catch {
    res.status(404).json({ error: 'Мониторинг выключен или задача недоступна' });
  }
}));
apiRouter.get('/tasks/:id/monitoring/triggers', requireAuth, asyncHandler(async (req, res) => {
  try { res.set('Cache-Control', 'private, no-store').json(await getMonitoringTriggers(req.user!.id, req.params.id)); }
  catch { res.status(404).json({ error: 'Мониторинг недоступен' }); }
}));
apiRouter.delete('/tasks/:id/monitoring/triggers/:triggerId', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  try {
    const result = await cancelMonitoringTrigger(req.user!.id, req.params.id, req.params.triggerId);
    if (!result.ok) return res.status(result.code === 'FOLLOWUP_NOT_FOUND' ? 404 : 400).json(result);
    return res.set('Cache-Control', 'private, no-store').json(result);
  } catch {
    return res.status(404).json({ error: 'Задача или триггер недоступны' });
  }
}));
apiRouter.get('/tasks/:id/monitoring/statuses/unread', requireAuth, asyncHandler(async (req, res) => {
  try { res.set('Cache-Control', 'private, no-store').json(await getMonitoringStatusUnread(req.user!.id, req.params.id)); }
  catch { res.status(404).json({ error: 'Статусы недоступны' }); }
}));
apiRouter.post('/tasks/:id/monitoring/statuses/seen', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  try { res.set('Cache-Control', 'private, no-store').json(await markMonitoringStatusesSeen(req.user!.id, req.params.id)); }
  catch { res.status(404).json({ error: 'Статусы недоступны' }); }
}));
apiRouter.get('/tasks/:id/monitoring/statuses', requireAuth, asyncHandler(async (req, res) => {
  try { res.set('Cache-Control', 'private, no-store').json(await listMonitoringStatuses(req.user!.id, req.params.id)); }
  catch { res.status(404).json({ error: 'Мониторинг недоступен' }); }
}));
apiRouter.post('/tasks/:id/monitoring/statuses', requireAuth, taskProposalSameOrigin, asyncHandler(async (req, res) => {
  try {
    res.set('Cache-Control', 'private, no-store').status(201).json(
      await addMonitoringStatus(req.user!.id, req.params.id, req.body?.label, req.body?.detail)
    );
  } catch (error) {
    res.status(error instanceof TypeError ? 400 : 404).json({ error: error instanceof Error ? error.message : 'Мониторинг недоступен' });
  }
}));
apiRouter.get('/tasks/:id/ai-chat', requireAuth, aiController.getTaskAssistantHistory);
apiRouter.delete('/tasks/:id/ai-chat', requireAuth, aiController.clearTaskAssistantHistory);
apiRouter.post('/tasks/:id/ai-chat', requireAuth, validatePlannerAiText, aiController.askTaskAssistant);
apiRouter.post('/tasks/:id/ai-chat/messages', requireAuth, aiController.appendTaskAssistantMessages);
apiRouter.post('/tasks/:id/participant-messages', requireAuth, asyncHandler(taskParticipantMessageController.send));
apiRouter.post('/tasks/:id/ai-subtasks', requireAuth, aiController.generateSubtasks);
// Retired AI notifications: don't trigger deprecated model calls or affect task monitoring.
apiRouter.post('/tasks/:id/ai-overdue-nudge', requireAuth, (_req, res) => res.status(410).json({ error: 'Уведомления от ИИ больше не поддерживаются' }));
apiRouter.post('/tasks/ai-generate', requireAuth, validatePlannerAiText, aiController.generateTaskFromPrompt);
apiRouter.post('/ai/parse-recurrence', requireAuth, aiController.parseRecurrence);
apiRouter.post('/timeline/ai-optimize', requireAuth, aiController.optimizeTimelineSchedule);
apiRouter.post('/timeline/ai-optimize/apply', requireAuth, aiController.applyTimelineOptimization);
apiRouter.post('/timeline/overdue-postpone-ai', requireAuth, aiController.postponeOverdueWithAi);

apiRouter.post('/telegram-relay', telegramRelayController.webhook);
// Render-only outbound egress. Disabled by default on Timeweb and other deployments.
apiRouter.post('/telegram-bot-api-relay', telegramBotApiRelayController.forward);
apiRouter.post('/telegram/webhook', asyncHandler(telegramController.webhook));
