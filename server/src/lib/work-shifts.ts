export type ShiftPattern={memberId:string;teamName:string;anchorDay:string;workDays:number;offDays:number;startMinute:number;endMinute:number};
export type ShiftException={memberId:string;day:string;kind:string;startMinute:number|null;endMinute:number|null;note:string|null};
export const SHIFT_ZONE='Europe/Moscow';
export function validShiftDay(v:unknown):v is string{
 return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00Z'))&&new Date(v+'T00:00Z').toISOString().slice(0,10)===v;
}
export function shiftDay(date:Date){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:SHIFT_ZONE,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');
}
export function shiftDistance(a:string,b:string){return Math.round((Date.parse(b+'T00:00Z')-Date.parse(a+'T00:00Z'))/86400000);}
export function shiftMinute(date:Date){const p=new Intl.DateTimeFormat('en-GB',{timeZone:SHIFT_ZONE,hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date);const n=(k:string)=>Number(p.find(x=>x.type===k)?.value);return n('hour')*60+n('minute')+n('second')/60+date.getUTCMilliseconds()/60000;}
export function shiftOnDay(pattern:ShiftPattern|undefined,exception:ShiftException|undefined,day:string){
 if(exception)return {kind:exception.kind,startMinute:exception.startMinute,endMinute:exception.endMinute,teamName:pattern?.teamName??'',note:exception.note};
 if(!pattern||day<pattern.anchorDay)return {kind:'UNKNOWN',startMinute:null,endMinute:null,teamName:pattern?.teamName??'',note:null};
 const offset=shiftDistance(pattern.anchorDay,day)%(pattern.workDays+pattern.offDays);
 const working=offset<pattern.workDays;
 return {kind:working?'WORK':'OFF',startMinute:working?pattern.startMinute:null,endMinute:working?pattern.endMinute:null,teamName:pattern.teamName,note:null};
}
export function shiftConflict(memberId:string,start:Date,end:Date,patterns:ShiftPattern[],exceptions:ShiftException[]){
 const p=patterns.find(p=>p.memberId===memberId),from=shiftDay(start),last=shiftDay(new Date(end.getTime()-1));
 const days=shiftDistance(from,last);
 for(let i=0;i<=days;i++){
  const d=new Date(Date.parse(from+'T00:00Z')+i*86400000).toISOString().slice(0,10);
  const a=shiftOnDay(p,exceptions.find(e=>e.memberId===memberId&&e.day===d),d);
  if(a.kind==='UNKNOWN')continue;
  const min=i===0?shiftMinute(start):0,max=i===days?(shiftDay(end)===d?shiftMinute(end):1440):1440;
  if(a.kind!=='WORK'||a.startMinute===null||a.endMinute===null||min<a.startMinute||max>a.endMinute)return d;
 }
 return null;
}
