import { createDeviceTools } from '../services/android-device-tools.service.js';
import { SubscriptionAccessError } from '../services/subscription-access.service.js';
import { startAiIntroOverlay } from '../services/ai-quick-intro.service.js';
import { consumeTelegramAiReadRequest } from '../services/telegram-ai-read-consent.service.js';
import { telegramChatRequestIsSameOrigin } from '../lib/telegram-chat-origin.js';
import { Request, Response } from 'express';
import { aiAssistantService, type AiChatContextDiagnostics } from '../services/ai-assistant.service.js';
import { grantAiChatRequestRating } from '../services/ai-request-rating.service.js';
import { cancelPendingMonitoringTriggers } from '../services/task-monitoring.service.js';
import { telegramService } from '../services/telegram.service.js';
import { prisma } from '../db/prisma.js';
import { NUTRITION_CHAT_ID,NUTRITION_PROJECT_ID,nutritionHistory,appendNutritionHistory } from '../services/nutrition-ai.service.js';
import { isNutritionDay } from '../lib/nutrition.js';

// Model selection is server-owned for all client surfaces, including older clients.
async function permittedChatModel(_req: Request) { return 'gpt-6-luna' as const; }

import { computeNextRecurringDueDate } from '../services/task.service.js';
import { createAiBillingSystemNotification } from '../services/ai-billing-notification.service.js';
import { randomUUID } from 'node:crypto';
import { logAiTraceSummary } from '../services/ai-trace-summary.service.js';
import { isQuotaError } from '../services/personal-storage-quota.service.js';
import { saveConversationUploads, QUICK_AI_CHAT_ID } from '../services/ai-conversation-attachments.service.js';
import { claimAiChatRequest, completeAiChatRequest, failAiChatRequest, aiChatDuplicateMessage, AiChatRequestKeyError, type AiChatRequestClaim } from '../services/ai-chat-request.service.js';

type ChatAttachment = {
  name: string;
  mimeType: string;
  contentBase64: string;
  size: number;
};
const DEFAULT_TIMEZONE = 'Europe/Moscow';

export const isDynamicTaskChatBillingEnabled = (userId: string) => {
  if (process.env.AI_DYNAMIC_TASK_CHAT_BILLING_ENABLED?.trim().toLowerCase() !== 'true') return false;
  const allowlist = (process.env.AI_DYNAMIC_TASK_CHAT_BILLING_USER_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
  return allowlist.length === 0 || allowlist.includes(userId);
};

const INSUFFICIENT_AI_CREDITS_ERROR = 'Недостаточно AI кредитов';
const INSUFFICIENT_AI_CREDITS_SYSTEM_MESSAGE = 'Системное сообщение: у пользователя недостаточно кредитов для использования ИИ-функции.';
const sendAiError = (res: Response, error: unknown, fallback = 'Unknown AI error') => {
  if(isQuotaError(error)){res.status(413).json({error:error.message,code:error.code,usedBytes:error.usedBytes,limitBytes:error.limitBytes});return;}
  if (error instanceof SubscriptionAccessError) { res.status(403).json({error:error.message,code:error.code,requiredPlan:error.requiredPlan}); return; }
  const message = error instanceof Error ? error.message : fallback;
  if (message === INSUFFICIENT_AI_CREDITS_ERROR) {
    res.status(402).json({ error: INSUFFICIENT_AI_CREDITS_SYSTEM_MESSAGE });
    return;
  }
  res.status(500).json({ error: message });
};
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
const resolveUserTimeZone = async (req: Request): Promise<string> => {
  const candidate = typeof req.body?.userTimeZone === 'string'
    ? req.body.userTimeZone
    : typeof req.query?.userTimeZone === 'string'
      ? req.query.userTimeZone
      : '';
  const fromRequest = normalizeTimeZone(candidate);
  if (fromRequest) {
    if (req.user?.id) {
      await prisma.user.updateMany({
        where: { id: req.user.id, OR: [{ timeZone: null }, { NOT: { timeZone: fromRequest } }] },
        data: { timeZone: fromRequest }
      });
    }
    return fromRequest;
  }
  if (req.user?.id) {
    const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { timeZone: true } });
    const fromProfile = normalizeTimeZone(user?.timeZone ?? '');
    if (fromProfile) return fromProfile;
  }
  return DEFAULT_TIMEZONE;
};

export const aiController = {
  askAiChat: async (req: Request, res: Response) => {
    const startedAt = Date.now(); const requestId = randomUUID(); let traceResult: any = null; let traceDiagnostics: { context: AiChatContextDiagnostics } | null = null; let traceError: unknown = null; let requestClaim: AiChatRequestClaim | null = null;
    const streaming = (req.get('accept') ?? '').toLowerCase().split(',').some((value) => value.trim().split(';')[0] === 'application/x-ndjson');
    const writeStreamEvent = (event: unknown) => { if (res.writableEnded || res.destroyed) return; res.write(`${JSON.stringify(event)}\n`); (res as Response & { flush?: () => void }).flush?.(); };
    let introOverlay: ReturnType<typeof startAiIntroOverlay> | null = null;
    try {
      const question = typeof req.body?.question === 'string' ? req.body.question : '';
      const telegramContinuation = req.body?.telegramRead != null;
      const nutritionRequested=req.body?.chatId===NUTRITION_CHAT_ID||req.body?.projectId===NUTRITION_PROJECT_ID;
      if(nutritionRequested&&(req.body?.chatId!==NUTRITION_CHAT_ID||req.body?.projectId!==NUTRITION_PROJECT_ID||(req.body?.clientSurface!=='web'&&req.body?.clientSurface!=='android')||telegramContinuation||req.body?.androidDevice!=null||!isNutritionDay(req.body?.nutritionDay)||!telegramChatRequestIsSameOrigin(req.get('origin'),req.get('host'),req.get('sec-fetch-site')))){
        const message='Некорректный контекст чата Рационыча';
        if(streaming){res.status(400).set({'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store'});writeStreamEvent({type:'error',message});res.end();}else res.status(400).json({error:message});return;
      }
      if (telegramContinuation && !telegramChatRequestIsSameOrigin(req.get('origin') || undefined, req.get('host') || undefined, req.get('sec-fetch-site') || undefined)) {
        res.status(403).json({ error: 'Подтверждение чтения Telegram доступно только на сайте Планировыча' });
        return;
      }
      if (!question.trim()) {
        if (streaming) { res.status(400).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' }); writeStreamEvent({ type: 'error', message: 'question is required' }); res.end(); }
        else res.status(400).json({ error: 'question is required' });
        return;
      }
      // Claim before stream headers, OpenAI calls, image/document edits and
      // wallet debits. Database uniqueness makes this safe across workers.
      requestClaim = await claimAiChatRequest(req.user!.id, req.body?.clientRequestId, req.body ?? {});
      if (requestClaim.kind === 'duplicate') {
        const message = aiChatDuplicateMessage(requestClaim.reason);
        if (streaming) {
          res.status(409).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
          writeStreamEvent({ type: 'error', message }); res.end();
        } else res.status(409).json({ error: message });
        return;
      }
      if (requestClaim.kind === 'replay') {
        res.set('X-AI-Replayed', 'true');
        if (streaming) {
          res.status(200).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
          writeStreamEvent({ type: 'result', result: requestClaim.response }); res.end();
        } else res.json(requestClaim.response);
        return;
      }
      if (streaming) {
        res.status(200).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
        res.flushHeaders();
        // Run independently of timezone, history compaction, attachments and the selected model.
        introOverlay = startAiIntroOverlay({
          question, context: [req.body?.projectTitle, req.body?.chatTitle]
            .filter((value): value is string => typeof value === 'string').join(' / ').slice(0, 160) || 'Общий чат Планировыча',
          send: writeStreamEvent
        });
        res.once('close', () => introOverlay?.stop());
      }
      const history = Array.isArray(req.body?.history) ? req.body.history.filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m?.content === 'string').map((m: any) => ({ ...(typeof m.id === 'string' ? { id: m.id } : {}), role: m.role, content: m.content, ...(typeof m.monitoringTaskId === 'string' ? { monitoringTaskId: m.monitoringTaskId } : {}) })) : [];
      // File IDs from the browser's history are hints only. The catalog
      // service checks every referenced document against the signed-in owner.
      const fileReferences = Array.isArray(req.body?.history)
        ? req.body.history.slice(-50).filter((m: any) => m?.role === 'user' || m?.role === 'assistant')
          .map((m: any) => ({
            role: m.role as 'user' | 'assistant',
            ...(typeof m.id === 'string' ? { id: m.id } : {}),
            ...(m.role === 'assistant' && typeof m.generatedDocument?.id === 'string'
              ? { generatedDocument: { id: m.generatedDocument.id } } : {})
          }))
        : [];
      const requestedModel = await permittedChatModel(req);
      const userTimeZone = await resolveUserTimeZone(req);
      const projectTitle = typeof req.body?.projectTitle === 'string' ? req.body.projectTitle : undefined;
      const chatTitle = typeof req.body?.chatTitle === 'string' ? req.body.chatTitle : undefined;
      const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : undefined;
      const requestedChatId = typeof req.body?.chatId === 'string' ? req.body.chatId : undefined;
      const nutritionOnly=requestedChatId===NUTRITION_CHAT_ID&&projectId===NUTRITION_PROJECT_ID&&(req.body?.clientSurface==='web'||req.body?.clientSurface==='android')&&!telegramContinuation;
      const nutritionDay=nutritionOnly&&isNutritionDay(req.body?.nutritionDay)?req.body.nutritionDay:undefined;
      const nutritionMessages=nutritionOnly?await nutritionHistory(req.user!.id):[];
      const isQuickChat = requestedChatId === QUICK_AI_CHAT_ID ||
        (!requestedChatId && projectTitle === 'Личный проект' && chatTitle === 'Быстрые запросы');
      const chatId = isQuickChat ? QUICK_AI_CHAT_ID : requestedChatId;
      // Quick AI is persisted in the general dialog on the server. Browser
      // project snapshots are display caches and can have re-ordered tails
      // after multi-device synchronization. The server's dated rows win.
      const serverQuickHistory = isQuickChat
        ? await aiAssistantService.listGeneralDialog({ userId: req.user!.id, excludeMonitoringMessages: true })
        : [];
      const simpleWorkspace = isQuickChat && req.body?.clientSurface === 'web' && req.body?.simpleWorkspace === true;
      const promptHistory = isQuickChat && serverQuickHistory.length > 0
        ? (simpleWorkspace ? serverQuickHistory : serverQuickHistory.slice(-20))
        : (isQuickChat ? history.filter((message: { monitoringTaskId?: string }) => !message.monitoringTaskId) : nutritionOnly ? nutritionMessages : history);
      const clientSurface = req.body?.clientSurface === 'web' || req.body?.clientSurface === 'miniapp' ? req.body.clientSurface : req.body?.clientSurface==='android'&&!telegramContinuation&&telegramChatRequestIsSameOrigin(req.get('origin'),req.get('host'),req.get('sec-fetch-site')) ? 'android' : undefined;
      // Persist uploads under the authenticated user and this message ID.
      // Model tools, not pre-model regex routes, decide read versus edit.
      const attachments: ChatAttachment[] = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
      const messageId = req.body?.clientRequestId ?? (isQuickChat ? requestId : undefined);
      const uploadsSaved = await saveConversationUploads({
        userId: req.user!.id, messageId,
        projectId, chatId, files: attachments
      });
      if (attachments.length) console.info('[AI chat uploads] persistence', {
        scope: isQuickChat ? 'quick' : 'project', count: attachments.length, saved: uploadsSaved
      });
      const telegramContext = telegramContinuation
        ? await consumeTelegramAiReadRequest(req.user!.id, null, req.body.telegramRead) : null;
      const device = streaming && !telegramContinuation&&!nutritionOnly
        ? createDeviceTools(req.user!.id, req.body?.androidDevice, writeStreamEvent) : undefined;
      const result = await aiAssistantService.askAiChat({ userId: req.user!.id, device, question: telegramContext ?? question, history: promptHistory,
        model: requestedModel, userTimeZone, projectTitle, chatTitle, projectId, chatId, clientSurface, simpleWorkspace,nutritionDay,
        requestId, attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : [],
        fileReferences: isQuickChat ? [...fileReferences, ...serverQuickHistory].slice(-50) : fileReferences, currentMessageId: messageId,
        onDiagnosticsPrepared: (diagnostics) => { traceDiagnostics = diagnostics; },
        ...(streaming ? { onProgress: (status: import('../services/ai-chat-progress.js').AiChatProgressStatus) => writeStreamEvent({ type: 'status', status }),
          onTextDelta: (text: string) => introOverlay ? introOverlay.onMainDelta(text) : writeStreamEvent({ type: 'delta', text }),
          onTextReset: () => introOverlay ? introOverlay.onMainReset() : writeStreamEvent({ type: 'reset' }) } : {}) });
      traceResult = result;
      if(nutritionOnly){
        const names=uploadsSaved?attachments.map(file=>file.name.replace(/[\r\n]/g,' ')):[];
        const content=names.length?question+'\n\n📎 Файлы: '+names.join(', '):question;
        await appendNutritionHistory(req.user!.id,content,result,messageId);
      }
      if (isQuickChat) {
        if (!telegramContinuation) {
          // The persisted user turn must retain the very same ID used by download URLs.
          // Keep filenames, never file bytes, in durable history.
          const names = uploadsSaved ? attachments.map(file => file.name.replace(/[\r\n]/g, ' ')) : [];
          const content = names.length ? question.replace(/(?:^|\n\n)📎 Файлы: [^\n]+\s*$/u, '').trimEnd() + '\n\n📎 Файлы: ' + names.join(', ') : question;
          await aiAssistantService.appendGeneralDialogMessages({ userId: req.user!.id, messages: [{ role: 'user', content }], ...(uploadsSaved ? { messageId } : {}) });
        }
        await aiAssistantService.appendGeneralDialogAssistantMessage({ userId: req.user!.id, content: result.answer, creditsSpentMilli: result.billing.creditsSpentMilli, taskProposalId: result.taskProposal?.id, economicProposals: result.economicProposals,nutritionProposals:result.nutritionProposals, generatedDocument: result.generatedDocument ?? null, webSearchUsed: result.webSearchUsed, webSources: result.webSources, webCitations: result.webCitations, telegramSendDraft: result.telegramSendDraft, telegramReadDraft: result.telegramReadDraft, mailSendDraft: result.mailSendDraft });
      }
      const { diagnostics: _diagnostics, workflowDiagnostics: _workflowDiagnostics, ...publicResult } = result;
      await completeAiChatRequest(requestClaim ?? { kind: 'untracked' }, publicResult);
      // A completed user request counts once. Replays return above this point.
      await grantAiChatRequestRating(req.user!.id, 'general:' + (requestClaim?.kind === 'new'
        ? req.body.clientRequestId : requestId)).catch(error =>
          console.error('[Efficiency] general AI chat bonus failed', error));
      introOverlay?.stop();
      if (streaming) { writeStreamEvent({ type: 'result', result: publicResult }); res.end(); } else res.json(publicResult);
    } catch (error) {
      traceError = error;
      introOverlay?.stop();
      if (requestClaim?.kind === 'new') {
        await failAiChatRequest(requestClaim).catch((finalizationError) => {
          console.error('[AI chat idempotency] unable to finalize failed request', { requestId, errorName: finalizationError instanceof Error ? finalizationError.name : 'UnknownError' });
        });
      }
      // Keep enough context to diagnose errors without logging prompts, file
      // contents, document text, or full model responses.
      console.error('[AI] general chat request failed', {
        requestId,
        errorName: error instanceof Error ? error.name : 'UnknownError',
        stackFrames: error instanceof Error ? error.stack?.split(String.fromCharCode(10)).slice(1, 4).map(line => line.trim().slice(0, 200)) ?? [] : []
      });
      if (streaming) {
        if (!res.headersSent) res.status(isQuotaError(error) ? 413 : error instanceof AiChatRequestKeyError ? 400 : 500).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8' });
        writeStreamEvent({ type: 'error', message: error instanceof Error ? error.message : 'Unknown AI error', ...(isQuotaError(error)?{code:error.code}: {}) }); res.end();
      }
      else if (error instanceof AiChatRequestKeyError) res.status(400).json({ error: error.message });
      else sendAiError(res, error);
    } finally {
      introOverlay?.stop();
      const diagnostics = traceResult?.diagnostics ?? traceDiagnostics; const workflow = traceResult?.workflowDiagnostics;
      logAiTraceSummary({ requestId, endpoint: 'ai-chat', surface: req.body?.clientSurface === 'web' || req.body?.clientSurface === 'miniapp' ? req.body.clientSurface : 'unknown', chatKind: req.body?.chatId === 'quick-ai-requests' ? 'quick' : 'project', projectId: typeof req.body?.projectId === 'string' ? req.body.projectId : null, chatId: typeof req.body?.chatId === 'string' ? req.body.chatId : null, model: traceResult?.model ?? req.body?.model ?? null, contextMode: diagnostics?.context?.contextMode ?? (req.body?.chatId === 'quick-ai-requests' ? 'quick' : 'legacy'), memoryRevision: diagnostics?.context?.memoryRevision ?? null, memoryCompactionTriggered: diagnostics?.context?.memoryCompactionTriggered ?? false, providerStreaming: workflow?.providerStreaming ?? false, webSearchProgressObserved: workflow?.webSearchProgressObserved ?? false, providerCalls: workflow?.providerCalls ?? 0, toolCalls: workflow?.toolCalls ?? 0, toolOperations: workflow?.toolOperations ?? [], batchToolCalls: workflow?.batchToolCalls, batchActionsRequested: workflow?.batchActionsRequested, batchActionsSucceeded: workflow?.batchActionsSucceeded, batchActionsFailed: workflow?.batchActionsFailed, webSearchUsed: workflow?.webSearchUsed ?? false, webSearchCallsActual: workflow?.webSearchCallsActual ?? 0, webSearchCallsBilled: workflow?.webSearchCallsBilled ?? 0, webSearchLimit: workflow?.webSearchLimit ?? 1, webSearchLimitExceeded: workflow?.webSearchLimitExceeded ?? false, webSearchDuplicateItems: workflow?.webSearchDuplicateItems ?? 0, webSearchSearchItemsRaw: workflow?.webSearchSearchItemsRaw ?? 0, webSearchCreditsMilliBilled: workflow?.webSearchCreditsMilliBilled ?? 0, providerWebSearchCostMilli: workflow?.providerWebSearchCostMilli ?? 0, webSearchCalls: workflow?.webSearchCallsActual ?? workflow?.webSearchCalls ?? 0, webSearchCreditsMilli: workflow?.webSearchCreditsMilliBilled ?? workflow?.webSearchCreditsMilli ?? 0, webSourceCount: workflow?.webSourceCount ?? 0, inputTokensTotal: workflow?.inputTokensTotal ?? 0, outputTokensTotal: workflow?.outputTokensTotal ?? 0, creditsSpentMilli: traceResult?.billing?.creditsSpentMilli ?? 0, taskDataChanged: traceResult?.taskDataChanged ?? false, durationMs: Date.now() - startedAt, success: !traceError, ...(!traceError ? {} : { errorCode: traceError instanceof Error ? traceError.name : 'UnknownError' }) });
    }
  },

  getGeneralAssistantHistory: async (req: Request, res: Response) => {
    try {
      const userTimeZone = await resolveUserTimeZone(req);
      const simpleHistory=req.query.simpleHistory==='1';
      const since=simpleHistory&&typeof req.query.simpleSince==='string'?new Date(req.query.simpleSince):undefined;
      const messages = await aiAssistantService.listGeneralDialog({
        userId: req.user!.id,
        userTimeZone,
        ...(simpleHistory?{limit:50,since:since&&Number.isFinite(since.getTime())?since:undefined}:{})
      });
      res.json({ messages });
    } catch (error) {
      sendAiError(res, error);
    }
  },
  askGeneralAssistant: async (req: Request, res: Response) => {
    try {
      const question = typeof req.body?.question === 'string' ? req.body.question : '';
      if (!question.trim()) {
        res.status(400).json({ error: 'question is required' });
        return;
      }
      const todayUtc = new Date();
      todayUtc.setUTCHours(0, 0, 0, 0);
      const userTimeZone = await resolveUserTimeZone(req);
      const history = await aiAssistantService.listGeneralDialog({
        userId: req.user!.id,
        since: todayUtc,
        userTimeZone
      });

      const result = await aiAssistantService.askGeneralAssistant({
        userId: req.user!.id,
        question,
        history,
        userTimeZone
      });

      await aiAssistantService.appendGeneralDialogMessages({
        userId: req.user!.id,
        messages: [{ role: 'user', content: question.trim() }]
      });
      await aiAssistantService.appendGeneralDialogAssistantMessage({ userId: req.user!.id, content: result.answer, creditsSpentMilli: result.billing.creditsSpentMilli, taskProposalId: result.taskProposal?.id });
      await grantAiChatRequestRating(req.user!.id, 'legacy:' + randomUUID()).catch(error =>
        console.error('[Efficiency] legacy AI chat bonus failed', error));
      res.json(result);
    } catch (error) {
      sendAiError(res, error);
    }
  },
  parseRecurrence: async (req: Request, res: Response) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      if (!text) {
        res.status(400).json({ error: 'text is required' });
        return;
      }
      const userTimeZone = await resolveUserTimeZone(req);
      const taskId = typeof req.body?.taskId === 'string' ? req.body.taskId : null;
      const task = taskId ? await prisma.task.findFirst({ where: { id: taskId, userId: req.user!.id }, select: { id: true, title: true } }) : null;
      if (taskId && !task) { res.status(404).json({ error: 'task not found' }); return; }
      const result = await aiAssistantService.parseRecurrence({ userId: req.user!.id, text, userTimeZone });
      const nextDueDate = computeNextRecurringDueDate(result.schedule, new Date());
      await createAiBillingSystemNotification({ userId: req.user!.id, taskId: task?.id, eventKey: `ai-billing:recurrence:${randomUUID()}`, creditsSpentMilli: result.billing.creditsSpentMilli, content: (credits) => task ? `ИИ сформировал правило повторения для задачи «${task.title}». Потрачено кредитов: ${credits.replace(/ кредит(?:а|ов)?$/, '')}.` : `ИИ сформировал правило повторения. Потрачено кредитов: ${credits.replace(/ кредит(?:а|ов)?$/, '')}.` });
      res.json({ ...result, nextDueDate: nextDueDate?.toISOString() ?? null });
    } catch (error) {
      sendAiError(res, error);
    }
  },
  undoGeneralAssistantAction: async (req: Request, res: Response) => {
    try {
      const operations = Array.isArray(req.body?.operations) ? req.body.operations : [];
      await aiAssistantService.undoGeneralAssistantActions({
        userId: req.user!.id,
        operations
      });
      res.json({ ok: true });
    } catch (error) {
      sendAiError(res, error);
    }
  },
  clearTaskAssistantHistory: async (req: Request, res: Response) => {
    try {
      const result = await aiAssistantService.clearTaskDialog({ userId: req.user!.id, taskId: req.params.id });
      if (!result.ok) { res.status(403).json({ error: 'Очистить общий диалог может только владелец задачи.' }); return; }
      res.set('Cache-Control', 'private, no-store').json({ ok: true });
    } catch (error) { sendAiError(res, error); }
  },
  getTaskAssistantHistory: async (req: Request, res: Response) => {
    try {
      const messages = await aiAssistantService.listTaskDialog({
        userId: req.user!.id,
        taskId: req.params.id
      });
      res.json({ messages });
    } catch (error) {
      sendAiError(res, error);
    }
  },
  askTaskAssistant: async (req: Request, res: Response) => {
    const traceStartedAt = Date.now(); const traceRequestId = randomUUID(); let traceTaskResult: any = null; let traceTaskError: unknown = null; let taskRequestClaim: AiChatRequestClaim | null = null;
    const streaming = (req.get('accept') ?? '').toLowerCase().split(',').some((value) => value.trim().split(';')[0] === 'application/x-ndjson');
    const writeStreamEvent = (event: unknown) => {
      if (res.writableEnded || res.destroyed) return;
      res.write(`${JSON.stringify(event)}\n`);
      (res as Response & { flush?: () => void }).flush?.();
    };
    let introOverlay: ReturnType<typeof startAiIntroOverlay> | null = null;
    try {
      if (req.body?.telegramRead != null &&
          !telegramChatRequestIsSameOrigin(req.get('origin') || undefined, req.get('host') || undefined, req.get('sec-fetch-site') || undefined)) {
        res.status(403).json({ error: 'Подтверждение Telegram допустимо только из Планировыча' });
        return;
      }
      const taskReplyReceivedAt = new Date();
      const { question, userMessage } = req.body as {
        question?: string;
        userMessage?: string;
        mode?: 'fast' | 'smart';
        model?: 'gpt-6-luna' | 'gpt-6.1-terra' | 'gpt-6.1-sol';
        attachments?: ChatAttachment[];
        skipEfficiencyBonus?: boolean;
      };

      if (!question || typeof question !== 'string') {
        if (streaming) {
          res.status(400).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
          writeStreamEvent({ type: 'error', message: 'question is required' });
          res.end();
        } else res.status(400).json({ error: 'question is required' });
        return;
      }

      // Recheck active task access before potentially returning a cached
      // answer. Removed collaborators must not replay private responses.
      const persistedHistory = await aiAssistantService.listTaskDialogForContext({
        userId: req.user!.id, taskId: req.params.id
      });
      // A human reply supersedes the generic inactivity fallback before
      // the AI call; a specifically scheduled follow-up must stay pending.
      if (typeof userMessage === 'string' && userMessage.trim()) {
        await cancelPendingMonitoringTriggers(req.user!.id, req.params.id, taskReplyReceivedAt);
      }
      // Server-owned task / route fingerprint scope prevents cross-task replay.
      taskRequestClaim = await claimAiChatRequest(req.user!.id, req.body?.clientRequestId, {
        ...(req.body ?? {}), __aiRequestKind: 'task-chat', __aiTaskId: req.params.id
      });
      if (taskRequestClaim.kind === 'duplicate') {
        const message = aiChatDuplicateMessage(taskRequestClaim.reason);
        if (streaming) {
          res.status(409).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
          writeStreamEvent({ type: 'error', message }); res.end();
        } else res.status(409).json({ error: message });
        return;
      }
      if (taskRequestClaim.kind === 'replay') {
        res.set('X-AI-Replayed', 'true');
        if (streaming) {
          res.status(200).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
          writeStreamEvent({ type: 'result', result: taskRequestClaim.response }); res.end();
        } else res.json(taskRequestClaim.response);
        return;
      }
      if (streaming) {
        res.status(200).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
        res.flushHeaders();
        introOverlay = startAiIntroOverlay({
          question, context: 'Помощь ИИ по задаче. ' +
            (persistedHistory.filter((message) => message.role === 'user').slice(-1)[0]?.content ?? '').slice(0, 120),
          send: writeStreamEvent
        });
        res.once('close', () => introOverlay?.stop());
      }

      const mode = req.body?.mode === 'smart' ? 'smart' : 'fast';
      const model = await permittedChatModel(req);
      console.info('[AI] /tasks/:id/ai-chat request received', {
        userId: req.user!.id,
        taskId: req.params.id,
        mode,
        model,
        questionLength: question.length,
        userMessageLength: typeof userMessage === 'string' ? userMessage.length : 0
      });

      const userTimeZone = await resolveUserTimeZone(req);
      await saveConversationUploads({
        userId: req.user!.id, taskId: req.params.id, messageId: req.body?.clientRequestId,
        files: Array.isArray(req.body?.attachments) ? req.body.attachments : []
      });
      const telegramContext = req.body?.telegramRead != null
        ? await consumeTelegramAiReadRequest(req.user!.id, req.params.id, req.body.telegramRead) : null;
      const result = await aiAssistantService.askTaskAssistant({
        userId: req.user!.id, taskId: req.params.id, question: telegramContext ?? question, history: persistedHistory,
        mode, model, attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : [],
        currentMessageId: req.body?.clientRequestId, userTimeZone,
        billingMode: isDynamicTaskChatBillingEnabled(req.user!.id) ? 'dynamic' : 'legacy',
        skipEfficiencyBonus: req.body?.skipEfficiencyBonus === true,
        ...(streaming ? { onProgress: (status: import('../services/task-ai-progress.js').TaskAiProgressStatus) => writeStreamEvent({ type: 'status', status }),
          onTextDelta: (text: string) => introOverlay ? introOverlay.onMainDelta(text) : writeStreamEvent({ type: 'delta', text }),
          onTextReset: () => introOverlay ? introOverlay.onMainReset() : writeStreamEvent({ type: 'reset' }) } : {})
      });
      traceTaskResult = result;

      const normalizedUserMessage = typeof userMessage === 'string' ? userMessage.trim() : '';
      if (normalizedUserMessage && req.body?.telegramRead == null) {
        await aiAssistantService.appendTaskDialogMessages({
          userId: req.user!.id,
          taskId: req.params.id,
          messages: [{ role: 'user', content: normalizedUserMessage }],
          clientRequestId: req.body?.clientRequestId,
          replyReceivedAt: taskReplyReceivedAt
        });
      }
      await aiAssistantService.appendTaskDialogAssistantMessage({
        userId: req.user!.id,
        taskId: req.params.id,
        content: result.answer,
        creditsSpentMilli: result.billing.creditsSpentMilli,
        webSearchUsed: result.webSearchUsed,
        webSources: result.webSources,
        webCitations: result.webCitations,
        generatedDocumentId: result.generatedDocument?.id ?? null,
        taskProposalId: result.taskProposal?.id ?? null,
        telegramSendDraft: result.telegramSendDraft ?? null,
        mailSendDraft: result.mailSendDraft ?? null,
        telegramReadDraft: result.telegramReadDraft ?? null,
        telegramReadOwnerId: (req.body?.telegramRead != null || result.mailReadUsed) ? req.user!.id : null
      });

      console.info('[AI] /tasks/:id/ai-chat response sent', {
        userId: req.user!.id,
        taskId: req.params.id,
        mode,
        model: result.model,
        answerLength: result.answer.length
      });

      // Complete only after persisted user and assistant dialog messages.
      await completeAiChatRequest(taskRequestClaim ?? { kind: 'untracked' }, result);
      await grantAiChatRequestRating(req.user!.id, 'task:' + (taskRequestClaim?.kind === 'new'
        ? req.body.clientRequestId : traceRequestId)).catch(error =>
          console.error('[Efficiency] task AI chat bonus failed', error));
      introOverlay?.stop();
      if (streaming) {
        writeStreamEvent({ type: 'result', result });
        res.end();
      } else res.json(result);
    } catch (error) {
      traceTaskError = error;
      introOverlay?.stop();
      if (taskRequestClaim?.kind === 'new') {
        await failAiChatRequest(taskRequestClaim).catch((finalizationError) => {
          console.error('[AI task chat idempotency] finalization failed', {
            requestId: traceRequestId,
            errorName: finalizationError instanceof Error ? finalizationError.name : 'UnknownError'
          });
        });
      }
      const message = error instanceof Error ? error.message : 'Unknown AI error';
      console.error('[AI] /tasks/:id/ai-chat failed', {
        userId: req.user?.id,
        taskId: req.params.id,
        mode: req.body?.mode,
        questionLength: typeof req.body?.question === 'string' ? req.body.question.length : null,
        userMessageLength: typeof req.body?.userMessage === 'string' ? req.body.userMessage.length : null,
        error: message,
        stack: error instanceof Error ? error.stack : null
      });
      if (streaming) {
        if (!res.headersSent) res.status(isQuotaError(error) ? 413 : error instanceof AiChatRequestKeyError ? 400 : 500).set({
          'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store'
        });
        writeStreamEvent({ type: 'error', message, ...(isQuotaError(error)?{code:error.code}: {}) });
        res.end();
      } else if (error instanceof AiChatRequestKeyError) res.status(400).json({ error: message });
      else sendAiError(res, error);
    } finally {
      introOverlay?.stop();
      logAiTraceSummary({ requestId: traceRequestId, endpoint: 'task-chat', surface: req.body?.clientSurface === 'web' || req.body?.clientSurface === 'miniapp' ? req.body.clientSurface : 'unknown', taskId: req.params.id, model: traceTaskResult?.model ?? req.body?.model ?? null, contextMode: traceTaskResult?.diagnostics?.contextMode ?? (process.env.TASK_CHAT_MEMORY_ENABLED === 'true' ? 'v3' : 'v2'), quotedReplyPresent: traceTaskResult?.diagnostics?.quotedReplyPresent ?? null, quotedReplyResolved: traceTaskResult?.diagnostics?.quotedReplyResolved ?? null, recalledHistoryMessages: traceTaskResult?.diagnostics?.recalledHistoryMessages ?? 0, memoryRevision: traceTaskResult?.diagnostics?.memoryRevision ?? null, memoryCompactionTriggered: traceTaskResult?.diagnostics?.memoryCompactionTriggered ?? false, providerCalls: traceTaskResult?.diagnostics?.providerCalls ?? 0, toolCalls: traceTaskResult?.diagnostics?.toolCalls ?? 0, toolOperations: traceTaskResult?.diagnostics?.toolOperations ?? [], inputTokensTotal: traceTaskResult?.diagnostics?.inputTokensTotal ?? 0, outputTokensTotal: traceTaskResult?.diagnostics?.outputTokensTotal ?? 0, creditsSpentMilli: traceTaskResult?.billing?.creditsSpentMilli ?? 0, durationMs: Date.now() - traceStartedAt, success: !traceTaskError, ...(!traceTaskError ? {} : { errorCode: traceTaskError instanceof Error ? traceTaskError.name : 'UnknownError' }) });
    }
  },
  appendTaskAssistantMessages: async (req: Request, res: Response) => {
    try {
      const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
      const messages = rawMessages
        .map((message: unknown) => {
          if (typeof message !== 'object' || message === null) return null;
          const role = 'role' in message ? (message as { role?: unknown }).role : null;
          const content = 'content' in message ? (message as { content?: unknown }).content : null;
          if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string') return null;
          return { role, content };
        })
        .filter((message: { role: 'user' | 'assistant'; content: string } | null): message is { role: 'user' | 'assistant'; content: string } => Boolean(message));

      if (messages.length === 0) {
        res.status(400).json({ error: 'messages is required' });
        return;
      }

      await aiAssistantService.appendTaskDialogMessages({
        userId: req.user!.id,
        taskId: req.params.id,
        messages
      });
      res.json({ ok: true });
    } catch (error) {
      sendAiError(res, error);
    }
  },
  generateSubtasks: async (req: Request, res: Response) => {
    try {
      const userTimeZone = await resolveUserTimeZone(req);
      const result = await aiAssistantService.generateSubtasks({
        userId: req.user!.id,
        taskId: req.params.id,
        note: typeof req.body?.note === 'string' ? req.body.note : undefined,
        userTimeZone
      });
      await createAiBillingSystemNotification({ userId: req.user!.id, taskId: req.params.id, eventKey: `ai-billing:generate-subtasks:${randomUUID()}`, creditsSpentMilli: result.billing.creditsSpentMilli, content: (credits) => `ИИ сформировал ${result.createdCount} подзадач для задачи «${result.taskTitle}». Потрачено кредитов: ${credits.replace(/ кредит(?:а|ов)?$/, '')}.` });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown AI error';
      if (message === INSUFFICIENT_AI_CREDITS_ERROR) {
        res.status(402).json({ error: INSUFFICIENT_AI_CREDITS_SYSTEM_MESSAGE });
        return;
      }
      const status = message === 'У задачи уже есть подзадачи' ? 409 : 500;
      res.status(status).json({ error: message });
    }
  },
  generateOverdueTaskNudge: async (req: Request, res: Response) => {
    try {
      const userTimeZone = await resolveUserTimeZone(req);
      const result = await aiAssistantService.generateOverdueTaskNudge({
        userId: req.user!.id,
        taskId: req.params.id,
        userTimeZone
      });

      if (
        result.sent &&
        result.answer &&
        !('replayed' in result && result.replayed)
      ) {
        await telegramService.notifyOverdueTaskAiMessage({
          userId: req.user!.id,
          taskId: req.params.id,
          aiMessage: result.answer,
          creditsSpentMilli: result.billing?.creditsSpentMilli ?? 0
        });
      }

      res.json(result);
    } catch (error) {
      sendAiError(res, error);
    }
  },
  optimizeTimelineSchedule: async (req: Request, res: Response) => {
    try {
      const userTimeZone = await resolveUserTimeZone(req);
      const result = await aiAssistantService.optimizeTimelineSchedule({
        userId: req.user!.id,
        scope: req.body?.scope,
        periodStartIso: req.body?.periodStartIso,
        periodEndIso: req.body?.periodEndIso,
        userNote: typeof req.body?.userNote === 'string' ? req.body.userNote : undefined,
        userTimeZone
      });
      await createAiBillingSystemNotification({ userId: req.user!.id, eventKey: `ai-billing:optimize-timeline:${randomUUID()}`, creditsSpentMilli: result.billing?.creditsSpentMilli, content: (credits) => result.plan.length > 0 ? `ИИ подготовил оптимизацию расписания. Потрачено кредитов: ${credits.replace(/ кредит(?:а|ов)?$/, '')}.` : `ИИ проанализировал расписание. Изменения не потребовались. Потрачено кредитов: ${credits.replace(/ кредит(?:а|ов)?$/, '')}.` });
      res.json(result);
    } catch (error) {
      sendAiError(res, error);
    }
  },
  postponeOverdueWithAi: async (req: Request, res: Response) => {
    try {
      const userTimeZone = await resolveUserTimeZone(req);
      const result = await aiAssistantService.postponeOverdueWithAi({ userId: req.user!.id, userTimeZone });
      await createAiBillingSystemNotification({ userId: req.user!.id, eventKey: `ai-billing:overdue-postpone:${randomUUID()}`, creditsSpentMilli: result.billing?.creditsSpentMilli, content: (credits) => result.updatedTaskIds.length > 0 ? `ИИ перенёс просроченные задачи: ${result.updatedTaskIds.length}. Потрачено кредитов: ${credits.replace(/ кредит(?:а|ов)?$/, '')}.` : `ИИ проанализировал просроченные задачи. Перенос не потребовался. Потрачено кредитов: ${credits.replace(/ кредит(?:а|ов)?$/, '')}.` });
      res.json(result);
    } catch (error) {
      sendAiError(res, error);
    }
  },
  applyTimelineOptimization: async (req: Request, res: Response) => {
    try {
      const plan = Array.isArray(req.body?.plan) ? req.body.plan : [];
      const result = await aiAssistantService.applyTimelineOptimization({ userId: req.user!.id, plan });
      res.json(result);
    } catch (error) {
      sendAiError(res, error);
    }
  },
  generateTaskFromPrompt: async (req: Request, res: Response) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt : '';
      if (!prompt.trim()) {
        res.status(400).json({ error: 'prompt is required' });
        return;
      }
      const userTimeZone = await resolveUserTimeZone(req);
      const result = await aiAssistantService.generateTaskFromPrompt({
        userId: req.user!.id,
        prompt,
        sphereId: typeof req.body?.sphereId === 'string' ? req.body.sphereId : null,
        autoAssignSphere: req.body?.autoAssignSphere === true,
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : [],
        userTimeZone
      });
      await createAiBillingSystemNotification({ userId: req.user!.id, eventKey: `ai-billing:generate-task:${randomUUID()}`, creditsSpentMilli: result.billing.creditsSpentMilli, content: (credits) => `Задача «${result.task.title}» сформирована ИИ. Потрачено кредитов: ${credits.replace(/ кредит(?:а|ов)?$/, '')}.` });
      res.json(result);
    } catch (error) {
      sendAiError(res, error);
    }
  }
};
