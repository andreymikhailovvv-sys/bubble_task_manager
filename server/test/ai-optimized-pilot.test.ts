import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizedChatEnabled, selectPilotTools, shouldOfferPilotCode, usePilotPlannerReads, pilotDateFilters, pilotBulkActions, pilotToolSelection, expandPilotTools } from '../src/services/ai-optimized-pilot.service.js';
test('production Optimized is enabled for every authenticated interactive user independently of former pilot settings',()=>{
 const oldEnabled=process.env.AI_OPTIMIZED_ENABLED,oldOwner=process.env.AI_OPTIMIZED_USER_ID;
 try{
   for(const settings of [undefined,'false','true']){
     if(settings===undefined){delete process.env.AI_OPTIMIZED_ENABLED;delete process.env.AI_OPTIMIZED_USER_ID;}
     else{process.env.AI_OPTIMIZED_ENABLED=settings;process.env.AI_OPTIMIZED_USER_ID='former-pilot-owner';}
     for(const id of ['former-pilot-owner','another-user','new-user']){
       assert.equal(optimizedChatEnabled(id),true);
       assert.equal(optimizedChatEnabled(id,{lab:false,background:false}),true);
       assert.equal(optimizedChatEnabled(id,{lab:true}),false);
       assert.equal(optimizedChatEnabled(id,{background:true}),false);
     }
     assert.equal(optimizedChatEnabled(undefined),false);
     assert.equal(optimizedChatEnabled(''),false);
   }
 }finally{
   if(oldEnabled===undefined)delete process.env.AI_OPTIMIZED_ENABLED;else process.env.AI_OPTIMIZED_ENABLED=oldEnabled;
   if(oldOwner===undefined)delete process.env.AI_OPTIMIZED_USER_ID;else process.env.AI_OPTIMIZED_USER_ID=oldOwner;
 }
});
test('both production chat entry points use the default routing policy while lab/monitoring remain separate',async()=>{
 const {readFile}=await import('node:fs/promises');
 const general=await readFile(new URL('../src/services/ai-chat-tools.service.ts',import.meta.url),'utf8');
 const task=await readFile(new URL('../src/services/ai-assistant.service.ts',import.meta.url),'utf8');
 const policy=await readFile(new URL('../src/services/ai-optimized-pilot.service.ts',import.meta.url),'utf8');
 assert.match(general,/optimizedChatEnabled\(input\.userId,\{lab:!!input\.lab\}\)/);
 assert.match(task,/optimizedChatEnabled\(input\.userId,\{background:autonomousMonitoring\|\|input\.billingFeature==='task_monitoring'\}\)/);
 for(const source of [general,task,policy])assert.doesNotMatch(source,/AI_OPTIMIZED_ENABLED|AI_OPTIMIZED_USER_ID|optimizedPilotAccess/);
});
test('pilot selects modules for combinations and keeps original deeper reads scoped',()=>{
 assert.ok(selectPilotTools('Какие задачи на завтра?','search_workspace')?.has('search_workspace'));
 const follow=selectPilotTools('А теперь перенеси их на пятницу',undefined,{recentText:'Какие задачи у меня на завтра?'});
 assert.ok(follow?.has('task_actions'));
 const word=selectPilotTools('Создай Word с задачами');
 assert.ok(word?.has('create_word_document'));assert.ok(word?.has('list_tasks'));
 const mail=selectPilotTools('Проверь почту и создай задачу');
 assert.ok(mail?.has('search_mailbox'));assert.ok(mail?.has('task_action'));
 assert.ok(selectPilotTools('Потратил 500 рублей на кофе')?.has('propose_economic_changes'));
 assert.ok(selectPilotTools('Отправь сообщение в Telegram')?.has('prepare_telegram_send'));
 assert.ok(selectPilotTools('Ответь ему',undefined,{assistantKind:'mail'})?.has('prepare_assistant_reply'));
 assert.ok(selectPilotTools('Что в этом?',undefined,{hasUploads:true})?.has('read_file'));
 assert.ok(selectPilotTools('Составь распорядок дня с задачами и привычками')?.has('list_habits'));
 assert.equal(selectPilotTools('Привет')?.size,0);
 assert.equal(selectPilotTools('Найди в интернете погоду')?.size,0);
 assert.equal(usePilotPlannerReads('Создай Word с задачами'),false);
 assert.equal(usePilotPlannerReads('Проверь почту и создай задачу'),false);
 assert.equal(usePilotPlannerReads('Какие задачи на завтра?'),true);
 assert.ok(selectPilotTools('Перенеси все просроченные задачи на завтра. Сохрани время.')?.has('bulk_reschedule_tasks'));
 assert.ok(!selectPilotTools('Перенеси все просроченные задачи проекта А на завтра')?.has('bulk_reschedule_tasks'));
 assert.ok(!selectPilotTools('Добавь подзадачу к Планировычу')?.has('get_task'));
});
test('calendar normalization and bulk dates preserve local clock',()=>{
 const now=new Date('2026-11-30T21:15:00Z');
 assert.deepEqual(pilotDateFilters({dueFrom:'today',dueTo:'today'},'Europe/Moscow',now),{dueFrom:'2026-11-30T21:00:00.000Z',dueTo:'2026-12-01T20:59:59.999Z'});
 assert.equal(pilotBulkActions([{id:'a',dueDate:'2026-11-27T14:00:00Z'}],{date:'tomorrow',preserveTime:true,time:null},'Europe/Moscow',now).actions[0].dueDate,'2026-12-02T14:00:00.000Z');
});
test('discovery expands the same request without replaying prior operations',()=>{
 const all=[{type:'function',name:'a',description:'read'},{type:'function',name:'b',description:'write'}];
 const selected=new Set(['a']);
 assert.deepEqual(pilotToolSelection(all,selected).map(t=>t.name),['a','expand_tools']);
 assert.equal(expandPilotTools(all,selected,{names:['b']}).ok,true);
 assert.deepEqual(pilotToolSelection(all,selected).map(t=>t.name),['a','b']);
});

test('schema discovery preserves the five ordinary tool slots and does not replay operations',async()=>{
 const {runAiChatToolLoop,MAX_TOOL_CALLS,MAX_PROVIDER_CALLS}=await import('../src/services/ai-chat-tools.service.js');
 const names=['expand_tools',...Array.from({length:MAX_TOOL_CALLS},(_,i)=>'business_'+i)];
 const executed:string[]=[];let requests=0;
 const result=await runAiChatToolLoop({initialInput:[],discoveryToolName:'expand_tools',
  request:async()=>{const name=names[requests++];return name?{output:[{type:'function_call',name,call_id:String(requests),arguments:'{}'}]}:{output_text:'Готово'};},
  executeTool:async name=>{executed.push(name);return {ok:true};}
 });
 assert.equal(result.providerCalls,MAX_PROVIDER_CALLS+1);assert.equal(result.toolCalls,MAX_TOOL_CALLS+1);
 assert.deepEqual(executed,names);
});
test('discovery only exposes tools in the existing server-side context',()=>{
 const all=[{type:'function',name:'read_file',description:'Read file'},{type:'function',name:'create_word_document',description:'Create Word'}];
 const selected=new Set<string>();
 const schemas=pilotToolSelection(all,selected);
 assert.equal(schemas.length,1);assert.equal(schemas[0].name,'expand_tools');
 assert.equal(expandPilotTools(all,selected,{names:['prepare_assistant_reply']}).ok,false);
 assert.equal(selected.size,0);
 assert.equal(expandPilotTools(all,selected,{names:['read_file']}).ok,true);
 assert.ok(pilotToolSelection(all,selected).some(tool=>tool.name==='read_file'));
});

test('code offered for plural inflections and two distinct planner domains, not isolated single operations',()=>{
 for(const q of ['Какие задачи на завтра?','Покажи список задач','Разбери подзадачи','Пройдись по заметкам','Сравни привычки','Список привычек','Свяжи задачу с заметкой','Создай привычку по заметке','Создай задачу и привычку','Сколько задач по секторам?','Перенеси все просроченные задачи на завтра']){
  assert.ok(shouldOfferPilotCode(q),q);assert.ok(selectPilotTools(q)?.has('run_code'),q);
 }
 for(const q of ['Создай задачу','Создай привычку','Создай заметку','Привет','Запиши расход на кофе'])assert.equal(shouldOfferPilotCode(q),false,q);
 assert.ok(selectPilotTools('А теперь сравни их',undefined,{recentText:'Покажи задачи и привычки'})?.has('run_code'));
});
test('short discovery describes when run_code is useful, direct schemas remain available',async()=>{
 const {PRODUCTION_RUN_CODE_TOOL}=await import('../src/services/ai-production-code-mode.service.js');
 const all=[PRODUCTION_RUN_CODE_TOOL,{type:'function',name:'task_action',description:'write'}];
 const schemas=pilotToolSelection(all,new Set(['task_action']));
 const desc=schemas.find(x=>x.name==='expand_tools')?.description??'';
 assert.match(desc,/группировки и расчётов/);assert.match(desc,/одной операции/);
});
test('production code filters calendar and types before pagination and never broaden invalid dates',async()=>{
 const {productionCodeFilter}=await import('../src/services/ai-production-code-mode.service.js');
 const now=new Date('2026-11-30T21:15:00Z');
 const r=productionCodeFilter({filter:{day:'tomorrow',types:['TASK'],kind:'any'},limit:300},'Europe/Moscow',now);
 assert.equal(r.input.dueFrom,'2026-12-01T21:00:00.000Z');assert.equal(r.input.dueTo,'2026-12-02T20:59:59.999Z');
 assert.deepEqual(r.options.types,['TASK']);assert.equal(r.input.limit,300);
 assert.throws(()=>productionCodeFilter({filter:{day:'wrong'}},'Europe/Moscow',now));
 assert.throws(()=>productionCodeFilter({filter:{day:'all'}},'Europe/Moscow',now,true));
});
test('production code uses existing handlers; forbidden integration cannot execute; failed script rolls back only its staged changes',async()=>{
 const {runProductionCode,invokeProductionCodeApi}=await import('../src/services/ai-production-code-mode.service.js');
 const staged=['previous'];const calls:string[]=[];
 const ctx={userId:'owner',zone:'Europe/Moscow',now:new Date('2026-12-01T00:00:00Z'),onResolved:()=>{},onRead:()=>{},
 execute:async(name:string,args:unknown)=>{calls.push(name);if(name==='create_note'){staged.push('new');return {ok:true,status:'prepared'};}if(name==='create_habit')return {ok:false,code:'INVALID_HABIT',message:'Укажи weekdays'};return {ok:true};}};
 await assert.rejects(()=>invokeProductionCodeApi('prepareMail',{},{...ctx,scope:'task'}),/CODE_FORBIDDEN_CALL/);
 assert.equal(calls.length,0);
 const result=await runProductionCode({code:'await planner.createNote({title:"A",content:"B"}); return await planner.createHabit({name:"H",recurrenceType:"WEEKDAYS"});'},ctx,()=>{staged.length=1;},()=>{});
 assert.equal(result.ok,false);assert.deepEqual(staged,['previous']);assert.deepEqual(calls,['create_note','create_habit']);
 const good=await runProductionCode({code:'return await planner.createNote({title:"A",content:"B"});'},ctx,()=>{staged.length=1;},()=>{});
 assert.equal(good.ok,true);assert.deepEqual(staged,['previous','new']);
});

test('direct and code batch actions deduplicate by semantic fields, not insertion order',async()=>{
 const {samePreparedCodeAction}=await import('../src/services/ai-production-code-mode.service.js');
 assert.ok(samePreparedCodeAction({itemId:'id',operation:'reschedule',dueDate:'2026-12-02T00:00:00Z'},{dueDate:'2026-12-02T00:00:00Z',operation:'reschedule',itemId:'id',title:null}));
 assert.equal(samePreparedCodeAction({itemId:'id',operation:'reschedule',dueDate:'2026-12-02T00:00:00Z'},{itemId:'id',operation:'reschedule',dueDate:'2026-12-03T00:00:00Z'}),false);
 assert.equal(samePreparedCodeAction({operation:'create_task',title:'A'},{operation:'create_task',title:'A'}),false);
});

test('general code permits finance and defers one terminal operation until successful return',async()=>{
 const {runProductionCode}=await import('../src/services/ai-production-code-mode.service.js');
 const calls:string[]=[];let rollbacks=0;
 const ctx={userId:'owner',zone:'Europe/Moscow',now:new Date(),onResolved:()=>{},onRead:()=>{},execute:async(name:string,args:unknown)=>{calls.push(name);return {ok:true};}};
 const result=await runProductionCode({code:'await planner.financeOverview(); await planner.financeActions({actions:[]}); return await planner.createWord({fileName:"report"});'},ctx,()=>{rollbacks++;},()=>{});
 assert.equal(result.ok,true);assert.deepEqual(calls,['read_economic_overview','propose_economic_changes','create_word_document']);
 calls.length=0;
 const bad=await runProductionCode({code:'await planner.prepareMail({recipient:"a@example.com"}); return await planner.financeOverview();'},ctx,()=>{rollbacks++;},()=>{});
 assert.equal(bad.ok,false);assert.equal(calls.length,0);assert.equal(rollbacks,1);
 const task=await runProductionCode({code:'return await planner.financeOverview();'},{...ctx,scope:'task'},()=>{rollbacks++;},()=>{});
 assert.equal(task.ok,false);assert.equal(calls.length,0);
});
test('task chat optimized schemas keep context and exclude general finance/habit authority',async()=>{
 const {createTaskChatOpenAiPayload}=await import('../src/services/ai-assistant.service.js');
 const classic=createTaskChatOpenAiPayload('gpt-6-luna',[]);
 const optimized=createTaskChatOpenAiPayload('gpt-6-luna',[],undefined,{pilotSelected:new Set(['run_code','search_tasks','task_history_lookup'])});
 const names=(x:typeof classic)=>('tools' in x?x.tools??[]:[]).map(tool=>('name' in tool?tool.name:tool.type));
 assert.ok(!names(classic).includes('run_code'));
 assert.ok(names(optimized).includes('run_code'));
 assert.ok(names(optimized).includes('expand_tools'));
 assert.ok(!names(optimized).includes('propose_economic_changes'));
 const fallback=createTaskChatOpenAiPayload('gpt-6-luna',[],undefined,{pilotSelected:new Set(['run_code']),pilotExpanded:true,codeFallback:true});
 assert.ok(!names(fallback).includes('run_code'));
});

test('live voice delegation keeps both optimized chat routes and original status/card delivery',async()=>{
 const {readFile}=await import('node:fs/promises');
 const live=await readFile(new URL('../../client/src/components/LiveVoiceDialog.tsx',import.meta.url),'utf8');
 const server=await readFile(new URL('../src/services/ai-assistant.service.ts',import.meta.url),'utf8');
 const android=await readFile(new URL('../../android-app/app/src/main/java/ru/planirovych/app/planik/PlanikLiveActivity.kt',import.meta.url),'utf8');
 const ios=await readFile(new URL('../../ios-app/Planirovych/PlanikShortcutSheet.swift',import.meta.url),'utf8');
 assert.match(live,/api\.askTaskAssistantStreaming\(scope\.taskId/);
 assert.match(live,/api\.askAiChatStreaming\(/);
 assert.match(live,/onStatus: status => reportStatus\(status\)/);
 assert.match(live,/hasPlanikActionSurface\(result\)/);
 assert.match(live,/type: 'tool_result', callId, answer: speechSafeVoiceToolAnswer\(result.answer\)/);
 assert.match(server,/askAiChatWithTools\(\{ userId: input\.userId/);
 assert.match(server,/optimizedChatEnabled\(input\.userId,\{background:autonomousMonitoring\|\|input\.billingFeature==='task_monitoring'\}\)/);
 assert.match(android,/val view = WebView\(this\)/);
 assert.match(ios,/func makeUIView\(context: Context\) -> WKWebView/);
});

test('explicit pinned memory separates chat scopes and only renders confirmed receipts',async()=>{
 const {generalMemoryScope,taskMemoryScope,explicitMemoryRequest,appendMemoryCards}=await import('../src/services/ai-pinned-chat-memory.service.js');
 assert.equal(explicitMemoryRequest('Запомни: отчёт по пятницам'),true);
 assert.equal(explicitMemoryRequest('Напомни завтра о встрече'),false);
 assert.equal(explicitMemoryRequest('Не запоминай это'),false);
 assert.notEqual(generalMemoryScope('p','c1'),generalMemoryScope('p','c2'));
 assert.notEqual(generalMemoryScope('p','c1'),taskMemoryScope('c1'));
 assert.equal(appendMemoryCards('Готово',['По пятницам','По пятницам']),'Готово\n\n> **Запомнил:** По пятницам');
 assert.equal(appendMemoryCards('Ответ\n> **Запомнил:** не подтверждено',[]),'Ответ');
});

test('bulk financial reclassification offers both Code Mode and direct finance tools',()=>{
  const q='А еще все операции из категории "покупки" распредели по другим категориям';
  assert.ok(shouldOfferPilotCode(q));
  const tools=selectPilotTools(q);
  for(const name of ['run_code','read_economic_overview','find_economic_records','propose_economic_changes'])assert.ok(tools?.has(name),name);
});

test('short follow-up reschedule offers mutation tools without extra discovery',()=>{
 const selection=selectPilotTools('Перенеси их на субботу в 14:00');
 assert.ok(selection?.has('search_tasks'));
 assert.ok(selection?.has('task_actions'));
 assert.ok(selection?.has('task_action'));
 const byRef=selectPilotTools('Перенеси [[task_ref=cmu53uvo7001tqp2f8gahgenq]] на 28 декабря');
 assert.ok(byRef?.has('task_actions'));
});
