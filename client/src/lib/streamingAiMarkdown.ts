/** Display-only repair for an unfinished Markdown bold delimiter.
 * Used only during streaming; final messages retain their original text.
 */
export function prepareStreamingAiInlineMarkup(text: string): string {
  const prefix = text.endsWith('*') && !text.endsWith('**') ? text.slice(0, -1) : text;
  const boldMarkers = prefix.match(/\*\*/g)?.length ?? 0;
  if (boldMarkers % 2 === 0) return prefix;
  // An opening ** with no text after it must remain invisible until the next chunk.
  return prefix.endsWith('**') ? prefix.slice(0, -2) : prefix + '**';
}

/** A streaming fence can arrive in arbitrary chunks. Never pass its payload to prose. */
export function pendingAiVisualizationOffset(tail: string): number | null {
  const opening = /(?:^|\n)[ \t]*\x60{3}([^\r\n]*)/g.exec(tail);
  if (!opening) return null;
  const language = opening[1].trim().toLowerCase();
  const headerEndsAtTail = opening.index + opening[0].length === tail.length;
  if (language === 'html-viz' || (headerEndsAtTail && 'html-viz'.startsWith(language))) {
    return opening.index + (opening[0].startsWith('\n') ? 1 : 0);
  }
  return null;
}
