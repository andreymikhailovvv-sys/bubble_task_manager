/** Android notification text is untrusted. Keep it visibly quoted; do not let
 * reserved chat markers masquerade as an AI-created object or generated file.
 * Normal text (including punctuation and line breaks) is retained. */
function quoteNotice(text: string): string {
  return text.replace(/\[\[/g, '［[').replace(/`{3,}/g, fence => '｀'.repeat(fence.length)).replace(/\r\n?/g, '\n');
}

export function formatAndroidNoticeMessages(input: {
  previewLabels: string[];
  chatLabels: string[];
  app: string;
  time: string;
  text: string;
  confirmation?: string;
}) {
  const { previewLabels, chatLabels, app, time, text, confirmation = 'Подтвердите в чате.' } = input;
  // Preserve the established push contract: Android detects the action and
  // confirmation prompt by its prefix, and the original source stays at the end.
  const preview = previewLabels[0] + '. ' + confirmation +
    (previewLabels.length > 1 ? ' Ещё: ' + previewLabels.slice(1).join(', ') + '.' : '') +
    ' ' + app + ' · ' + time;
  const chat = chatLabels[0] + '. ' + confirmation +
    (chatLabels.length > 1 ? '\n\nЕщё:\n' + chatLabels.slice(1).map(label => '• ' + label).join('\n') : '') +
    '\n\nНа основе уведомления Android: ' + app + ' · ' + time +
    '\nЦитата из уведомления:\n«' + quoteNotice(text) + '»';
  return { preview, chat };
}
