import { openAiFetch } from '../lib/openai-fetch.js';
import { createOpenAiImageFileTransport } from './openai-image-file-transport.service.js';
import { calculateAffordableOutputTokens, calculateMaximumRequestCreditsMilli, calculateOpenAiUsageCost, recordOpenAiUsageShadow, type OpenAiUsage } from './ai-usage-metering.service.js';
import { refundAiCreditReservation, reserveAiCreditsMilliUpTo, retainActualAiCreditReservation, modelCreditWindowMode, settleAiCreditReservation, type AiCreditReservation } from './ai-credit-wallet.service.js';
import { readOpenAiResponsesStreamWithRecovery, retrieveOpenAiResponse } from './openai-responses-stream.service.js';

export type DynamicTextFeature = 'ai_chat' | 'ai_chat_planner' | 'general_assistant' | 'recurrence' | 'generate_subtasks' | 'generate_task' | 'optimize_timeline' | 'overdue_postpone' | 'notes_quick_rewrite' | 'telegram_quick_rewrite' | 'mail_quick_rewrite' | 'daily_checkup';

export const DYNAMIC_TEXT_OUTPUT_LIMITS: Record<DynamicTextFeature, { min: number; max: number }> = {
  ai_chat: { min: 512, max: 8192 },
  ai_chat_planner: { min: 256, max: 4096 },
  general_assistant: { min: 512, max: 4096 },
  recurrence: { min: 128, max: 1024 },
  generate_subtasks: { min: 256, max: 2048 },
  generate_task: { min: 512, max: 4096 },
  optimize_timeline: { min: 256, max: 4096 },
  overdue_postpone: { min: 256, max: 2048 },
  notes_quick_rewrite: { min: 256, max: 8192 },
  telegram_quick_rewrite: { min: 256, max: 8192 },
  mail_quick_rewrite: { min: 256, max: 8192 },
  daily_checkup: { min: 768, max: 4096 }
};

export const isDynamicTextBillingEnabled = (userId: string) => {
  if (process.env.AI_DYNAMIC_TEXT_BILLING_ENABLED?.trim().toLowerCase() !== 'true') return false;
  const allowlist = (process.env.AI_DYNAMIC_TEXT_BILLING_USER_IDS ?? '').split(',').map((id) => id.trim()).filter(Boolean);
  return allowlist.length === 0 || allowlist.includes(userId);
};

const PROVIDER_KEYS = ['model', 'input', 'instructions', 'tools', 'tool_choice', 'parallel_tool_calls', 'max_tool_calls', 'reasoning', 'text', 'temperature', 'top_p', 'store', 'include'] as const;
export function createCleanOpenAiResponsesPayload(payload: Record<string, unknown>) {
  return Object.fromEntries(PROVIDER_KEYS.filter((key) => payload[key] !== undefined).map((key) => [key, payload[key]]));
}

export function createOpenAiResponsesRequestPayload(cleanPayload: Record<string, unknown>, maxOutputTokens: number, stream = false) {
  return { ...cleanPayload, max_output_tokens: maxOutputTokens, ...(stream ? { stream: true } : {}) };
}

/** /responses/input_tokens does not accept store or max_tool_calls. Keep
 * store:false on the real /responses request for private quick-share text. */
export function createOpenAiResponsesTokenCountPayload(cleanPayload: Record<string, unknown>) {
  const { max_tool_calls: _maxToolCalls, store: _store, include: _include, ...preflightPayload } = cleanPayload;
  return preflightPayload;
}

export type WebSearchCallAnalysis = {
  rawWebSearchItems: number;
  searchActionsRaw: number;
  uniqueSearchCalls: number;
  searchCallsWithoutId: number;
  duplicateSearchItems: number;
  openPageActions: number;
  findInPageActions: number;
  actionTypes: string[];
};

export function analyzeWebSearchCalls(responseJson: unknown): WebSearchCallAnalysis {
  const root = typeof responseJson === 'object' && responseJson !== null ? responseJson as Record<string, unknown> : {};
  const output = Array.isArray(root.output) ? root.output : [];
  const providerIds = new Set<string>();
  const actionTypes = new Set<string>();
  let rawWebSearchItems = 0;
  let searchActionsRaw = 0;
  let searchCallsWithoutId = 0;
  let duplicateSearchItems = 0;
  let openPageActions = 0;
  let findInPageActions = 0;

  for (const value of output) {
    if (typeof value !== 'object' || value === null) continue;
    const item = value as Record<string, unknown>;
    if (item.type !== 'web_search_call') continue;
    rawWebSearchItems += 1;
    const action = typeof item.action === 'object' && item.action !== null ? item.action as Record<string, unknown> : {};
    const actionType = typeof action.type === 'string' ? action.type : 'unknown';
    actionTypes.add(actionType);
    if (actionType === 'open_page') openPageActions += 1;
    if (actionType === 'find_in_page') findInPageActions += 1;
    if (actionType !== 'search') continue;
    searchActionsRaw += 1;
    if (typeof item.id !== 'string' || !item.id) {
      searchCallsWithoutId += 1;
    } else if (providerIds.has(item.id)) {
      duplicateSearchItems += 1;
    } else {
      providerIds.add(item.id);
    }
  }

  return { rawWebSearchItems, searchActionsRaw, uniqueSearchCalls: providerIds.size, searchCallsWithoutId, duplicateSearchItems, openPageActions, findInPageActions, actionTypes: [...actionTypes] };
}

export function getOpenAiPreflightErrorDiagnostics(body: unknown) {
  const root = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {};
  const error = typeof root.error === 'object' && root.error !== null ? root.error as Record<string, unknown> : {};
  const safeString = (value: unknown) => typeof value === 'string' ? value : null;
  return {
    providerErrorType: safeString(error.type),
    providerErrorCode: safeString(error.code),
    providerErrorParam: safeString(error.param)
  };
}

/** Log only a structural summary and an allow-listed error category. The raw
 * provider message can echo private prompts or encoded files and must not be
 * written to the logs. The request id permits provider-side investigation. */
export function getOpenAiPreflightInputDiagnostics(payload: Record<string, unknown>, body: unknown, providerRequestId?: string | null) {
  const root = typeof body === 'object' && body !== null ? body as Record<string, unknown> : {};
  const error = typeof root.error === 'object' && root.error !== null ? root.error as Record<string, unknown> : {};
  const message = typeof error.message === 'string' ? error.message : '';
  const providerErrorCategory = /base64|data URL/i.test(message) ? 'image_encoding'
    : /image.{0,50}(?:dimension|resolution|too large|too small|pixels)/i.test(message) ? 'image_dimensions'
    : /(?:unsupported|invalid|unrecognized).{0,40}(?:image|mime|media type)|(?:image|mime).{0,40}(?:unsupported|invalid)/i.test(message) ? 'image_format'
    : /(?:detail|image_url|file_id)/i.test(message) ? 'image_field'
    : /(?:context length|too many tokens|maximum context|too large)/i.test(message) ? 'input_size'
    : /(?:schema|invalid type|missing required|unknown parameter)/i.test(message) ? 'input_schema'
    : 'unclassified';
  const input = Array.isArray(payload.input) ? payload.input : [];
  const parts = input.flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const content = (item as Record<string, unknown>).content;
    return Array.isArray(content) ? content : [];
  });
  const imageParts = parts.filter(part => part && typeof part === 'object' && (part as Record<string, unknown>).type === 'input_image') as Array<Record<string, unknown>>;
  const imageDetails = imageParts.map(part => {
    const data = typeof part.image_url === 'string' ? part.image_url : '';
    const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,/i.exec(data);
    return {
      transport: match ? 'data_url' : typeof part.file_id === 'string' ? 'file_id' : data ? 'url_or_other' : 'missing',
      mimeType: match?.[1].toLowerCase() ?? null,
      encodedLength: match ? data.length - match[0].length : null,
      detail: ['auto','low','high','original'].includes(String(part.detail)) ? part.detail : null
    };
  });
  return {
    providerRequestId: typeof providerRequestId === 'string' && /^req_[a-zA-Z0-9_-]{1,120}$/.test(providerRequestId) ? providerRequestId : null,
    providerErrorCategory,
    inputItemCount: input.length,
    imagePartCount: imageParts.length,
    imageDetails,
    filePartCount: parts.filter(part => part && typeof part === 'object' && (part as Record<string, unknown>).type === 'input_file').length
  };
}

export type DynamicResponsesCall = {
  userId: string;
  actionId: string;
  providerCallIndex: number;
  feature: DynamicTextFeature;
  model: string;
  responseJson: { id?: unknown; usage?: OpenAiUsage; [key: string]: unknown };
  reservation: AiCreditReservation;
  actualCreditsMilli: number;
  webSearchCallsActual: number;
  webSearchSearchItemsRaw: number;
  webSearchDuplicateItems: number;
  webSearchCallsWithoutId: number;
  webSearchActionTypes: string[];
  webSearchCreditsMilliProvider: number;
  /** Backwards-compatible alias for webSearchCallsActual. */
  webSearchCalls: number;
  /** Backwards-compatible alias for webSearchCreditsMilliProvider. */
  webSearchCreditsMilli: number;
};

export async function runDynamicResponsesCall(input: { userId: string; actionId: string; providerCallIndex: number; feature: DynamicTextFeature; apiKey: string; payload: Record<string, unknown>; stream?: boolean; maxOutputTokensCap?: number; onProviderEvent?: (event: { type?: unknown }) => void }): Promise<DynamicResponsesCall> {
  const defaults = DYNAMIC_TEXT_OUTPUT_LIMITS[input.feature];
  // A bounded per-request override is used only for structured office edits.
  // Do not raise the output budget for all conversations.
  const limits = {
    min: defaults.min,
    max: input.maxOutputTokensCap === undefined
      ? defaults.max
      : Math.max(defaults.min, Math.min(8192, Math.floor(input.maxOutputTokensCap)))
  };
  const cleanPayload = createCleanOpenAiResponsesPayload(input.payload);
  const model = String(cleanPayload.model ?? '');
  const tokenRequestId = `${input.actionId}:tokens:${input.providerCallIndex}`;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${input.apiKey}` };
  const imageTransport = createOpenAiImageFileTransport(input.apiKey);
  try {
  let preflight;
  let providerInput: unknown = cleanPayload.input;
  try {
    const preflightPayload = createOpenAiResponsesTokenCountPayload(cleanPayload);
    const counted = await imageTransport.count(preflightPayload, { ...headers, 'X-Client-Request-Id': tokenRequestId }, { requestId: tokenRequestId, model });
    preflight = counted.response;
    providerInput = counted.providerInput;
  } catch (error) {
    console.error('[AI dynamic billing] input token preflight failed', { actionId: input.actionId, requestId: tokenRequestId, feature: input.feature, model, status: 'network' });
    throw error;
  }
  if (!preflight.ok) {
    let errorBody: unknown = null;
    try {
      errorBody = await preflight.json();
    } catch {
      // An invalid provider response body must not hide the original HTTP failure.
    }
    console.error('[AI dynamic billing] input token preflight failed', { actionId: input.actionId, requestId: tokenRequestId, feature: input.feature, model, status: preflight.status, ...getOpenAiPreflightErrorDiagnostics(errorBody), ...getOpenAiPreflightInputDiagnostics({ ...cleanPayload, input: providerInput }, errorBody, preflight.headers.get('x-request-id')) });
    throw new Error(`AI_DYNAMIC_PREFLIGHT_FAILED: OpenAI input token preflight failed: ${preflight.status}`);
  }
  const tokenJson = await preflight.json() as { input_tokens?: unknown };
  const inputTokens = typeof tokenJson.input_tokens === 'number' && tokenJson.input_tokens >= 0 ? Math.floor(tokenJson.input_tokens) : null;
  if (inputTokens === null) throw new Error('AI_DYNAMIC_PREFLIGHT_FAILED: OpenAI input token preflight returned invalid usage');
  const minimum = calculateMaximumRequestCreditsMilli({ model, inputTokens, maxOutputTokens: limits.min }).totalCreditsMilli;
  const desired = calculateMaximumRequestCreditsMilli({ model, inputTokens, maxOutputTokens: limits.max }).totalCreditsMilli;
  // A normal Luna request uses weekly or additional credits first. If that
  // capacity cannot fund even the minimum, use Eco and the remaining wallet.
  const normalLuna = model === 'gpt-6-luna' && (cleanPayload.reasoning as {effort?:string}|undefined)?.effort === 'medium';
  let reservation: AiCreditReservation;
  try {
    reservation = await reserveAiCreditsMilliUpTo(input.userId, minimum, desired, undefined, normalLuna ? 'standard' : modelCreditWindowMode(model));
  } catch (error) {
    if (!normalLuna || !(error instanceof Error) || error.message !== 'Недостаточно AI кредитов') throw error;
    cleanPayload.reasoning = { effort: 'none' };
    reservation = await reserveAiCreditsMilliUpTo(input.userId, minimum, desired, undefined, 'basic');
  }
  const inputCost = calculateMaximumRequestCreditsMilli({ model, inputTokens, maxOutputTokens: 0 }).inputCreditsMilli;
  const affordable = calculateAffordableOutputTokens(model, inputTokens, Math.max(0, reservation.totalMilli - inputCost));
  const maxOutputTokens = Math.max(limits.min, Math.min(limits.max, affordable));
  try {
    const requestId = `${input.actionId}:response:${input.providerCallIndex}`;
    const responsePayload = createOpenAiResponsesRequestPayload({ ...cleanPayload, input: providerInput }, maxOutputTokens, input.stream);
    const response = await openAiFetch('https://api.openai.com/v1/responses', { method: 'POST', headers: { ...headers, 'X-Client-Request-Id': requestId }, body: JSON.stringify(responsePayload) });
    if (!response.ok) throw new Error(`OpenAI request failed: ${response.status}`);
    const responseJson = (input.stream
      ? await readOpenAiResponsesStreamWithRecovery(response.body, {
          onEvent: input.onProviderEvent,
          retrieveResponse: (responseId) => retrieveOpenAiResponse(responseId, input.apiKey, requestId, model),
          onRecovery: (stage, detail) => console.warn('[AI streaming] recovery', {
            requestId, model, feature: input.feature, providerCallIndex: input.providerCallIndex,
            stage, ...detail
          })
        })
      : await response.json()) as DynamicResponsesCall['responseJson'];
    const webSearchAnalysis = input.feature === 'ai_chat' ? analyzeWebSearchCalls(responseJson) : analyzeWebSearchCalls({});
    const webSearchCallsActual = webSearchAnalysis.uniqueSearchCalls + webSearchAnalysis.searchCallsWithoutId;
    const { OPENAI_WEB_SEARCH_COST_NANO_USD } = await import('../config/openai-pricing.js');
    const extraProviderCostNanoUsd = BigInt(webSearchCallsActual) * OPENAI_WEB_SEARCH_COST_NANO_USD;
    await recordOpenAiUsageShadow({ userId: input.userId, actionId: input.actionId, requestId, providerCallIndex: input.providerCallIndex, feature: input.feature, model, openAiResponseId: typeof responseJson.id === 'string' ? responseJson.id : null, usage: responseJson.usage, billingMode: 'DYNAMIC', extraProviderCostNanoUsd });
    const actualCreditsMilli = calculateOpenAiUsageCost(model, responseJson.usage ?? {}).estimatedCreditsMilli;
    if (actualCreditsMilli === null) throw new Error(`Unknown OpenAI pricing for model "${model}"`);
    const webSearchCreditsMilliProvider = Number((extraProviderCostNanoUsd + 599n) / 600n);
    const retainedReservation = await retainActualAiCreditReservation(reservation, actualCreditsMilli);
    return { userId: input.userId, actionId: input.actionId, providerCallIndex: input.providerCallIndex, feature: input.feature, model, responseJson, reservation: retainedReservation, actualCreditsMilli, webSearchCallsActual, webSearchSearchItemsRaw: webSearchAnalysis.searchActionsRaw, webSearchDuplicateItems: webSearchAnalysis.duplicateSearchItems, webSearchCallsWithoutId: webSearchAnalysis.searchCallsWithoutId, webSearchActionTypes: webSearchAnalysis.actionTypes, webSearchCreditsMilliProvider, webSearchCalls: webSearchCallsActual, webSearchCreditsMilli: webSearchCreditsMilliProvider };
  } catch (error) {
    await refundAiCreditReservation(reservation);
    throw error;
  }
  } finally {
    await imageTransport.dispose();
  }
}

export async function settleDynamicResponsesCall(call: DynamicResponsesCall) {
  return settleAiCreditReservation(call.reservation, call.actualCreditsMilli, undefined, {
    actionId: call.actionId,
    requestId: `${call.actionId}:charge:${call.providerCallIndex}`,
    providerCallIndex: call.providerCallIndex,
    feature: call.feature,
    model: call.model
  });
}
export const refundDynamicResponsesCall = (call: DynamicResponsesCall) => refundAiCreditReservation(call.reservation);
