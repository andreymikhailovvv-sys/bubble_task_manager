import { labDateBound,labDateKey } from './code-mode-lab-read-quality.js';
import { normalizePlannerDueDate } from './planner-due-date.service.js';
import type { PlannerListInput,PlannerBatchActionInput } from './planner-tools.service.js';

/** Fail closed: no global rollout, no roles, no wildcard, no client override. */
export function optimizedPilotAccess(userId:string|undefined,enabled=process.env.AI_OPTIMIZED_ENABLED,owner=process.env.AI_OPTIMIZED_USER_ID){
  return enabled==='true'&&!!userId&&!!owner&&owner.trim()===userId&&!owner.includes(',')&&owner!=='*';
}
export const PILOT_SUMMARY_TOOL={type:'function',name:'get_task_summary',strict:true,description:'Краткая карточка задачи: ID, название, статус, срок и родитель. Для выбора родителя новой подзадачи достаточно search_tasks или этой карточки. Полное описание и подзадачи — get_task, если действительно нужны.',parameters:{type:'object',additionalProperties:false,required:['id'],properties:{id:{type:'string'}}}} as const;
export const PILOT_BULK_TOOL={type:'function',name:'bulk_reschedule_tasks',strict:true,description:'Подготовить перенос ВСЕХ просроченных активных обычных задач и подзадач без отдельного перечисления ID. Не включает события, напоминания, завершённые задачи. Используй только для явной просьбы перенести все просроченные задачи без дополнительных фильтров. Сохраняет существующее локальное время, если preserveTime=true; иначе конец дня, time=HH:mm переопределяет время. Дата today/tomorrow/YYYY-MM-DD. Карточка ожидает подтверждения или действующей настройки автоприменения.',parameters:{type:'object',additionalProperties:false,required:['date','preserveTime','time'],properties:{date:{type:'string'},preserveTime:{type:'boolean'},time:{type:['string','null']}}}} as const;
export function isBroadPilotReschedule(q:string){
  return /^(?:пожалуйста[, ]+)?(?:перенеси|перенести|перенесите)\s+(?:мне\s+)?все\s+просроченные\s+(?:обычные\s+)?задачи\s+на\s+(?:завтра|сегодня|\d{4}-\d{2}-\d{2})(?:[.! ]*(?:события и напоминания не переноси|без событий и напоминаний|сохрани время|с сохранением времени))*[.! ]*$/i.test(q.trim().replace(/ё/g,'е'));
}
export function selectPilotTools(question:string|undefined,required?:string){
  const q=(question??'').trim().toLocaleLowerCase('ru-RU');
  if(!q||q.length>4000)return null;
  // Ambiguous follow-ups and untested integrations stay on the original path.
  if(/почт|письм|telegram|телеграм|финанс|экономыч|бюджет|баланс|расход|доход|рубл|кредит|долг|сч[её]т|файл|вложени|документ|word|excel|pdf|xlsx|docx|картин|изображени|скриншот|интернет|веб|сайт|ссылк|официальн|настройк|ассистент|отправ|переписк/.test(q))return null;
  if(/^(?:а\s+)?(?:теперь|тогда|ещ[её]|также|давай|сделай так|повтори|продолжи|и\s)/.test(q)||/\b(?:it|them|those)\b/.test(q)||/(?:^|\s)(?:их|его|ее|её|эти|те же|ту же|этот|эту|это)(?:\s|[,.!?]|$)/.test(q))return null;
  const task=/задач|подзадач|сектор|просроч|событи|напоминани|расписани|дедлайн|встреч/.test(q);
  const note=/заметк/.test(q);
  const habit=/привыч/.test(q);
  if(!task&&!note&&!habit&&!required)return null;
  const selected=new Set<string>();
  if(task){for(const n of ['search_tasks','list_tasks','get_task_summary','list_sectors','task_action','task_actions','get_task','edit_task_description'])selected.add(n);}
  if(note){for(const n of ['search_workspace','search_notes','read_note','create_note','update_note','search_tasks','get_task'])selected.add(n);}
  if(habit){for(const n of ['list_habits','create_habit','complete_habit','update_habit'])selected.add(n);}
  if(required)selected.add(required);
  if(isBroadPilotReschedule(q)){selected.clear();for(const n of ['bulk_reschedule_tasks','list_tasks','task_actions','search_tasks'])selected.add(n);if(required)selected.add(required);}
  // Full descriptions remain available by discovery, but simple parent
  // resolution should never load every child description by default.
  if(task&&!note&&/созда|добав/.test(q)&&/подзадач/.test(q)&&!/описани|прочитай|проанализ|содержим|перечисли/.test(q)){selected.delete('get_task');selected.delete('edit_task_description');}
  return selected.size?selected:null;
}
export function pilotDateFilters<T extends Pick<PlannerListInput,'dueFrom'|'dueTo'>>(value:T,zone:string,now:Date):T{
  const from=labDateBound(value.dueFrom,zone,now,false),to=labDateBound(value.dueTo,zone,now,true);
  return {...value,dueFrom:from===null?null:new Date(from).toISOString(),dueTo:to===null?null:new Date(to).toISOString()};
}
export function pilotBulkActions(rows:readonly {id:string;dueDate:string|null}[],raw:unknown,zone:string,now:Date):PlannerBatchActionInput{
  const a=raw as {date?:unknown;preserveTime?:unknown;time?:unknown};
  if(!a||typeof a.date!=='string'||typeof a.preserveTime!=='boolean'||(a.time!=null&&(typeof a.time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(a.time))))throw new TypeError('Укажи дату, сохранение времени и при необходимости время HH:mm.');
  const today=labDateKey(now,zone);
  const day=a.date==='today'?today:a.date==='tomorrow'?new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10):a.date;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new TypeError('Укажи дату YYYY-MM-DD, today или tomorrow.');
  labDateBound(day,zone,now,false);
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  return {actions:rows.map(r=>{
    const time=typeof a.time==='string'?a.time+':00':a.preserveTime&&r.dueDate?clock.format(new Date(r.dueDate)):'23:59:00';
    const dueDate=normalizePlannerDueDate(day+'T'+time,zone,now);
    if(!dueDate||!dueDate.endsWith('Z')||!Number.isFinite(Date.parse(dueDate)))throw new TypeError('Некорректное локальное время.');
    return {operation:'reschedule',itemId:r.id,dueDate,importance:null,urgency:null,notifyBeforeMinutes:null,sphereId:null};
  })};
}
type NamedTool={type:string;name:string;description:string};
export function pilotToolSelection<T extends NamedTool>(all:readonly T[],selected:Set<string>){
  const missing=all.filter(t=>!selected.has(t.name));
  const discovery={type:'function',name:'expand_tools',strict:true,description:'Если для запроса нужен недоступный инструмент, открой его. '+missing.map(t=>t.name+': '+t.description.split('. ')[0].slice(0,120)).join('; '),parameters:{type:'object',additionalProperties:false,required:['names'],properties:{names:{type:'array',items:{type:'string',enum:missing.map(t=>t.name)}}}}};
  return [...all.filter(t=>selected.has(t.name)),...(missing.length?[discovery]:[])];
}
export function expandPilotTools(all:readonly NamedTool[],selected:Set<string>,value:unknown){
  const names=(value as {names?:unknown}|null)?.names;
  if(!Array.isArray(names)||!names.length||names.some(n=>typeof n!=='string'||!all.some(t=>t.name===n)))return {ok:false,code:'INVALID_TOOL_SELECTION',message:'Выбери нужные инструменты из каталога.'};
  names.forEach(n=>selected.add(n));
  return {ok:true,available:[...selected],message:'Запрошенные инструменты доступны в следующем раунде.'};
}
