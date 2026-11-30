import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { snapshotReaders, type LabSnapshot, type SnapshotTask } from '../src/services/code-mode-lab-snapshot.js';
import { compactLabList, groupLabTasks, buildLabBulkReschedule, LabInputError } from '../src/services/code-mode-lab-compact.js';
import { interpretLabCode, CodeRuntimeError } from '../src/services/code-mode-runtime.js';
import { invokeCodeApi } from '../src/services/code-mode-lab-code-api.js';
import { askAiChatWithTools } from '../src/services/ai-chat-tools.service.js';
import { assessLabPreview, broadOverdueIntent, labHybridRoute } from '../src/services/code-mode-lab-quality.js';
import { createLabExtraAdapter, type LabExtras } from '../src/services/code-mode-lab-extras.js';
import { runAiChatToolLoop } from '../src/services/ai-chat-tools.service.js';
import { optimizedInitialTools, optimizedLabTools } from '../src/services/code-mode-lab.service.js';

const makeTask=(id:string,due:string|null,type='TASK',status='TODO',parentTaskId:string|null=null):SnapshotTask=>({
  id,title:'Task '+id,description:'LONG '.repeat(500),taskType:type,status,dueDate:due?new Date(due):null,
  createdAt:new Date('2026-01-01T00:00:00Z'),updatedAt:new Date('2026-11-29T00:00:00Z'),parentTaskId,
  parentTask:parentTaskId?{id:parentTaskId,title:'Parent',sphere:{id:'work',name:'Работа'}}:null,
  sphere:parentTaskId?null:{id:'work',name:'Работа'},importance:3,urgency:3,notifyBeforeMinutes:null,location:null
});
const snapshot=():LabSnapshot=>({id:'snap',userId:'owner',now:new Date('2026-11-30T18:00:00Z'),timeZone:'Europe/Moscow',
  tasks:[makeTask('late','2026-11-29T11:00:00Z'),makeTask('sub','2026-11-29T12:00:00Z','TASK','TODO','late'),
    makeTask('event','2026-11-29T13:00:00Z','EVENT'),makeTask('reminder','2026-11-29T14:00:00Z','REMINDER'),
    makeTask('done','2026-11-29T15:00:00Z','TASK','DONE'),makeTask('tomorrow','2026-11-30T21:00:00Z'),
    makeTask('last','2026-12-01T20:59:59Z'),makeTask('after','2026-12-01T21:00:00Z'),makeTask('undated',null)],
  notes:[{id:'note',title:'Протокол встречи',content:'<p>Старое время 17:00</p>',updatedAt:new Date('2026-11-29T00:00:00Z'),group:null}],
  spheres:[{id:'work',name:'Работа'}],habits:[{id:'habit',name:'Чтение',icon:'📚',recurrenceType:'DAILY',weekdays:[],intervalDays:null,targetCount:2,
    todayCompleted:1,completedTotal:10,durationMode:'FOREVER',endDate:null,totalRepeatTarget:null,reminderTimes:[],updatedAt:'2026-11-29T00:00:00Z'}]});
test('frozen real-data adapter is owner-scoped and retains old list/search pagination shape',async()=>{
  const s=snapshot(),r=snapshotReaders(s);
  await assert.rejects(()=>r.planner.getItem('other','late'),/LAB_SNAPSHOT_OWNER/);
  const list=await r.planner.list('owner',{itemType:'any',statusScope:'active',dueFrom:null,dueTo:'2026-11-30T18:00:00Z',sphereId:null,offset:0,limit:2});
  assert.equal(list.total,4);assert.equal(list.hasMore,true);assert.equal(list.nextOffset,2);
  assert.equal(list.items[0].descriptionPreview.length,400);
  const item=await r.planner.getItem('owner','late');assert.equal(item?.subtasks[0].id,'sub');
  const found=await r.notes.search('owner',{queries:['Протокол'],keywords:[],limit:8});
  assert.equal(found.results[0].id,'note');
  assert.match((await r.notes.read('owner','note'))!.content,/17:00/);
});
test('compact local calendar filtering includes exactly tomorrow, projects fields and groups on server',()=>{
  const s=snapshot();
  const result=compactLabList(s,{filter:{day:'tomorrow',types:['TASK']},fields:['title','dueDate']});
  assert.deepEqual(result.items.map(x=>x.id),['tomorrow','last']);
  assert.deepEqual(Object.keys(result.items[0]),['id','title','dueDate']);
  assert.equal(result.hasMore,false);
  assert.deepEqual(groupLabTasks(s,{filter:{day:'overdue',types:['TASK']},by:'sphere'}),{ok:true,total:2,groups:[{key:'Работа',count:2}]});
});
test('bulk reschedule excludes events/reminders/done, preserves local clock, validates bounds',()=>{
  const s=snapshot(),result=buildLabBulkReschedule(s,{filter:{day:'overdue'},date:'tomorrow',preserveTime:true});
  assert.deepEqual(result.actions.map(a=>[a.itemId,a.dueDate]),[['late','2026-12-01T11:00:00.000Z'],['sub','2026-12-01T12:00:00.000Z']]);
  assert.throws(()=>buildLabBulkReschedule(s,{filter:{day:'overdue',types:['EVENT']},date:'tomorrow'}),/LAB_BULK_TASKS_ONLY/);
  assert.throws(()=>buildLabBulkReschedule(s,{filter:{},date:'tomorrow'}),/LAB_BULK_FILTER_REQUIRED/);
  assert.throws(()=>buildLabBulkReschedule(s,{filter:{ids:['foreign']},date:'tomorrow'}),/ITEM_NOT_RESOLVED/);
  assert.throws(()=>buildLabBulkReschedule(s,{filter:{ids:['event']},date:'tomorrow'}),/LAB_BULK_TASKS_ONLY/);
  s.tasks=Array.from({length:101},(_,i)=>makeTask('late'+i,'2026-11-29T11:00:00Z'));
  assert.throws(()=>buildLabBulkReschedule(s,{filter:{day:'overdue'},date:'tomorrow'}),/LAB_BATCH_LIMIT/);
});
test('bulk rejects nonexistent local time at DST transition instead of silently shifting',()=>{
  const s=snapshot();s.timeZone='Europe/Warsaw';s.now=new Date('2026-03-28T15:00:00Z');
  s.tasks=[makeTask('late','2026-03-27T01:30:00Z')]; // 02:30 local; 29 March 02:30 does not exist
  assert.throws(()=>buildLabBulkReschedule(s,{filter:{day:'overdue'},date:'tomorrow',preserveTime:true}),/LAB_INVALID_LOCAL_TIME/);
});
test('interpreter runs a bounded scenario with JSON projection, no full rows in returned data',async()=>{
  const calls:string[]=[];
  const result=await interpretLabCode('const r=await planner.listTasks({filter:{day:"overdue"}}); const tasks=r.items.filter(t=>t.taskType==="TASK"); return {count:tasks.length,titles:tasks.map(t=>t.title),ok:tasks.length>0};',
    async(name,arg)=>{calls.push(name);assert.deepEqual(arg,{filter:{day:'overdue'}});return {items:[{title:'One',taskType:'TASK',secret:'hidden'},{title:'Event',taskType:'EVENT'}]};});
  assert.deepEqual(result,{count:1,titles:['One'],ok:true});assert.deepEqual(calls,['listTasks']);
});
test('interpreter rejects ambient capabilities, prototype traversal, arbitrary calls, unbounded syntax and RPC in callbacks',async()=>{
  for(const source of [
    'return process.env;', 'return globalThis;', 'return require("fs");', 'return eval("1+1");',
    'return planner.constructor("return process")();','const x={a:1}; return x["__proto__"];',
    'import fs from "node:fs"; return fs;', 'while(true) {} return 0;', 'return [1].map(x=>planner.listTasks({}));',
    'const x=1; x=2; return x;', 'return new Date();','return planner.run_code({});'
  ])await assert.rejects(()=>interpretLabCode(source,async()=>assert.fail('forbidden RPC')),CodeRuntimeError,source);
});
test('compiled worker executes only whitelisted RPC and can return bounded result',{skip:!existsSync(new URL('../dist/services/code-mode-runtime.js',import.meta.url))},async()=>{
  const {executeLabCode}=await import('../dist/services/code-mode-runtime.js');
  const result=await executeLabCode('const r=await planner.listTasks({filter:{day:"tomorrow"}}); return r.total;',async(name:unknown,arg:unknown)=>{
    assert.equal(name,'listTasks');assert.deepEqual(arg,{filter:{day:'tomorrow'}});return {total:19};});
  assert.equal(result,19);
  await assert.rejects(()=>executeLabCode('return process.env;',async()=>assert.fail()),/LAB_CODE_UNKNOWN_VARIABLE/);
});
test('optimized mode selects useful tools without an extra model routing request',()=>{
  const selected=optimizedInitialTools('Перенеси все просроченные задачи на завтра. События и напоминания не переноси.');
  const names=optimizedLabTools(selected).map(t=>t.name);
  assert.ok(names.includes('lab_bulk_reschedule'));assert.ok(names.includes('lab_list_tasks'));
  assert.ok(!names.includes('list_tasks'));assert.ok(!names.includes('generate_image'));assert.ok(names.includes('discover_tools'));
});
test('actual general loop supports code rollback and snapshot habits without persistence or a live DB lookup',async()=>{
  const s=snapshot(),readers=snapshotReaders(s),seen:Array<{name:string;status:unknown}>=[];let preview:unknown[]=[];
  const result=await askAiChatWithTools({userId:'owner',model:'gpt-6.1-terra',messages:[],userTimeZone:s.timeZone,apiKey:'invalid',actionRequestId:'pr2-test',
    lab:{...readers,habits:s.habits,now:s.now,
      async request(_payload,round){
        const code=round===1?'await planner.action({operation:"create_task",title:"rollback"}); return process.env;':
          round===2?'const r=await planner.bulkReschedule({filter:{day:"overdue"},date:"tomorrow"}); return r;':
          'const h=await planner.listHabits(); return await planner.completeHabit({habitId:h.habits[0].id,fullDay:true});';
        return round<=3?{output:[{type:'function_call',name:'run_code',call_id:'call-'+round,arguments:JSON.stringify({code})}]}:{output_text:'Предложения готовы',output:[]};
      },
      discover:()=>({ok:false}),onPreview:a=>{preview=a;},onToolResult:(name,_ms,result)=>{seen.push({name,status:(result as {code?:unknown;status?:unknown}|null)?.code??(result as {status?:unknown}|null)?.status});},
      async execute(name,value,existing){
        if(name==='lab_bulk_reschedule'){
          const batch=buildLabBulkReschedule(s,value);return existing('task_actions',batch);
        }
        try{const answer=await interpretLabCode((value as {code:string}).code,async (method,arg)=>{
          const r=await invokeCodeApi(method,arg,existing);if((r as {ok?:unknown}|null)?.ok===false)throw new Error('nested failure');return r;
        });return {ok:true,result:answer};}
        catch(e){return {ok:false,code:e instanceof CodeRuntimeError?e.code:'ERROR'};}
      }
    }
  });
  assert.equal(result.taskProposal,null);assert.equal(result.taskDataChanged,false);assert.equal(result.billing.creditsSpentMilli,0);
  assert.equal(preview.length,3);assert.ok(!preview.some(x=>(x as {title?:string}).title==='rollback'));
  assert.deepEqual(preview.map(x=>(x as {operation:string}).operation),['reschedule','reschedule','complete_habit']);
  assert.ok(seen.some(x=>x.name==='run_code'&&x.status==='LAB_CODE_UNKNOWN_VARIABLE'));
});

test('soft coverage uses actual overdue snapshot, not count from classic, and ignores qualified requests',()=>{
  const s=snapshot(),prompt='Перенеси все просроченные задачи на завтра. События и напоминания не переноси. Сохрани время.';
  assert.equal(broadOverdueIntent(prompt),true);
  const a=assessLabPreview(s,prompt,[{operation:'reschedule',itemId:'late',dueDate:'2026-12-01T11:00:00Z'}]);
  assert.equal(a.expectedCount,2);assert.equal(a.missingCount,1);assert.equal(a.matchedCount,1);assert.equal(a.needsReview,true);
  assert.deepEqual(a.missing.map(x=>x.id),['sub']);
  assert.equal(assessLabPreview(s,'Перенеси все просроченные задачи проекта А на завтра.',[]).reference,'not_inferred');
  assert.equal(assessLabPreview(s,'Покажи все просроченные задачи',[]).needsReview,false);
  const b=assessLabPreview(s,prompt,[{itemId:'late',operation:'reschedule',dueDate:'2026-12-01T11:00:00.000Z',title:null}]);
  assert.deepEqual(a.targetFingerprints,b.targetFingerprints);assert.deepEqual(a.actionFingerprints,b.actionFingerprints);
  assert.notDeepEqual(a.actionFingerprints,assessLabPreview(s,prompt,[{operation:'reschedule',itemId:'late',dueDate:'2026-12-02T11:00:00Z'}]).actionFingerprints);
  assert.notDeepEqual(a.targetFingerprints,assessLabPreview(snapshot(),prompt,[{operation:'reschedule',itemId:'late',dueDate:'2026-12-01T11:00:00Z'}]).targetFingerprints);
});
test('hybrid avoids paying for a router, selects code for aggregation and optimized for ordinary lookup/mutation',()=>{
  assert.equal(labHybridRoute('Сгруппируй просроченные задачи по секторам'),'code');
  assert.equal(labHybridRoute('Перенеси все просроченные задачи на завтра.'),'optimized');
  assert.equal(labHybridRoute('Найди информацию о публикации в заметках'),'optimized');
});
test('discovery no longer advertises schemas already selected; note drafting intent selects create_note',()=>{
  const chosen=optimizedInitialTools('Подготовь заметку со списком задач на завтра.');
  assert.ok(chosen.has('create_note'));
  const tools=optimizedLabTools(chosen);
  const discovery=tools.find(t=>t.name==='discover_tools') as {parameters:{properties:{names:{items:{enum:string[]}}}}};
  assert.ok(!discovery.parameters.properties.names.items.enum.includes('create_note'));
});
test('script API accepts common shorthand for read/search and clamps excessive search limit',async()=>{
  const calls:unknown[]=[];
  const execute=async(n:string,a:unknown)=>{calls.push([n,a]);return {ok:true};};
  await invokeCodeApi('getTask',{id:'task'},execute);
  await invokeCodeApi('searchNotes','hello',execute);
  await invokeCodeApi('searchWorkspace',{query:'hello',keywords:'world',limit:50},execute);
  assert.deepEqual(calls,[['get_task',{id:'task'}],['search_notes',{queries:['hello'],keywords:[],limit:8}],['search_workspace',{queries:['hello'],keywords:['world'],limit:10}]]);
});
test('review can request a corrective round without replacing or rejecting the earlier result',async()=>{
  let request=0,review=0;
  const result=await runAiChatToolLoop({initialInput:[],request:async()=>({output_text:++request===1?'partial':'corrected',output:[]}),
    executeTool:async()=>({ok:true}),reviewAnswer:()=>++review===1?'Check the remaining records':null});
  assert.equal(result.answer,'corrected');assert.equal(result.providerCalls,2);
});

test('optional integration adapter uses frozen data and produces only previews; checkpoint rolls back',async()=>{
  const data:LabExtras={finance:{currency:'RUB',minorUnit:'kopecks',accounts:[{id:'a',name:'Test',balanceMinor:'10000'}],categories:[],availableCategories:[] as unknown as LabExtras['finance']['availableCategories'],operations:[],debts:[],loans:[],truncated:false},
    mail:[],mailboxes:[{email:'owner@example.test'}],mailTruncated:false,telegram:[],telegramTruncated:false,files:[],filesTruncated:false};
  const a=createLabExtraAdapter(data);
  assert.equal((await a.execute('read_economic_overview',{}) as {ok:boolean}).ok,true);
  const rollback=a.checkpoint();
  const draft=await a.execute('prepare_mail_send',{account:'owner@example.test',recipient:'recipient@example.test',subject:'Test',text:'Preview only'});
  assert.equal((draft as {ok:boolean}).ok,true);assert.equal(a.previews.length,1);
  rollback();assert.equal(a.previews.length,0);
  assert.equal((await a.execute('create_word_document',{fileName:'Test.docx',title:'Test',blocks:[{type:'paragraph',text:'Preview',level:null,items:null,rows:null}]}) as {ok:boolean}).ok,true);
  assert.equal(a.previews[0].operation,'word_preview');
  assert.equal((await a.execute('read_file',{fileId:'anything'}) as {ok:boolean}).ok,false);
  assert.equal((await a.execute('send_mail',{}) as {ok:boolean}).ok,false);
});
test('integration schemas require explicit opt-in and hybrid uses the same optional adapter',()=>{
  const q='Покажи счета и балансы в Экономыче';
  assert.ok(!optimizedLabTools(optimizedInitialTools(q)).some(t=>t.name==='read_economic_overview'));
  assert.ok(optimizedLabTools(optimizedInitialTools(q,true),true).some(t=>t.name==='read_economic_overview'));
});

test('lab date-only filters use full local calendar day, including final millisecond',async()=>{
  const {labDateBound}=await import('../src/services/code-mode-lab-read-quality.js');
  const now=new Date('2026-11-30T20:00:00Z');
  assert.equal(new Date(labDateBound('2026-12-01','Europe/Moscow',now,false)!).toISOString(),'2026-11-30T21:00:00.000Z');
  assert.equal(new Date(labDateBound('tomorrow','Europe/Moscow',now,true)!).toISOString(),'2026-12-01T20:59:59.999Z');
  assert.throws(()=>labDateBound('2026-02-31','Europe/Moscow',now,false),/LAB_INVALID_DATE_FILTER/);
});
test('lab title concepts rank publication task above accidental substring and boilerplate matches',async()=>{
  const {labSearchScore}=await import('../src/services/code-mode-lab-read-quality.js');
  const input={queries:['публикация приложения','Google Play App Store'],keywords:['публикация','релиз','стор']};
  assert.ok(labSearchScore('Загрузить приложение в Play Market','','Планировыч',input)>labSearchScore('Выяснить подробности спецпроекта','Пресс-релиз, публикация в Google Play, история','',input));
});
test('lab habit summary separates scheduled goals from repeat counts',async()=>{
  const {summarizeLabHabits}=await import('../src/services/code-mode-lab-read-quality.js');
  const base={id:'a',name:'A',icon:'',recurrenceType:'DAILY',weekdays:[],intervalDays:null,targetCount:3,todayCompleted:3,completedTotal:4,durationMode:'FOREVER',endDate:null,totalRepeatTarget:null,reminderTimes:[],updatedAt:'2026-11-30T00:00:00Z'};
  const r=summarizeLabHabits([{...base,scheduledToday:true},{...base,id:'b',targetCount:1,todayCompleted:0,scheduledToday:false}]);
  assert.equal(r.scheduledHabitCount,1);assert.equal(r.scheduledCompletedHabitCount,1);assert.equal(r.scheduledTargetRepeats,3);
});
