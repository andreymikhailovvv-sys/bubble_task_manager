import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createTaskChatOpenAiPayload, createTaskChatInputTokensPayload } from '../src/services/ai-assistant.service.js';
import { prepareNumberedImageEditRoute } from '../src/services/ai-image-edit-intent.js';
import { buildAiFileCatalog } from '../src/services/ai-file-catalog.service.js';
import { AI_IMAGE_MODEL, AI_IMAGE_QUALITY, AI_IMAGE_MAX_REFERENCE_FILES, AI_IMAGE_TOOL, buildImageApiRequest, validateImageToolArguments } from '../src/services/ai-image-generation.service.js';
import { AI_EDIT_FILE_TOOL, resolveCatalogImageReferences, validateFileToolRequest } from '../src/services/ai-file-operations.service.js';

const png = Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]);
const uploaded = (name: string) => ({ name, mimeType: 'image/png', size: png.length, contentBase64: png.toString('base64') });
const images = [uploaded('base.png'), uploaded('object.png'), uploaded('style.png')];
const catalog = buildAiFileCatalog({ currentUploads: images });
const context = { userId: 'owner', catalog, uploads: images, model: 'gpt-6-luna', apiKey: 'unused', actionId: 'unit-test', dynamicBilling: false };

test('image tool explicitly selects base and references, or generates from scratch', () => {
  assert.equal(AI_IMAGE_MODEL, 'gpt-image-2.5-flare');
  assert.equal(AI_IMAGE_QUALITY, 'high');
  assert.equal(AI_IMAGE_MAX_REFERENCE_FILES, 5);
  assert.deepEqual(AI_IMAGE_TOOL.parameters.required, ['prompt', 'size', 'sourceFileIds']);
  assert.equal(AI_EDIT_FILE_TOOL.parameters.required.includes('referenceFileIds'), true);
  assert.deepEqual(validateImageToolArguments({ prompt: 'Нарисуй город', size: 'auto', sourceFileIds: [] }).sourceFileIds, []);
  assert.deepEqual(validateImageToolArguments({ prompt: 'Объедини картинки', size: 'auto', sourceFileIds: ['current:0','current:1'] }).sourceFileIds, ['current:0','current:1']);
  assert.throws(() => validateImageToolArguments({ prompt: 'Объедини картинки', size: 'auto', sourceFileIds: ['current:0','current:0'] }), /референсов/);
  assert.throws(() => validateImageToolArguments({ prompt: 'Объедини картинки', size: 'auto', sourceFileIds: Array(6).fill('current:0') }), /референсов/);
});

test('image provider request has every image in the requested order', async () => {
  const sources = await resolveCatalogImageReferences(context, ['current:2','current:0','current:1']);
  assert.equal(sources.length, 3);
  const { endpoint, payload } = buildImageApiRequest('Перенеси предмет из изображения №2', 'auto', sources);
  assert.match(endpoint, /images\/edits$/);
  assert.equal(payload.model, AI_IMAGE_MODEL);
  assert.equal(payload.quality, 'high');
  assert.match(payload.prompt, /основа результата/);
  assert.match(payload.prompt, /Перенеси предмет/);
  assert.deepEqual('images' in payload ? payload.images : [], sources.map((source) => ({
    image_url: 'data:' + source.mimeType + ';base64,' + source.contentBase64
  })));
  const newImage = buildImageApiRequest('Чистый лист', '1024x1024', []);
  assert.match(newImage.endpoint, /images\/generations$/);
  assert.equal('images' in newImage.payload, false);
});

test('image references are resolved against catalog, never silently dropped or inferred', async () => {
  await assert.rejects(resolveCatalogImageReferences(context, ['current:1','current:999']), /некорректные|недоступные/);
  await assert.rejects(resolveCatalogImageReferences(context, ['generated_document:random']), /некорректные|недоступные/);
  await assert.rejects(resolveCatalogImageReferences(context, ['current:0','current:0']), /некорректные|недоступные/);
  const doc = uploaded('contract.docx');
  const docContext = { ...context, uploads: [doc], catalog: buildAiFileCatalog({currentUploads: [doc]}) };
  await assert.rejects(resolveCatalogImageReferences(docContext, ['current:0']), /не является изображением/);
});

test('edit_file explicitly preserves target and accepts separate references', () => {
  const args = validateFileToolRequest({ fileId: 'current:0', instruction: 'Измени только фон', referenceFileIds: ['current:1','current:2'] }, 'edit');
  assert.equal(args?.fileId, 'current:0');
  assert.deepEqual(args?.referenceFileIds, ['current:1','current:2']);
  assert.equal(validateFileToolRequest({ fileId: 'current:0', instruction: 'Измени фон', referenceFileIds: ['current:0'] }, 'edit'), null);
  assert.equal(validateFileToolRequest({ fileId: 'current:0', instruction: 'Измени фон', referenceFileIds: Array(5).fill('a:b') }, 'edit'), null);
});

test('both chat surfaces pass authorized catalog images to generator', async () => {
  const [task, general, fileOperations] = await Promise.all([
    readFile(new URL('../src/services/ai-assistant.service.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/services/ai-chat-tools.service.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/services/ai-file-operations.service.ts', import.meta.url), 'utf8')
  ]);
  assert.match(task, /resolveCatalogImageReferences/);
  assert.match(task, /args: imageArgs, sourceImages/);
  assert.match(general, /args,\s*sourceImages/);
  assert.match(fileOperations, /id: key, userId: input\.userId, taskId: input\.taskId \?\? null/);
  assert.match(fileOperations, /id: key, taskId: input\.taskId, userId: input\.userId/);
  assert.match(fileOperations, /referenceFileIds/);
});


test('numbered two-photo edit routes original images in base/reference order without vision preflight', async () => {
  const first = uploaded('first.png');
  const secondBytes = Buffer.concat([png, Buffer.from([1, 2, 3])]);
  const second = { ...uploaded('second.png'), size: secondBytes.length, contentBase64: secondBytes.toString('base64') };
  const uploads = [first, second];
  const route = prepareNumberedImageEditRoute('Замени электрокар на 2 фото, электрокаром с 1 фото. Сохрани локацию как на 2 фото, но сделай зиму.', uploads);
  // Repeated same target is intentional, not ambiguous.
  assert.ok(route);
  assert.deepEqual(route.sourceFileIds, ['current:1', 'current:0']);
  assert.match(route.prompt, /фото №2 — основа/);
  assert.match(route.prompt, /фото №1 — визуальный референс/);
  assert.doesNotMatch(route.routingText, /data:image|base64/);
  const messages = [{ role: 'user' as const, content: route.routingText }, { role: 'user' as const, content: route.prompt }];
  const planned = createTaskChatOpenAiPayload('gpt-6-luna', messages, undefined, { forceImageTool: true });
  const preflight = createTaskChatInputTokensPayload(planned);
  const actual = createTaskChatOpenAiPayload('gpt-6-luna', messages, 512, { forceImageTool: true });
  assert.deepEqual(preflight.input, actual.input);
  assert.deepEqual(actual.tool_choice, { type: 'function', name: 'generate_image' });
  assert.doesNotMatch(JSON.stringify(preflight.input), /input_image|data:image/);
  const localContext = { ...context, uploads, catalog: buildAiFileCatalog({ currentUploads: uploads }) };
  const resolved = await resolveCatalogImageReferences(localContext, route.sourceFileIds);
  assert.deepEqual(resolved.map(x => x.contentBase64), [second.contentBase64, first.contentBase64]);
  const { endpoint, payload } = buildImageApiRequest(route.prompt, 'auto', resolved);
  assert.match(endpoint, /images\/edits$/);
  assert.equal('images' in payload && payload.images?.length, 2);
  assert.equal(prepareNumberedImageEditRoute('Сравни электрокары на 2 фото и на 1 фото', uploads), null);
  assert.equal(prepareNumberedImageEditRoute('Замени электрокар на 2 фото, электрокаром с 1 фото', [first]), null);
  assert.throws(() => prepareNumberedImageEditRoute('Замени электрокар на 2 фото, электрокаром с 1 фото', [first, { ...second, contentBase64: 'AAAA' }]), /изображени/i);
  assert.equal(prepareNumberedImageEditRoute('Замени электрокар на 2 фото, электрокаром с 2 фото', uploads), null);
  assert.equal(prepareNumberedImageEditRoute('Замени электрокар на 2 фото, электрокаром с 1 фото, но не генерируй', uploads), null);
});
