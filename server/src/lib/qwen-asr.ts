// Native DashScope API. No OpenAI proxy or API key is used for this provider.
export const QWEN_SHORT_ASR = 'qwen-audio-3.1-asr-flash';
export const QWEN_FILE_ASR = 'qwen-audio-3.1-asr-flash-filetrans';
export const QWEN_PRICING_VERSION = 'qwen-asr-intl-2026-12-20';
// International / Singapore, USD 0.15 and 0.47 per million tokens.
const INPUT_NANO_USD = 150n;
const OUTPUT_NANO_USD = 470n;
const MAX_TOKENS = 1_000_000_000;
const MAX_BYTES = 6 * 1024 * 1024;
type Env = Record<string, string | undefined>;
type Json = Record<string, unknown>;
export type QwenConfig = { apiKey: string; workspaceId: string };
export type QwenUsage = { inputTokens: number; outputTokens: number; totalTokens: number; durationSeconds: number | null; providerCostNanoUsd: bigint; estimatedCreditsMilli: number };
export type QwenSegment = { speakerId: string | null; startMs: number | null; endMs: number | null; text: string };
type Fetcher = typeof fetch;
const object = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const numeric = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const tokens = (value: unknown): value is number => numeric(value) && Number.isSafeInteger(value) && value <= MAX_TOKENS;
export class QwenAsrError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) { super(message); this.name = 'QwenAsrError'; this.status = status; }
}
export function qwenPilotEnabledFor(userId: string, env: Env = process.env) {
  const pilot = env.QWEN_ASR_PILOT_USER_ID?.trim();
  return Boolean(pilot && pilot === userId);
}
export function qwenConfig(env: Env = process.env): QwenConfig {
  const apiKey = env.DASHSCOPE_API_KEY?.trim() || '';
  const workspaceId = env.DASHSCOPE_WORKSPACE_ID?.trim() || '';
  if (!apiKey.startsWith('sk-') || apiKey.startsWith('sk-sp-') || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(workspaceId)) {
    throw new QwenAsrError('Qwen ASR: не настроен ключ или Workspace ID региона Singapore.', 503);
  }
  return { apiKey, workspaceId };
}
function base(config: QwenConfig) {
  // Validate again even when a caller supplies config explicitly.
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(config.workspaceId)) throw new QwenAsrError('Некорректный Workspace ID.', 503);
  return 'https://' + config.workspaceId + '.ap-southeast-1.maas.aliyuncs.com/api/v1';
}
export function qwenUsage(raw: unknown): QwenUsage {
  const u = object(raw);
  if (!tokens(u.input_tokens) || !tokens(u.output_tokens) ||
      (u.total_tokens !== undefined && u.total_tokens !== u.input_tokens + u.output_tokens) ||
      u.input_tokens + u.output_tokens > MAX_TOKENS || u.input_tokens === 0) {
    throw new QwenAsrError('Qwen ASR: не удалось проверить расход токенов.');
  }
  const providerCostNanoUsd = BigInt(u.input_tokens) * INPUT_NANO_USD + BigInt(u.output_tokens) * OUTPUT_NANO_USD;
  return { inputTokens: u.input_tokens, outputTokens: u.output_tokens, totalTokens: u.input_tokens + u.output_tokens,
    durationSeconds: numeric(u.duration) ? u.duration : null,
    providerCostNanoUsd, estimatedCreditsMilli: Number((providerCostNanoUsd + 599n) / 600n) };
}
const audioFormats: Record<string, string> = {
  'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/m4a': 'm4a', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3',
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/ogg': 'ogg', 'audio/opus': 'opus', 'audio/flac': 'flac'
};
function mimeForData(mime: string) { return mime === 'audio/x-wav' ? 'audio/wav' : mime === 'audio/mp3' ? 'audio/mpeg' : mime; }
function cleanText(value: unknown) { return typeof value === 'string' ? value.trim() : ''; }
function segments(raw: unknown): QwenSegment[] {
  return Array.isArray(raw) ? raw.flatMap(value => {
    const s = object(value), text = cleanText(s.text);
    if (!text) return [];
    return [{ speakerId: typeof s.speaker_id === 'number' || typeof s.speaker_id === 'string' ? String(s.speaker_id) : null,
      startMs: numeric(s.begin_time) ? s.begin_time : null, endMs: numeric(s.end_time) ? s.end_time : null, text }];
  }) : [];
}
async function providerJson(config: QwenConfig, path: string, fetcher: Fetcher, body?: Json, extraHeaders: Record<string, string> = {}, timeout = 45_000): Promise<Json> {
  let response: Response;
  try {
    response = await fetcher(base(config) + path, {
      method: body ? 'POST' : 'GET', redirect: 'error',
      headers: { Authorization: 'Bearer ' + config.apiKey, 'Content-Type': 'application/json', ...extraHeaders },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(timeout)
    });
  } catch { throw new QwenAsrError('Qwen ASR: не удалось соединиться с сервисом.'); }
  if (!response.ok) throw new QwenAsrError('Qwen ASR: запрос отклонён (HTTP ' + response.status + ').');
  let payload: Json;
  try { payload = object(await response.json()); } catch { throw new QwenAsrError('Qwen ASR: некорректный ответ.'); }
  if (typeof payload.code === 'string' && payload.code) throw new QwenAsrError('Qwen ASR: сервис вернул ошибку.');
  return payload;
}
export async function transcribeQwenShort(config: QwenConfig, input: { buffer: Buffer; mimeType: string; diarize?: boolean }, fetcher: Fetcher = fetch) {
  const mime = input.mimeType.toLowerCase(), format = audioFormats[mime];
  if (!format || input.buffer.length < 100 || input.buffer.length > MAX_BYTES) throw new QwenAsrError('Неподдерживаемый формат или размер аудио.', 400);
  const payload = await providerJson(config, '/services/aigc/multimodal-generation/generation', fetcher, {
    model: QWEN_SHORT_ASR,
    input: { messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: 'data:' + mimeForData(mime) + ';base64,' + input.buffer.toString('base64') } }] }] },
    parameters: { format, ...(input.diarize ? { speaker_diarization_enabled: true } : { language_hints: ['ru'] }) }
  }, { 'X-DashScope-SSE': 'disable' });
  const usage = qwenUsage(payload.usage), output = object(payload.output);
  const resultSegments = segments(output.sentences ?? (output.sentence ? [output.sentence] : []));
  return { usage, text: cleanText(output.text) || resultSegments.map(s => s.text).join(' '), segments: resultSegments };
}
// Long-file methods are used by the operator-only CLI, not an HTTP endpoint.
// The operator supplies a short-lived URL for a consented test recording.
export async function submitQwenFile(config: QwenConfig, audioUrl: string, fetcher: Fetcher = fetch) {
  let url: URL;
  try { url = new URL(audioUrl); } catch { throw new QwenAsrError('Нужна HTTPS-ссылка на тестовое аудио.', 400); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new QwenAsrError('Нужна HTTPS-ссылка на тестовое аудио.', 400);
  const payload = await providerJson(config, '/services/audio/asr/transcription', fetcher, {
    model: QWEN_FILE_ASR, input: { file_urls: [audioUrl] },
    parameters: { channel_id: [0], diarization_enabled: true, language_hints: ['ru'] }
  }, { 'X-DashScope-Async': 'enable' });
  const taskId = object(payload.output).task_id;
  if (typeof taskId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(taskId)) throw new QwenAsrError('Qwen ASR: отсутствует ID задания.');
  return taskId;
}
export async function queryQwenFile(config: QwenConfig, taskId: string, fetcher: Fetcher = fetch) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(taskId)) throw new QwenAsrError('Некорректный ID задания.', 400);
  const payload = await providerJson(config, '/tasks/' + taskId, fetcher);
  const output = object(payload.output);
  const status = output.task_status;
  if (status === 'PENDING' || status === 'RUNNING') return { status } as const;
  if (status !== 'SUCCEEDED') throw new QwenAsrError('Qwen ASR: файл не обработан.');
  const result = Array.isArray(output.results) ? object(output.results[0]) : {};
  if (result.subtask_status !== 'SUCCEEDED' || typeof result.transcription_url !== 'string') throw new QwenAsrError('Qwen ASR: отсутствует результат обработки.');
  const usage = qwenUsage(payload.usage);
  let resultUrl: URL;
  try { resultUrl = new URL(result.transcription_url); } catch { throw new QwenAsrError('Некорректная ссылка на расшифровку.'); }
  if (resultUrl.protocol !== 'https:' || resultUrl.username || resultUrl.password) throw new QwenAsrError('Некорректная ссылка на расшифровку.');
  // Never send the API key to a signed object-storage URL.
  let response: Response;
  try { response = await fetcher(resultUrl, { redirect: 'error', signal: AbortSignal.timeout(45_000) }); }
  catch { throw new QwenAsrError('Не удалось скачать расшифровку.'); }
  if (!response.ok) throw new QwenAsrError('Не удалось скачать расшифровку.');
  let transcript: Json;
  try { transcript = object(await response.json()); } catch { throw new QwenAsrError('Некорректная расшифровка.'); }
  const channels = Array.isArray(transcript.transcripts) ? transcript.transcripts.map(object) : [];
  if (!channels.length) throw new QwenAsrError('Qwen ASR: отсутствует транскрипция.');
  const resultSegments = channels.flatMap(channel => segments(channel.sentences)).sort((a,b) => (a.startMs ?? 0) - (b.startMs ?? 0));
  return { status: 'SUCCEEDED' as const, usage, text: channels.map(c => cleanText(c.text)).filter(Boolean).join('\n') || resultSegments.map(s => s.text).join(' '), segments: resultSegments };
}
