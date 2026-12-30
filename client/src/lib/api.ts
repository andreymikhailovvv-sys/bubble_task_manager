import { scheduleWorkspaceBoundary } from './workspaceChanges';
import { loadTelegramFeature } from './telegramFeature';
import type {PlannerGoal,PlannerGoalInput} from './types';
export type SubscriptionWindow = { capMilli: number; remainingMilli: number; remainingPercent: number; resetsAt: string; usedMilli?: number; reservedMilli?: number; ownRemainingMilli?: number; settledRemainingPercent?: number };
import type { AiChatModel, ChatAttachmentPayload, ChatMessage, ChatMode, GeneratedDocument, Habit, Sphere, Task, TaskAttachment, TaskComment, WebCitation, WebSource, TelegramInlineSendDraft, TelegramReadDraft, TelegramReadApproval } from './types';

export type TaskMonitoringStatus = { id: string; label: string; detail?: string | null; createdAt: string };
export type TaskMonitoringTrigger = { id: string; dueAt: string; title: string | null; description: string | null; question: string; state: string };

export type ApiError = Error & { status?: number; code?: string };
export type AiCheckupSchedule = { id: string; time: string; instructions: string };
export type AdminStorageCleanup = {
  id:string|null;status:string;backupRunId:string|null;totalCount:number;auditedCount:number;clearedCount:number;clearedBytes:number;
  remainingCount:number;remainingBytes:number;auditStartedAt:string|null;auditedAt:string|null;lastError:string|null;inFlight:boolean;blocker:string|null;
};
export type AdminStorageBackup = {
  incremental:boolean;formatVersion:number;uploadedBytes:number;reusedBytes:number;
  enabled:boolean; automatic:boolean; reason:string|null; status:string; runId:string|null;
  startedAt:string|null; completedAt:string|null; lastError:string|null; inFlight:boolean;
  count:number; bytes:number; verifiedCount:number; verifiedBytes:number;
  lastSuccess:{id:string;startedAt:string;completedAt:string|null;manifestKey:string|null;manifestHash:string|null;targetMatches:boolean;withinRetention:boolean}|null;
};
export type AdminStorageMigration = { status: string; copiedCount: number; lastError: string | null; lastKind: string | null; lastFileId: string | null; inFlight: boolean; startedAt: string | null; updatedAt: string | null; prerequisiteError: string | null };
export type AdminStorageStatus = {
  migration: AdminStorageMigration;
  personal: { kind: string; count: number; logicalBytes: number; databaseBytes: number; s3Bytes: number; migratedCount: number; remainingCount: number; copiedCount: number; copiedBytes: number }[];
  business: { count: number; reservedBytes: number; readyBytes: number };
  accountedS3Bytes: number; projectedS3Bytes: number; capacityBytes: number | null;
  connection: 'configured' | 'not_configured' | 'target_mismatch' | 'shared_credentials';
  aiWriteMode: 'database' | 'canary' | 's3' | 'paused'; aiCanaryCount: number; aiUnsupportedWriteMode: boolean;
  writeMode: 'database' | 'canary' | 's3' | 'paused'; unsupportedWriteMode: boolean; checkedAt: string;
  pendingBytes: number; cleanupBytes: number; pendingCount: number; cleanupCount: number; canaryCount: number;
};
export type MarketingAnalytics = {
  period:'7'|'30'|'90'|'all';slug:string|null;total:number;checkedAt:string;
  links:{slug:string;label:string;url:string;clicks:number}[];
  sources:{source:string;clicks:number}[];days:{day:string;clicks:number}[];
};
export type AdminDatabaseMonitoring = {
  checkedAt:string;bytes:number;capacityBytes:number|null;connections:number;maxConnections:number;
  categories:{name:string;dataBytes:number;indexBytes:number;totalBytes:number}[];
  tables:{name:string;dataBytes:number;indexBytes:number;totalBytes:number;estimatedRows:number}[];
  topOwners:{userId:string;taskCount:number}[];history:{day:string;bytes:number}[];
};
export type AdminStorageProbe = { ok: boolean; stage: 'configuration' | 'busy' | 'write' | 'read' | 'delete' | 'complete'; cleanupFailed: boolean; checkedAt: string };
export type PersonalFileKind = 'task'|'chat'|'image'|'document';
export type PersonalStoragePlan = 'guest'|'free'|'start'|'pro'|'max';
export type PersonalFileCategory='task'|'chat'|'ai'|'deleted';
export type PersonalFile = {category?:PersonalFileCategory;id:string;kind:PersonalFileKind;name:string;mimeType:string;size:number;createdAt:string;taskId:string|null;taskTitle:string|null;projectId:string|null;chatId:string|null;messageId:string|null;ordinal:number|null};
export type PersonalStoragePolicy = {limits:Record<PersonalStoragePlan,number>;capacityBytes:number|null;effectiveCapacityBytes:number|null;plans:{plan:PersonalStoragePlan;accounts:number;activeAccounts:number;usedBytes:number;potentialBytes:number}[]};
export type AttachmentStorage = { usedBytes: number; limitBytes: number; count: number; overLimit: boolean; plan: string; managerCategories?:{kind:PersonalFileCategory;usedBytes:number;count:number}[]; categories?: {kind:PersonalFileKind;usedBytes:number;count:number}[] };
export type AccountAttachment = { id: string; taskId: string; name: string; mimeType: string; size: number; createdAt: string; taskTitle: string; parentTaskId: string | null; parentTaskTitle: string | null };
export const formatStorageMiB = (bytes: number) => (bytes / 1024 / 1024).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' МБ';
export const ATTACHMENT_STORAGE_LIMIT_EVENT = 'planirovych:attachment-storage-limit';
function dispatchStorageError(code:string|undefined,message:string){
  if(typeof window==='undefined')return;
  if(code==='GUEST_ATTACHMENT_STORAGE_LIMIT')window.dispatchEvent(new CustomEvent('btm:guest-creation-limit',{detail:{kind:'attachments'}}));
  else if(code==='ATTACHMENT_STORAGE_LIMIT')window.dispatchEvent(new CustomEvent(ATTACHMENT_STORAGE_LIMIT_EVENT,{detail:{message}}));
}
function streamStorageError(message:string,code?:string){dispatchStorageError(code,message);const error=new Error(message) as ApiError;error.code=code;return error;}
type UnauthorizedHandler = () => void;
export type AiBilling = { mode: 'dynamic' | 'legacy'; creditsSpentMilli: number };
export type AiChatProgressStatus = 'analyzing_request' | 'using_chat_history' | 'searching_workspace' | 'searching_notes' | 'reading_note' | 'searching_tasks' | 'listing_tasks' | 'reading_task' | 'checking_sectors' | 'analyzing_retrieved_context' | 'applying_changes' | 'reading_attachment' | `reading_attachment:${string}` | 'searching_web' | 'analyzing_web_results' | 'forming_answer' | 'generating_image' | 'editing_image' | 'editing_document';
export type TaskAiProgressStatus = 'analyzing_request' | 'using_chat_history' | 'searching_subtasks' | 'analyzing_subtasks' | 'reading_subtask' | 'searching_files' | 'reading_file' | `reading_file:${string}` | 'analyzing_retrieved_context' | 'searching_web' | 'analyzing_web_results' | 'forming_answer' | 'applying_changes' | 'generating_image' | 'editing_image' | 'editing_document';
export type TaskAssistantResult = { taskProposal?: import('./types').AiTaskProposal | null; answer: string; model: string; telegramSendDraft?: TelegramInlineSendDraft | null; mailSendDraft?: MailSendDraft | null; telegramReadDraft?: TelegramReadDraft | null; taskDataChanged: boolean; actionReports?: string[]; generatedDocument?: GeneratedDocument | null; webSearchUsed?: boolean; webSources?: WebSource[]; webCitations?: WebCitation[]; billing?: AiBilling };
type TaskAiStreamEvent = { type: 'status'; status: TaskAiProgressStatus } | { type: 'result'; result: TaskAssistantResult } | { type: 'error'; message: string; code?:string } | { type: 'delta'; text: string } | { type: 'reset' } | { type: 'ping' };
export type AiTextStreamCallbacks = { onTextDelta?: (text: string) => void; onTextReset?: () => void };

let unauthorizedHandler: UnauthorizedHandler | null = null;
const USER_TIMEZONE_STORAGE_KEY = 'btm:user-timezone';
export const INSUFFICIENT_AI_CREDITS_MESSAGE = 'Системное сообщение: у пользователя недостаточно кредитов для использования ИИ-функции.';
export const formatAiRequestError = (error: unknown): string => {
  const message = error instanceof Error ? error.message : 'Не удалось получить ответ ИИ';
  return message === INSUFFICIENT_AI_CREDITS_MESSAGE || /Недостаточно (?:AI|ИИ) кредитов/i.test(message)
    ? INSUFFICIENT_AI_CREDITS_MESSAGE : message;
};
const DEFAULT_TIMEZONE = 'Europe/Moscow';

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
}

function resolveUserTimeZone(): string {
  const saved = typeof window !== 'undefined' ? localStorage.getItem(USER_TIMEZONE_STORAGE_KEY) : null;
  if (saved?.trim()) return saved.trim();
  try {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected?.trim()) return detected.trim();
  } catch {
    // ignore timezone detection failures
  }
  return DEFAULT_TIMEZONE;
}

const sharedReads=new Map<string,Promise<unknown>>();
function sharedRead<T>(url:string,options?:RequestInit):Promise<T>{
  const previous=sharedReads.get(url);if(previous)return previous as Promise<T>;
  const next=request<T>(url,options).finally(()=>{if(sharedReads.get(url)===next)sharedReads.delete(url);});
  sharedReads.set(url,next);return next;
}
async function request<T>(url: string, options?: RequestInit): Promise<T> {
  if(options?.method&&options.method!=='GET'&&url.startsWith('/api/auth/'))sharedReads.clear();
  const response = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...options
  });

  if (!response.ok) {
    let errorMessage = `HTTP ${response.status}`;
    let errorCode: string | undefined;
    try {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const payload = await response.json() as { error?: unknown; message?: unknown; code?: unknown };
        if (typeof payload.code === 'string') errorCode = payload.code;
        const candidate = typeof payload.error === 'string'
          ? payload.error
          : typeof payload.message === 'string'
            ? payload.message
            : null;
        if (candidate?.trim()) {
          errorMessage = candidate.trim() === 'Недостаточно AI кредитов' ? INSUFFICIENT_AI_CREDITS_MESSAGE : candidate.trim();
        }
      } else {
        const payload = await response.text();
        const looksLikeHtml = /<\s*(?:!doctype\s+html|html|head|body)\b/i.test(payload);
        if (payload.trim() && !looksLikeHtml) {
          errorMessage = payload.trim().slice(0, 500);
        } else if (response.status >= 500) {
          errorMessage = 'Сервис временно недоступен. Попробуйте ещё раз';
        }
      }
    } catch {
      // ignore response parsing errors
    }

    const error = new Error(errorMessage) as ApiError;
    error.status = response.status;
    error.code = errorCode;
    dispatchStorageError(errorCode,errorMessage);
    if (errorCode === 'GUEST_CREATION_LIMIT' && typeof window !== 'undefined') window.dispatchEvent(new Event('btm:guest-creation-limit'));
    if (response.status === 401) {
      unauthorizedHandler?.();
    }
    throw error;
  }

  return response.json();
}

export async function readTaskAssistantNdjson(stream: ReadableStream<Uint8Array>, onStatus?: (status: TaskAiProgressStatus) => void, textEvents?: AiTextStreamCallbacks): Promise<TaskAssistantResult> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: TaskAssistantResult | null = null;
  const consumeLine = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as TaskAiStreamEvent;
    if (event.type === 'status') onStatus?.(event.status);
    else if (event.type === 'delta') textEvents?.onTextDelta?.(event.text);
    else if (event.type === 'reset') textEvents?.onTextReset?.();
    else if (event.type === 'result') result = event.result;
    else if (event.type === 'error') throw streamStorageError(event.message,event.code);
  };
  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) consumeLine(line);
    if (done) break;
  }
  consumeLine(buffer);
  if (!result) throw new Error('Сервер не вернул результат чата ИИ');
  return result;
}

export function stripAiChatDisplayPreviews(history: ChatMessage[]): ChatMessage[] {
  return history.map(({ attachmentPreviews: _preview, ...message }) => message);
}

/** Thumbnails are UI state, never persisted to AI project storage or uploaded
 * to the chat-project synchronization endpoint.
 */
export function stripAiChatProjectDisplayPreviews<T extends { chats: Array<{ messages: ChatMessage[] }> }>(projects: T[]): T[] {
  return projects.map((project) => ({
    ...project,
    chats: project.chats.map((chat) => ({
      ...chat,
      messages: stripAiChatDisplayPreviews(chat.messages)
    }))
  })) as T[];
}

/** XMLHttpRequest is used only for requests with actual files. Fetch does not
 * expose upload progress, whereas XHR reports transferred bytes of the JSON
 * request (which contains all encoded attachments). Responses stay NDJSON.
 */
function streamAiRequestWithUploadProgress<Result, Status extends string>(
  url: string, body: unknown,
  options: { onStatus?: (status: Status) => void; onUploadProgress?: (percent: number | null) => void } & AiTextStreamCallbacks
): Promise<Result> {
  return new Promise<Result>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let position = 0;
    let pending = '';
    let result: Result | undefined;
    let error: Error | null = null;
    xhr.open('POST', url);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.setRequestHeader('Accept', 'application/x-ndjson');
    xhr.upload.onprogress = (event) => {
      options.onUploadProgress?.(event.lengthComputable && event.total > 0
        ? Math.min(100, Math.round(event.loaded * 100 / event.total)) : null);
    };
    const consume = (line: string) => {
      if (!line.trim()) return;
      const event = JSON.parse(line) as { type?: string; status?: Status; result?: Result; message?: string; code?:string; text?: string };
      if (event.type === 'status' && event.status) options.onStatus?.(event.status);
      else if (event.type === 'delta' && typeof event.text === 'string') options.onTextDelta?.(event.text);
      else if (event.type === 'reset') options.onTextReset?.();
      else if (event.type === 'result' && event.result) result = event.result;
      else if (event.type === 'error') throw streamStorageError(event.message || 'Ошибка чата ИИ',event.code);
    };
    const readAvailable = (final = false) => {
      if (error) return;
      try {
        const text = xhr.responseText;
        pending += text.slice(position);
        position = text.length;
        const lines = pending.split('\n');
        pending = lines.pop() ?? '';
        for (const line of lines) consume(line);
        if (final) consume(pending);
      } catch (cause) {
        error = cause instanceof Error ? cause : new Error('Некорректный ответ сервера');
      }
    };
    xhr.onprogress = () => readAvailable();
    xhr.onload = () => {
      if (xhr.status === 401) unauthorizedHandler?.();
      readAvailable(true);
      if (error) { reject(error); return; }
      if (xhr.status < 200 || xhr.status >= 300) {
        let message = `HTTP ${xhr.status}`;
        try {
          const parsed = JSON.parse(xhr.responseText) as { error?: string; message?: string };
          message = parsed.error || parsed.message || message;
        } catch { /* NDJSON may already contain an error event. */ }
        const failure = new Error(message) as ApiError;
        failure.status = xhr.status;
        reject(failure);
        return;
      }
      if (!result) { reject(new Error('Сервер не вернул результат чата ИИ')); return; }
      options.onUploadProgress?.(100);
      resolve(result);
    };
    xhr.onerror = () => reject(new Error('Ошибка сети при отправке файлов'));
    xhr.onabort = () => reject(new Error('Отправка файлов отменена'));
    xhr.send(JSON.stringify(body));
  });
}

async function askTaskAssistantStreaming(taskId: string, payload: { clientRequestId?: string; question: string; userMessage?: string; model?: AiChatModel; mode?: ChatMode; attachments?: ChatAttachmentPayload[]; skipEfficiencyBonus?: boolean; interactionContext?: 'chat' | 'focus' | 'smart_postpone'; clientSurface?: 'web' | 'miniapp'; telegramRead?: TelegramReadApproval }, options?: { onStatus?: (status: TaskAiProgressStatus) => void; onUploadProgress?: (percent: number | null) => void } & AiTextStreamCallbacks): Promise<TaskAssistantResult> {
  if (payload.attachments?.length && options?.onUploadProgress && typeof XMLHttpRequest !== 'undefined') {
    const result = await streamAiRequestWithUploadProgress<TaskAssistantResult, TaskAiProgressStatus>(
      `/api/tasks/${taskId}/ai-chat`,
      { ...payload, clientRequestId: payload.clientRequestId ?? crypto.randomUUID(), userTimeZone: resolveUserTimeZone() }, options
    );
    // The backend has committed the answer and its pending follow-up.
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('task-monitoring-triggers-updated', { detail: { taskId } }));
    return result;
  }
  const response = await fetch(`/api/tasks/${taskId}/ai-chat`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' }, body: JSON.stringify({ ...payload, clientRequestId: payload.clientRequestId ?? crypto.randomUUID(), userTimeZone: resolveUserTimeZone() }) });
  if (response.status === 401) unauthorizedHandler?.();
  if (!response.body) throw new Error(response.ok ? 'Поток ответа чата ИИ недоступен' : `HTTP ${response.status}`);
  try {
    const result = await readTaskAssistantNdjson(response.body, options?.onStatus, options);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('task-monitoring-triggers-updated', { detail: { taskId } }));
    return result;
  } catch (error) {
    if (!response.ok && error instanceof SyntaxError) throw new Error(`HTTP ${response.status}`);
    throw error;
  }
}

type WorkAiReply = { answer: string; model: string; chargedMilli: number; credits: WorkAiCredits };
async function askWorkAiStreaming(path: string, question: string, textEvents?: AiTextStreamCallbacks): Promise<WorkAiReply> {
  if (!textEvents?.onTextDelta) return request<WorkAiReply>(path, { method: 'POST', body: JSON.stringify({ question }) });
  const response = await fetch(path, { method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
    body: JSON.stringify({ question }) });
  if (response.status === 401) unauthorizedHandler?.();
  if (!response.body) throw new Error('Поток ответа ИИ недоступен');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result: WorkAiReply | null = null;
  const consume = (line: string) => {
    if (!line.trim()) return;
    const event = JSON.parse(line) as {type: string; text?: string; result?: WorkAiReply; message?: string};
    if (event.type === 'delta' && typeof event.text === 'string') textEvents.onTextDelta?.(event.text);
    else if (event.type === 'reset') textEvents.onTextReset?.();
    else if (event.type === 'result' && event.result) result = event.result;
    else if (event.type === 'error') throw new Error(event.message || 'Ошибка корпоративного ИИ');
  };
  try {
    while (true) {
      const {value,done} = await reader.read();
      buffer += decoder.decode(value, {stream: !done});
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) consume(line);
      if (done) break;
    }
    consume(buffer);
    if (!result) throw new Error('Сервер не вернул ответ корпоративного ИИ');
    return result;
  } finally { reader.releaseLock(); }
}

export type AssistantSettingsProposal = {id:string;kind:'telegram'|'mail';targetLabel:string;status:'PENDING'|'APPLIED'|'CONFLICT'|'APPLYING';changes:Array<{field:string;before:string;after:string}>};
export type AiChatResult = { assistantSettingsProposalId?: string | null; suggestedChatTitle?: string; economicProposals?: import('../components/EconomicAiProposalCard').EconomicAiProposal[]; nutritionProposals?: import('../components/NutritionProposalCard').NutritionProposal[]; taskProposal?: import('./types').AiTaskProposal | null; answer: string; model: string; telegramSendDraft?: TelegramInlineSendDraft | null; mailSendDraft?: MailSendDraft | null; telegramReadDraft?: TelegramReadDraft | null; taskDataChanged: boolean; actionReports?: string[]; generatedDocument?: GeneratedDocument | null; undoOperations?: Array<{ taskId: string; previous: { dueDate: string | null; status: 'TODO' | 'IN_PROGRESS' | 'DONE' } }>; webSearchUsed: boolean; webSources?: WebSource[]; webCitations?: WebCitation[]; billing?: AiBilling };
export async function readAiChatNdjson(stream: ReadableStream<Uint8Array>, onStatus?: (status: AiChatProgressStatus) => void, textEvents?: AiTextStreamCallbacks): Promise<AiChatResult> {
  const reader = stream.getReader(); const decoder = new TextDecoder(); let buffer = ''; let result: AiChatResult | null = null;
  const consume = (line: string) => { if (!line.trim()) return; const event = JSON.parse(line) as { type: string; status?: AiChatProgressStatus; result?: AiChatResult; message?: string; code?:string; text?: string }; if (event.type === 'status' && event.status) onStatus?.(event.status); else if (event.type === 'delta' && typeof event.text === 'string') textEvents?.onTextDelta?.(event.text); else if (event.type === 'reset') textEvents?.onTextReset?.(); else if (event.type === 'result' && event.result) result = event.result; else if (event.type === 'error') throw streamStorageError(event.message || 'Ошибка чата ИИ',event.code); };
  while (true) { const { value, done } = await reader.read(); buffer += decoder.decode(value, { stream: !done }); const lines = buffer.split('\n'); buffer = lines.pop() ?? ''; lines.forEach(consume); if (done) break; }
  consume(buffer); if (!result) throw new Error('Сервер не вернул результат чата ИИ'); return result;
}
async function askAiChatStreaming(payload: { clientRequestId?: string; question: string; history: ChatMessage[]; model?: AiChatModel; projectTitle?: string; chatTitle?: string; projectId?: string; chatId?: string; clientSurface?: 'web' | 'miniapp'; simpleWorkspace?: boolean; nutritionDay?: string; attachments?: ChatAttachmentPayload[]; telegramRead?: TelegramReadApproval }, options?: { onStatus?: (status: AiChatProgressStatus) => void; onUploadProgress?: (percent: number | null) => void } & AiTextStreamCallbacks) {
  if (payload.attachments?.length && options?.onUploadProgress && typeof XMLHttpRequest !== 'undefined') {
    return streamAiRequestWithUploadProgress<AiChatResult, AiChatProgressStatus>(
      '/api/ai-chat', { ...payload, history: stripAiChatDisplayPreviews(payload.history), userTimeZone: resolveUserTimeZone() }, options
    );
  }
  const response = await fetch('/api/ai-chat', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' }, body: JSON.stringify({ ...payload, history: stripAiChatDisplayPreviews(payload.history), userTimeZone: resolveUserTimeZone() }) });
  if (response.status === 401) unauthorizedHandler?.(); if (!response.body) throw new Error(`HTTP ${response.status}`); return readAiChatNdjson(response.body, options?.onStatus, options);
}

export type CurrentUser = {
  canCreateWorkOrganization?: boolean;
  id: string;
  email?: string | null;
  emailVerified?: boolean;
  pendingEmail?: string | null;
  username?: string | null;
  name?: string | null;
  avatarUrl?: string | null;
  googleSub?: string | null;
  yandexLinked?: boolean;
  vkLinked?: boolean;
  registrationPending?: boolean;
  deviceId?: string | null;
  isGuest?: boolean;
  aiCredits?: number;
  aiCreditsMilli?: number;
  aiCreditsPeriod?: string;
  subscriptionPlan?: 'free' | SubscriptionPlanKey;
  subscriptionExpiresAt?: string | null;
  subscriptionLimit?: { usedPercent: number; expiresAt: string; planName: string; allowanceMilli?: number; daily?: SubscriptionWindow; weekly?: SubscriptionWindow; monthlyRemainingMilli?: number; calculatedAt?: string } | null;
  aiEfficiencyCreditsSpent?: number;
  aiEfficiencyCreditsPeriod?: string;
  timeZone?: string | null;
  morningAiCheckupEnabled?: boolean;
  offerTaskCompletionReport?: boolean;
  browserNotificationsEnabled?: boolean;
  plannerWorkspaceMode?: 'simple' | 'professional';
  professionalAiModelSelection?:boolean;
  morningAiCheckupTime?: string;
  aiCheckupSchedules?: AiCheckupSchedule[];
  efficiencyResetAt?: string;
  efficiencyScore?: number;
  efficiencyTaskScore?: number;
  efficiencyHabitScore?: number;
  efficiencyAiScore?: number;
  efficiencyFocusScore?: number;
  efficiencyLastActivityAt?: string | Date | null;
  completedLessonIds?: string[];
  hasPassword?: boolean;
};
export type SubscriptionLinks = { start: string; pro: string; max: string };
export type SubscriptionPlanKey = keyof SubscriptionLinks;
export type SubscriptionPlan = { key: SubscriptionPlanKey; name: string; creditsAmount: number; price: number };
export type SubscriptionPurchase = { id: string; planKey: SubscriptionPlanKey; creditsAmount: number; price: number; status: string; activated: boolean };
export type CreditPackKey = 'credit_start' | 'credit_pro' | 'credit_max';
export type CreditPack = { key: CreditPackKey; name: string; creditsAmount: number; price: number; isActive: boolean };
export type CreditPackLinks = Record<CreditPackKey, string>;
export type CreditPurchase = { id: string; creditPackKey: CreditPackKey; creditsAmount: number; price: number; status: string; credited: boolean };
export type CreditUsageBreakdownItem = { key: string; label: string; creditsMilli: number; children?: CreditUsageBreakdownItem[] };
export type CreditUsageStatistics = {
  notificationAnalysis?: { models:string[]; model:string; tokens:number };
  todayCreditsMilli: number;
  weekCreditsMilli: number;
  monthCreditsMilli: number;
  averageDailyCreditsMilli: number;
  byModel: CreditUsageBreakdownItem[];
  byFeature: CreditUsageBreakdownItem[];
  breakdowns?: Record<'day'|'week'|'month',{byModel:CreditUsageBreakdownItem[];byFeature:CreditUsageBreakdownItem[]}>;
  daily: Array<{ date: string; creditsMilli: number }>;
  trackingStartedAt: string | null;
};

export type AdminSubscriptionPlan = 'free' | 'start' | 'pro' | 'max';
export type AdminUser = {
  professionalAiModelSelection?:boolean;
  id: string;
  name?: string | null;
  email?: string | null;
  username?: string | null;
  aiCredits: number;
  aiCreditsPeriod: string;
  subscriptionPlan: AdminSubscriptionPlan;
  subscriptionExpiresAt: string | null;
  subscriptionAllowanceMilli?: number;
  aiIncludedCreditsMilli: number;
  aiBonusCreditsMilli: number;
  aiPurchasedCreditsMilli: number;
  isGuest: boolean;
  telegramLinked: boolean;
  createdAt: string;
};
export type AdminSubscriptionChange = {
  id: string; action: 'grant' | 'replace' | 'cancel' | 'noop' | 'limit';
  previousPlan: AdminSubscriptionPlan; nextPlan: AdminSubscriptionPlan;
  previousExpiresAt: string | null; nextExpiresAt: string | null;
  previousIncludedMilli: number; nextIncludedMilli: number;
  reason: string; createdAt: string;
};
export type TelegramIntegrationStatus = TelegramUserClientAuthStatus & {
  botConnected: boolean;
  credentialsSet: boolean;
  sendEnabled: boolean;
};
export type TelegramUserClientAuthStatus = {
  enabled: boolean;
  readEnabled: boolean;
  credentialsSet?: boolean;
  connected: boolean;
  status: 'idle' | 'starting' | 'qr' | 'password_required' | 'verifying_password' | 'connected' | 'failed' | 'cancelled';
  attemptId: string | null;
  qrDataUrl: string | null;
  qrExpiresAt: number | null;
  passwordHint: string | null;
  error: string | null;
};
export type TelegramQuickSendJob = {
  id: string;
  state: 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';
  stage: 'REWRITE' | 'SEND';
  recipientCount: number;
  sentCount: number;
  rewriteCreditsSpentMilli: number;
  failedCount: number;
  unknownCount: number;
  createdAt: string;
  completedAt: string | null;
};
export type TelegramAiChatSettings = {
  mode: 'OBSERVE' | 'SUGGEST' | 'AUTO';
  taskMode: 'NONE' | 'SUGGEST' | 'AUTO';
  taskCreationWhen: string;
  taskIntervalMinutes: number;
  taskIntervalMonths: number | null;
  interactionIntervalMinutes: 0 | 5 | 10 | 30 | 180 | 360 | 1440;
  autoReplyIntervalMinutes: number;
  autoReplyIntervalMonths: number | null;
  summaryIntervalMinutes: number;
  summaryIntervalMonths: number | null;
  summaryInstructions: string;
  suggestWhen: string;
  suggestHow: string;
  monitorModel: 'gpt-6-luna' | 'gpt-6.1-terra' | 'gpt-6.1-sol';
  autoReplyWhen: string;
  autoReplyHow: string;
  notifyImportant: boolean;
  reviewAttachments: boolean;
  historyAccessEnabled: boolean;
  /** Number of prior messages to use as context; null means the entire history, imported in batches. */
  historyMessageLimit: 10 | 30 | 50 | 100 | null;
  /** NULL disables the per-chat daily cap; it never bypasses the wallet balance. */
  dailyCreditLimitMilli: number | null;
  dailyCreditLimitPercent?: number | null;
};
export type TelegramAiAssistantInbox = {
  projectId: string;
  projectTitle: string;
  projectIcon: string;
  chats: Array<{ id: string; policyId: string; telegramChatId: string; title: string; kind: 'user' | 'group' | 'supergroup' }>;
  messages: Array<{ id: string; chatId: string; role: 'assistant'; content: string; createdAt: string; taskSuggestions?: string[]; taskProposal?: import('./types').AiTaskProposal | null; approvedSuggestionIndices: number[]; telegramSuggestedReply?: TelegramAiSuggestedReply | null }>;
};
export type TelegramAiSuggestedReply = {
  eventId: string; text: string; messageId: number; status: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN'; chatTitle: string; automated?: boolean;
};
export type TelegramMonitorSummary = {
  summary: string;
  decisions: string[];
  obligations: string[];
  openQuestions: string[];
  risks: string[];
  taskSuggestions: Array<string | { operation: string; title: string | null; dueDate?: string | null }>;
  important: boolean;
};
export type TelegramAiChatPolicy = TelegramAiChatSettings & {
  id: string;
  userId: string;
  chatId: string;
  chatKind: 'user' | 'group' | 'supergroup';
  chatTitle: string;
  isEnabled: boolean;
  historyImportCursor: number | null;
  historyImportedCount: number;
  spentTodayMilli: number;
  reservedTodayMilli: number;
  totalSpentMilli: number;
  lastCheckedAt: string | null;
  lastSummaryAt: string | null;
  lastSummary: TelegramMonitorSummary | null;
  lastError: string | null;
  nextCheckAt: string | null;
  createdAt: string;
  updatedAt: string;
};
export type TelegramChatCapability = {
  connected: boolean;
  readEnabled: boolean;
  analyzeEnabled: boolean;
  sendEnabled: boolean;
};
export type TelegramPrivateDialog = { id: string; name: string; username: string | null };
export type TelegramSendTarget = { id: string; name: string; username: string | null; kind: 'user' | 'group' | 'supergroup' };
export type TelegramSendTargetList = { dialogs: TelegramSendTarget[]; limited: boolean };
export type TelegramPrivateMessage = {
  id: number; date: number; out: boolean; senderName: string;
  text: string; truncated: boolean; hasMedia: boolean;
};
export type TelegramDialogList = { dialogs: TelegramPrivateDialog[]; limited: boolean };
export type TelegramAnalysisMessage = {
  id: number; date: number; speaker: 'Вы' | 'Собеседник';
  text: string; truncated: boolean; hasMedia: boolean;
};
export type TelegramAnalysisSnapshot = {
  fingerprint: string;
  messageCount: number;
  messages: TelegramAnalysisMessage[];
};
export type TelegramDialogHistory = {
  dialog: { id: string; name: string };
  messages: TelegramPrivateMessage[];
  analysisSnapshot: TelegramAnalysisSnapshot;
  limit: number;
};
export type TelegramDialogAiResult = {
  summary: string;
  reply: string;
  model: string;
  analyzedMessageCount: number;
};
export type TelegramManualSendPreview = {
  confirmationId: string;
  recipientName: string;
  recipientId: string;
  recipientKind: 'saved' | 'username';
  text: string;
  expiresAt: number;
};
export type TelegramManualSendAudit = {
  id: string;
  recipientKind: 'saved' | 'username';
  recipientTelegramId: string;
  result: 'PENDING' | 'SENT' | 'FAILED' | 'UNKNOWN';
  createdAt: string;
  completedAt: string | null;
};
export type TelegramManualSendStatus = { enabled: boolean; aiDraftEnabled: boolean; audit: TelegramManualSendAudit[] };
export type TelegramDraftTone = 'neutral' | 'friendly' | 'formal';
export type AdminBroadcastTarget = 'user' | 'all' | 'paid' | 'free';
export type AdminBroadcastImage = { fileName: string; mimeType: string; contentBase64: string };

export type StandaloneNoteGroup = {
  id: string;
  name: string;
  color: string;
  sphereId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StandaloneNote = {
  id: string;
  title: string;
  content: string;
  groupId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WorkRole = 'OWNER' | 'ADMIN' | 'MANAGER' | 'MEMBER' | 'VIEWER';
export type WorkScheduleGuide={id:string;venueItemId:string|null;name:string;memberId:string|null};
export type WorkShiftPattern={inferred?:boolean;venueItemId?:string|null;memberId:string;teamName:string;anchorDay:string;workDays:number;offDays:number;startMinute:number;endMinute:number};
export type WorkShiftException={memberId:string;day:string;kind:'WORK'|'OFF'|'LEAVE'|'SICK';startMinute:number|null;endMinute:number|null;note:string|null};
export type WorkGoogleConfig={mode:'records'|'grid';range:string;month:string;firstRow:number;dateColumn:string;timeColumn:string;idColumn:string;dateRow:number;firstColumn:string;labelColumn:string;fields:Record<string,string>};
export type WorkGoogleSource={id:string;venueItemId:string;spreadsheetId:string;sheetName:string;config:WorkGoogleConfig;enabled:boolean;nextRunAt:string;lastRunAt:string|null;previewAt:string|null;leaseUntil:string|null;lastResult:{found?:number;scannedRows?:number;created:number;updated:number;unchanged:number;conflict:number;held:number;invalid:number;missing:number;issues:string[];error:string}|null};
export type WorkGoogleSources={organizationId?:string;configurationIssue?:'ENV_MISSING'|'INVALID_JSON'|'INVALID_ROOT'|'ORGANIZATION_MISSING'|'INVALID_ACCOUNT'|'INVALID_EMAIL'|'INVALID_KEY'|'DUPLICATE_EMAIL'|null;account:string|null;sources:WorkGoogleSource[]};
export type WorkGoogleLabel={text:string;firstRow:number;count:number};
export type WorkGooglePreview={count:number;issueCount:number;blocking?:boolean;scannedRows?:number;issues:string[];samples:{label:string;title:string;startsAt:string;endsAt:string}[]};
export type WorkShifts={observed?:{memberId:string;venueItemId:string;day:string}[];inferenceLimited?:boolean;guides?:WorkScheduleGuide[];patterns:WorkShiftPattern[];exceptions:WorkShiftException[]};
export type WorkSheetStyle={background?:string|null;foreground?:string|null;bold?:boolean;italic?:boolean;underline?:boolean;border?:boolean};
export type WorkSheetComment={id:string;authorUserId:string;text:string;createdAt:string};
export type WorkSheetAnnotation={cellKey:string;style:WorkSheetStyle;comments:WorkSheetComment[]};
export type WorkScheduleCustomer={id:string;name:string;phone:string|null;email:string|null;notes:string|null;archivedAt:string|null;revision:number};
export type WorkScheduleNotice={id:string;eventId:string;kind:string;title:string;createdAt:string;readAt:string|null};
export type WorkScheduleTaskLink={id:string;task:{id:string;projectId:string;title:string;status:WorkTaskStatus;project:{name:string}}};
export type WorkReportMetrics={scheduled:number;held:number;cancelled:number;moved:number;plannedParticipants:number;actualParticipants:number;plannedKnown:number;actualKnown:number};
export type WorkReportGroup=WorkReportMetrics&{key:string;label:string};
export type WorkReportDimension='day'|'venue'|'type'|'payment'|'guide';
export type WorkReportFilters={from:string;to:string;venueItemId?:string;typeItemId?:string;paymentItemId?:string;guide?:string};
export type WorkScheduleReport={from:string;to:string;filtersLabel:string;totals:WorkReportMetrics;groups:Record<WorkReportDimension,WorkReportGroup[]>};
export type WorkStorageFolder={id:string;parentId:string|null;name:string;createdAt:string;sizeBytes?:number;protectedSocial?:boolean};
export type WorkStorageFile={id:string;folderId:string|null;name:string;sizeBytes:number;state:'PENDING'|'READY'|'DELETING';createdAt:string;updatedAt:string};
export type WorkStorageListing={configured:boolean;quotaMiB:number;usedBytes:number;maxFileBytes:number;folders:WorkStorageFolder[];files:WorkStorageFile[];path:WorkStorageFolder[];hasMore:boolean};
export type WorkScheduleStatus='SCHEDULED'|'HELD'|'MOVED'|'CANCELLED';
export type WorkScheduleKind='excursion'|'service_note';
export type WorkScheduleResource={id:string;organizationId:string;name:string;venueItemId:string|null;capacity:number|null;archivedAt:string|null;createdAt:string;updatedAt:string};
export type WorkScheduleValues={title:string;kind:WorkScheduleKind;startsAt:string;endsAt:string;timeZone:string;resourceId:string|null;venueItemId:string|null;typeItemId:string|null;paymentItemId:string|null;sourceItemId:string|null;customerName:string|null;customerPhone:string|null;customerId?:string|null;plannedParticipants:number|null;participantDetails?:string|null;paymentComment?:string|null;transport?:string|null;recordedByMemberId?:string|null;actualParticipants:number|null;guideMemberIds:string[];notes:string|null;customValues:Record<string,string|number|null>;sheetText?:Record<string,string|null>};
export type WorkScheduleEvent=WorkScheduleValues&{id:string;organizationId:string;status:WorkScheduleStatus;isDraft?:boolean;sheetColumn?:number|null;seriesId:string|null;occurrence:number|null;movedFromId:string|null;revision:number;createdByUserId:string;updatedByUserId:string;createdAt:string;updatedAt:string};
export type WorkScheduleRecurrence={frequency:'daily'|'weekly';count:number;interval?:number};
export type WorkModuleKey = 'projects'|'ai'|'schedule'|'storage'|'social';
export type WorkOptionalTab = 'projects'|'team'|'ai'|'schedule'|'storage'|'social'|'data';
export type WorkModulePolicy = {enabledModules:WorkModuleKey[];hiddenTabs:WorkOptionalTab[]};
export type WorkPermission='projects.read'|'projects.own.write'|'projects.manage'|'ai.use'|'catalog.manage'|'tabs.manage'|'schedule.read'|'schedule.manage'|'storage.read'|'storage.manage'|'social.read'|'social.write'|'social.review'|'tabs.hide.projects'|'tabs.hide.team'|'tabs.hide.schedule'|'tabs.hide.storage'|'tabs.hide.social'|'tabs.hide.ai';
export type WorkAccess={socialRole?:'viewer'|'author'|'editor';customRoleId?:string|null;roleName?:string|null;permissions?:WorkPermission[];projectRole?:WorkRole;aiRole?:WorkRole};
export type WorkCustomRole={id:string;name:string;permissions:WorkPermission[]};
export type WorkDictionaryItem={id:string;label:string;sortOrder:number;color:string|null};
export type WorkDictionary={id:string;name:string;code:string;items:WorkDictionaryItem[]};
export type WorkFieldKind='text'|'number'|'list'|'employee';
export type WorkFieldDefinition={id:string;scope:'excursion';name:string;kind:WorkFieldKind;required:boolean;visible:boolean;sortOrder:number;dictionaryId:string|null};
export type WorkConfiguration={roles:WorkCustomRole[];dictionaries:WorkDictionary[];fields:WorkFieldDefinition[]};
export type WorkOrganization = Partial<WorkModulePolicy> & WorkAccess & { id: string; name: string; role: WorkRole; createdAt: string; updatedAt: string };
export type WorkMember = WorkAccess & { managed?:boolean; id: string; userId: string; name: string | null; username: string | null; email?: string | null; role: WorkRole; departmentId: string | null; createdAt: string };
export type WorkDepartment = { id: string; name: string; createdAt: string };
export type WorkInvitation = {customRoleId?:string|null;roleName?:string|null; id: string; role: WorkRole; expiresAt: string; createdAt: string; url?: string };
export type WorkAuditEvent = {id:string;actorUserId:string;action:string;targetId:string|null;details:Record<string,unknown>|null;createdAt:string};
export type WorkWorkspace = { organization: WorkOrganization; members: WorkMember[]; departments: WorkDepartment[]; invitations: WorkInvitation[] };
export type WorkInvitePreview = {roleName?:string|null; name: string; role: WorkRole; expiresAt: string };
export type WorkProject = { id: string; name: string; description: string | null; isArchived: boolean; taskCount?: number; createdAt: string; updatedAt: string };
export type WorkTaskStatus = 'TODO' | 'IN_PROGRESS' | 'REVIEW' | 'DONE';
export type WorkTaskPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'CRITICAL';
export type WorkCompanyTask = { id: string; projectId: string; title: string; description: string | null; status: WorkTaskStatus; priority: WorkTaskPriority; dueAt: string | null; assignedMemberId: string | null; createdByMemberId: string | null; createdAt: string; updatedAt: string };
export type WorkSubtask = {id:string;taskId:string;title:string;description?:string|null;importance?:number;isDone:boolean;dueAt:string|null;sortOrder:number;createdByMemberId:string|null;commentCount?:number;unreadCommentCount?:number;createdAt:string;updatedAt:string};
export type WorkAssignment=WorkCompanyTask & {projectLabel:string|null;archivedProject:boolean;isNew:boolean;subtaskCount:number;doneSubtaskCount:number};
export type WorkDashboardTask = WorkCompanyTask & { project: {id:string;name:string}; assignee: {user: {name:string|null;username:string|null}} | null };
export type WorkDashboard = { role:WorkRole; memberId:string;projects:WorkProject[];tasks:WorkDashboardTask[];stats:{projects:number;tasks:number;open:number;overdue:number};hasMoreTasks:boolean };
export type WorkAiCredits = { aiCreditsMilli: number; spentMilli: number; aiModel: string };
export type WorkAiProposal = {
  id:string;status:'PENDING'|'APPLYING'|'APPLIED'|'REJECTED'|'CONFLICT'|'FAILED';
  canConfirm:boolean;
  operations:Array<{type:string;title:string;details:string[]}>;
  result?:{createdIds?:string[];applied?:number}|null;
  error?:string|null;createdAt:string;
};
export type WorkAiMessage = {
  proposal?:WorkAiProposal|null; id:string;role:string;content:string;createdAt:string;
  senderMemberId?:string|null;recipientMemberId?:string|null;
  sender?:{role:string;user:{name:string|null;username:string|null}}|null;
  recipient?:{user:{name:string|null;username:string|null}}|null; };
export type WorkNotification = {id:string;taskId:string;subtaskId:string;content:string;createdAt:string;readAt:string|null};
export type WorkSubtaskComment = {id:string;subtaskId?:string;content:string;authorMemberId:string;parentCommentId:string|null;createdAt:string;
 author:{role:string;user:{name:string|null;username:string|null}}};
export type WorkAiJob = { id:string; dueAt:string; instruction:string; state:string; createdAt:string };
export type AdminWorkOrganization = Partial<WorkModulePolicy> & { id:string;name:string;aiCreditsMilli:number;aiModel:string;membersCount:number;projectsCount:number;createdAt:string;storageQuotaMiB?:number };
export type AdminWorkCreditHistory = { id:string;kind:string;deltaMilli:number;createdAt:string };



export type MascotVariant = 'planner' | 'economic';
export type WardrobeVariant = MascotVariant | 'nutrition';
export type MascotSkin = { id:string; variant:WardrobeVariant; name:string; description:string; rank:0|2|3;achievementLevel?:number;unlocked?:boolean;comingSoon?:boolean };
export type MascotAccessory = {id:string;variant:MascotVariant;category:'hat'|'glasses'|'clothes'|'chain';level:number;name:string;description:string;unlocked:boolean};
export type MascotWardrobeState = { userId:string; rank:number; expiresAt:string|null; selected:Record<MascotVariant,string> & {nutrition?:string}; catalog:MascotSkin[]; accessories?:MascotAccessory[];selectedAccessories?:Record<MascotVariant,string[]> };

export const api = {
  getAssistantSettingsProposal: (id:string) => request<AssistantSettingsProposal>('/api/assistant-settings-proposals/'+encodeURIComponent(id)),
  applyAssistantSettingsProposal: (id:string) => request<AssistantSettingsProposal>('/api/assistant-settings-proposals/'+encodeURIComponent(id)+'/apply',{method:'POST'}),
  getTaskCompletionRewards:()=>sharedRead<{userId:string;rewards:{id:string;scope:'daily'|'all';bonus:number}[];habitCompletions?:{id:string;habitId:string;title:string;completedAt:string;automatic:boolean}[]}>('/api/planner/task-completion-rewards'),
  getPlannerStrike: () => sharedRead<import('./strikeMode').StrikeStatus>('/api/planner/strike'),
  getPlannerAchievements: () => sharedRead<import('./achievementChanges').AchievementProgress>('/api/planner/achievements'),
  recordAchievementFocus: (sessionId:string,action:'start'|'tick'|'stop') => request<{accepted:boolean}>('/api/planner/achievements/focus',{method:'POST',body:JSON.stringify({sessionId,action})}),
  getMascotWardrobe: () => request<MascotWardrobeState>('/api/mascot-wardrobe'),
  equipMascotSkin: (variant:WardrobeVariant,skinId:string,accessories?:string[]) => request<MascotWardrobeState>('/api/mascot-wardrobe',{method:'PUT',body:JSON.stringify({variant,skinId,accessories})}),
  transcribeVoice: (input: { audioBase64: string; mimeType: string; durationSeconds: number }) =>
    request<{ text: string; creditsSpentMilli: number }>('/api/ai/audio/transcribe', {
      method: 'POST', body: JSON.stringify(input)
    }),
  speakVoice: async (text: string): Promise<{ blob: Blob; creditsSpentMilli: number }> => {
    const response = await fetch('/api/ai/audio/speak', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      throw new Error(payload?.error || 'Не удалось озвучить сообщение.');
    }
    const rawCost = Number(response.headers.get('X-AI-Credits-Spent-Milli') || '0');
    return { blob: await response.blob(), creditsSpentMilli: Number.isFinite(rawCost) && rawCost >= 0 ? rawCost : 0 };
  },
  startLiveVoice: (context?: { type: 'task'; taskId: string; timeZone?: string } | { type: 'chat'; projectId?: string; chatId: string; history?: Array<{ id: string; role: 'user' | 'assistant'; content: string }>; timeZone?: string }, voice?: 'echo' | 'ash' | 'cedar') =>
    request<{ ticket: string; expiresInSeconds: number; maxSeconds: number }>('/api/ai/audio/live/ticket', {
      method: 'POST', body: JSON.stringify({ context, voice })
    }),
  mailRewriteText: (text:string,instruction:string) => request<{text:string;creditsSpentMilli:number}>('/api/mail-assistant/quick-rewrite',
    {method:'POST',body:JSON.stringify({text,instruction})}),
  mailRecentRecipients: () => request<{addresses:string[]}>('/api/mail-assistant/recent-recipients'),
  mailDraftStatus: (id:string) => request<{draft:{id:string;mailboxId:string;recipient:string;subject:string;text:string;status:string}}>(
    '/api/mail-assistant/drafts/'+encodeURIComponent(id)),
  mailSendDraft: (id:string,payload:{mailboxId:string;recipient:string;subject:string;text:string}) =>
    request<{ok:boolean;status:string;message?:string}>('/api/mail-assistant/drafts/'+encodeURIComponent(id)+'/send',
      {method:'POST',body:JSON.stringify(payload)}),
  mailAssistantInbox: () => request<MailAiInbox>('/api/mail-assistant/inbox'),
  mailAssistantSendReply: (eventId:string,text:string) =>
    request<{ok:boolean;status:'SENT'|'FAILED'|'UNKNOWN'}>('/api/mail-assistant/inbox/'+encodeURIComponent(eventId)+'/send-reply',
      {method:'POST',body:JSON.stringify({text})}),
  mailAccounts: () => request<{available:boolean;accounts:MailAccount[]}>('/api/mail-assistant/accounts'),
  mailConnect: (payload:MailAccountConnect) => request<{account:MailAccount}>('/api/mail-assistant/accounts',{method:'POST',body:JSON.stringify(payload)}),
  mailUpdate: (id:string,payload:MailAccountSettings) => request<{account:MailAccount}>('/api/mail-assistant/accounts/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify(payload)}),
  mailRemove: (id:string) => request<{ok:boolean}>('/api/mail-assistant/accounts/'+encodeURIComponent(id),{method:'DELETE'}),
  mailCheck: (id:string) => request<{ok:boolean}>('/api/mail-assistant/accounts/'+encodeURIComponent(id)+'/check',{method:'POST',body:'{}'}),
  mailEvents: (id:string) => request<{events:MailAnalysisEvent[]}>('/api/mail-assistant/accounts/'+encodeURIComponent(id)+'/events'),
  listWorkOrganizations: () => request<{ organizations: WorkOrganization[] }>('/api/business/organizations'),
  createWorkOrganization: (name: string,policy?:WorkModulePolicy) => request<{ organization: WorkOrganization }>('/api/business/organizations', { method: 'POST', body: JSON.stringify({ name,...policy }) }),
  getWorkAudit: (id:string,cursor?:string) => request<{events:WorkAuditEvent[];nextCursor?:string|null}>(`/api/business/organizations/${encodeURIComponent(id)}/audit${cursor?'?cursor='+encodeURIComponent(cursor):''}`,{cache:'no-store'}),
  getWorkWorkspace: (id: string) => request<WorkWorkspace>(`/api/business/organizations/${encodeURIComponent(id)}/workspace`),

  listWorkGoogleSources:(id:string)=>request<WorkGoogleSources>(`/api/business/organizations/${encodeURIComponent(id)}/schedule/google`,{cache:'no-store'}),
  saveWorkGoogleSource:(id:string,value:{id?:string;venueItemId:string;spreadsheet:string;sheetName:string;config:WorkGoogleConfig})=>request<{source:WorkGoogleSource}>(`/api/business/organizations/${encodeURIComponent(id)}/schedule/google`,{method:'POST',body:JSON.stringify(value)}),
  inspectWorkGoogleLabels:(id:string,value:{spreadsheet:string;sheetName:string;config:WorkGoogleConfig})=>request<{labels:WorkGoogleLabel[];scannedRows:number}>(`/api/business/organizations/${encodeURIComponent(id)}/schedule/google/labels`,{method:'POST',body:JSON.stringify(value)}),
  previewWorkGoogleSource:(id:string,source:string)=>request<WorkGooglePreview>(`/api/business/organizations/${encodeURIComponent(id)}/schedule/google/${encodeURIComponent(source)}/preview`,{method:'POST',body:'{}'}),
  controlWorkGoogleSource:(id:string,source:string,action:'enable'|'pause'|'sync'|'delete'|'acknowledge')=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(id)}/schedule/google/${encodeURIComponent(source)}/control`,{method:'POST',body:JSON.stringify({action})}),
  listWorkShifts:(organizationId:string,from:string,to:string)=>request<WorkShifts>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/shifts?${new URLSearchParams({from,to})}`,{cache:'no-store'}),
  listWorkScheduleGuides:(organizationId:string)=>request<{guides:WorkScheduleGuide[]}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/guides`,{cache:'no-store'}),
  renameWorkScheduleGuide:(organizationId:string,guideId:string,name:string)=>request<{guide:WorkScheduleGuide}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/guides/${encodeURIComponent(guideId)}`,{method:'PATCH',body:JSON.stringify({name})}),
  getWorkDirectoryExcelUrl:(organizationId:string)=>`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/directory.xlsx`,
  createWorkExcursionType:(organizationId:string,label:string)=>request<{item:WorkDictionaryItem}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/excursion-types`,{method:'POST',body:JSON.stringify({label})}),
  addWorkScheduleGuide:(organizationId:string,value:{name:string;memberId?:string})=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/guides`,{method:'POST',body:JSON.stringify(value)}),
  saveWorkShiftTeam:(organizationId:string,value:Omit<WorkShiftPattern,'memberId'>&{venueItemId:string;memberIds:string[];allowTransfer?:boolean;excludedMemberIds?:string[]})=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/shifts/team`,{method:'POST',body:JSON.stringify(value)}),
  saveWorkShiftPattern:(organizationId:string,value:WorkShiftPattern|{memberId:string;clear:true})=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/shifts/pattern`,{method:'POST',body:JSON.stringify(value)}),
  saveWorkShiftException:(organizationId:string,value:Omit<WorkShiftException,'note'>|{memberId:string;day:string;clear:true})=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/shifts/exception`,{method:'POST',body:JSON.stringify(value)}),
  getWorkScheduleReport:(organizationId:string,filters:WorkReportFilters)=>request<WorkScheduleReport>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/report?${new URLSearchParams(Object.entries(filters).filter((entry):entry is [string,string]=>typeof entry[1]==='string'&&!!entry[1]))}`,{cache:'no-store'}),
  getWorkScheduleReportExcelUrl:(organizationId:string,filters:WorkReportFilters)=>`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/report.xlsx?${new URLSearchParams(Object.entries(filters).filter((entry):entry is [string,string]=>typeof entry[1]==='string'&&!!entry[1]))}`,
  listWorkScheduleEvents:(organizationId:string,from:string,to:string,venueItemId?:string,includeDrafts=false)=>request<{events:WorkScheduleEvent[];hasMore:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/events?${new URLSearchParams({from,to,...(venueItemId?{venueItemId}:{}),...(includeDrafts?{includeDrafts:'true'}:{})})}`,{cache:'no-store'}),
  getWorkScheduleEvent:(organizationId:string,eventId:string)=>request<{event:WorkScheduleEvent}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/events/${encodeURIComponent(eventId)}`,{cache:'no-store'}),
  listWorkSheetAnnotations:(organizationId:string,month:string,venue:string)=>request<{annotations:WorkSheetAnnotation[]}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/sheet/annotations?${new URLSearchParams({month,venue:venue||'all'})}`,{cache:'no-store'}),
  updateWorkSheetSelection:(organizationId:string,value:{month:string;venue:string;cellKeys:string[];style?:WorkSheetStyle;clearStyle?:boolean})=>request<{annotations:WorkSheetAnnotation[]}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/sheet/selection`,{method:'POST',body:JSON.stringify(value)}),
  updateWorkSheetAnnotation:(organizationId:string,value:{month:string;venue:string;cellKey:string;style?:WorkSheetStyle;clearStyle?:boolean;comment?:string;deleteCommentId?:string})=>request<{annotation:WorkSheetAnnotation}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/sheet/annotations`,{method:'POST',body:JSON.stringify(value)}),
  discardWorkSheetRecord:(organizationId:string,eventId:string,revision:number)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/sheet/records/${encodeURIComponent(eventId)}/discard`,{method:'POST',body:JSON.stringify({revision})}),
  listWorkScheduleCustomers:(organizationId:string,q='')=>request<{customers:WorkScheduleCustomer[];hasMore:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/customers?${new URLSearchParams({q})}`,{cache:'no-store'}),
  createWorkScheduleCustomer:(organizationId:string,value:Pick<WorkScheduleCustomer,'name'|'phone'|'email'|'notes'>)=>request<{customer:WorkScheduleCustomer}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/customers`,{method:'POST',body:JSON.stringify(value)}),
  updateWorkScheduleCustomer:(organizationId:string,customerId:string,value:Partial<Pick<WorkScheduleCustomer,'name'|'phone'|'email'|'notes'>>&{revision:number;archive?:boolean})=>request<{customer:WorkScheduleCustomer}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/customers/${encodeURIComponent(customerId)}`,{method:'PATCH',body:JSON.stringify(value)}),
  listWorkCustomerEvents:(organizationId:string,customerId:string)=>request<{events:WorkScheduleEvent[]}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/customers/${encodeURIComponent(customerId)}/events`,{cache:'no-store'}),
  listWorkScheduleLinks:(organizationId:string,eventId:string)=>request<{links:WorkScheduleTaskLink[]}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/events/${encodeURIComponent(eventId)}/links`,{cache:'no-store'}),
  updateWorkScheduleLink:(organizationId:string,eventId:string,taskId:string,remove=false)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/events/${encodeURIComponent(eventId)}/links`,{method:'POST',body:JSON.stringify({taskId,remove})}),
  listWorkScheduleNotices:(organizationId:string)=>request<{notices:WorkScheduleNotice[]}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/notices`,{cache:'no-store'}),
  readWorkScheduleNotices:(organizationId:string,id?:string)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/notices/read`,{method:'POST',body:JSON.stringify({id})}),
  createWorkSheetRecord:(organizationId:string,value:Partial<WorkScheduleValues>&Pick<WorkScheduleValues,'startsAt'|'endsAt'>&{sheetColumn:number})=>request<{event:WorkScheduleEvent}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/sheet/records`,{method:'POST',body:JSON.stringify(value)}),
  createWorkScheduleEvent:(organizationId:string,value:Partial<WorkScheduleValues>&Pick<WorkScheduleValues,'title'|'startsAt'|'endsAt'>&{recurrence?:WorkScheduleRecurrence})=>request<{events:WorkScheduleEvent[]}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/events`,{method:'POST',body:JSON.stringify(value)}),
  updateWorkScheduleEvent:(organizationId:string,eventId:string,value:Partial<WorkScheduleValues>&{revision:number;status?:Exclude<WorkScheduleStatus,'MOVED'>})=>request<{event:WorkScheduleEvent}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/events/${encodeURIComponent(eventId)}`,{method:'PATCH',body:JSON.stringify(value)}),
  moveWorkScheduleEvent:(organizationId:string,eventId:string,value:Partial<WorkScheduleValues>&Pick<WorkScheduleValues,'startsAt'|'endsAt'>&{revision:number})=>request<{event:WorkScheduleEvent}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/events/${encodeURIComponent(eventId)}/move`,{method:'POST',body:JSON.stringify(value)}),
  cancelWorkScheduleEvent:(organizationId:string,eventId:string,revision:number,scope:'single'|'future'|'series'='single')=>request<{count:number}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/events/${encodeURIComponent(eventId)}/cancel`,{method:'POST',body:JSON.stringify({revision,scope})}),
  listWorkScheduleResources:(organizationId:string)=>request<{resources:WorkScheduleResource[]}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/resources`,{cache:'no-store'}),
  createWorkScheduleResource:(organizationId:string,value:{name:string;venueItemId?:string|null;capacity?:number|null})=>request<{resource:WorkScheduleResource}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/resources`,{method:'POST',body:JSON.stringify(value)}),
  updateWorkScheduleResource:(organizationId:string,resourceId:string,value:{name?:string;venueItemId?:string|null;capacity?:number|null;archive?:boolean})=>request<{resource:WorkScheduleResource}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/schedule/resources/${encodeURIComponent(resourceId)}`,{method:'PATCH',body:JSON.stringify(value)}),
  getWorkConfiguration:(id:string)=>request<WorkConfiguration>(`/api/business/organizations/${encodeURIComponent(id)}/configuration`,{cache:'no-store'}),
  saveWorkConfiguration:(id:string,path:string,method:'POST'|'PATCH'|'DELETE',payload?:unknown)=>request<{ok?:boolean;role?:WorkCustomRole}>(`/api/business/organizations/${encodeURIComponent(id)}/${path}`,{method,...(method==='DELETE'?{}:{body:JSON.stringify(payload??{})})}),
  updateWorkTabs:(id:string,hiddenTabs:WorkOptionalTab[])=>request<{organization:WorkOrganization}>(`/api/business/organizations/${encodeURIComponent(id)}/tabs`,{method:'PATCH',body:JSON.stringify({hiddenTabs})}),
  adminUpdateWorkModules:(password:string,id:string,policy:WorkModulePolicy)=>request<{policy:WorkModulePolicy}>(`/api/admin/organizations/${encodeURIComponent(id)}/modules`,{method:'POST',body:JSON.stringify({password,...policy})}),
  adminCreateWorkOrganization:(password:string,name:string,ownerUserId:string,policy:WorkModulePolicy)=>request<{organization:AdminWorkOrganization;invitationUrl:string|null}>('/api/admin/organizations/create',{method:'POST',body:JSON.stringify({password,name,ownerUserId,...policy})}),
  adminWorkAccessLink:(password:string,id:string,purpose:'owner'|'service')=>request<{url:string}>(`/api/admin/organizations/${encodeURIComponent(id)}/access-link`,{method:'POST',body:JSON.stringify({password,purpose})}),
  adminApplySchedulePreset:(password:string,id:string,preset:'cosmos'|'territory')=>request<{ok:boolean}>(`/api/admin/organizations/${encodeURIComponent(id)}/schedule-preset`,{method:'POST',body:JSON.stringify({password,preset})}),
  getWorkScheduleLayout:(id:string,venue:string)=>request<{layout:unknown}>(`/api/business/organizations/${encodeURIComponent(id)}/schedule/layout?${new URLSearchParams({venue:venue||'all'})}`,{cache:'no-store'}),
  saveWorkScheduleLayout:(id:string,venue:string,layout:unknown)=>request<{layout:unknown}>(`/api/business/organizations/${encodeURIComponent(id)}/schedule/layout`,{method:'POST',body:JSON.stringify({venue:venue||'all',layout})}),
  adminUpdateWorkStorageQuota:(password:string,id:string,quotaMiB:number)=>request<{storageQuotaMiB:number}>(`/api/admin/organizations/${encodeURIComponent(id)}/storage-quota`,{method:'POST',body:JSON.stringify({password,quotaMiB})}),
  listWorkStorage:(id:string,folderId:string|null)=>request<WorkStorageListing>(`/api/business/organizations/${encodeURIComponent(id)}/storage?${new URLSearchParams(folderId?{folderId}:{})}`,{cache:'no-store'}),
  createWorkStorageFolder:(id:string,name:string,parentId:string|null)=>request<{folder:WorkStorageFolder}>(`/api/business/organizations/${encodeURIComponent(id)}/storage/folders`,{method:'POST',body:JSON.stringify({name,parentId})}),
  renameWorkStorageFolder:(id:string,folderId:string,name:string)=>request<{folder:WorkStorageFolder}>(`/api/business/organizations/${encodeURIComponent(id)}/storage/folders/${encodeURIComponent(folderId)}`,{method:'PATCH',body:JSON.stringify({name})}),
  deleteWorkStorageFolder:(id:string,folderId:string)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(id)}/storage/folders/${encodeURIComponent(folderId)}`,{method:'DELETE'}),
  clearSocialStorage:(id:string,area:'plans'|'visuals')=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(id)}/storage/social/${area}`,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:true})}),
  renameWorkStorageFile:(id:string,fileId:string,name:string)=>request<{file:WorkStorageFile}>(`/api/business/organizations/${encodeURIComponent(id)}/storage/files/${encodeURIComponent(fileId)}`,{method:'PATCH',body:JSON.stringify({name})}),
  deleteWorkStorageFile:(id:string,fileId:string)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(id)}/storage/files/${encodeURIComponent(fileId)}`,{method:'DELETE'}),
  getWorkStorageDownloadUrl:(id:string,fileId:string)=>`/api/business/organizations/${encodeURIComponent(id)}/storage/files/${encodeURIComponent(fileId)}/download`,
  uploadWorkStorageFile:(id:string,file:File,folderId:string|null)=>request<{file:WorkStorageFile}>(`/api/business/organizations/${encodeURIComponent(id)}/storage/files?${new URLSearchParams({name:file.name,...(folderId?{folderId}:{})})}`,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file}),
  adminPersonalStoragePolicy: (password:string,policy?:{limits:Record<PersonalStoragePlan,number>;capacityBytes:number|null})=>request<PersonalStoragePolicy>('/api/admin/storage/personal-policy',{method:'POST',body:JSON.stringify({password,policy}),cache:'no-store'}),
  adminMarketingStats:(password:string,period:'7'|'30'|'90'|'all',slug:string|null)=>request<MarketingAnalytics>('/api/admin/marketing/stats',{method:'POST',body:JSON.stringify({password,period,slug}),cache:'no-store'}),
  adminCreateMarketingLink:(password:string,slug:string,label:string)=>request<{slug:string;label:string}>('/api/admin/marketing/links',{method:'POST',body:JSON.stringify({password,slug,label}),cache:'no-store'}),
  adminDatabaseMonitoring: (password:string) => request<AdminDatabaseMonitoring>('/api/admin/storage/database',{method:'POST',body:JSON.stringify({password}),cache:'no-store'}),
  adminStorageStatus: (password: string) => request<AdminStorageStatus>('/api/admin/storage/status', { method: 'POST', body: JSON.stringify({ password }), cache: 'no-store' }),
  adminStorageMigrationControl: (password: string, action: 'start' | 'pause', backupConfirmed: boolean) => request<AdminStorageMigration>('/api/admin/storage/migration/control', { method: 'POST', body: JSON.stringify({ password, action, backupConfirmed }), cache: 'no-store' }),
  adminStorageCleanupStatus: (password:string) => request<AdminStorageCleanup>('/api/admin/storage/cleanup/status',{method:'POST',body:JSON.stringify({password}),cache:'no-store'}),
  adminStorageCleanupControl: (password:string,action:'audit'|'clear'|'pause',input:{jobId?:string|null;confirmation?:string;databaseBackupConfirmed?:boolean;restoreConfirmed?:boolean}={}) => request<AdminStorageCleanup>('/api/admin/storage/cleanup/control',{method:'POST',body:JSON.stringify({password,action,...input}),cache:'no-store'}),
  adminStorageBackupPolicy: (password:string,incremental:boolean,lifecycleConfirmed:boolean) => request<AdminStorageBackup>('/api/admin/storage/backup/policy',{method:'POST',body:JSON.stringify({password,incremental,lifecycleConfirmed}),cache:'no-store'}),
  adminStorageBackupStatus: (password:string) => request<AdminStorageBackup>('/api/admin/storage/backup/status',{method:'POST',body:JSON.stringify({password}),cache:'no-store'}),
  adminStorageBackupControl: (password:string,action:'start'|'pause'|'resume'|'abandon') => request<AdminStorageBackup>('/api/admin/storage/backup/control',{method:'POST',body:JSON.stringify({password,action}),cache:'no-store'}),
  adminStorageProbe: (password: string) => request<AdminStorageProbe>('/api/admin/storage/probe', { method: 'POST', body: JSON.stringify({ password }), cache: 'no-store' }),
  adminListWorkOrganizations: (password: string) => request<{organizations:AdminWorkOrganization[]}>('/api/admin/organizations',{method:'POST',body:JSON.stringify({password})}),
  adminGrantWorkCredits: (password: string, id:string, creditsToAdd:number) => request<{organizationId:string;aiCreditsMilli:number}>(`/api/admin/organizations/${encodeURIComponent(id)}/credits`,{method:'POST',body:JSON.stringify({password,creditsToAdd})}),
  adminWorkCreditHistory: (password:string,id:string)=>request<{history:AdminWorkCreditHistory[]}>(`/api/admin/organizations/${encodeURIComponent(id)}/credit-history`,{method:'POST',body:JSON.stringify({password})}),
  getWorkAiProposal: (org:string,id:string)=>request<{proposal:WorkAiProposal}>(`/api/business/organizations/${encodeURIComponent(org)}/ai/proposals/${encodeURIComponent(id)}`),
  approveWorkAiProposal: (org:string,id:string)=>request<{proposal:WorkAiProposal}>(`/api/business/organizations/${encodeURIComponent(org)}/ai/proposals/${encodeURIComponent(id)}/approve`,{method:'POST',body:'{}'}),
  rejectWorkAiProposal: (org:string,id:string)=>request<{proposal:WorkAiProposal}>(`/api/business/organizations/${encodeURIComponent(org)}/ai/proposals/${encodeURIComponent(id)}/reject`,{method:'POST',body:'{}'}),
  workNotifications: (org:string)=>request<{notifications:WorkNotification[];unreadCount:number}>(`/api/business/organizations/${encodeURIComponent(org)}/ai/notifications`),
  workReadNotification: (org:string,id:string)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(org)}/ai/notifications/${encodeURIComponent(id)}/read`,{method:'PATCH',body:'{}'}),
  workMarkSubtaskNotificationsRead: (org:string,id:string)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(org)}/ai/subtasks/${encodeURIComponent(id)}/notifications/read`,{method:'PATCH',body:'{}'}),
  workAiBalance: (id:string)=>request<{credits:WorkAiCredits}>(`/api/business/organizations/${encodeURIComponent(id)}/ai/balance`),
  workAiSetModel: (id:string,model:string)=>request<{model:string}>(`/api/business/organizations/${encodeURIComponent(id)}/ai/model`,{method:'PATCH',body:JSON.stringify({model})}),
  workAiHistory: (id:string,taskId?:string)=>request<{messages:WorkAiMessage[]}>(`/api/business/organizations/${encodeURIComponent(id)}/ai/${taskId?'tasks/'+encodeURIComponent(taskId)+'/':''}history`),
  workAiAsk: (id:string,question:string,taskId?:string,textEvents?:AiTextStreamCallbacks)=>askWorkAiStreaming(`/api/business/organizations/${encodeURIComponent(id)}/ai/${taskId?'tasks/'+encodeURIComponent(taskId)+'/':''}chat`,question,textEvents),
  workMonitoringStatus: (id:string,taskId:string)=>request<{enabled:boolean;jobs:WorkAiJob[]}>(`/api/business/organizations/${encodeURIComponent(id)}/ai/tasks/${encodeURIComponent(taskId)}/monitoring`),
  workMonitoringSet: (id:string,taskId:string,enabled:boolean)=>request<{enabled:boolean;revision:number}>(`/api/business/organizations/${encodeURIComponent(id)}/ai/tasks/${encodeURIComponent(taskId)}/monitoring`,{method:'PATCH',body:JSON.stringify({enabled})}),
  workMonitoringAddTrigger: (id:string,taskId:string,dueAt:string,instruction:string)=>request<{job:WorkAiJob}>(`/api/business/organizations/${encodeURIComponent(id)}/ai/tasks/${encodeURIComponent(taskId)}/triggers`,{method:'POST',body:JSON.stringify({dueAt,instruction})}),
  workMonitoringCancelTrigger: (id:string,taskId:string,jobId:string)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(id)}/ai/tasks/${encodeURIComponent(taskId)}/triggers/${encodeURIComponent(jobId)}`,{method:'DELETE'}),
  workSubtaskComments: (org:string,project:string,task:string,subtask:string)=>request<{comments:WorkSubtaskComment[];hasMore:boolean}>(`/api/business/organizations/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/tasks/${encodeURIComponent(task)}/subtasks/${encodeURIComponent(subtask)}/comments`),
  workPostSubtaskComment: (org:string,project:string,task:string,subtask:string,content:string,parentCommentId:string|null)=>request<{comment:WorkSubtaskComment}>(`/api/business/organizations/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/tasks/${encodeURIComponent(task)}/subtasks/${encodeURIComponent(subtask)}/comments`,{method:'POST',body:JSON.stringify({content,parentCommentId})}),
  workDeleteSubtaskComment: (org:string,project:string,task:string,subtask:string,comment:string)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/tasks/${encodeURIComponent(task)}/subtasks/${encodeURIComponent(subtask)}/comments/${encodeURIComponent(comment)}`,{method:'DELETE'}),
  workSendParticipantMessage: (org:string,task:string,recipientMemberId:string,content:string)=>request<{message:WorkAiMessage}>(`/api/business/organizations/${encodeURIComponent(org)}/ai/tasks/${encodeURIComponent(task)}/human-messages`,{method:'POST',body:JSON.stringify({recipientMemberId,content})}),
  workListSubtasks: (org:string,project:string,task:string)=>request<{subtasks:WorkSubtask[];hasMore:boolean}>(`/api/business/organizations/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/tasks/${encodeURIComponent(task)}/subtasks`),
  workAddSubtask: (org:string,project:string,task:string,title:string,dueAt:string|null)=>request<{subtask:WorkSubtask}>(`/api/business/organizations/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/tasks/${encodeURIComponent(task)}/subtasks`,{method:'POST',body:JSON.stringify({title,dueAt})}),
  workUpdateSubtask: (org:string,project:string,task:string,subtask:string,changes:Partial<Pick<WorkSubtask,'title'|'description'|'importance'|'dueAt'|'isDone'>>)=>request<{subtask:WorkSubtask}>(`/api/business/organizations/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/tasks/${encodeURIComponent(task)}/subtasks/${encodeURIComponent(subtask)}`,{method:'PATCH',body:JSON.stringify(changes)}),
  workDeleteSubtask: (org:string,project:string,task:string,subtask:string)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/tasks/${encodeURIComponent(task)}/subtasks/${encodeURIComponent(subtask)}`,{method:'DELETE'}),
  workDashboard: (organizationId:string) => request<WorkDashboard>(`/api/business/organizations/${encodeURIComponent(organizationId)}/dashboard`),
  workQuickAiHistory: (organizationId:string) => request<{messages:WorkAiMessage[]}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/ai/quick/history`),
  workQuickAiAsk: (organizationId:string,question:string,textEvents?:AiTextStreamCallbacks) => askWorkAiStreaming(`/api/business/organizations/${encodeURIComponent(organizationId)}/ai/quick/chat`,question,textEvents),
  listWorkProjects: (organizationId: string) => request<{ projects: WorkProject[]; hasMore: boolean }>(`/api/business/organizations/${encodeURIComponent(organizationId)}/projects`),
  createWorkProject: (organizationId: string, name: string, description: string) => request<{ project: WorkProject }>(`/api/business/organizations/${encodeURIComponent(organizationId)}/projects`, { method: 'POST', body: JSON.stringify({name,description}) }),
  updateWorkProject: (organizationId: string, projectId: string, changes: Partial<Pick<WorkProject,'name'|'description'|'isArchived'>>) => request<{ project: WorkProject }>(`/api/business/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  countUnreadWorkAssignments:(organizationId:string)=>request<{count:number}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/assignments/unread`,{cache:'no-store'}),
  markWorkAssignmentSeen:(organizationId:string,taskId:string)=>request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/assignments/${encodeURIComponent(taskId)}/seen`,{method:'POST',body:JSON.stringify({})}),
  listWorkAssignments:(organizationId:string)=>request<{tasks:WorkAssignment[];hasMore:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/assignments`,{cache:'no-store'}),
  createWorkAssignment:(organizationId:string,value:{title:string;description?:string;priority:WorkTaskPriority;dueAt:string|null;assignedMemberId:string|null;projectId:string|null})=>request<{task:WorkCompanyTask}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/assignments`,{method:'POST',body:JSON.stringify(value)}),
  moveWorkAssignment:(organizationId:string,taskId:string,projectId:string|null)=>request<{task:WorkCompanyTask}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/assignments/${encodeURIComponent(taskId)}/project`,{method:'PATCH',body:JSON.stringify({projectId})}),
  listWorkProjectTasks: (organizationId: string, projectId: string) => request<{tasks: WorkCompanyTask[];hasMore:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/tasks`),
  createWorkProjectTask: (organizationId: string, projectId: string, value: {title:string;description?:string;priority:WorkTaskPriority;dueAt:string|null;assignedMemberId:string|null}) => request<{task:WorkCompanyTask}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/tasks`,{method:'POST',body:JSON.stringify(value)}),
  updateWorkProjectTask: (organizationId: string, projectId: string, taskId: string, changes: Partial<Pick<WorkCompanyTask,'title'|'description'|'priority'|'dueAt'|'assignedMemberId'|'status'>>) => request<{task:WorkCompanyTask}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,{method:'PATCH',body:JSON.stringify(changes)}),
  deleteWorkProjectTask: (organizationId: string, projectId: string, taskId: string) => request<{ok:boolean}>(`/api/business/organizations/${encodeURIComponent(organizationId)}/projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`,{method:'DELETE'}),

  renameWorkOrganization: (id: string, name: string) => request<{ organization: WorkOrganization }>(`/api/business/organizations/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  createWorkDepartment: (id: string, name: string) => request<{ department: WorkDepartment }>(`/api/business/organizations/${encodeURIComponent(id)}/departments`, { method: 'POST', body: JSON.stringify({ name }) }),
  renameWorkDepartment: (id: string, depId: string, name: string) => request<{ department: WorkDepartment }>(`/api/business/organizations/${encodeURIComponent(id)}/departments/${encodeURIComponent(depId)}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
  deleteWorkDepartment: (id: string, depId: string) => request<{ ok: boolean }>(`/api/business/organizations/${encodeURIComponent(id)}/departments/${encodeURIComponent(depId)}`, { method: 'DELETE' }),
  updateWorkMember: (id: string, memberId: string, changes: { role?: WorkRole; customRoleId?:string|null; departmentId?: string | null }) => request<{ member: Pick<WorkMember,'id' | 'role' | 'departmentId'> }>(`/api/business/organizations/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  removeWorkMember: (id: string, memberId: string) => request<{ ok: boolean }>(`/api/business/organizations/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}`, { method: 'DELETE' }),
  createWorkInvitation: (id: string, role: WorkRole,customRoleId?:string|null) => request<{ invitation: WorkInvitation }>(`/api/business/organizations/${encodeURIComponent(id)}/invitations`, { method: 'POST', body: JSON.stringify({ role,customRoleId }) }),
  revokeWorkInvitation: (id: string, inviteId: string) => request<{ ok: boolean }>(`/api/business/organizations/${encodeURIComponent(id)}/invitations/${encodeURIComponent(inviteId)}`, { method: 'DELETE' }),
  getWorkInviteSession: () => request<{ registered: boolean }>('/api/business/invitations/session'),
  previewWorkInvitation: (token: string) => request<{ invitation: WorkInvitePreview }>(`/api/business/invitations/${encodeURIComponent(token)}`),
  provisionWorkInvitation:(token:string,name:string,consentAccepted:boolean)=>request<{login:string;password:string;organizationId:string}>(`/api/business/invitations/${encodeURIComponent(token)}/provision`,{method:'POST',body:JSON.stringify({name,consentAccepted})}),
  changeWorkCredentials:(id:string,memberId:string,value:{login?:string;resetPassword:boolean})=>request<{login:string;password:string|null}>(`/api/business/organizations/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}/credentials`,{method:'POST',body:JSON.stringify(value)}),
  adminWorkManagedMembers:(password:string,id:string)=>request<{members:{id:string;name:string|null;login:string|null}[]}>(`/api/admin/organizations/${encodeURIComponent(id)}/managed-members`,{method:'POST',body:JSON.stringify({password})}),
  adminChangeWorkCredentials:(password:string,id:string,memberId:string,value:{login?:string;resetPassword:boolean})=>request<{login:string;password:string|null}>(`/api/admin/organizations/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}/credentials`,{method:'POST',body:JSON.stringify({password,...value})}),
  acceptWorkInvitation: (token: string) => request<{ organizationId: string }>(`/api/business/invitations/${encodeURIComponent(token)}/accept`, { method: 'POST', body: JSON.stringify({}) }),
  getAuthProviders: () => request<{yandex:boolean;vk:boolean}>('/api/auth/providers'),
  startExternalAuth: (provider:'yandex'|'vk',link:boolean) => request<{url:string}>('/api/auth/'+provider+'/start',{method:'POST',body:JSON.stringify({link,consentAccepted:true})}),
  getMe: () => sharedRead<{ user: CurrentUser }>('/api/auth/me', { cache: 'no-store' }).then(result=>{scheduleWorkspaceBoundary(result.user);return result;}),
  getAiChatProjects: <T>() => request<{ projects: T[] | null }>('/api/ai-chat/projects'),
  getAiChatThreadMessages: (projectId: string, chatId: string) => request<{ messages: ChatMessage[]; projectsOutline: import('./ai-chat-reconciliation').AiChatProjectOutline[] }>(`/api/ai-chat/projects/${encodeURIComponent(projectId)}/chats/${encodeURIComponent(chatId)}/messages`),
  getAiGeneratedDocumentDownloadUrl: (id: string) => `/api/ai-documents/${encodeURIComponent(id)}/download`,
  getAiGeneratedDocumentMetadata: (id: string) =>
    request<GeneratedDocument>(`/api/ai-documents/${encodeURIComponent(id)}/metadata`),
  createAiGeneratedDocumentDownloadLink: (id: string) =>
    request<{ url: string; fileName: string }>(`/api/ai-documents/${encodeURIComponent(id)}/download-link`, { method: 'POST' }),
  getSystemNotifications: () => request<{ notifications: Array<{ id: string; eventKey?: string; taskId?: string | null; content: string; readAt?: string | null; createdAt: string }>; unreadCount: number }>('/api/system-notifications'),
  markSystemNotificationsRead: () => request<{ ok: true }>('/api/system-notifications/read', { method: 'POST' }),
  saveAiChatProjects: <T extends { chats: Array<{ messages: ChatMessage[] }> }>(projects: T[]) => request<{ projects: T[] }>('/api/ai-chat/projects', {
    method: 'PUT',
    body: JSON.stringify({ projects: stripAiChatProjectDisplayPreviews(projects) })
  }),
  generateAiCheckupNow: () => request<{ message: ChatMessage }>('/api/ai/checkup/generate', { method: 'POST', body: '{}' }),
  getPrimarySidebarOrder: () => request<{ order: string[] }>('/api/user/primary-sidebar-order'),
  savePrimarySidebarOrder: (order: string[], initialize = false) =>
    request<{ order: string[] }>('/api/user/primary-sidebar-order', { method: 'PUT', body: JSON.stringify({ order, initialize }) }),
  updateUserSettings: (payload: { plannerWorkspaceMode?: 'simple' | 'professional'; timeZone?: string; morningAiCheckupEnabled?: boolean; browserNotificationsEnabled?: boolean; morningAiCheckupTime?: string; aiCheckupSchedules?: AiCheckupSchedule[]; offerTaskCompletionReport?: boolean }) =>
    request<{ user: CurrentUser }>('/api/user/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
  register: (payload: { login: string; email: string; password: string; name?: string; consentAccepted: boolean }) => request<{ user: CurrentUser; emailDelivery?: 'SENT' | 'FAILED' | 'NOT_REQUESTED' }>('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  requestEmailVerification: () => request<{ status: 'SENT' | 'ALREADY_VERIFIED' | 'NO_EMAIL' }>('/api/auth/email/request-verification', { method: 'POST' }),
  verifyEmail: (token: string) => request<{ ok: true }>('/api/auth/email/verify', { method: 'POST', body: JSON.stringify({ token }) }),
  verifyEmailCode: (code: string) => request<{ ok: true }>('/api/auth/email/verify-code', { method: 'POST', body: JSON.stringify({ code }) }),
  getEmailVerificationStatus: () => request<{
    email: string | null;
    pendingEmail: string | null;
    emailVerified: boolean;
    aiCredits: number;
    aiCreditsMilli: number;
    aiCreditsPeriod: string;
  }>('/api/auth/email/status'),
  forgotPassword: (email: string) => request<{ ok: true; message: string }>('/api/auth/email/forgot', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: (token: string, password: string) => request<{ ok: true }>('/api/auth/email/reset', { method: 'POST', body: JSON.stringify({ token, password }) }),
  login: (payload: { login: string; password: string }) => request<{ user: CurrentUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  updateProfile: (payload: { name: string; email: string; username?: string; currentPassword?: string; newPassword?: string }) =>
    request<{ user: CurrentUser; emailDelivery?: 'SENT' | 'FAILED' | 'NOT_REQUESTED' }>('/api/user/profile', { method: 'PATCH', body: JSON.stringify(payload) }),
  loginTelegramMiniApp: (payload: { initData: string }) =>
    request<{ user: CurrentUser }>('/api/auth/telegram-miniapp', { method: 'POST', body: JSON.stringify(payload) }),
  loginTelegramWeb: (payload: { initData: string; login: string; password: string }) =>
    request<{ user: CurrentUser }>('/api/auth/telegram-web-login', { method: 'POST', body: JSON.stringify(payload) }),
  registerTelegramWeb: (payload: { initData: string; login: string; email: string; password: string; name: string; consentAccepted: boolean }) =>
    request<{ user: CurrentUser; emailDelivery: 'SENT' | 'FAILED' }>('/api/auth/telegram-web-register', { method: 'POST', body: JSON.stringify(payload) }),
  logMiniAppClientEvent: (payload: { event: string; data?: Record<string, unknown> }) =>
    request<{ ok: true }>('/api/miniapp/client-log', { method: 'POST', body: JSON.stringify(payload) }),
  loginWithGoogle: () => {
    window.location.href = '/api/auth/google';
  },
  logout: () => request<{ ok: true }>('/api/auth/logout', { method: 'POST' }),
  deleteAccount: () => request<{ ok: true }>('/api/user/account', { method: 'DELETE' }),
  createTelegramLinkToken: () =>
    request<{ deepLinkUrl: string; expiresInSeconds: number }>('/api/telegram/link-token', { method: 'POST' }),
  getStandaloneNoteGroups: () => request<StandaloneNoteGroup[]>('/api/note-groups'),
  createStandaloneNoteGroup: (payload: { name: string; color: string }) =>
    request<StandaloneNoteGroup>('/api/note-groups', { method: 'POST', body: JSON.stringify(payload) }),
  updateStandaloneNoteGroup: (id: string, payload: { name: string; color: string }) =>
    request<StandaloneNoteGroup>(`/api/note-groups/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteStandaloneNoteGroup: (id: string) =>
    request<{ ok: true }>(`/api/note-groups/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getStandaloneNotes: () => request<StandaloneNote[]>('/api/notes'),
  rewriteTextForNote: (payload: { text: string; instruction: string }) =>
    request<{ text: string; creditsSpentMilli: number }>('/api/notes/quick-rewrite', { method: 'POST', body: JSON.stringify(payload) }),
  createStandaloneNote: (payload: { title?: string; content?: string; groupId?: string | null } = {}) =>
    request<StandaloneNote>('/api/notes', { method: 'POST', body: JSON.stringify(payload) }),
  updateStandaloneNote: (id: string, payload: { title?: string; content?: string; groupId?: string | null }) =>
    request<StandaloneNote>(`/api/notes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteStandaloneNote: (id: string) =>
    request<{ ok: true }>(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getSpheres: () => request<Sphere[]>('/api/spheres'),
  createSphere: (payload: Partial<Sphere>) => request<Sphere>('/api/spheres', { method: 'POST', body: JSON.stringify(payload) }),
  updateSphere: (id: string, payload: Partial<Sphere>) => request<Sphere>(`/api/spheres/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteSphere: (id: string) => request<{ ok: true }>(`/api/spheres/${id}`, { method: 'DELETE' }),
  getGoals:()=>sharedRead<PlannerGoal[]>('/api/goals'),
  createGoal:(payload:PlannerGoalInput)=>request<PlannerGoal>('/api/goals',{method:'POST',body:JSON.stringify(payload)}),
  updateGoal:(id:string,payload:PlannerGoalInput)=>request<PlannerGoal>('/api/goals/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify(payload)}),
  deleteGoal:(id:string)=>request<{ok:boolean}>('/api/goals/'+encodeURIComponent(id),{method:'DELETE'}),
  adjustGoal:(id:string,delta:number)=>request<PlannerGoal>('/api/goals/'+encodeURIComponent(id)+'/adjust',{method:'POST',body:JSON.stringify({delta})}),
  addGoalTasks:(id:string,payload:{taskIds?:string[];taskTitles?:string[]})=>request<PlannerGoal>('/api/goals/'+encodeURIComponent(id)+'/tasks',{method:'POST',body:JSON.stringify(payload)}),
  detachGoalTask:(id:string,taskId:string)=>request<PlannerGoal>('/api/goals/'+encodeURIComponent(id)+'/tasks/'+encodeURIComponent(taskId),{method:'DELETE'}),
  getTasks: () => request<Task[]>('/api/tasks'),
  createTask: (payload: Partial<Task>) => request<Task>('/api/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  getTaskMonitoringIntroState: (id: string) => request<{ state: 'scheduled' | 'processing' | null }>(`/api/tasks/${encodeURIComponent(id)}/monitoring/intro-state`),
  getTaskMonitoringTriggers: (id: string) => request<TaskMonitoringTrigger[]>(`/api/tasks/${id}/monitoring/triggers`),
  cancelTaskMonitoringTrigger: (taskId: string, triggerId: string) =>
    request<{ ok: true; triggerId: string; state: string }>(`/api/tasks/${encodeURIComponent(taskId)}/monitoring/triggers/${encodeURIComponent(triggerId)}`, { method: 'DELETE' }),
  getTaskMonitoringStatuses: (id: string) => request<TaskMonitoringStatus[]>(`/api/tasks/${id}/monitoring/statuses`),
  getTaskMonitoringUnread: (id: string) => request<{ unreadCount: number }>(`/api/tasks/${id}/monitoring/statuses/unread`),
  markTaskMonitoringSeen: (id: string) =>
    request<{ unreadCount: number }>(`/api/tasks/${id}/monitoring/statuses/seen`, { method: 'POST' }),
  addTaskMonitoringStatus: (id: string, payload: { label: string; detail?: string }) =>
    request<TaskMonitoringStatus>(`/api/tasks/${id}/monitoring/statuses`, { method: 'POST', body: JSON.stringify(payload) }),
  exportTaskWord: async (id: string) => {
    const response = await fetch('/api/tasks/' + encodeURIComponent(id) + '/export.docx', { credentials: 'include' });
    if (!response.ok) throw new Error(response.status === 404
      ? 'Задача не найдена или доступ к ней закрыт.' : 'Не удалось выгрузить задачу. Попробуйте ещё раз.');
    return response.blob();
  },
  generateTaskCompletionReport: (id: string) => request<{ document: GeneratedDocument; model: string; creditsSpentMilli: number; coveredEvents: number; omittedEvents: number }>(`/api/tasks/${encodeURIComponent(id)}/completion-report`, { method: 'POST' }),
  updateTask: (id: string, payload: Partial<Task> & { collaborationScope?: 'me' | 'all' }) => request<Task>(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  bubbleAction: (id: string, payload: { action: 'move' | 'link' | 'unlink' | 'nest'; targetTaskId?: string; sphereId?: string | null; mode?: 'global' | 'sectors'; x?: number; y?: number }) =>
    request<{ action: string }>(`/api/tasks/${encodeURIComponent(id)}/bubble-action`, { method: 'POST', body: JSON.stringify(payload) }),
  deleteTask: (id: string, scope: 'me' | 'all' = 'me') => request<{ ok: true }>(`/api/tasks/${id}?scope=${scope}`, { method: 'DELETE' }),
  createTaskShare: (id: string) => request<{ token: string }>(`/api/tasks/${id}/share`, { method: 'POST' }),
  getTaskShare: (token: string) => request<{ title: string; description?: string | null; subtaskCount: number; ownerName: string }>(`/api/task-shares/${token}`),
  acceptTaskShare: (token: string, sphereId: string | null) => request<{ taskId: string }>(`/api/task-shares/${token}/accept`, { method: 'POST', body: JSON.stringify({ sphereId }) }),
  updateTaskCollaboration: (id: string, color: string) => request<{ color: string }>(`/api/tasks/${id}/collaboration`, { method: 'PATCH', body: JSON.stringify({ color }) }),
  removeTaskCollaborator: (id: string, userId: string) => request<{ ok: true }>(`/api/tasks/${id}/collaboration/members/${userId}`, { method: 'DELETE' }),
  disableTaskCollaboration: (id: string) => request<{ ok: true }>(`/api/tasks/${id}/collaboration`, { method: 'DELETE' }),
  getTaskComments: (id: string) => request<{ comments: TaskComment[] }>(`/api/tasks/${id}/comments`),
  createTaskComment: (id: string, payload: { content: string; parentCommentId?: string | null }) =>
    request<TaskComment>(`/api/tasks/${id}/comments`, { method: 'POST', body: JSON.stringify(payload) }),
  markTaskCommentsRead: (id: string, lastCommentId?: string | null) => request<{ ok: true; lastReadAt: string }>(`/api/tasks/${id}/comments/read`, { method: 'POST', body: JSON.stringify({ lastCommentId: lastCommentId ?? null }) }),
  markAllTaskCommentsRead: (id: string) => request<{ ok: true; markedSubtasks: number }>(`/api/tasks/${id}/comments/read-all`, { method: 'POST' }),
  createTaskCalendarIcsLink: (id: string, payload: { startAt: string; durationMinutes: 30 | 60 | 90 | 120; reminderMinutes: 10 | 30 | 60 | null }) =>
    request<{ url: string }>(`/api/tasks/${id}/calendar/ics-link`, { method: 'POST', body: JSON.stringify(payload) }),
  recordEfficiencyEvent: (payload: { delta: number; bucket: 'task' | 'habit' | 'ai' | 'focus' }) =>
    request<Pick<CurrentUser, 'efficiencyScore' | 'efficiencyTaskScore' | 'efficiencyHabitScore' | 'efficiencyAiScore' | 'efficiencyFocusScore' | 'efficiencyLastActivityAt'>>('/api/efficiency/events', { method: 'POST', body: JSON.stringify(payload) }),
  claimLocalTrainingOffer: (lessonId: string) => request<{ show: boolean; markers: string[] }>(`/api/training/windows/${lessonId}/claim`, { method: 'POST' }),
  disableLocalTraining: () => request<{ markers: string[] }>('/api/training/windows/disable', { method: 'POST' }),
  claimBasicTrainingOffer: () => request<{ show: boolean }>('/api/training/basic/claim', { method: 'POST' }),
  completeTrainingLesson: (lessonId: string) =>
    request<{ awarded: boolean; reward: number; user: CurrentUser }>(`/api/training/lessons/${lessonId}/complete`, { method: 'POST' }),
  getHabits: (includeCompleted = false) => request<Habit[]>('/api/habits' + (includeCompleted ? '?includeCompleted=1' : '')),
  getHabitHistory: (id: string) => request<Habit['stats']>(`/api/habits/${encodeURIComponent(id)}/history`),
  createHabit: (payload: Partial<Habit>) => request<Habit>('/api/habits', { method: 'POST', body: JSON.stringify(payload) }),
  updateHabit: (id: string, payload: Partial<Habit>) => request<Habit>(`/api/habits/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  completeHabit: (id: string, payload: { dateKey: string; amount?: number; completedAt?: string }) =>
    request<Habit>(`/api/habits/${id}/complete`, { method: 'POST', body: JSON.stringify(payload) }).then(habit=>{if(habit.isAutoCompleted&&typeof window!=='undefined')window.dispatchEvent(new Event('btm:habit-completion-changed'));return habit;}),
  uncompleteHabit: (id: string, payload: { dateKey: string; amount?: number }) =>
    request<Habit>(`/api/habits/${id}/uncomplete`, { method: 'POST', body: JSON.stringify(payload) }),
  finishHabit: (id: string) =>
    request<{ ok: true; finishedAt: string }>(`/api/habits/${id}/finish`, { method: 'POST' }).then(result=>{if(typeof window!=='undefined')window.dispatchEvent(new Event('btm:habit-completion-changed'));return result;}),
  deleteHabit: (id: string) => request<{ ok: true }>(`/api/habits/${id}`, { method: 'DELETE' }),
  getInsights: () => request<{ id: string; text: string }[]>('/api/dashboard/insights'),
  getAttachmentStorage: (manager=false) => request<AttachmentStorage>('/api/user/attachments/storage'+(manager?'?manager=1':'')),
  listPersonalFiles:(kind:PersonalFileKind|'all',search:string,sort:string,offset=0,kinds?:string,categories?:string)=>request<{files:PersonalFile[];nextOffset:number|null}>('/api/user/files?'+new URLSearchParams({kind,search,sort,offset:String(offset),...(kinds?{kinds}:{}),...(categories?{categories}:{})}),{cache:'no-store'}),
  getPersonalQuickFileContext:(kind:PersonalFileKind,id:string)=>request<{messages:ChatMessage[]}>(`/api/user/files/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/quick-context`,{cache:'no-store'}),
  deletePersonalFiles:(kind:PersonalFileKind|'all',ids?:string[])=>request<{ok:true;deletedCount:number}>('/api/user/files/delete',{method:'POST',body:JSON.stringify(ids?{kind,ids}:{kind,all:true})}),
  personalFileDownloadUrl:(file:PersonalFile)=>file.kind==='task'&&file.taskId?'/api/tasks/'+encodeURIComponent(file.taskId)+'/attachments/'+encodeURIComponent(file.id)+'/download':file.kind==='chat'&&file.messageId&&file.ordinal!==null?'/api/ai-chat/uploaded-attachments/'+encodeURIComponent(file.messageId)+'/'+file.ordinal+'/download':'/api/ai-documents/'+encodeURIComponent(file.id)+'/download',
  listAccountAttachments: () => request<AccountAttachment[]>('/api/user/attachments'),
  deleteAccountAttachment: (id: string) => request<{ ok: true }>(`/api/user/attachments/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  deleteAllAccountAttachments: () => request<{ ok: true; deletedCount: number }>('/api/user/attachments', { method: 'DELETE' }),
  getTaskAttachments: (taskId: string) => request<TaskAttachment[]>(`/api/tasks/${taskId}/attachments`),
  getTaskAttachmentDownloadUrl: (taskId: string, attachmentId: string) => `/api/tasks/${taskId}/attachments/${attachmentId}/download`,
  createTaskAttachmentDownloadLink: (taskId: string, attachmentId: string) =>
    request<{ url: string; fileName: string }>(`/api/tasks/${taskId}/attachments/${attachmentId}/download-link`, { method: 'POST' }),
  createTaskAttachment: (taskId: string, payload: ChatAttachmentPayload) =>
    request<TaskAttachment>(`/api/tasks/${taskId}/attachments`, { method: 'POST', body: JSON.stringify(payload) }),
  deleteTaskAttachment: (taskId: string, attachmentId: string) =>
    request<{ ok: true }>(`/api/tasks/${taskId}/attachments/${attachmentId}`, { method: 'DELETE' }),

  getTaskAssistantHistory: (taskId: string) =>
    request<{ messages: ChatMessage[] }>(`/api/tasks/${taskId}/ai-chat?userTimeZone=${encodeURIComponent(resolveUserTimeZone())}`),
  clearTaskAssistantHistory: (taskId: string) =>
    request<{ ok: true }>(`/api/tasks/${taskId}/ai-chat`, { method: 'DELETE' }),
  askTaskAssistant: (taskId: string, payload: { clientRequestId?: string; question: string; userMessage?: string; model?: AiChatModel; mode?: ChatMode; attachments?: ChatAttachmentPayload[]; skipEfficiencyBonus?: boolean; interactionContext?: 'chat' | 'focus' | 'smart_postpone'; clientSurface?: 'web' | 'miniapp' }) =>
    request<TaskAssistantResult>(`/api/tasks/${taskId}/ai-chat`, {
      method: 'POST',
      body: JSON.stringify({ ...payload, clientRequestId: payload.clientRequestId ?? crypto.randomUUID(), userTimeZone: resolveUserTimeZone() })
    }),
  askTaskAssistantStreaming,
  appendTaskAssistantMessages: (taskId: string, payload: { messages: ChatMessage[] }) =>
    request<{ ok: true }>(`/api/tasks/${taskId}/ai-chat/messages`, {
      method: 'POST',
      body: JSON.stringify({ ...payload, userTimeZone: resolveUserTimeZone() })
    }),
  sendTaskParticipantMessage: (taskId: string, payload: { recipientUserId: string; content: string }) =>
    request<ChatMessage & { id: string }>(`/api/tasks/${taskId}/participant-messages`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  generateTaskSubtasks: (taskId: string, payload?: { note?: string }) =>
    request<{ createdCount: number; model: string; billing?: AiBilling }>(`/api/tasks/${taskId}/ai-subtasks`, {
      method: 'POST',
      body: JSON.stringify({ ...(payload ?? {}), userTimeZone: resolveUserTimeZone() })
    }),
  generateOverdueTaskNudge: (taskId: string) =>
    request<{ sent: boolean; answer?: string; model?: string; replayed?: boolean; billing?: AiBilling }>(`/api/tasks/${taskId}/ai-overdue-nudge`, {
      method: 'POST',
      body: JSON.stringify({ userTimeZone: resolveUserTimeZone() })
    }),
  generateTaskFromAi: (payload: { prompt: string; sphereId?: string | null; autoAssignSphere?: boolean; attachments?: ChatAttachmentPayload[] }) =>
    request<{
      model: string;
      suggestedSphereId: string | null;
      task: {
        title: string;
        description: string;
        dueDate: string | null;
        importance: number;
        urgency: number;
        notifyBeforeMinutes: number | null;
        subtasks: Array<{ title: string; description: string; dueDate: string | null }>;
      };
      firstAssistantMessage: string;
      billing?: AiBilling;
    }>('/api/tasks/ai-generate', {
      method: 'POST',
      body: JSON.stringify({ ...payload, userTimeZone: resolveUserTimeZone() })
    }),
  askAiChat: (payload: { clientRequestId?: string; question: string; history: ChatMessage[]; model?: AiChatModel; projectTitle?: string; chatTitle?: string; projectId?: string; chatId?: string; clientSurface?: 'web' | 'miniapp'; attachments?: ChatAttachmentPayload[]; telegramRead?: TelegramReadApproval }) =>
    request<AiChatResult>('/api/ai-chat', {
      method: 'POST',
      body: JSON.stringify({ ...payload, history: stripAiChatDisplayPreviews(payload.history), userTimeZone: resolveUserTimeZone() })
    }),
  askAiChatStreaming,
  getNutritionChatHistory: () => request<{ messages: ChatMessage[] }>('/api/nutrition/chat/history'),
  getGeneralAssistantHistory: (options?:{simpleSince?:string}) =>
    request<{ messages: ChatMessage[] }>(`/api/ai-general-chat?userTimeZone=${encodeURIComponent(resolveUserTimeZone())}${options?'&simpleHistory=1'+(options.simpleSince?'&simpleSince='+encodeURIComponent(options.simpleSince):''):''}`),
  askGeneralAssistant: (payload: { question: string }) =>
    request<{
      taskProposal?: import('./types').AiTaskProposal | null;
      answer: string;
      model: string;
      actionReports: string[];
      undoOperations: Array<{
        taskId: string;
        previous: { dueDate: string | null; status: 'TODO' | 'IN_PROGRESS' | 'DONE' };
      }>;
      billing?: AiBilling;
    }>('/api/ai-general-chat', {
      method: 'POST',
      body: JSON.stringify({ ...payload, userTimeZone: resolveUserTimeZone() })
    }),
  parseRecurrence: (payload: { text: string; taskId?: string }) =>
    request<{ summary: string; schedule: { rrule: string; timezone: string; until: string | null }; model: string; nextDueDate: string | null; billing?: AiBilling }>('/api/ai/parse-recurrence', {
      method: 'POST',
      body: JSON.stringify({ ...payload, userTimeZone: resolveUserTimeZone() })
    }),
  undoGeneralAssistantAction: (payload: {
    operations: Array<{
      taskId: string;
      previous: { dueDate: string | null; status: 'TODO' | 'IN_PROGRESS' | 'DONE' };
    }>;
  }) =>
    request<{ ok: true }>('/api/ai-general-chat/undo', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  optimizeTimeline: (payload: { scope: 'day' | 'week' | 'month'; periodStartIso: string; periodEndIso: string; userNote?: string }) =>
    request<{ model: string; summary: string; plan: Array<{ taskId: string; dueDate: string | null }>; billing?: AiBilling }>('/api/timeline/ai-optimize', {
      method: 'POST',
      body: JSON.stringify({ ...payload, userTimeZone: resolveUserTimeZone() })
    }),
  applyTimelineOptimization: (payload: { plan: Array<{ taskId: string; dueDate: string | null }> }) =>
    request<{ ok: true }>('/api/timeline/ai-optimize/apply', { method: 'POST', body: JSON.stringify(payload) }),
  postponeOverdueWithAi: () =>
    request<{ ok: true; model: string; summary: string; updatedTaskIds: string[]; billing?: AiBilling }>('/api/timeline/overdue-postpone-ai', { method: 'POST' }),

  reportClientError: (payload: {
    source: 'error-boundary' | 'window-error' | 'unhandledrejection' | 'timeline-render';
    message: string;
    stack?: string;
    details?: string;
    url?: string;
  }) =>
    request<{ ok: true }>('/api/client-errors', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getSubscriptionLinks: () => request<{ links: SubscriptionLinks }>('/api/subscription-links'),
  getSubscriptionPlans: () => request<{ plans: SubscriptionPlan[]; paymentProvider: 'yookassa' | null; purchaseAvailable: boolean; automaticRenewal: boolean }>('/api/subscription-plans'),
  createSubscriptionPurchase: (payload: { planKey: SubscriptionPlanKey; clientRequestId: string; clientSurface: 'web' | 'miniapp'; receiptEmail?: string }) =>
    request<{ purchaseId: string; status: string; confirmationUrl: string | null }>(`/api/payments/yookassa/subscriptions/${payload.planKey}`, {
      method: 'POST', body: JSON.stringify({ clientRequestId: payload.clientRequestId, clientSurface: payload.clientSurface,
        ...(payload.receiptEmail ? { receiptEmail: payload.receiptEmail } : {}) })
    }),
  getSubscriptionPurchaseStatus: (purchaseId: string) =>
    request<{ purchase: SubscriptionPurchase }>(`/api/payments/yookassa/subscription-purchases/${encodeURIComponent(purchaseId)}`),
  getCreditPacks: () => request<{ packs: CreditPack[]; paymentProvider: 'yookassa' | null; purchaseAvailable: boolean }>('/api/credit-packs'),
  createCreditPurchase: (payload: { packKey: CreditPackKey; clientRequestId: string; clientSurface: 'web' | 'miniapp'; receiptEmail?: string }) =>
    request<{ purchaseId: string; status: string; confirmationUrl: string | null }>(`/api/payments/yookassa/credit-packs/${payload.packKey}`, { method: 'POST', body: JSON.stringify({ clientRequestId: payload.clientRequestId, clientSurface: payload.clientSurface, ...(payload.receiptEmail ? { receiptEmail: payload.receiptEmail } : {}) }) }),
  getCreditPurchaseStatus: (purchaseId: string) => request<{ purchase: CreditPurchase }>(`/api/payments/yookassa/purchases/${encodeURIComponent(purchaseId)}`),
  getCreditUsageStatistics: () => request<{ statistics: CreditUsageStatistics }>('/api/credits/statistics'),
  adminGetUsers: (payload: { password: string }) =>
    request<{ users: AdminUser[] }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  telegramIntegrationStatus: () =>
    request<TelegramIntegrationStatus>('/api/telegram-user-client/integrations/status'),
  telegramIntegrationConfigure: (apiId: string, apiHash: string) =>
    request<{ ok: true; credentialsSet: true }>('/api/telegram-user-client/integrations/configure', {
      method: 'POST', body: JSON.stringify({ apiId, apiHash })
    }),
  telegramIntegrationStart: () =>
    request<{ attemptId: string; status: string }>('/api/telegram-user-client/integrations/start', {
      method: 'POST', body: '{}'
    }),
  telegramIntegrationPassword: (attemptId: string, telegramPassword: string) =>
    request<{ ok: true }>('/api/telegram-user-client/integrations/password', {
      method: 'POST', body: JSON.stringify({ attemptId, telegramPassword })
    }),
  telegramIntegrationCancel: (attemptId: string) =>
    request<{ ok: true }>('/api/telegram-user-client/integrations/cancel', {
      method: 'POST', body: JSON.stringify({ attemptId })
    }),
  telegramIntegrationDisconnect: () =>
    request<{ ok: true; remoteLogout: 'ok' | 'failed' | 'not_needed' }>('/api/telegram-user-client/integrations/disconnect', {
      method: 'POST', body: '{}'
    }),
  aiTaskProposal: (id: string) => request<import('./types').AiTaskProposal>(`/api/ai/task-proposals/${encodeURIComponent(id)}`),
  aiTaskProposalOptions: () => request<{spheres:Array<{id:string;name:string}>}>('/api/ai/task-proposals/options'),
  editAiTaskProposal: (id:string,index:number,revision:string,values:Record<string,unknown>) =>
    request<import('./types').AiTaskProposal>(`/api/ai/task-proposals/${encodeURIComponent(id)}`,{
      method:'PATCH',body:JSON.stringify({index,revision,values})
    }),
  approveAiTaskProposal: (id: string, selectedIndices?: number[]) => request<import('./types').AiTaskProposal>(`/api/ai/task-proposals/${encodeURIComponent(id)}/approve`, { method: 'POST', body: JSON.stringify(selectedIndices === undefined ? {} : { selectedIndices }) }),
  undoAiTaskProposal: (id: string) => request<import('./types').AiTaskProposal>(`/api/ai/task-proposals/${encodeURIComponent(id)}/undo`, { method: 'POST', body: '{}' }),
  rejectAiTaskProposal: (id: string) => request<import('./types').AiTaskProposal>(`/api/ai/task-proposals/${encodeURIComponent(id)}/reject`, { method: 'POST', body: '{}' }),
  aiTaskProposalPreference: () => request<{ autoApply: boolean }>('/api/ai/task-proposals/preferences'),
  setAiTaskProposalPreference: (autoApply: boolean) => request<{ autoApply: boolean }>('/api/ai/task-proposals/preferences', { method: 'PATCH', body: JSON.stringify({ autoApply }) }),
  telegramAssistantInbox: async () => { if(!await loadTelegramFeature())throw new Error('Интеграции Telegram временно отключены.');return request<TelegramAiAssistantInbox>('/api/telegram-user-client/assistant/inbox'); },
  telegramAssistantSendSuggestedReply: (eventId: string, text: string) =>
    request<{ status: 'SENT' | 'FAILED' | 'UNKNOWN'; ok: boolean }>(`/api/telegram-user-client/assistant/inbox/${encodeURIComponent(eventId)}/send-reply`, {
      method: 'POST', body: JSON.stringify({ text })
    }),
  telegramAssistantApproveTask: (eventId: string, index: number) => request<{ ok: true; taskId: string; alreadyCreated: boolean }>(
    `/api/telegram-user-client/assistant/inbox/${encodeURIComponent(eventId)}/tasks/${index}`,
    { method: 'POST', body: '{}' }
  ),
  telegramAssistantPolicies: () =>
    request<{ policies: TelegramAiChatPolicy[]; activationAvailable: boolean; maximumChats: number }>('/api/telegram-user-client/assistant/chats'),
  telegramAssistantStart: (chatId: string) =>
    request<{ ok: true; enabled: boolean }>(`/api/telegram-user-client/assistant/chats/${encodeURIComponent(chatId)}/start`, { method: 'POST', body: '{}' }),
  telegramAssistantStop: (chatId: string) =>
    request<{ ok: true; enabled: boolean }>(`/api/telegram-user-client/assistant/chats/${encodeURIComponent(chatId)}/stop`, { method: 'POST', body: '{}' }),
  telegramAssistantSummarize: (chatId: string) =>
    request<{ ok: true; queued: boolean }>(`/api/telegram-user-client/assistant/chats/${encodeURIComponent(chatId)}/summarize`, { method: 'POST', body: '{}' }),
  telegramAssistantSavePolicy: (chatId: string, policy: TelegramAiChatSettings) =>
    request<{ policy: TelegramAiChatPolicy; activationAvailable: boolean }>(`/api/telegram-user-client/assistant/chats/${encodeURIComponent(chatId)}`, {
      method: 'PUT', body: JSON.stringify(policy)
    }),
  telegramAssistantDeletePolicy: (chatId: string) =>
    request<{ ok: true }>(`/api/telegram-user-client/assistant/chats/${encodeURIComponent(chatId)}`, { method: 'DELETE' }),
  telegramQuickSend: (payload: { requestId: string; recipientIds: string[]; text: string; mode: 'DIRECT' | 'REWRITE_AND_SEND'; instruction?: string }) =>
    request<TelegramQuickSendJob>('/api/telegram-user-client/chat/quick-send', {
      method: 'POST', body: JSON.stringify(payload)
    }),
  telegramQuickSendStatus: (jobId: string) =>
    request<TelegramQuickSendJob>(`/api/telegram-user-client/chat/quick-send/${encodeURIComponent(jobId)}`),
  telegramQuickRewrite: (payload: { text: string; instruction: string }) =>
    request<{ text: string; creditsSpentMilli: number }>('/api/telegram-user-client/chat/quick-rewrite', {
      method: 'POST', body: JSON.stringify(payload)
    }),
  telegramChatCapability: () =>
    request<TelegramChatCapability>('/api/telegram-user-client/chat/status'),
  telegramChatSendTargets: () =>
    request<TelegramSendTargetList>('/api/telegram-user-client/chat/send-targets', {
      method: 'POST', body: '{}'
    }),
  telegramChatDialogs: () =>
    request<TelegramDialogList>('/api/telegram-user-client/chat/dialogs', {
      method: 'POST', body: '{}'
    }),
  telegramChatHistory: (dialogId: string) =>
    request<TelegramDialogHistory>('/api/telegram-user-client/chat/history', {
      method: 'POST', body: JSON.stringify({ dialogId })
    }),
  telegramChatAnalyze: (payload: { dialogId: string; fingerprint: string; consent: true; instruction: string; tone: TelegramDraftTone }) =>
    request<TelegramDialogAiResult>('/api/telegram-user-client/chat/analyze', {
      method: 'POST', body: JSON.stringify(payload)
    }),
  telegramChatSendPreview: (payload: { recipientKind: 'username' | 'saved'; username?: string; text: string }) =>
    request<TelegramManualSendPreview>('/api/telegram-user-client/chat/send-preview', {
      method: 'POST', body: JSON.stringify(payload)
    }),
  telegramChatSendConfirm: (confirmationId: string) =>
    request<{ ok: boolean; auditId: string }>('/api/telegram-user-client/chat/send-confirm', {
      method: 'POST', body: JSON.stringify({ confirmationId })
    }),
  adminSaveSubscriptionLinks: (payload: { password: string; links: SubscriptionLinks }) =>
    request<{ links: SubscriptionLinks }>('/api/admin/subscription-links', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  adminSaveCreditPackLinks: (payload: { password: string; links: CreditPackLinks }) =>
    request<{ links: CreditPackLinks }>('/api/admin/credit-packs', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  adminAddCredits: (payload: { password: string; userId: string; creditsToAdd: number }) =>
    request<{ user: { id: string; aiCredits: number; aiCreditsMilli: number; aiCreditsPeriod: string; subscriptionPlan: AdminSubscriptionPlan; subscriptionExpiresAt: string | null; aiIncludedCreditsMilli: number; aiBonusCreditsMilli: number; aiPurchasedCreditsMilli: number } }>(`/api/admin/users/${payload.userId}/credits`, {
      method: 'POST',
      body: JSON.stringify({ password: payload.password, creditsToAdd: payload.creditsToAdd })
    }),
  setNotificationModel: (password:string,model:string) =>
    request<{model:string}>('/api/admin/notification-analysis',{method:'POST',body:JSON.stringify({password,model})}),
  adminGetCreditUsageStatistics: (payload: { password: string; userId: string }) =>
    request<{ statistics: CreditUsageStatistics }>(`/api/admin/users/${payload.userId}/credit-statistics`, {
      method: 'POST',
      body: JSON.stringify({ password: payload.password })
    }),
  adminDownloadCreditUsageExcel: async (payload: { password: string; userId: string; month: string }) => {
    const response = await fetch(`/api/admin/users/${payload.userId}/credit-usage-export`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: payload.password, month: payload.month })
    });
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const data = await response.json() as { error?: unknown };
        if (typeof data.error === 'string' && data.error.trim()) message = data.error.trim();
      } catch {
        // keep HTTP status fallback
      }
      throw new Error(message);
    }
    const disposition = response.headers.get('content-disposition') ?? '';
    const fileNameMatch = disposition.match(/filename="?([^";]+)"?/i);
    return { blob: await response.blob(), fileName: fileNameMatch?.[1] ?? `credit-usage-${payload.month}.xls` };
  },
  adminSetProfessionalModelSelection:(password:string,userId:string,enabled:boolean)=>request<{user:{id:string;professionalAiModelSelection:boolean}}>(`/api/admin/users/${encodeURIComponent(userId)}/professional-model-selection`,{method:'POST',body:JSON.stringify({password,enabled})}),
  adminResetDailySubscriptionLimit:(payload:{password:string;userId:string;expectedPeriod:string;requestId:string;reason:string})=>request<{user:Partial<AdminUser>&{id:string};changed:boolean;replay:boolean}>(`/api/admin/users/${encodeURIComponent(payload.userId)}/subscription-daily-reset`,{method:'POST',body:JSON.stringify(payload)}),
  adminSetSubscriptionAllowance: (payload:{password:string;userId:string;credits:number;expectedPeriod:string;expectedAllowanceMilli:number;requestId:string;reason:string}) => request<{user:Partial<AdminUser>&{id:string};changed:boolean;replay:boolean}>(`/api/admin/users/${encodeURIComponent(payload.userId)}/subscription-allowance`,{method:'POST',body:JSON.stringify(payload)}),
  adminSetSubscriptionPlan: (payload: {
    password: string; userId: string; subscriptionPlan: AdminSubscriptionPlan; requestId: string;
    expectedPeriod: string; expectedPlan: AdminSubscriptionPlan; expectedExpiresAt: string | null; reason: string;
  }) => request<{ user: Pick<AdminUser, 'id' | 'subscriptionPlan' | 'subscriptionExpiresAt' | 'aiCreditsPeriod' | 'aiCredits' | 'subscriptionAllowanceMilli' | 'aiIncludedCreditsMilli' | 'aiBonusCreditsMilli' | 'aiPurchasedCreditsMilli' | 'isGuest'>; changed: boolean; replay: boolean }>(`/api/admin/users/${encodeURIComponent(payload.userId)}/subscription`, {
    method: 'POST', body: JSON.stringify(payload)
  }),
  adminGetSubscriptionHistory: (password: string, userId: string) =>
    request<{ history: AdminSubscriptionChange[] }>(`/api/admin/users/${encodeURIComponent(userId)}/subscription-history`, {
      method: 'POST', body: JSON.stringify({ password })
    }),
  adminSendBroadcast: (payload: { password: string; target: AdminBroadcastTarget; userId?: string; text: string; image?: AdminBroadcastImage | null }) =>
    request<{ requested: number; sent: number; failed: number }>('/api/admin/broadcasts', {
      method: 'POST',
      body: JSON.stringify(payload)
    })
};

export type MailAccountSettings = {
  enabled: boolean; intervalMinutes: number;
  replyMode: 'OBSERVE' | 'SUGGEST' | 'AUTO';
  taskMode: 'NONE' | 'SUGGEST' | 'AUTO';
  suggestWhen: string; suggestHow: string;
  autoReplyWhen: string; autoReplyHow: string;
  replyIntervalMinutes: number;
  taskCreationWhen: string; taskIntervalMinutes: number;
  summaryIntervalMinutes: number; summaryInstructions: string;
  monitorModel: 'gpt-6-luna' | 'gpt-6.1-terra' | 'gpt-6.1-sol';
  dailyCreditLimitMilli: number | null; dailyCreditLimitPercent?: number | null; notifyImportant: boolean;
  instructions: string;
};
export type MailAccountConnect = MailAccountSettings & {
  provider: 'yandex' | 'mailru'; email: string; password: string;
};
export type MailAccount = MailAccountSettings & {
  id: string; provider: 'yandex' | 'mailru'; email: string;
  sentFolder: string | null; lastCheckedAt: string | null; nextCheckAt: string | null;
  manualDigestRequestedAt: string | null;
  lastSummaryAt: string | null; lastSummary: { summary: string; decisions: string[]; obligations: string[]; risks: string[] } | null;
  spentTodayMilli: number; totalSpentMilli: number;
  lastError: string | null; processedCount: number; createdAt: string;
};
export type MailAnalysisEvent = {
  id: string; subject: string; from: string; folder: 'INBOX' | 'SENT';
  createdAt: string; status: 'PROCESSING' | 'DONE' | 'FAILED';
  summary: { summary: string; important: boolean; decisions: string[]; obligations: string[]; risks: string[];
    tasks: Array<{operation:string;title:string | null;dueDate:string | null}> } | null;
  error: string | null; taskProposal: import('./types').AiTaskProposal | null;
};

export type MailAiSuggestedReply = {
  eventId: string; recipient: string; subject: string; text: string;
  status: 'PENDING' | 'AUTO_PENDING' | 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN';
};
export type MailAiInbox = {
  projectId: string; projectTitle: string; projectIcon: string;
  chats: Array<{id:string;mailboxId:string;title:string}>;
  messages: Array<{
    id:string; chatId:string; role:'assistant'; content:string; createdAt:string;
    taskProposal: import('./types').AiTaskProposal | null; mailSuggestedReply: MailAiSuggestedReply | null;
  }>;
};

export type MailSendDraft = {
  id: string; mailboxId: string; sender: string; recipient: string;
  subject: string; text: string;
};


export type WorkSocialStatus='draft'|'in_review'|'needs_fixes'|'rejected'|'approved'|'published';
export type WorkSocialPlan={id:string;weekStart:string;status:'draft'|'ready_for_review'|'reviewed'};
export type WorkSocialInput={postDate:string;postTime:string;title:string;body:string;source:string;channel:string;rubric:string;visual?:WorkSocialVisual|null};
export type WorkSocialSummary=Pick<WorkSocialInput,'postDate'|'postTime'|'title'|'channel'|'rubric'>&{id:string;planId:string;authorName:string;status:WorkSocialStatus;revision:number;commentCount?:number};
export type WorkSocialPost=WorkSocialSummary&WorkSocialInput&{organizationId:string;authorUserId:string;contentRevision:number;createdAt:string;updatedAt:string;visual:WorkSocialVisual|null};
export type WorkSocialComment={id:string;postId:string;authorUserId:string;authorName:string;parentId:string|null;selectedText:string;selectionStart:number|null;selectionEnd:number|null;contentRevision:number;text:string;createdAt:string};
export type WorkSocialRole='viewer'|'author'|'editor';
export type WorkSocialAccess={role:WorkSocialRole;canRead:boolean;canWrite:boolean;canReview:boolean;canManageRoles:boolean};
export type WorkSocialMember={id:string;name:string;isOwner:boolean;role:WorkSocialRole};
export type WorkSocialVisualSeason='normal'|'winter';
export type WorkSocialPhotoCrop={zoom:number;x:number;y:number};
export type WorkSocialMarkerStyle='dark'|'light';
export type WorkSocialPhotoDetail={x:number;y:number;markerX?:number;markerY?:number;name:string;caption:string};
export type WorkSocialArchiveCallout={text:string;x:number;y:number;targetX:number;targetY:number};
export type WorkSocialPassportIcon='calendar'|'weight'|'ruler'|'rocket'|'globe'|'clock'|'gauge'|'user'|'star'|'info';
export type WorkSocialPassportItem={icon:WorkSocialPassportIcon;label:string;value:string};
export type WorkSocialGuessIcon='rocket'|'ship'|'station'|'suit'|'satellite'|'engine'|'rover'|'telescope'|'capsule'|'antenna'|'planet'|'moon'|'astronaut'|'module'|'shuttle'|'probe'|'dish'|'solar'|'orbit'|'meteor'|'none';
export type WorkSocialCard={photo?:string;crop?:WorkSocialPhotoCrop;caption:string};
export type WorkSocialVisual=({template:'space-question-v1';photo?:string;crop?:WorkSocialPhotoCrop;question:string;slides:{icon:WorkSocialGuessIcon;text:string}[]}|{template:'space-universal-v1';cards?:WorkSocialCard[];photo?:string;crop?:WorkSocialPhotoCrop;title:string;caption:string}|{template:'space-guess-v1';photo:string;crop?:WorkSocialPhotoCrop;ripple?:boolean;question:string;options:{icon:WorkSocialGuessIcon;label:string}[]}|{template:'space-number-v1';cards?:WorkSocialCard[];value:string;unit:string;caption:string}|{template:'space-three-v1';title:string;detail1:string;detail2:string;detail3:string}|{template:'space-details-v1';photo:string;title?:string;details:WorkSocialPhotoDetail[];crop?:WorkSocialPhotoCrop;markerStyle?:WorkSocialMarkerStyle}|{template:'space-then-now-v1';thenPhoto:string;nowPhoto:string;thenCrop?:WorkSocialPhotoCrop;nowCrop?:WorkSocialPhotoCrop;thenCardCrop?:WorkSocialPhotoCrop;nowCardCrop?:WorkSocialPhotoCrop;thenTitle:string;nowTitle:string;thenCaption:string;nowCaption:string;thenYear?:string;nowYear?:string;changed:string;benefit:string;conclusions?:string[]}|{template:'space-archive-v1';photo:string;crop?:WorkSocialPhotoCrop;title:string;year:string;callouts:WorkSocialArchiveCallout[];description:string}|{template:'space-passport-v1';photo:string;crop?:WorkSocialPhotoCrop;title:string;items:WorkSocialPassportItem[];facts:string[]}|{template:'space-birthday-v1';cards?:WorkSocialCard[];photo:string;crop?:WorkSocialPhotoCrop;title:string;items:WorkSocialPassportItem[];facts:string[]})&{brand:string;season?:WorkSocialVisualSeason;logo?:string;logoScale?:number;logoMode?:'custom'|'none'};
export type WorkSocialTemplate={rubric:string;visual:WorkSocialVisual|null};
export type WorkSocialFont={name:string;data:string};
export type WorkSocialFonts={regular?:WorkSocialFont;bold?:WorkSocialFont};
export type WorkSocialSavedLogo={id:string;name:string;logo:string;scale:number};
export type WorkSocialBranding={brand:string;logo:string;suggestion:string;logoScale?:number;fonts?:WorkSocialFonts;logoConfigured?:boolean;logos?:WorkSocialSavedLogo[];logosVersion?:string|null};
export type WorkSocialMonth=WorkSocialAccess&{rubrics:string[];visualPackage:string;visualBrand:string;plans:WorkSocialPlan[];posts:WorkSocialSummary[]};
export type WorkSocialWeek=WorkSocialAccess&{rubrics:string[];visualPackage:string;visualBrand:string;plan:WorkSocialPlan|null;posts:WorkSocialPost[]};
export type WorkSocialDetail={post:WorkSocialPost;comments:WorkSocialComment[]};
export type WorkSocialCommentInput={text:string;parentId?:string;selectedText?:string;selectionStart?:number;selectionEnd?:number;contentRevision?:number};
const socialUrl=(id:string)=>'/api/business/organizations/'+encodeURIComponent(id)+'/social';
const socialPostUrl=(id:string,post:string)=>socialUrl(id)+'/posts/'+encodeURIComponent(post);
const socialWrite=<T>(url:string,method:string,body:unknown)=>request<T>(url,{method,body:JSON.stringify(body)});
export const workSocialApi={
 branding:(id:string)=>request<WorkSocialBranding>(socialUrl(id)+'/visual-branding',{cache:'no-store'}),
 saveBranding:(id:string,input:Partial<Pick<WorkSocialBranding,'brand'|'logo'|'logoScale'|'fonts'|'logos'|'logosVersion'>>)=>socialWrite<WorkSocialBranding>(socialUrl(id)+'/visual-branding','PATCH',input),
 template:(id:string,rubric:string)=>request<WorkSocialTemplate>(socialUrl(id)+'/visual-template?'+new URLSearchParams({rubric}),{cache:'no-store'}),
 saveTemplate:(id:string,rubric:string,visual:WorkSocialVisual)=>socialWrite<{ok:boolean}>(socialUrl(id)+'/visual-template','PUT',{rubric,visual}),
 deleteTemplate:(id:string,rubric:string)=>socialWrite<{ok:boolean}>(socialUrl(id)+'/visual-template','DELETE',{rubric}),
 month:(id:string,month:string)=>request<WorkSocialMonth>(socialUrl(id)+'?'+new URLSearchParams({month}),{cache:'no-store'}),
 weekDetail:(id:string,start:string)=>request<WorkSocialWeek>(socialUrl(id)+'/weeks/'+encodeURIComponent(start),{cache:'no-store'}),
 setVisualPackage:(id:string,visualPackage:string)=>socialWrite<{visualPackage:string}>(socialUrl(id)+'/visual-package','PATCH',{visualPackage}),
 saveVisual:(id:string,post:string,revision:number,visual:WorkSocialVisual)=>socialWrite<{post:WorkSocialPost}>(socialPostUrl(id,post)+'/visual','PATCH',{revision,visual}),
 team:(id:string)=>request<{members:WorkSocialMember[]}>(socialUrl(id)+'/team',{cache:'no-store'}),
 setRole:(id:string,memberId:string,role:WorkSocialRole)=>socialWrite<{ok:boolean}>(socialUrl(id)+'/team/'+encodeURIComponent(memberId),'PATCH',{role}),
 submit:(id:string,post:string,revision:number)=>socialWrite<{post:WorkSocialPost}>(socialPostUrl(id,post)+'/submit','POST',{revision}),
 detail:(id:string,post:string)=>request<WorkSocialDetail>(socialPostUrl(id,post),{cache:'no-store'}),
 create:(id:string,input:WorkSocialInput)=>socialWrite<{post:WorkSocialPost}>(socialUrl(id)+'/posts','POST',input),
 update:(id:string,post:string,input:WorkSocialInput,revision:number)=>socialWrite<{post:WorkSocialPost}>(socialPostUrl(id,post),'PATCH',{...input,revision}),
 remove:(id:string,post:string,revision:number)=>socialWrite<{ok:boolean}>(socialPostUrl(id,post),'DELETE',{revision}),
 review:(id:string,post:string,status:WorkSocialStatus,revision:number)=>socialWrite<{post:WorkSocialPost}>(socialPostUrl(id,post)+'/review','POST',{status,revision}),
 week:(id:string,start:string,action:'submit'|'review')=>socialWrite<{ok:boolean}>(socialUrl(id)+'/weeks/'+encodeURIComponent(start)+'/'+action,'POST',{}),
 comment:(id:string,post:string,input:WorkSocialCommentInput)=>socialWrite<{comment:WorkSocialComment}>(socialPostUrl(id,post)+'/comments','POST',input),
 removeComment:(id:string,post:string,comment:string)=>socialWrite<{ok:boolean}>(socialPostUrl(id,post)+'/comments/'+encodeURIComponent(comment),'DELETE',{})
};
