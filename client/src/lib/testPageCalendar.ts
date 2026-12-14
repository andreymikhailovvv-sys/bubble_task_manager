import type { Task, Sphere } from './types';
export type CalendarMode='day'|'week'|'month';
const DAY=86400000;
export function calendarKey(value:Date|string,timeZone:string) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(value));
  const get=(type:string)=>parts.find(p=>p.type===type)?.value||'';
  return get('year')+'-'+get('month')+'-'+get('day');
}
export function shiftCalendarKey(key:string,days:number) {
  return new Date(Date.parse(key+'T00:00:00Z')+days*DAY).toISOString().slice(0,10);
}
export function calendarMove(key:string,mode:CalendarMode,direction:number) {
  if(mode!=='month')return shiftCalendarKey(key,direction*(mode==='day'?1:7));
  const d=new Date(key+'T00:00:00Z');
  return new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+direction,1)).toISOString().slice(0,10);
}
export function calendarDays(key:string,mode:CalendarMode) {
  if(mode==='day')return [key];
  const anchor=new Date((mode==='month'?key.slice(0,7)+'-01':key)+'T00:00:00Z');
  const first=shiftCalendarKey(anchor.toISOString().slice(0,10),-((anchor.getUTCDay()+6)%7));
  const count=mode==='week'?7:Math.ceil((((anchor.getUTCDay()+6)%7)+new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+1,0)).getUTCDate())/7)*7;
  return Array.from({length:count},(_,i)=>shiftCalendarKey(first,i));
}
export function calendarLocalValue(value:string,timeZone:string) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value));
  const get=(type:string)=>parts.find(p=>p.type===type)?.value||'';
  return get('year')+'-'+get('month')+'-'+get('day')+'T'+get('hour')+':'+get('minute');
}
/** Translate a civil time in the account timezone, not the browser timezone. Reject nonexistent DST times. */
export function calendarInstant(local:string,timeZone:string) {
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local))throw new Error('Выберите дату и время');
  const target=Date.parse(local+'Z');
  if(!Number.isFinite(target))throw new Error('Некорректная дата');
  let guess=target;
  for(let i=0;i<5;i++){
    const actual=calendarLocalValue(new Date(guess).toISOString(),timeZone);
    if(actual===local)return new Date(guess).toISOString();
    guess+=target-Date.parse(actual+'Z');
  }
  throw new Error('Это время не существует в выбранном часовом поясе');
}

/** Position within the actual local hour/quarter, even when rows have unequal heights. */
export function calendarNowPosition(now:Date,timeZone:string,mode:CalendarMode){
  const local=calendarLocalValue(now.toISOString(),timeZone);
  const hour=local.slice(11,13),minute=Number(local.slice(14,16));
  const step=mode==='day'?15:60;
  return {day:local.slice(0,10),time:local.slice(11),slot:hour+':'+String(Math.floor(minute/step)*step).padStart(2,'0'),percent:(minute%step)/step*100};
}

/** Subtasks inherit their parent's current sector, even when their own
 * stored sector is absent or stale. Undated parents remain in the lookup. */
export function calendarEntryColor(task:Pick<Task,'taskType'|'parentTaskId'|'sphereId'>,taskById:ReadonlyMap<string,Pick<Task,'sphereId'>>,sphereColors:ReadonlyMap<string,string>):string{
 if(task.taskType==='EVENT')return '#eab308';
 if(task.taskType==='REMINDER')return '#2586d4';
 const parent=task.parentTaskId?taskById.get(task.parentTaskId):undefined;
 const sectorId=parent?parent.sphereId:task.sphereId;
 return (sectorId?sphereColors.get(sectorId):undefined)||'#64748b';
}
