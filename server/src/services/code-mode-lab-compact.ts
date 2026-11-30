import type { LabSnapshot, SnapshotTask } from './code-mode-lab-snapshot.js';
import { orderedTasks } from './code-mode-lab-snapshot.js';
import { normalizePlannerDueDate } from './planner-due-date.service.js';
import { aiHabitDateKey } from './ai-create-habit.service.js';
import type { PlannerBatchActionInput } from './planner-tools.service.js';
const types = ['TASK','EVENT','REMINDER'] as const;
const fields = ['id','title','dueDate','status','taskType','sphere','parentTask','importance','urgency','descriptionPreview'] as const;
const defaults = ['id','title','dueDate','taskType','sphere','parentTask'];
const strOrNull = {type:['string','null']};
const filterSchema = {type:'object',additionalProperties:false,required:['day','from','to','status','types','kind','sphereId','ids'],properties:{
  day:{type:'string',description:'today, tomorrow, overdue, all, range, либо YYYY-MM-DD; календарь пользователя'},
  from:{...strOrNull,description:'YYYY-MM-DD, первый день range'},to:{...strOrNull,description:'YYYY-MM-DD, последний день range включительно'},
  status:{type:'string',enum:['active','completed','all']},
  types:{type:'array',items:{type:'string',enum:types},description:'[] = все типы при чтении, только TASK при массовом переносе'},
  kind:{type:'string',enum:['any','task','subtask']},sphereId:strOrNull,
  ids:{type:'array',items:{type:'string'},description:'[] = без ограничения по ID'}
}};
export const LAB_COMPACT_LIST_TOOL={type:'function',name:'lab_list_tasks',strict:true,
  description:'Получить список по точным календарным датам и типам; фильтр и проекция на сервере. Для задач на завтра day=tomorrow, для просрочки day=overdue. fields=[]: id, title, dueDate, taskType, sphere, parentTask; описание только по необходимости. hasMore требует пагинации.',
  parameters:{type:'object',additionalProperties:false,required:['filter','fields','offset','limit'],properties:{filter:filterSchema,
    fields:{type:'array',items:{type:'string',enum:fields}},offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:300}}}};
export const LAB_BULK_RESCHEDULE_TOOL={type:'function',name:'lab_bulk_reschedule',strict:true,
  description:'ПРЕДПОЧТИТЕЛЬНЫЙ инструмент для переноса всех задач по фильтру: не нужно предварительно получать список или генерировать ID. Подготовить массовый перенос обычных задач и подзадач без генерации ID и отдельных операций. ТОЛЬКО TASK; события и напоминания исключены. Только active. filter.day=overdue для просрочки. date=today/tomorrow/YYYY-MM-DD. preserveTime=true сохраняет локальное время, false ставит конец дня, time=HH:mm переопределяет время. Не более 100 изменений, ничего не сохраняется.',
  parameters:{type:'object',additionalProperties:false,required:['filter','date','preserveTime','time'],properties:{filter:filterSchema,date:{type:'string'},preserveTime:{type:'boolean'},time:strOrNull}}};
export const LAB_GROUP_TASKS_TOOL={type:'function',name:'lab_group_tasks',strict:true,
  description:'Посчитать записи по секторам, типам или статусу на сервере без передачи всех записей.',
  parameters:{type:'object',additionalProperties:false,required:['filter','by'],properties:{filter:filterSchema,by:{type:'string',enum:['sphere','taskType','status']}}}};
export const LAB_COMPACT_TOOLS=[LAB_COMPACT_LIST_TOOL,LAB_BULK_RESCHEDULE_TOOL,LAB_GROUP_TASKS_TOOL];
export class LabInputError extends Error {constructor(public readonly code:string){super(code);}}
const bad=()=>{throw new LabInputError('LAB_INVALID_ARGUMENTS');};
export function record(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new LabInputError('LAB_INVALID_ARGUMENTS');return value as Record<string,unknown>;}
const validDay=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const nextDay=(day:string)=>new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString().slice(0,10);
function localDay(value:unknown,s:LabSnapshot){if(value==='today')return aiHabitDateKey(s.now,s.timeZone);if(value==='tomorrow')return nextDay(aiHabitDateKey(s.now,s.timeZone));if(validDay(value))return value;throw new LabInputError('LAB_INVALID_DATE');}
function localIso(day:string,time:string,s:LabSnapshot){
  const v=normalizePlannerDueDate(day+'T'+time,s.timeZone,s.now);
  if(!v||!/Z$/.test(v)||!Number.isFinite(Date.parse(v)))throw new LabInputError('LAB_INVALID_LOCAL_TIME');return v;
}
function stringArray(v:unknown,max:number):string[]{if(v===undefined||v===null)return[];if(!Array.isArray(v)||v.length>max||v.some(x=>typeof x!=='string'||x.length>160))throw new LabInputError('LAB_INVALID_ARGUMENTS');return [...new Set(v)] as string[];}
export function selectLabTasks(snapshot:LabSnapshot,raw:unknown,bulk=false):SnapshotTask[]{
  const f=record(raw??{}), day=f.day??'all', status=f.status??'active', kind=f.kind??'any';
  if(typeof day!=='string'||!['active','completed','all'].includes(String(status))||!['any','task','subtask'].includes(String(kind)))bad();
  const chosenTypes=stringArray(f.types,3);
  if(chosenTypes.some(t=>!(types as readonly string[]).includes(t)))bad();
  if(bulk&&(status!=='active'||chosenTypes.some(t=>t!=='TASK')))throw new LabInputError('LAB_BULK_TASKS_ONLY');
  const allowed=bulk?['TASK']:chosenTypes.length?chosenTypes:types;
  const ids=stringArray(f.ids,1000), idSet=new Set(ids);
  if(f.sphereId!==null&&f.sphereId!==undefined&&(typeof f.sphereId!=='string'||!snapshot.spheres.some(x=>x.id===f.sphereId)))throw new LabInputError('LAB_UNKNOWN_SECTOR');
  if(ids.some(id=>!snapshot.tasks.some(t=>t.id===id)))throw new LabInputError('ITEM_NOT_RESOLVED');
  if(bulk&&ids.some(id=>snapshot.tasks.find(t=>t.id===id)?.taskType!=='TASK'))throw new LabInputError('LAB_BULK_TASKS_ONLY');
  if(bulk&&day==='all'&&!ids.length&&!f.sphereId)throw new LabInputError('LAB_BULK_FILTER_REQUIRED');
  let from=-Infinity,to=Infinity,needsDue=false;
  if(day==='overdue'){needsDue=true;to=snapshot.now.getTime();}
  else if(day==='range'){if(!validDay(f.from)||!validDay(f.to)||f.from>f.to)throw new LabInputError('LAB_INVALID_DATE');needsDue=true;from=Date.parse(localIso(f.from,'00:00:00',snapshot));to=Date.parse(localIso(nextDay(f.to),'00:00:00',snapshot));}
  else if(day!=='all'){const key=localDay(day,snapshot);needsDue=true;from=Date.parse(localIso(key,'00:00:00',snapshot));to=Date.parse(localIso(nextDay(key),'00:00:00',snapshot));}
  return orderedTasks(snapshot.tasks.filter(t=>
    (allowed as readonly string[]).includes(t.taskType)&&(!ids.length||idSet.has(t.id))&&
    (status==='active'?t.status!=='DONE':status==='completed'?t.status==='DONE':true)&&
    (kind==='any'||(kind==='subtask'?!!t.parentTaskId:!t.parentTaskId))&&
    (!f.sphereId||t.sphere?.id===f.sphereId||t.parentTask?.sphere?.id===f.sphereId)&&
    (!needsDue||(t.dueDate!==null&&t.dueDate.getTime()>=from&&t.dueDate.getTime()<to))));
}
const int=(v:unknown,fallback:number,min:number,max:number)=>{const n=v??fallback;if(typeof n!=='number'||!Number.isSafeInteger(n)||n<min||n>max)throw new LabInputError('LAB_INVALID_ARGUMENTS');return n;};
export function compactLabList(snapshot:LabSnapshot,raw:unknown){
  const a=record(raw), rows=selectLabTasks(snapshot,a.filter??{});
  const chosen=stringArray(a.fields,fields.length), selected=new Set(['id',...(chosen.length?chosen:defaults)]);
  if([...selected].some(k=>!(fields as readonly string[]).includes(k)))bad();
  const offset=int(a.offset,0,0,6000),limit=int(a.limit,300,1,300);
  const items=rows.slice(offset,offset+limit).map(t=>{
    const v:Record<string,unknown>={id:t.id,title:t.title,dueDate:t.dueDate?.toISOString()??null,status:t.status,taskType:t.taskType,
      sphere:t.sphere??t.parentTask?.sphere??null,parentTask:t.parentTask?{id:t.parentTask.id,title:t.parentTask.title}:null,
      importance:t.importance,urgency:t.urgency,descriptionPreview:(t.description??'').slice(0,400)};
    return Object.fromEntries([...selected].map(k=>[k,v[k]]));
  });
  return {ok:true,total:rows.length,offset,count:items.length,hasMore:offset+items.length<rows.length,nextOffset:offset+items.length<rows.length?offset+items.length:null,items};
}
export function groupLabTasks(snapshot:LabSnapshot,raw:unknown){
  const a=record(raw),rows=selectLabTasks(snapshot,a.filter??{}),by=a.by??'sphere';
  if(!['sphere','taskType','status'].includes(String(by)))bad();
  const counts=new Map<string,number>();
  for(const t of rows){const key=by==='sphere'?(t.sphere??t.parentTask?.sphere)?.name??'Без сектора':by==='taskType'?t.taskType:t.status;counts.set(key,(counts.get(key)??0)+1);}
  return {ok:true,total:rows.length,groups:[...counts].map(([key,count])=>({key,count}))};
}
export function buildLabBulkReschedule(snapshot:LabSnapshot,raw:unknown):PlannerBatchActionInput {
  const a=record(raw),rows=selectLabTasks(snapshot,a.filter??{},true);
  if(rows.length>100)throw new LabInputError('LAB_BATCH_LIMIT');
  const day=localDay(a.date,snapshot),preserve=a.preserveTime??true;
  if(typeof preserve!=='boolean'||(a.time!=null&&(typeof a.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(a.time))))bad();
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:snapshot.timeZone,hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  return {actions:rows.map(t=>{
    const time=typeof a.time==='string'?a.time+':00':preserve&&t.dueDate?clock.format(t.dueDate):'23:59:00';
    return {operation:'reschedule',itemId:t.id,dueDate:localIso(day,time,snapshot),importance:null,urgency:null,notifyBeforeMinutes:null,sphereId:null};
  })};
}

export const LAB_BATCH_READ_TOOL={type:'function',name:'lab_read_items',strict:true,description:'Прочитать несколько найденных задач и заметок за один вызов. Передавай только реальные ID из поиска. Возвращает результат по каждой записи, ошибки не отменяют остальные.',parameters:{type:'object',additionalProperties:false,required:['taskIds','noteIds'],properties:{taskIds:{type:'array',items:{type:'string'},maxItems:8},noteIds:{type:'array',items:{type:'string'},maxItems:8}}}};
