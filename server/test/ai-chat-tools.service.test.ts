import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_TOOL_CALLS, MAX_PROVIDER_CALLS, runAiChatToolLoop } from '../src/services/ai-chat-tools.service.js';

test('tool loop выполняет search, action один раз и возвращает финальный текст', async () => {
  const responses = [
    { output: [{ type: 'reasoning', id: 'reason-1' }, { type: 'function_call', call_id: 'call-1', name: 'search_planner_items', arguments: '{}' }] },
    { output: [{ type: 'function_call', call_id: 'call-2', name: 'planner_action', arguments: '{}' }] },
    { output_text: 'Перенёс презентацию на пятницу.', output: [] }
  ];
  const calls: string[] = []; const requestInputs: unknown[][] = [];
  const result = await runAiChatToolLoop({ initialInput: [{ role: 'user', content: 'Перенеси её' }], request: async (input) => { requestInputs.push([...input]); return responses.shift()!; }, executeTool: async (name) => { calls.push(name); return { ok: true }; } });
  assert.equal(result.answer, 'Перенёс презентацию на пятницу.'); assert.deepEqual(calls, ['search_planner_items', 'planner_action']);
  assert.deepEqual(requestInputs[1][1], { type: 'reasoning', id: 'reason-1' }, 'provider item должен переноситься без sanitization');
  assert.deepEqual(requestInputs[1][2], { type: 'function_call', call_id: 'call-1', name: 'search_planner_items', arguments: '{}' });
  assert.deepEqual(requestInputs[1][3], { type: 'function_call_output', call_id: 'call-1', output: '{"ok":true}' });
});

test('обычный вопрос завершается без tools', async () => {
  let executions = 0;
  const result = await runAiChatToolLoop({ initialInput: [], request: async () => ({ output_text: 'Из-за рассеяния света.', output: [] }), executeTool: async () => { executions += 1; } });
  assert.equal(result.answer, 'Из-за рассеяния света.'); assert.equal(executions, 0); assert.equal(result.toolCalls, 0);
});

test('tool loop безопасно останавливается после пяти tool calls', async () => {
  let executions = 0, requests = 0;
  await assert.rejects(() => runAiChatToolLoop({ initialInput: [],
    request: async () => { requests++; return { output: [{ type: 'function_call', call_id: 'loop', name: 'search_planner_items', arguments: '{}' }] }; },
    executeTool: async () => { executions++; return { ok: true }; }
  }), /Превышен безопасный лимит/);
  assert.equal(executions, MAX_TOOL_CALLS, 'must not execute the sixth tool call');
  assert.equal(requests, MAX_PROVIDER_CALLS, 'must not request an extra provider round');
});


test('task chats expose the same description editor and require a fresh read before staging', async () => {
  const { createTaskChatOpenAiPayload } = await import('../src/services/ai-assistant.service.js');
  const { createTaskChatWorkspaceTools, TASK_CHAT_WORKSPACE_TOOL_NAMES } = await import('../src/services/task-chat-workspace-tools.service.js');
  assert.ok(TASK_CHAT_WORKSPACE_TOOL_NAMES.includes('edit_task_description'));
  const payload = createTaskChatOpenAiPayload('test', [], undefined, { allowTools: true });
  assert.ok(payload.tools?.some(tool => 'name' in tool && tool.name === 'edit_task_description'));
  const workspace = createTaskChatWorkspaceTools({userId:'owner',taskId:'task',userTimeZone:'Europe/Moscow',autonomousMonitoring:false});
  const denied = await workspace.execute('edit_task_description', {itemId:'task',mode:'append',format:'text',content:'Новый пункт'});
  assert.deepEqual(denied,{ok:false,code:'DESCRIPTION_NOT_READ',message:'Сначала прочитай описание через get_task.'});
  assert.equal(workspace.actions.length,0);
});

// The dedicated nutrition chat may finish a rejected proposal after catalog lookups.
test('nutrition tool budget allows a correction after the fifth tool call',async()=>{
 let calls=0;let requests=0;
 const result=await runAiChatToolLoop({initialInput:[],maxToolCalls:7,request:async(input)=>{
  requests++;if(requests===7)return {output_text:'Карточка готова',output:[]};
  if(requests===6)assert.ok(input.some(item=>JSON.stringify(item).includes('INVALID_NUTRITION_DATA')));
  return {output:[{type:'function_call',name:requests<5?'find_nutrition_catalog':'propose_nutrition_food',call_id:'call-'+requests,arguments:'{}'}]};
 },executeTool:async()=>{calls++;return calls===5?{ok:false,code:'INVALID_NUTRITION_DATA'}:{ok:true};}});
 assert.equal(result.toolCalls,6);assert.equal(result.providerCalls,7);
});
