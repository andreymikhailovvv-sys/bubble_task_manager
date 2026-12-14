import type {Prisma} from '@prisma/client';
import {prisma} from '../db/prisma.js';
import {projectEfficiencyScores} from './efficiency-rating.service.js';

export const STRIKE_THRESHOLD=85;
export const STRIKE_CHECKPOINTS=[3,7,30,60,90,180,365] as const;
type State={score:number;activity:Date|null;zone:string};
type Event={occurredAt:Date;data:unknown};
const DAY=86400000;
function validZone(zone:string){try{new Intl.DateTimeFormat('en',{timeZone:zone});return zone;}catch{return 'UTC';}}
export function strikeDateKey(date:Date,zone:string){
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:validZone(zone),year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 return ['year','month','day'].map(k=>p.find(x=>x.type===k)?.value).join('-');
}
export function shiftStrikeDay(key:string,days:number){return new Date(Date.parse(key+'T00:00:00Z')+days*DAY).toISOString().slice(0,10);}
function readState(data:unknown,prefix:'before'|'after'):State{
 const row=(data&&typeof data==='object'?data:{}) as Record<string,unknown>;
 const raw=row[prefix+'Activity'];
 const activity=typeof raw==='string'?new Date(/(Z|[+-]\d{2}:?\d{2})$/i.test(raw)?raw:raw+'Z'):null;
 return {score:Number(row[prefix])||0,activity:activity&&Number.isFinite(activity.getTime())?activity:null,zone:validZone(String(row[prefix+'Zone']||'UTC'))};
}
const scoreAt=(s:State,at:number)=>projectEfficiencyScores({task:s.score,habit:0,ai:0,focus:0},s.activity,new Date(at),s.zone).task;
// Rating between writes can only decrease. Test the first instant of each
// civil day, and the post-action instant for each event, including DST days.
export function qualifiedStrikeDays(events:readonly Event[],current:State,start:Date,now:Date,zone:string){
 const from=start.getTime(),to=now.getTime(),days=new Set<string>();
 if(from>to)return [];
 const sorted=events.filter(e=>e.occurredAt.getTime()>=from&&e.occurredAt.getTime()<=to).slice().sort((a,b)=>a.occurredAt.getTime()-b.occurredAt.getTime());
 let state=sorted.length?readState(sorted[0].data,'before'):current,cursor=from;
 const interval=(end:number)=>{
  let at=cursor;
  while(at<=end&&scoreAt(state,at)>=STRIKE_THRESHOLD){
   const key=strikeDateKey(new Date(at),zone);days.add(key);
   if(strikeDateKey(new Date(end),zone)===key)break;
   let lo=at,hi=end;
   while(hi-lo>1){const mid=Math.floor((lo+hi)/2);if(strikeDateKey(new Date(mid),zone)===key)lo=mid;else hi=mid;}
   at=hi;
  }
 };
 for(const event of sorted){
  const at=event.occurredAt.getTime();
  if(at>cursor)interval(at-1);
  state=readState(event.data,'after');cursor=at;
  if(scoreAt(state,at)>=STRIKE_THRESHOLD)days.add(strikeDateKey(new Date(at),zone));
 }
 interval(to);
 return [...days].sort();
}
export function strikeSummary(keys:readonly string[],today:string){
 const set=new Set(keys.filter(k=>k<=today));
 const qualified=set.has(today);
 let streak=0,day=qualified?today:shiftStrikeDay(today,-1);
 while(set.has(day)){streak++;day=shiftStrikeDay(day,-1);}
 let best=0,n=0,previous='';
 for(const key of [...set].sort()){n=previous&&shiftStrikeDay(previous,1)===key?n+1:1;best=Math.max(best,n);previous=key;}
 const nextCheckpoint=STRIKE_CHECKPOINTS.find(n=>n>streak)??null;
 return {today,qualified,streak,best,checkpoint:qualified&&STRIKE_CHECKPOINTS.some(n=>n===streak)?streak:null,nextCheckpoint,daysUntil:nextCheckpoint===null?null:nextCheckpoint-streak,
  days:Array.from({length:7},(_,i)=>{const offset=i-3,key=shiftStrikeDay(today,offset);return {key,offset,qualified:set.has(key),checkpoint:qualified&&nextCheckpoint!==null&&offset===nextCheckpoint-streak?nextCheckpoint:null};})};
}
type UserRating={efficiencyScore:number;efficiencyLastActivityAt:Date|null;timeZone:string|null};
export async function syncPlannerStrike(tx:Prisma.TransactionClient,userId:string,user:UserRating,now=new Date()){
 const zone=validZone(user.timeZone||'UTC'),today=strikeDateKey(now,zone);
 const cursor=await tx.plannerAchievementEvent.findUnique({where:{userId_kind_key:{userId,kind:'strikeCursor',key:'v1'}},select:{occurredAt:true}});
 const activation=await tx.plannerAchievementLevel.findUniqueOrThrow({where:{level:2},select:{activatedAt:true}});
 const start=cursor?.occurredAt??activation.activatedAt;
 const events=await tx.plannerAchievementEvent.findMany({where:{userId,kind:'ratingHistory',occurredAt:{gte:start,lte:now}},orderBy:{occurredAt:'asc'},select:{occurredAt:true,data:true}});
 // Without historical events, don't infer days before the last known activity.
 const baseline=!cursor&&!events.length?new Date(Math.max(start.getTime(),user.efficiencyLastActivityAt?.getTime()??now.getTime())):start;
 const keys=qualifiedStrikeDays(events,{score:user.efficiencyScore,activity:user.efficiencyLastActivityAt,zone},baseline,now,zone);
 if(keys.length)await tx.plannerAchievementEvent.createMany({data:keys.map(key=>({userId,kind:'strikeDay',key,occurredAt:now})),skipDuplicates:true});
 await tx.plannerAchievementEvent.upsert({where:{userId_kind_key:{userId,kind:'strikeCursor',key:'v1'}},create:{userId,kind:'strikeCursor',key:'v1',occurredAt:now},update:{occurredAt:now}});
 const days=await tx.plannerAchievementEvent.findMany({where:{userId,kind:'strikeDay'},select:{key:true}});
 return strikeSummary(days.map(row=>row.key),today);
}
export async function getPlannerStrike(userId:string){
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`;
  const user=await tx.user.findUniqueOrThrow({where:{id:userId},select:{efficiencyScore:true,efficiencyLastActivityAt:true,timeZone:true}});
  return {userId,...await syncPlannerStrike(tx,userId,user)};
 },{timeout:15000});
}
