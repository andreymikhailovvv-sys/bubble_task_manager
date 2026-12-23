import { Parser } from 'htmlparser2';

const hidden = new Set(['script','style','template','iframe','object','svg','math']);
const blocks = new Set(['div','p','li','ul','ol','h1','h2','h3','h4','blockquote','tr','section','article','pre']);
const tag = /<\/?[a-z][a-z0-9:-]*(?=[\s/>]|$)/i;

/** Display-only projection. Parse BEFORE shortening; never mutate executable
 * commands, rich descriptions, editor values or persisted undo snapshots. */
export function proposalPreviewText(value: string): string {
  let text = value;
  for (let pass = 0; pass < 3 && (tag.test(text) || /&(?:lt|gt|amp|nbsp|#\d+|#x[\da-f]+);/i.test(text)); pass++) {
    let output = '';
    let suppressed = 0;
    const boundary = () => { if (output && !output.endsWith('\n')) output += '\n'; };
    new Parser({
      onopentag(name) {
        if (hidden.has(name)) { suppressed++; return; }
        if (suppressed) return;
        if (blocks.has(name) || name === 'br') boundary();
        if (name === 'li') output += '• ';
      },
      ontext(part) { if (!suppressed) output += part; },
      onclosetag(name) {
        if (hidden.has(name)) { suppressed = Math.max(0, suppressed - 1); return; }
        if (!suppressed && blocks.has(name)) boundary();
      }
    }, { decodeEntities: true }).end(text);
    if (text === output) break;
    text = output;
  }
  // Old cards could have been truncated halfway through a tag.
  return text.replace(/<\/?[a-z][a-z0-9:-]*(?:\s[^<>]*)?$/i,'').replace(/\u00a0/g,' ').trim();
}
