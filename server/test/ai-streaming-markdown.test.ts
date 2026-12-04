import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareStreamingAiInlineMarkup, pendingAiVisualizationOffset } from '../../client/src/lib/streamingAiMarkdown.js';

test('streaming Markdown formats an unfinished bold span immediately', () => {
  assert.equal(prepareStreamingAiInlineMarkup('**Важный'), '**Важный**');
  assert.equal(prepareStreamingAiInlineMarkup('**Важный текст'), '**Важный текст**');
});

test('complete bold spans remain untouched while new spans stream', () => {
  assert.equal(prepareStreamingAiInlineMarkup('**Готово** и **начало'), '**Готово** и **начало**');
  assert.equal(prepareStreamingAiInlineMarkup('**Готово**'), '**Готово**');
  assert.equal(prepareStreamingAiInlineMarkup('Обычный текст'), 'Обычный текст');
});

test('single asterisk waiting for the next packet is not displayed raw', () => {
  assert.equal(prepareStreamingAiInlineMarkup('**'), '');
  assert.equal(prepareStreamingAiInlineMarkup('Вступление **'), 'Вступление ');
  assert.equal(prepareStreamingAiInlineMarkup('*'), '');
  assert.equal(prepareStreamingAiInlineMarkup('Текст *'), 'Текст ');
  assert.equal(prepareStreamingAiInlineMarkup('**Работ*'), '**Работ**');
});

test('partial visualization headers and HTML payload are withheld, ordinary code is not', () => {
  for (const suffix of ['\x60\x60\x60', '\x60\x60\x60h', '\x60\x60\x60html-v', '\x60\x60\x60html-viz', '\x60\x60\x60html-viz\n<svg><rect']) {
    assert.equal(pendingAiVisualizationOffset('Ответ\n'+suffix), 6);
  }
  assert.equal(pendingAiVisualizationOffset('\x60\x60\x60js\nconst a = 1'), null);
  assert.equal(pendingAiVisualizationOffset('\x60\x60\x60html\n<div>'), null);
  assert.equal(pendingAiVisualizationOffset('Обычный текст'), null);
});
