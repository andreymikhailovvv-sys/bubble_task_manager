import test from 'node:test';
import assert from 'node:assert/strict';
import { codeModeLabAccess, isCodeModeLabTool, parseLabDiscovery, LAB_TOOL_CATALOG } from '../src/services/code-mode-lab-policy.js';

test('lab is disabled by default and requires exact authenticated allowlist id', () => {
  assert.equal(codeModeLabAccess('owner', undefined, 'owner'), false);
  assert.equal(codeModeLabAccess('owner', 'true', undefined), false);
  assert.equal(codeModeLabAccess(undefined, 'true', 'owner'), false);
  assert.equal(codeModeLabAccess('own', 'true', 'owner'), false);
  assert.equal(codeModeLabAccess('owner', 'true', 'other, owner '), true);
});
test('lab tool allowlist fails closed for persistence, integrations and automatic habit writes', () => {
  for (const name of ['list_habits','complete_habit','create_habit','prepare_mail_send','search_mailbox','prepare_telegram_send','propose_economic_changes','generate_image','edit_file','create_word_document','__proto__','constructor']) assert.equal(isCodeModeLabTool(name), false, name);
  for (const name of Object.keys(LAB_TOOL_CATALOG)) assert.equal(isCodeModeLabTool(name), true, name);
});
test('discovery rejects unknown tools and deduplicates selected tools', () => {
  assert.deepEqual(parseLabDiscovery({ names: ['get_task','get_task','list_tasks'] }), ['get_task','list_tasks']);
  assert.equal(parseLabDiscovery({ names: ['get_task','prepare_mail_send'] }), null);
  assert.equal(parseLabDiscovery({ names: [] }), null);
  assert.equal(parseLabDiscovery({ names: 'get_task' }), null);
  assert.equal(parseLabDiscovery(null), null);
});
