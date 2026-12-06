import {shiftDay,shiftDistance,shiftMinute,shiftOnDay,type ShiftPattern} from './work-shifts.js';
export type RosterPattern=ShiftPattern&{venueItemId?:string|null;autoDisabled?:boolean;inferred?:boolean};
export type ShiftEvidence={venueItemId:string|null;guideMemberIds:string[];startsAt:Date;endsAt:Date};
export type ObservedShift={memberId:string;venueItemId:string;day:string};
const addDays=(d:string,n:number)=>new Date(Date.parse(d+'T00:00Z')+n*86400000).toISOString().slice(0,10);
const phase=(d:string)=>((shiftDistance('1970-01-01',d)%4)+4)%4;
export function inferShiftRoster(events:ShiftEvidence[],manual:RosterPattern[],allowed:Set<string>){
 const byGuide=new Map<string,Map<string,Set<string>>>(),observed:ObservedShift[]=[];
 const seen=new Set<string>();
 for(const e of events){
  if(!e.venueItemId)continue;
  const day=shiftDay(e.startsAt);
  for(const memberId of e.guideMemberIds){
   if(!allowed.has(memberId))continue;
   const key=JSON.stringify([memberId,e.venueItemId,day]);
   if(!seen.has(key)){seen.add(key);observed.push({memberId,venueItemId:e.venueItemId,day});}
   if(shiftDay(new Date(e.endsAt.getTime()-1))!==day||shiftMinute(e.startsAt)<660||shiftMinute(e.endsAt)>1260||shiftDay(e.endsAt)!==day)continue;
   const venues=byGuide.get(memberId)??new Map<string,Set<string>>(),days=venues.get(e.venueItemId)??new Set<string>();
   days.add(day);venues.set(e.venueItemId,days);byGuide.set(memberId,venues);
  }
 }
 const blocked=new Set(manual.map(p=>p.memberId)),candidates:{memberId:string;venueItemId:string;days:string[];phases:number[]}[]=[];
 for(const [memberId,venues] of byGuide){
  if(blocked.has(memberId)||venues.size!==1||new Set(observed.filter(o=>o.memberId===memberId).map(o=>o.venueItemId)).size!==1)continue;
  const [venueItemId,set]=[...venues][0],days=[...set].sort();
  if(days.length<3||shiftDistance(days[0],days[days.length-1])<4)continue;
  const phases=[0,1,2,3].filter(p=>days.every(d=>(phase(d)-p+4)%4<2));
  candidates.push({memberId,venueItemId,days,phases});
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
   const seed=group.find(c=>c.phases.length===1);
   if(!seed)continue;
   const anchorDay=addDays(seed.days[0],-((phase(seed.days[0])-seed.phases[0]+4)%4));
   teams.push({memberId:'',venueItemId,teamName:'1 смена',anchorDay,workDays:2,offDays:2,startMinute:660,endMinute:1260},{memberId:'',venueItemId,teamName:'2 смена',anchorDay:addDays(anchorDay,-2),workDays:2,offDays:2,startMinute:660,endMinute:1260});
  }else if(teams.length===1&&existing.every(p=>p.teamName===teams[0].teamName)&&teams[0].workDays===2&&teams[0].offDays===2){
   const p=teams[0];teams.push({...p,teamName:p.teamName==='1 смена'?'2 смена':'1 смена',anchorDay:addDays(p.anchorDay,2)});
  }
  if(teams.length!==2)continue;
  for(const c of group){
   const matches=teams.filter(p=>c.days.every(d=>{const cycle=p.workDays+p.offDays,offset=((shiftDistance(p.anchorDay,d)%cycle)+cycle)%cycle;return offset<p.workDays;})&&(p.workDays!==2||p.offDays!==2||c.phases.length===1));
   if(matches.length!==1)continue;
   const p=matches[0];
   // Inference is advisory; do not make a confirmed team's manual hours or anchor implicit for other guides.
   if(p.startMinute>660||p.endMinute<1260)continue;
   const cycle=p.workDays+p.offDays;
   const anchorDay=addDays(p.anchorDay,Math.floor(shiftDistance(p.anchorDay,c.days[0])/cycle)*cycle);
   inferred.push({...p,memberId:c.memberId,anchorDay,inferred:true,autoDisabled:false});
  }
 }
 return {patterns:[...manual.filter(p=>!p.autoDisabled),...inferred],observed};
}
