import { validateUploadedImage, type UploadedImage } from './ai-user-image-input.js';

/**
 * Conservative safeguard for the temporary direct-upload image editor.
 * This is NOT a selection of a historic file: the handler requires the user
 * to attach exactly one image in the same message. References such as "it",
 * "her", "background" or "and now" must not start a paid image edit.
 *
 * In the next stage the model will select an explicit attachment ID and tool.
 */
export function isGeneratedImageEditRequest(question: string): boolean {
  const q = question.normalize('NFKC').trim().toLowerCase().replace(/ё/g, 'е');
  if (!q || q.length > 3200) return false;
  // Do not edit an uploaded image when the request is actually to generate a
  // fresh picture, even if the wording happens to contain an edit verb.
  if (/(?:нов(?:ую|ое|ый|ого)\s+(?:картинк|изображен|рисун|фот)|(?:с\s+нуля)\s+(?:картинк|изображен|рисун))/i.test(q)) return false;
  const edit = /(?:измен|передел|отредактир|поправ|исправ|перерис|поменя|замен|добав|убер|удал|сделай|сделайте|\bedit\b|\bchange\b|\bmodify\b|\breplace\b|\bremove\b|\badd\b)/i.test(q);
  if (!edit) return false;
  // Explicit media reference in the present instruction is mandatory.
  // Generic "цвет", "фон", "его", "нее" can refer to a DOCX or the task itself.
  return /(?:картинк|изображен|рисун|фотограф|фото|снимк|скриншот|png|jpe?g|webp|пиксел|\bimage\b|\bphoto\b|\bpicture\b)/i.test(q);
}


export type NumberedImageEditRoute = { sourceFileIds: string[]; prompt: string; routingText: string };

/**
 * For an unambiguous two-photo transfer, the text model only has to route the
 * operation. The original, validated images go to the Images edit API by
 * catalog ID, not through the multimodal text token-count endpoint.
 * Keep visual analysis and ambiguous/mixed-file requests on the normal path.
 */
export function prepareNumberedImageEditRoute(question: string, uploads: UploadedImage[] | undefined): NumberedImageEditRoute | null {
  if (uploads?.length !== 2 || question.length > 2400 || !isGeneratedImageEditRequest(question)) return null;
  const q = question.normalize('NFKC').trim().toLowerCase().replace(/ё/g, 'е');
  if (!/^(?:пожалуйста[, ]+)?(?:замени|перенеси|добавь|вставь|поменяй|replace|transfer|add|insert)\s/i.test(q)
      || /[?]|не\s+(?:создавай|генерируй|редактируй|меняй)|(?:объясни|опиши|сравни|проанализируй|инструкци|промпт|текстов[а-я]*\s+ответ)/i.test(q)) return null;
  const numbered = '(?:фото(?:графи[июя])?\\s*№?\\s*([12])|№?\\s*([12])(?:[- ]?(?:м|ом|ой|ую|е|ю|го|й))?\\s*(?:фото|фотографи[июя]))';
  const baseMatches = [...q.matchAll(new RegExp('(?:^|\\s)(?:на|в)\\s+' + numbered + '(?![0-9])', 'gi'))];
  const sourceMatches = [...q.matchAll(new RegExp('(?:^|\\s)(?:с|со|из)\\s+' + numbered + '(?![0-9])', 'gi'))];
  const bases = [...new Set(baseMatches.map(match => Number(match[1] ?? match[2])))];
  const sources = [...new Set(sourceMatches.map(match => Number(match[1] ?? match[2])))];
  if (bases.length !== 1 || sources.length !== 1) return null;
  const [base] = bases;
  const [source] = sources;
  if (base === source || ![1, 2].includes(base) || ![1, 2].includes(source)) return null;
  if (uploads.some(upload => /\.(?:docx?|xlsx?|xlsm|pdf)$/i.test(upload.name))) return null;
  // A bad explicitly selected photo must produce a useful local error rather
  // than fall back to another opaque provider 400. No paid call is started.
  uploads.forEach(validateUploadedImage);
  const sourceFileIds = ['current:' + (base - 1), 'current:' + (source - 1)];
  const mapping = 'В исходной просьбе пользователя фото №' + base + ' — основа результата (первое изображение в запросе генератора), фото №' + source + ' — визуальный референс (второе изображение в запросе генератора). Номера в просьбе означают именно исходный порядок вложений.';
  return {
    sourceFileIds,
    prompt: mapping + '\n' + question,
    routingText: 'Сервер проверил два текущих изображения; пиксели доступны непосредственно инструменту генерации, а не планирующей модели. ' + mapping + ' Вызови generate_image с sourceFileIds: ' + JSON.stringify(sourceFileIds) + '. Не вызывай read_file, не утверждай, что видел изображения, и не создавай новое изображение без референсов.'
  };
}
