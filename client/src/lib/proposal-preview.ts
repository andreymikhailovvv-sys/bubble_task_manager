import { noteHtmlToPlainText } from './notes';

/** Only use this for rendering; keep original HTML in editor drafts. */
export function proposalPreviewText(value?: string | null): string {
  let plain = value ?? '';
  for (let i=0; i<3 && /<\/?[a-z][a-z0-9:-]*(?=[\s/>]|$)|&(?:lt|gt|amp|nbsp|#\d+|#x[\da-f]+);/i.test(plain); i++) {
    const next = noteHtmlToPlainText(plain);
    if (plain === next) break;
    plain = next;
  }
  return plain.replace(/<\/?[a-z][a-z0-9:-]*(?:\s[^<>]*)?$/i,'').trim();
}
