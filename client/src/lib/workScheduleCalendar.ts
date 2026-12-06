import type {WorkScheduleEvent} from './api';

export const WORK_CALENDAR_ZONE='Europe/Moscow';
const DAY=86400000;
const localFormatters=new Map<string,Intl.DateTimeFormat>();
export const calendarDate=(date:Date|string,zone=WORK_CALENDAR_ZONE)=>{
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(date));
 const part=(type:string)=>parts.find(p=>p.type===type)?.value||'';
 return part('year')+'-'+part('month')+'-'+part('day');
};
export function addCalendarDays(day:string,amount:number){
 const date=new Date(day+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+amount);return date.toISOString().slice(0,10);
}
export function weekStart(day:string){
 const weekday=new Date(day+'T00:00:00Z').getUTCDay();return addCalendarDays(day,-(weekday+6)%7);
}
export function calendarLocal(date:Date|string,zone=WORK_CALENDAR_ZONE){
 const d=new Date(date);let formatter=localFormatters.get(zone);if(!formatter){formatter=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});localFormatters.set(zone,formatter);}const parts=formatter.formatToParts(d);
 const part=(type:string)=>parts.find(p=>p.type===type)?.value||'';
 return part('year')+'-'+part('month')+'-'+part('day')+'T'+part('hour')+':'+part('minute')+':'+part('second');
}
export function localToInstant(value:string,zone=WORK_CALENDAR_ZONE):string|null{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value))return null;
 const local=value.length===16?value+':00':value,target=Date.parse(local+'Z');
 if(!Number.isFinite(target)||new Date(target).toISOString().slice(0,19)!==local)return null;
 try{
  let candidate=target;
  for(let i=0;i<5;i++){
   const actual=calendarLocal(new Date(candidate),zone);
   if(actual===local)return new Date(candidate).toISOString();
   candidate+=target-Date.parse(actual+'Z');
  }
 }catch{return null;}
 return null;
}
export function calendarRange(day:string,view:'day'|'week'|'list'|'month'|'table'){
 const start=(view==='table'||view==='month')?day.slice(0,7)+'-01':view==='week'?weekStart(day):day;
 const count=(view==='table'||view==='month')?new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),0)).getUTCDate():view==='day'?1:7;
 const days=Array.from({length:count},(_,i)=>addCalendarDays(start,i));
 return {days,from:localToInstant(start+'T00:00')!,to:localToInstant(addCalendarDays(start,days.length)+'T00:00')!};
}
export function clock(date:string){return new Intl.DateTimeFormat('ru-RU',{timeZone:WORK_CALENDAR_ZONE,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(date));}
export const dayLabel=(day:string,short=false)=>new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',weekday:short?'short':'long',day:'numeric',month:short?'numeric':'long'}).format(new Date(day+'T12:00:00Z'));
export const eventTime=(event:WorkScheduleEvent)=>clock(event.startsAt)+'–'+clock(event.endsAt);
export function minuteLabel(minute:number){return String(Math.floor(minute/60)%24).padStart(2,'0')+':'+String(minute%60).padStart(2,'0');}
export function inCalendarDay(event:WorkScheduleEvent,day:string){
 const start=Date.parse(localToInstant(day+'T00:00')!),end=Date.parse(localToInstant(addCalendarDays(day,1)+'T00:00')!);
 return Date.parse(event.startsAt)<end&&Date.parse(event.endsAt)>start;
}
export type CalendarLane={event:WorkScheduleEvent;start:number;end:number;lane:number;lanes:number};
export function layoutCalendarDay(events:readonly WorkScheduleEvent[],day:string):CalendarLane[]{
 const start=Date.parse(localToInstant(day+'T00:00')!),end=Date.parse(localToInstant(addCalendarDays(day,1)+'T00:00')!);
 // Moscow does not currently change clocks. Clip records crossing midnight.
 const entries=events.filter(e=>Date.parse(e.startsAt)<end&&Date.parse(e.endsAt)>start).map(event=>({event,start:Math.max(0,(Date.parse(event.startsAt)-start)/60000),end:Math.min((end-start)/60000,(Date.parse(event.endsAt)-start)/60000)})).sort((a,b)=>a.start-b.start||b.end-a.end||a.event.id.localeCompare(b.event.id));
 const out:CalendarLane[]=[];let group:CalendarLane[]=[],ends:number[]=[],groupEnd=-1;
 const flush=()=>{for(const entry of group)out.push({...entry,lanes:ends.length});group=[];ends=[];groupEnd=-1;};
 for(const entry of entries){
  if(entry.start>=groupEnd&&group.length)flush();
  let lane=ends.findIndex(t=>t<=entry.start);
  if(lane<0)lane=ends.length;
  ends[lane]=entry.end;groupEnd=Math.max(groupEnd,entry.end);group.push({...entry,lane,lanes:0});
 }
 if(group.length)flush();
 return out;
}
export const calendarDayDistance=(a:string,b:string)=>Math.round((Date.parse(b+'T00:00Z')-Date.parse(a+'T00:00Z'))/DAY);
