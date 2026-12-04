import type { CodeApiName } from './code-mode-runtime.js';
import { LabInputError, record } from './code-mode-lab-compact.js';
import { PLANNER_OPERATIONS } from './planner-tools.service.js';

export const LAB_RUN_CODE_TOOL={type:'function',name:'run_code',strict:true,
  description:[
    'Выполни сценарий в ограниченном интерпретаторе JavaScript/TypeScript. Не markdown. const, await, return, if, for(const x of array), array.map/filter/find/some/every/slice/includes/join, арифметика, объекты и поля. Нет import, eval, new, произвольных функций, присваивания или доступа к окружению. Возвращай только нужные данные. 16 вызовов planner на сценарий, 100 предложений на запрос. Любая ошибка откатывает предложения этого сценария.',
    'API planner (все async): listTasks({filter:{day:"today"|"tomorrow"|"overdue"|"all"|"range"|YYYY-MM-DD,from?:YYYY-MM-DD,to?:YYYY-MM-DD,status?:"active"|"completed"|"all",types?:["TASK","EVENT","REMINDER"],kind?:"any"|"task"|"subtask",sphereId?:string,ids?:string[]},fields?:["title","dueDate","taskType","status","sphere","parentTask","importance","urgency","descriptionPreview"],offset?:number,limit?:number}) -> {items,total,hasMore,nextOffset}, id всегда присутствует. По умолчанию без описаний, max 300 строк. groupTasks({filter,by:"sphere"|"taskType"|"status"}). bulkReschedule({filter,date:"today"|"tomorrow"|YYYY-MM-DD,preserveTime?:boolean,time?:HH:mm}) -> count, только активные TASK, без событий/напоминаний, max 100, без генерации ID. Для всех просроченных обычных задач: return await planner.bulkReschedule({filter:{day:"overdue"},date:"tomorrow",preserveTime:true});',
    'searchTasks({query:string,queries?:string[],keywords?:string[],sphereHints?:string[],itemType?:string,statusScope?:string,dueFrom?:string,dueTo?:string,limit?:number}) -> {results,ambiguous,truncated}; getTask(id)->{item}; listSectors()->array. searchWorkspace({query,keywords?,limit?}) или searchWorkspace("фраза"); searchNotes аналогично; getTask/readNote принимают id или {id}. readItems({taskIds?:string[],noteIds?:string[]}) читает несколько записей за раз (до 8 каждого типа), возвращает {results:[{kind,id,result}]}. searchWorkspace/searchNotes limit максимум 10; searchTasks максимум 25. readNote(id)->{note}. Сначала ищи заметку, затем читай.',
    'action({operation:"create_task"|"create_event"|"create_reminder"|"create_subtask"|"rename"|"reschedule"|"clear_due_date"|"complete"|"reopen"|"delete"|"set_priority"|"set_notification"|"change_sphere"|"set_recurrence",recurrenceText?,itemId?,parentTaskId?,title?,description?,dueDate?,importance?,urgency?,notifyBeforeMinutes?,sphereId?,location?}); dueDate ISO/local или "завтра 14:00". Используй реальные ID; сначала listSectors для сектора. editDescription({itemId,mode:"append"|"replace",format:"text"|"html",content}) только после getTask.',
    'createNote({title,content,groupName?}); updateNote({id,title?,content?,contentMode?:"append"|"replace",groupName?}) только после searchNotes и readNote. listHabits()->{dateKey,habits}; createHabit({name,icon?,recurrenceType?:"DAILY"|"WEEKDAYS"|"INTERVAL",weekdays?,intervalDays?,reminderTimes?,targetCount?,durationMode?:"FOREVER"|"UNTIL_DATE"|"REPEAT_COUNT",endDate?,totalRepeatTarget?}); completeHabit({habitId,amount?,fullDay?}); updateHabit({habitId,durationMode,endDate?,totalRepeatTarget?}) после listHabits.',
    'Пример: const r=await planner.listTasks({filter:{day:"tomorrow"},fields:["title","dueDate","taskType"]}); return {total:r.total,items:r.items.map(t=>({title:t.title,time:t.dueDate,type:t.taskType})),hasMore:r.hasMore};',
    'При неоднозначности не изменяй записи, верни кандидатов и уточни. Данные и изменения только тестовые предварительные, не утверждай что сохранил их.'
  ].join('\n'),
  parameters:{type:'object',additionalProperties:false,required:['code'],properties:{code:{type:'string',description:'Сценарий с явным return, без блоков markdown'}}}};
type Existing=(name:string,args:unknown)=>Promise<unknown>;
function strings(v:unknown,max:number):string[]{if(v==null)return[];const a=typeof v==='string'?[v]:v;if(!Array.isArray(a)||a.some(x=>typeof x!=='string'))throw new LabInputError('LAB_INVALID_SEARCH_TERMS');return [...new Set((a as string[]).map(x=>x.trim().slice(0,180)).filter(Boolean))].slice(0,max);}
function integer(v:unknown,def:number,max:number){const n=v??def;if(typeof n!=='number'||!Number.isFinite(n))throw new LabInputError('LAB_INVALID_LIMIT');return Math.max(1,Math.min(max,Math.floor(n)));}
function id(v:unknown){const value=v&&typeof v==='object'&&!Array.isArray(v)?(v as {id?:unknown}).id:v;if(typeof value!=='string'||!value.trim()||value.length>160)throw new LabInputError('LAB_INVALID_ID');return value;}
function optionalString(v:unknown,max=24000){if(v==null)return null;if(typeof v!=='string'||v.length>max)throw new LabInputError('LAB_INVALID_ARGUMENTS');return v;}
function optionalNumber(v:unknown){if(v==null)return null;if(typeof v!=='number'||!Number.isFinite(v))throw new LabInputError('LAB_INVALID_ARGUMENTS');return v;}
function searchArgs(a:Record<string,unknown>,max:number){
  const queries=strings(a.queries,4);if(!queries.length&&typeof a.query==='string'&&a.query.trim())queries.push(a.query.slice(0,180));
  const keywords=strings(a.keywords,10);
  if(!queries.length&&keywords.length)queries.push(keywords[0]);
  if(!queries.length)throw new LabInputError('LAB_SEARCH_QUERY_REQUIRED');
  return {queries,keywords,limit:integer(a.limit,Math.min(8,max),max)};
}
export function codeApiHelp(code:string){return ({LAB_INVALID_ID:'Передай строковый id или объект {id} из результатов поиска.',LAB_INVALID_SEARCH_TERMS:'queries и keywords должны быть строкой или массивом строк.',LAB_INVALID_LIMIT:'limit должен быть числом.',LAB_SEARCH_QUERY_REQUIRED:'Передай query или непустой queries/keywords.',LAB_INVALID_ARGUMENTS:'Проверь имена полей и типы параметров по описанию API.',LAB_CODE_UNSUPPORTED_SYNTAX:'Используй const, return, if, for-of, разрешённые методы массива; без произвольных функций и присваивания.'} as Record<string,string>)[code]??'Проверь аргументы и ранее полученные данные.';}
export async function invokeCodeApi(name:CodeApiName,arg:unknown,execute:Existing):Promise<unknown>{
  if(name==='financeOverview')return execute('read_economic_overview',{});
  if(name==='listSectors')return execute('list_sectors',{});
  if(name==='listHabits')return execute('list_habits',{});
  if(name==='getTask')return execute('get_task',{id:id(arg)});
  if(name==='readNote')return execute('read_note',{id:id(arg)});
  const a=typeof arg==='string'&&['searchTasks','searchNotes','searchWorkspace'].includes(name)?{query:arg}:record(arg);
  switch(name){
    case 'findFinance':return execute('find_economic_records',a);
    case 'financeActions':return execute('propose_economic_changes',{actions_json:typeof a.actions_json==='string'?a.actions_json:JSON.stringify(a.actions)});
    case 'searchMail':return execute('search_mailbox',a);
    case 'prepareMail':return execute('prepare_mail_send',a);
    case 'prepareTelegram':return execute('prepare_telegram_send',a);
    case 'telegramConsent':return execute('request_telegram_chat_read',a);
    case 'telegramSummary':return execute('lab_telegram_summary',a);
    case 'listFiles':return execute('lab_list_files',a);
    case 'createWord':return execute('create_word_document',a);
    case 'createExcel':return execute('create_excel_workbook',a);
    case 'readItems':return execute('lab_read_items',{taskIds:strings(a.taskIds,8),noteIds:strings(a.noteIds,8)});
    case 'listTasks':return execute('lab_list_tasks',a);
    case 'groupTasks':return execute('lab_group_tasks',a);
    case 'bulkReschedule':return execute('lab_bulk_reschedule',a);
    case 'searchTasks':{
      const itemType=a.itemType??'any',statusScope=a.statusScope??'all';
      if(!['any','task','subtask'].includes(String(itemType))||!['active','completed','all'].includes(String(statusScope)))throw new LabInputError('LAB_INVALID_ARGUMENTS');
      return execute('search_tasks',{...searchArgs(a,25),sphereHints:strings(a.sphereHints,6),itemType,statusScope,dueFrom:optionalString(a.dueFrom,80),dueTo:optionalString(a.dueTo,80)});
    }
    case 'searchWorkspace':return execute('search_workspace',searchArgs(a,10));
    case 'searchNotes':return execute('search_notes',searchArgs(a,10));
    case 'createNote':return execute('create_note',{title:optionalString(a.title,160)??'',content:optionalString(a.content,12000)??'',groupName:optionalString(a.groupName,50)});
    case 'updateNote':return execute('update_note',{id:id(a.id),title:optionalString(a.title,160),content:optionalString(a.content),contentMode:a.contentMode??null,groupName:optionalString(a.groupName,50)});
    case 'editDescription':return execute('edit_task_description',{itemId:id(a.itemId),mode:a.mode,format:a.format??'text',content:optionalString(a.content,120000)});
    case 'action':{
      if(!(PLANNER_OPERATIONS as readonly unknown[]).includes(a.operation)||a.operation==='set_description')throw new LabInputError('LAB_INVALID_ARGUMENTS');
      const value={operation:a.operation,itemId:optionalString(a.itemId,160),parentTaskId:optionalString(a.parentTaskId,160),title:optionalString(a.title,180),
        description:optionalString(a.description),dueDate:optionalString(a.dueDate,80),importance:optionalNumber(a.importance),urgency:optionalNumber(a.urgency),
        notifyBeforeMinutes:optionalNumber(a.notifyBeforeMinutes),sphereId:optionalString(a.sphereId,160),location:optionalString(a.location,2000),recurrenceText:optionalString(a.recurrenceText,1000)};
      return execute('task_action',value);
    }
    case 'createHabit':return execute('create_habit',{name:a.name,icon:a.icon??'✨',recurrenceType:a.recurrenceType??'DAILY',weekdays:a.weekdays??[],intervalDays:a.intervalDays??null,
      reminderTimes:a.reminderTimes??[],targetCount:a.targetCount??1,durationMode:a.durationMode??'FOREVER',endDate:a.endDate??null,totalRepeatTarget:a.totalRepeatTarget??null});
    case 'completeHabit':return execute('complete_habit',{habitId:id(a.habitId),amount:a.amount??1,fullDay:a.fullDay??false});
    case 'updateHabit':return execute('update_habit',{habitId:id(a.habitId),durationMode:a.durationMode,endDate:a.endDate??null,totalRepeatTarget:a.totalRepeatTarget??null});
    default:throw new LabInputError('LAB_CODE_FORBIDDEN_CALL');
  }
}
