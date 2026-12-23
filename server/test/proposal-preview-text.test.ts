import test from 'node:test';
import assert from 'node:assert/strict';
import { proposalPreviewText } from '../src/lib/proposal-preview-text.js';

test('proposal descriptions show readable text, not HTML or style contents', () => {
  const raw = '<div style="font-size:16px"><strong>Оплатить счёт</strong></div><p>До пятницы<br>Сумма: 500 ₽</p><style>body { color:red }</style>';
  assert.equal(proposalPreviewText(raw), 'Оплатить счёт\nДо пятницы\nСумма: 500 ₽');
  assert.match(raw, /style=/);
  assert.equal(proposalPreviewText('&lt;div style=&quot;color:red&quot;&gt;Договор&lt;/div&gt;'), 'Договор');
  assert.equal(proposalPreviewText('Встреча <div style="font-size:'), 'Встреча');
  assert.equal(proposalPreviewText('5 < 10 &amp; 15 > 10'), '5 < 10 & 15 > 10');
});
