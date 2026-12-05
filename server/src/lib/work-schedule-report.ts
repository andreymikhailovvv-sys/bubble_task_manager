export type ReportEvent={
 id:string;startsAt:Date|string;status:string;plannedParticipants:number|null;actualParticipants:number|null;venueItemId:string|null;typeItemId:string|null;paymentItemId:string|null;guideMemberIds:string[];
};
export type ReportMetrics={scheduled:number;held:number;cancelled:number;moved:number;plannedParticipants:number;actualParticipants:number;plannedKnown:number;actualKnown:number};
export type ReportGroup=ReportMetrics&{key:string;label:string};
export type ReportDimension='day'|'venue'|'type'|'payment'|'guide';
export type ReportLabels={venue:Record<string,string>;type:Record<string,string>;payment:Record<string,string>;guide:Record<string,string>};
const metrics=():ReportMetrics=>({scheduled:0,held:0,cancelled:0,moved:0,plannedParticipants:0,actualParticipants:0,plannedKnown:0,actualKnown:0});
const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'});
const day=(date:Date|string)=>{const p=dayFormat.formatToParts(new Date(date));return ['year','month','day'].map(k=>p.find(x=>x.type===k)?.value).join('-');};
function add(m:ReportMetrics,e:ReportEvent){
 if(e.status==='CANCELLED'){m.cancelled++;return;}
 if(e.status==='MOVED'){m.moved++;return;}
 if(e.status==='SCHEDULED')m.scheduled++;else if(e.status==='HELD')m.held++;else return;
 if(e.plannedParticipants!==null){m.plannedParticipants+=e.plannedParticipants;m.plannedKnown++;}
 if(e.status==='HELD'&&e.actualParticipants!==null){m.actualParticipants+=e.actualParticipants;m.actualKnown++;}
}
export function summarizeWorkSchedule(events:ReportEvent[],labels:ReportLabels){
 const totals=metrics(),maps:Record<ReportDimension,Map<string,ReportGroup>>={day:new Map(),venue:new Map(),type:new Map(),payment:new Map(),guide:new Map()};
 for(const event of events){
  add(totals,event);
  const keys:Record<ReportDimension,string[]>={day:[day(event.startsAt)],venue:[event.venueItemId??'none'],type:[event.typeItemId??'none'],payment:[event.paymentItemId??'none'],guide:event.guideMemberIds.length?[...new Set(event.guideMemberIds)]:['none']};
  for(const dimension of Object.keys(keys) as ReportDimension[])for(const key of keys[dimension]){
   const label=dimension==='day'?key:key==='none'?'Не указано':labels[dimension][key]??'Архивное значение';
   let group=maps[dimension].get(key);if(!group){group={key,label,...metrics()};maps[dimension].set(key,group);}add(group,event);
  }
 }
 const groups=Object.fromEntries((Object.keys(maps) as ReportDimension[]).map(d=>[d,[...maps[d].values()].sort((a,b)=>d==='day'?a.key.localeCompare(b.key):b.held+b.scheduled-a.held-a.scheduled||a.label.localeCompare(b.label,'ru'))])) as Record<ReportDimension,ReportGroup[]>;
 return {totals,groups};
}
export function reportSheetRows(rows:ReportGroup[]){return rows.map(r=>[r.label,r.scheduled,r.held,r.cancelled,r.moved,r.plannedParticipants,r.actualParticipants,r.plannedKnown,r.actualKnown]);}
export const REPORT_COLUMNS=['Группа','Запланировано','Проведено','Отменено','Перенесено','Участники (план)','Участники (факт)','Записей с планом','Проведённых с фактом'];
export const REPORT_DIMENSIONS:Record<ReportDimension,string>={day:'По дням',venue:'Площадки',type:'Виды экскурсий',payment:'Оплата',guide:'Экскурсоводы'};
