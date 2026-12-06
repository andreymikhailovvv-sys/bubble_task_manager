import {shiftDay,shiftDistance,shiftMinute,shiftOnDay,type ShiftPattern} from './work-shifts.js';
export type RosterPattern=ShiftPattern&{venueItemId?:string|null;autoDisabled?:boolean;inferred?:boolean};
export type ShiftEvidence={venueItemId:string|null;guideMemberIds:string[];startsAt:Date;endsAt:Date};
export type ObservedShift={memberId:string;venueItemId:string;day:string};
const addDays=(d:string,n:number)=>new Date(Date.parse(d+'T00:00Z')+n*86400000).toISOString().slice(0,10);
const phase=(d:string)=>((shiftDistance('1970-01-01',d)%4)+4)%4;
export function inferShiftRoster(events:ShiftEvidence[],manual:RosterPattern[],allowed:Set<string>){
 const byGuide=new Map<string,Map<string,{days:Set<string>;start:number;end:number;overnight:boolean}>>(),observed:ObservedShift[]=[];
 const seen=new Set<string>();
 for(const e of events){
  if(!e.venueItemId)continue;
  const day=shiftDay(e.startsAt),start=shiftMinute(e.startsAt),end=shiftMinute(e.endsAt),overnight=shiftDay(e.endsAt)!==day;
  for(const memberId of e.guideMemberIds){
   if(!allowed.has(memberId))continue;
   const key=JSON.stringify([memberId,e.venueItemId,day]);
   if(!seen.has(key)){seen.add(key);observed.push({memberId,venueItemId:e.venueItemId,day});}
   const venues=byGuide.get(memberId)??new Map<string,{days:Set<string>;start:number;end:number;overnight:boolean}>(),data=venues.get(e.venueItemId)??{days:new Set<string>(),start:1440,end:0,overnight:false};
   data.days.add(day);data.start=Math.min(data.start,start);data.end=Math.max(data.end,end);data.overnight=data.overnight||overnight;venues.set(e.venueItemId,data);byGuide.set(memberId,venues);
  }
 }
 const blocked=new Set(manual.map(p=>p.memberId)),candidates:{memberId:string;venueItemId:string;days:string[];phases:number[];start:number;end:number}[]=[];
 for(const [memberId,venues] of byGuide){
  if(blocked.has(memberId)||venues.size!==1)continue;
  const [venueItemId,data]=[...venues][0],days=[...data.days].sort();if(data.overnight)continue;
  if(days.length<3||shiftDistance(days[0],days[days.length-1])<4)continue;
  const phases=[0,1,2,3].filter(p=>days.every(d=>(phase(d)-p+4)%4<2));
  candidates.push({memberId,venueItemId,days,phases,start:data.start,end:data.end});
 }
 const inferred:RosterPattern[]=[];
 for(const venueItemId of [...new Set(candidates.map(c=>c.venueItemId))]){
  const group=candidates.filter(c=>c.venueItemId===venueItemId).sort((a,b)=>a.days[0].localeCompare(b.days[0])||a.memberId.localeCompare(b.memberId));
  const existing=manual.filter(p=>!p.autoDisabled&&p.venueItemId===venueItemId);
  const teams:RosterPattern[]=[];
  for(const teamName of ['1 смена','2 смена']){
   const ps=existing.filter(p=>p.teamName===teamName),p=ps[0];
   if(p&&ps.every(q=>q.anchorDay===p.anchorDay&&q.workDays===p.workDays&&q.offDays===p.offDays&&q.startMinute===p.startMinute&&q.endMinute===p.endMinute))teams.push(p);
  }
  if(!existing.length){
   const seed=group.find(c=>c.phases.length===1&&c.start>=660&&c.end<=1260);
   if(!seed)continue;
   const anchorDay=addDays(seed.days[0],-((phase(seed.days[0])-seed.phases[0]+4)%4));
   teams.push({memberId:'',venueItemId,teamName:'1 смена',anchorDay,workDays:2,offDays:2,startMinute:660,endMinute:1260},{memberId:'',venueItemId,teamName:'2 смена',anchorDay:addDays(anchorDay,-2),workDays:2,offDays:2,startMinute:660,endMinute:1260});
  }else if(teams.length===1&&existing.every(p=>p.teamName===teams[0].teamName)&&teams[0].workDays===2&&teams[0].offDays===2){
   const p=teams[0];teams.push({...p,teamName:p.teamName==='1 смена'?'2 смена':'1 смена',anchorDay:addDays(p.anchorDay,2)});
  }
  if(teams.length!==2)continue;
  for(const c of group){
   const matches=teams.filter(p=>c.start>=p.startMinute&&c.end<=p.endMinute&&c.days.every(d=>shiftOnDay(p,undefined,d).kind==='WORK')&&(p.workDays!==2||p.offDays!==2||c.phases.length===1));
   if(matches.length!==1)continue;
   const p=matches[0];
   // All members of a cohort share the same anchor; never shift an existing team's start date.
   inferred.push({memberId:c.memberId,venueItemId,teamName:p.teamName,anchorDay:p.anchorDay,workDays:p.workDays,offDays:p.offDays,startMinute:p.startMinute,endMinute:p.endMinute,inferred:true,autoDisabled:false});
  }
 }
 return {patterns:[...manual.filter(p=>!p.autoDisabled),...inferred],observed};
}
