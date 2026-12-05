export const SCHEDULE_KINDS=['excursion','service_note'] as const;
export const SCHEDULE_STATUSES=['SCHEDULED','HELD','CANCELLED'] as const;
export function scheduleDate(value:unknown):Date|null{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value))return null;
 const date=new Date(value);return Number.isFinite(date.getTime())?date:null;
}
export function scheduleZone(value:unknown):string|null{
 if(typeof value!=='string'||value.length>80)return null;
 try{new Intl.DateTimeFormat('en',{timeZone:value});return value;}catch{return null;}
}
const DAY=86400000;
export function overlaps(a:Date,b:Date,c:Date,d:Date){return a<d&&b>c;}
/** Advance the calendar date in the specified zone while retaining wall time.
 * Nonexistent DST wall times are rejected rather than silently shifted. */
function localParts(date:Date,zone:string){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date);
 const n=(key:string)=>Number(parts.find(p=>p.type===key)?.value);
 return Date.UTC(n('year'),n('month')-1,n('day'),n('hour'),n('minute'),n('second'),date.getUTCMilliseconds());
}
export function shiftScheduleDay(date:Date,zone:string,days:number):Date|null{
 if(days===0)return date;
 const target=localParts(date,zone)+days*DAY;
 let candidate=new Date(date.getTime()+days*DAY);
 for(let i=0;i<5;i++){
  const delta=target-localParts(candidate,zone);
  if(!delta)return candidate;
  candidate=new Date(candidate.getTime()+delta);
 }
 return null;
}
export function scheduleOccurrences(start:Date,end:Date,zone:string,recurrence:unknown):{startsAt:Date;endsAt:Date}[]|null{
 if(!(end>start)||end.getTime()-start.getTime()>7*DAY)return null;
 if(recurrence===undefined||recurrence===null)return [{startsAt:start,endsAt:end}];
 if(typeof recurrence!=='object')return null;
 const r=recurrence as {frequency?:unknown;count?:unknown;interval?:unknown};
 if(r.frequency!=='daily'&&r.frequency!=='weekly'||typeof r.count!=='number'||!Number.isInteger(r.count)||r.count<2||r.count>60)return null;
 const interval=r.interval??1;
 if(typeof interval!=='number'||!Number.isInteger(interval)||interval<1||interval>4)return null;
 const step=(r.frequency==='weekly'?7:1)*interval;
 if(step*(r.count-1)>366)return null;
 const result=[];
 for(let i=0;i<r.count;i++){
  const startsAt=shiftScheduleDay(start,zone,step*i),endsAt=shiftScheduleDay(end,zone,step*i);
  if(!startsAt||!endsAt||endsAt<=startsAt)return null;
  result.push({startsAt,endsAt});
 }
 return result;
}
