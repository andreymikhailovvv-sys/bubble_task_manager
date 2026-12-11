import {randomUUID} from 'node:crypto';
import {prisma} from '../db/prisma.js';
const MAX_GAP_MS=45_000;
type Action='start'|'tick'|'stop';
function idOf(data:unknown){return data&&typeof data==='object'&&!Array.isArray(data)?(data as Record<string,unknown>).sessionId:undefined;}
export function focusElapsedSeconds(previous:Date,now:Date,levelStart:Date){
 const gap=now.getTime()-previous.getTime();
 if(gap<=0||gap>MAX_GAP_MS)return 0;
 return Math.max(0,(now.getTime()-Math.max(previous.getTime(),levelStart.getTime()))/1000);
}
export async function recordAchievementFocus(userId:string,sessionId:string,action:Action){
 return prisma.$transaction(async tx=>{
   // One authoritative clock per account: another tab/device cannot double-count time.
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`;
   const now=new Date(),key={userId,kind:'focusClock',key:'active'};
   const clock=await tx.plannerAchievementEvent.findUnique({where:{userId_kind_key:key}});
   if(action==='start'){
     if(idOf(clock?.data)===sessionId)return {accepted:true};
     await tx.plannerAchievementEvent.upsert({where:{userId_kind_key:key},create:{...key,occurredAt:now,data:{sessionId}},update:{occurredAt:now,data:{sessionId}}});
     return {accepted:true};
   }
   if(!clock||idOf(clock.data)!==sessionId)return {accepted:false};
   const progress=await tx.plannerAchievementProgress.findFirst({where:{userId,completedAt:null,catalogVersion:2,level:{in:[4,8]}},orderBy:{level:'desc'}});
   const seconds=progress?focusElapsedSeconds(clock.occurredAt,now,progress.startedAt):0;
   if(seconds>0)await tx.plannerAchievementEvent.create({data:{userId,kind:'focusSeconds',key:randomUUID(),occurredAt:now,data:{seconds}}});
   if(action==='stop')await tx.plannerAchievementEvent.delete({where:{userId_kind_key:key}});
   else await tx.plannerAchievementEvent.update({where:{userId_kind_key:key},data:{occurredAt:now}});
   return {accepted:true};
 });
}
