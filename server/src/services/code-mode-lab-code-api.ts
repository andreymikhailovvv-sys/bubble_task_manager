import type { CodeApiName } from './code-mode-runtime.js';
import { LabInputError, record } from './code-mode-lab-compact.js';
import { PLANNER_OPERATIONS } from './planner-tools.service.js';

export const LAB_RUN_CODE_TOOL={type:'function',name:'run_code',strict:true,
  description:[
    'Выполни сценарий в ограниченном интерпретаторе JavaScript/TypeScript. Не markdown. const, await, return, if, for(const x of array), array.map/filter/find/some/every/slice/includes/join, арифметика, объекты и поля. Нет import, eval, new, произвольных функций, присваивания или доступа к окружению. Возвращай только нужные данные. 16 вызовов planner на сценарий, 100 предложений на запрос. Любая ошибка откатывает предложения этого сценария.',
    'API planner (все async): listTasks({filter:{day:"today"|"tomorrow"|"overdue"|"all"|"range"|YYYY-MM-DD,from?:YYYY-MM-DD,to?:YYYY-MM-DD,status?:"active"|"completed"|"all",types?:["TASK","EVENT","REMINDER"],kind?:"any"|"task"|"subtask",sphereId?:string,ids?:string[]},fields?:["title","dueDate","taskType","status","sphere","parentTask","importance","urgency","descriptionPreview"],offset?:number,limit?:number}) -> {items,total,hasMore,nextOffset}, id всегда присутствует. По умолчанию без описаний, max 300 строк. groupTasks({filter,by:"sphere"|"taskType"|"status"}). bulkReschedule({filter,date:"today"|"tomorrow"|YYYY-MM-DD,preserveTime?:boolean,time?:HH:mm}) -> count, только активные TASK, без событий/напоминаний, max 100, без генерации ID. Для всех просроченных обычных задач: return await planner.bulkReschedule({filter:{day:"overdue"},date:"tomorrow",preserveTime:true});',
    'searchTasks({query:string,queries?:string[],keywords?:string[],sphereHints?:string[],itemType?:string,statusScope?:string,dueFrom?:string,dueTo?:string,limit?:number}) -> {results,ambiguous,truncated}; getTask(id)->{item}; listSectors()->array. searchWorkspace({query,keywords?,limit?}); searchNotes({query,keywords?,limit?}); readNote(id)->{note}. Сначала ищи заметку, затем читай.',
    'action({operation:"create_task"|"create_event"|"create_reminder"|"create_subtask"|"rename"|"reschedule"|"clear_due_date"|"complete"|"reopen"|"delete"|"set_priority"|"set_notification"|"change_sphere",itemId?,parentTaskId?,title?,description?,dueDate?,importance?,urgency?,notifyBeforeMinutes?,sphereId?,location?}); dueDate ISO/local или "завтра 14:00". Используй реальные ID; сначала listSectors для сектора. editDescription({itemId,mode:"append"|"replace",format:"text"|"html",content}) только после getTask.',
    'createNote({title,content,groupName?}); updateNote({id,title?,content?,contentMode?:"append"|"replace",groupName?}) только после searchNotes и readNote. listHabits()->{dateKey,habits}; createHabit({name,icon?,recurrenceType?:"DAILY"|"WEEKDAYS"|"INTERVAL",weekdays?,intervalDays?,reminderTimes?,targetCount?,durationMode?:"FOREVER"|"UNTIL_DATE"|"REPEAT_COUNT",endDate?,totalRepeatTarget?}); completeHabit({habitId,amount?,fullDay?}); updateHabit({habitId,durationMode,endDate?,totalRepeatTarget?}) после listHabits.',
    'Пример: const r=await planner.listTasks({filter:{day:"tomorrow"},fields:["title","dueDate","taskType"]}); return {total:r.total,items:r.items.map(t=>({title:t.title,time:t.dueDate,type:t.taskType})),hasMore:r.hasMore};',
    'При неоднозначности не изменяй записи, верни кандидатов и уточни. Данные и изменения только тестовые предварительные, не утверждай что сохранил их.'
  ].join('\n'),
  parameters:{type:'object',additionalProperties:false,required:['code'],properties:{code:{type:'string',description:'Сценарий с явным return, без блоков markdown'}}}};
type Existing=(name:string,args:unknown)=>Promise<unknown>;
function strings(v:unknown,max:number):string[]{if(v==null)return[];if(!Array.isArray(v)||v.length>max||v.some(x=>typeof x!=='string'||x.length>180))throw new LabInputError('LAB_INVALID_ARGUMENTS');return v as string[];}
function integer(v:unknown,def:number,max:number){const n=v??def;if(typeof n!=='number'||!Number.isInteger(n)||n<1||n>max)throw new LabInputError('LAB_INVALID_ARGUMENTS');return n;}
function id(v:unknown){if(typeof v!=='string'||!v.trim()||v.length>160)throw new LabInputError('LAB_INVALID_ARGUMENTS');return v;}
function optionalString(v:unknown,max=24000){if(v==null)return null;if(typeof v!=='string'||v.length>max)throw new LabInputError('LAB_INVALID_ARGUMENTS');return v;}
function optionalNumber(v:unknown){if(v==null)return null;if(typeof v!=='number'||!Number.isFinite(v))throw new LabInputError('LAB_INVALID_ARGUMENTS');return v;}
function searchArgs(a:Record<string,unknown>,max:number){
  const queries=strings(a.queries,4);if(!queries.length&&typeof a.query==='string'&&a.query.trim())queries.push(a.query.slice(0,180));
  const keywords=strings(a.keywords,10);
  if(!queries.length&&!keywords.length)throw new LabInputError('LAB_INVALID_ARGUMENTS');
  return {queries,keywords,limit:integer(a.limit,Math.min(12,max),max)};
}
export async function invokeCodeApi(name:CodeApiName,arg:unknown,execute:Existing):Promise<unknown>{
  if(name==='listSectors')return execute('list_sectors',{});
  if(name==='listHabits')return execute('list_habits',{});
  if(name==='getTask')return execute('get_task',{id:id(arg)});
  if(name==='readNote')return execute('read_note',{id:id(arg)});
  const a=record(arg);
  switch(name){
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
        notifyBeforeMinutes:optionalNumber(a.notifyBeforeMinutes),sphereId:optionalString(a.sphereId,160),location:optionalString(a.location,2000)};
      return execute('task_action',value);
    }
    case 'createHabit':return execute('create_habit',{name:a.name,icon:a.icon??'✨',recurrenceType:a.recurrenceType??'DAILY',weekdays:a.weekdays??[],intervalDays:a.intervalDays??null,
      reminderTimes:a.reminderTimes??[],targetCount:a.targetCount??1,durationMode:a.durationMode??'FOREVER',endDate:a.endDate??null,totalRepeatTarget:a.totalRepeatTarget??null});
    case 'completeHabit':return execute('complete_habit',{habitId:id(a.habitId),amount:a.amount??1,fullDay:a.fullDay??false});
    case 'updateHabit':return execute('update_habit',{habitId:id(a.habitId),durationMode:a.durationMode,endDate:a.endDate??null,totalRepeatTarget:a.totalRepeatTarget??null});
    default:throw new LabInputError('LAB_CODE_FORBIDDEN_CALL');
  }
}
