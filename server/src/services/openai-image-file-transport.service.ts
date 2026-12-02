import { FormData } from 'undici';
import { openAiFetch, type OpenAiFetchOptions } from '../lib/openai-fetch.js';

type ProviderPayload = Record<string, unknown>;
type ProviderFetch = typeof openAiFetch;
const FILES_URL = 'https://api.openai.com/v1/files';
const TOKENS_URL = 'https://api.openai.com/v1/responses/input_tokens';
const MAX_BYTES = 8 * 1024 * 1024;
const DATA_URL = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasInlineImage(input: unknown): boolean {
  return Array.isArray(input) && input.some(item => isRecord(item) && Array.isArray(item.content) &&
    item.content.some(part => isRecord(part) && part.type === 'input_image' &&
      typeof part.image_url === 'string' && /^data:image\//i.test(part.image_url)));
}

/**
 * Request-local transport, never a public image URL. The Files API receives
 * the original bytes and expires temporary files even if the worker crashes.
 * No global cache or client-supplied file IDs are trusted.
 */
export function createOpenAiImageFileTransport(apiKey: string, fetcher: ProviderFetch = openAiFetch) {
  const uploaded = new Map<string, string>();
  let useFileIds = false;
  const auth = { Authorization: 'Bearer ' + apiKey };

  async function rewrite(input: unknown): Promise<unknown> {
    if (!Array.isArray(input)) return input;
    const items: unknown[] = [];
    // Sequential upload so a partial failure can clean up every completed file.
    for (const item of input) {
      if (!isRecord(item) || !Array.isArray(item.content)) { items.push(item); continue; }
      const content: unknown[] = [];
      for (const part of item.content) {
        if (!isRecord(part) || part.type !== 'input_image' || typeof part.image_url !== 'string' ||
            !/^data:image\//i.test(part.image_url)) { content.push(part); continue; }
        const data = part.image_url;
        let fileId = uploaded.get(data);
        if (!fileId) {
          const match = DATA_URL.exec(data);
          if (!match || match[2].length > Math.ceil(MAX_BYTES * 4 / 3) + 4)
            throw new Error('AI_DYNAMIC_PREFLIGHT_FAILED: Некорректное изображение или превышен лимит 8 МБ.');
          const bytes = Buffer.from(match[2], 'base64');
          if (!bytes.length || bytes.length > MAX_BYTES || bytes.toString('base64') !== match[2])
            throw new Error('AI_DYNAMIC_PREFLIGHT_FAILED: Некорректная кодировка изображения.');
          const mime = match[1].toLowerCase().replace('image/jpg', 'image/jpeg');
          const extension = mime === 'image/jpeg' ? 'jpg' : mime.slice(6);
          const form = new FormData();
          form.append('purpose', 'vision');
          form.append('expires_after[anchor]', 'created_at');
          form.append('expires_after[seconds]', '3600');
          form.append('file', new Blob([new Uint8Array(bytes)], { type: mime }), 'image.' + extension);
          const response = await fetcher(FILES_URL, { method: 'POST', headers: auth, body: form });
          if (!response.ok) {
            await response.body?.cancel();
            throw new Error('AI_DYNAMIC_PREFLIGHT_FAILED: OpenAI не принял временный файл изображения (HTTP ' + response.status + ').');
          }
          const result = await response.json() as { id?: unknown };
          if (typeof result.id !== 'string' || !/^file-[A-Za-z0-9_-]{1,200}$/.test(result.id))
            throw new Error('AI_DYNAMIC_PREFLIGHT_FAILED: OpenAI не вернул идентификатор изображения.');
          fileId = result.id;
          uploaded.set(data, fileId);
        }
        const { image_url: _imageUrl, ...rest } = part;
        content.push({ ...rest, file_id: fileId });
      }
      items.push({ ...item, content });
    }
    return items;
  }

  async function count(payload: ProviderPayload, headers: Record<string, string>, options?: OpenAiFetchOptions) {
    const send = (input: unknown) => fetcher(TOKENS_URL, {
      method: 'POST', headers, body: JSON.stringify({ ...payload, input })
    }, options);
    let providerInput = useFileIds ? await rewrite(payload.input) : payload.input;
    let response = await send(providerInput);
    if (!useFileIds && response.status === 400 && hasInlineImage(payload.input)) {
      // Only retry this particular input rejection, before a model request or
      // wallet reservation. Do not mask errors in tools, model or other fields.
      const body: unknown = await response.clone().json().catch(() => null);
      const error = isRecord(body) && isRecord(body.error) ? body.error : {};
      if (typeof error.param === 'string' && /^(?:input(?:$|[.\[]))/.test(error.param)) {
        console.warn('[AI image transport] inline input rejected; retrying with temporary file IDs', {
          requestId: options?.requestId, status: response.status,
          providerRequestId: response.headers.get('x-request-id')
        });
        await response.body?.cancel();
        useFileIds = true;
        providerInput = await rewrite(payload.input);
        response = await send(providerInput);
      }
    }
    return { response, providerInput };
  }

  async function dispose(): Promise<void> {
    const ids = [...new Set(uploaded.values())];
    uploaded.clear();
    await Promise.all(ids.map(async id => {
      try {
        const response = await fetcher(FILES_URL + '/' + encodeURIComponent(id), { method: 'DELETE', headers: auth });
        const status = response.status;
        await response.body?.cancel();
        if (!response.ok && status !== 404) console.warn('[AI image transport] temporary file deletion failed; expires automatically', { status });
      } catch {
        console.warn('[AI image transport] temporary file deletion failed; expires automatically');
      }
    }));
  }

  return { count, dispose };
}
