import {calendarInstant,calendarKey,calendarLocalValue,shiftCalendarKey} from './testPageCalendar';
export type DeadlineFilter='all'|'today'|'tomorrow'|'week'|'month'|'overdue'|'none';
export type PostponeOption='15m'|'30m'|'1h'|'3h'|'tomorrow';
export const POSTPONE_OPTIONS:ReadonlyArray<{value:PostponeOption;label:string}>=[
 {value:'15m',label:'На 15 минут'},{value:'30m',label:'На 30 минут'},{value:'1h',label:'На час'},{value:'3h',label:'На 3 часа'},{value:'tomorrow',label:'Завтра в то же время'}
];
export const BULK_POSTPONE_HELP='Каждая просроченная задача и подзадача переносится на ближайший будущий день с сохранением исходного времени дедлайна. Если это время сегодня ещё не наступило, срок будет сегодня; иначе завтра.';
export function nextDeadlineAtSameTime(due:string,now:Date,timeZone:string,tomorrowOnly=false){
 const clock=calendarLocalValue(due,timeZone).slice(10);
 const today=calendarKey(now,timeZone);
 // Work in civil days. At a DST gap skip the nonexistent wall-clock time.
 for(let offset=tomorrowOnly?1:0;offset<4;offset++){
   try{const instant=calendarInstant(shiftCalendarKey(today,offset)+clock,timeZone);
      if(Date.parse(instant)>now.getTime())return instant;
   }catch{/* nonexistent local clock */}
 }
 throw new Error('Не удалось подобрать будущий срок');
}
export function postponeDeadline(due:string,option:PostponeOption,now:Date,timeZone:string){
 if(option==='tomorrow')return nextDeadlineAtSameTime(due,now,timeZone,true);
 const minutes={'15m':15,'30m':30,'1h':60,'3h':180}[option];
 return new Date(now.getTime()+minutes*60000).toISOString();
}
function plural(n:number,forms:[string,string,string]){const a=n%100,b=n%10;return forms[a>=11&&a<=14?2:b===1?0:b>=2&&b<=4?1:2];}
export function overdueLabel(due:string,now:Date=new Date()){
 const minutes=Math.max(0,Math.floor((now.getTime()-Date.parse(due))/60000));
 if(minutes<1)return 'Просрочено только что';
 const days=Math.floor(minutes/1440),hours=Math.floor(minutes%1440/60),mins=minutes%60;
 return 'Просрочено на '+[days?days+' '+plural(days,['день','дня','дней']):'',hours?hours+' '+plural(hours,['час','часа','часов']):'',mins?mins+' мин':''].filter(Boolean).join(' ');
}
export function matchesDeadline(due:string|null|undefined,done:boolean,filter:DeadlineFilter,now:Date,timeZone:string){
 if(filter==='all')return true;
 if(filter==='none')return !due;
 if(!due||!Number.isFinite(Date.parse(due)))return false;
 if(filter==='overdue')return !done&&Date.parse(due)<now.getTime();
 const today=calendarKey(now,timeZone),key=calendarKey(due,timeZone);
 if(filter==='today')return key===today;
 if(filter==='tomorrow')return key===shiftCalendarKey(today,1);
 return key>=today&&key<=shiftCalendarKey(today,filter==='week'?6:29);
}
