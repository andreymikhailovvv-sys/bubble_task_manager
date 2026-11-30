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

test('real general tool loop stages a proposal without persistence, rejects unavailable tools and bypasses ordinary provider/billing path', async () => {
  const { askAiChatWithTools } = await import('../src/services/ai-chat-tools.service.js');
  const { subscriptionAccessRepository } = await import('../src/services/subscription-access.service.js');
  const original = subscriptionAccessRepository.findUser;
  // No DB or API credentials: a persistence/normal-provider call would fail.
  subscriptionAccessRepository.findUser = async () => null;
  try {
    const seen: Array<{ name: string; result: unknown }> = [];
    let preview: unknown[] = [];
    const result = await askAiChatWithTools({
      userId: 'lab-owner', model: 'gpt-6.1-terra', messages: [{ role: 'user', content: 'Создай задачу' }],
      userTimeZone: 'Europe/Moscow', apiKey: 'not-a-real-api-key', actionRequestId: 'dry-run-test',
      lab: {
        async request(_payload, round) {
          if (round === 1) return { output: [{ type:'function_call', call_id:'1', name:'list_habits', arguments:'{}' }] };
          if (round === 2) return { output: [{ type:'function_call', call_id:'2', name:'task_action', arguments: JSON.stringify({
            operation:'create_task', itemId:null, parentTaskId:null, title:'LAB only', description:null, dueDate:null, importance:null, urgency:null, notifyBeforeMinutes:null, sphereId:null, location:null
          }) }] };
          return { output_text:'Предварительное изменение подготовлено.', output:[] };
        },
        discover: () => ({ ok:false }),
        onToolResult(name, _ms, result) { seen.push({ name, result }); },
        onPreview(actions) { preview = actions; }
      }
    });
    assert.equal(result.taskProposal, null);
    assert.equal(result.taskDataChanged, false);
    assert.equal(result.billing.creditsSpentMilli, 0);
    assert.equal(preview.length, 1);
    assert.equal((preview[0] as {title:string}).title, 'LAB only');
    assert.equal((seen[0].result as {code:string}).code, 'LAB_TOOL_DISABLED');
    assert.equal((seen[1].result as {status:string}).status, 'prepared');
  } finally { subscriptionAccessRepository.findUser = original; }
});
