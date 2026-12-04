import { grantRatingOnce } from './ai-request-rating.service.js';
import {prisma} from '../db/prisma.js';
export function longestNewHabitStreak(rows:ReadonlyArray<{habitId:string;dateKey:string;amount:number;targetAtCompletion:number}>){
 const habits=new Map<string,Map<string,{amount:number;target:number}>>();
 for(const row of rows){
   const dates=habits.get(row.habitId)??new Map<string,{amount:number;target:number}>();
   const day=dates.get(row.dateKey)??{amount:0,target:1};
   day.amount+=row.amount;day.target=Math.max(day.target,row.targetAtCompletion);
   dates.set(row.dateKey,day);habits.set(row.habitId,dates);
 }
 let best=0;
 for(const dates of habits.values()){
   let previous:number|undefined,streak=0;
   for(const [key,day] of [...dates].sort(([a],[b])=>a.localeCompare(b))){
     if(day.amount<day.target)continue;
     const number=Date.parse(key+'T00:00:00Z')/86400000;
     if(!Number.isFinite(number))continue;
     streak=previous!==undefined&&number===previous+1?streak+1:1;
     previous=number;best=Math.max(best,streak);
   }
 }
 return Math.min(best,10);
}
function localKey(date:Date,timeZone:string){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const get=(type:string)=>parts.find(p=>p.type===type)?.value||'';
 return get('year')+'-'+get('month')+'-'+get('day');
}
export async function getPlannerAchievements(userId:string){
 const level=1;
 const [activation,user]=await Promise.all([prisma.plannerAchievementLevel.findUniqueOrThrow({where:{level}}),prisma.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}})]);
 let tz=user.timeZone||'UTC';try{localKey(activation.activatedAt,tz);}catch{tz='UTC';}
 const start=localKey(activation.activatedAt,tz),today=localKey(new Date(),tz);
 const [tasks,subtasks,rows]=await Promise.all([
   prisma.plannerAchievementTask.count({where:{userId,level,isSubtask:false}}),
   prisma.plannerAchievementTask.count({where:{userId,level,isSubtask:true}}),
   prisma.habitCompletion.findMany({where:{userId,source:'MANUAL',createdAt:{gte:activation.activatedAt},completedAt:{gte:activation.activatedAt,lte:new Date()},dateKey:{gte:start,lte:today}},select:{habitId:true,dateKey:true,amount:true,targetAtCompletion:true}})
 ]);
 const streak=longestNewHabitStreak(rows);
 // Preserve the best series across devices and subsequent habit edits.
 await prisma.plannerAchievementProgress.upsert({where:{userId_level:{userId,level}},create:{userId,level,bestHabitStreak:streak},update:{}});
 await prisma.plannerAchievementProgress.updateMany({where:{userId,level,bestHabitStreak:{lt:streak}},data:{bestHabitStreak:streak}});
 const progress=await prisma.plannerAchievementProgress.findUniqueOrThrow({where:{userId_level:{userId,level}}});
 // A unique grant key makes these rewards permanent and idempotent across devices.
 if(tasks>=5)await grantRatingOnce(userId,'achievement:1:tasks',3,'task');
 if(subtasks>=10)await grantRatingOnce(userId,'achievement:1:subtasks',4,'task');
 if(progress.bestHabitStreak>=10)await grantRatingOnce(userId,'achievement:1:habit-streak',5,'habit');
 return {level,activatedAt:activation.activatedAt.toISOString(),tasks:Math.min(tasks,5),subtasks:Math.min(subtasks,10),habitStreak:progress.bestHabitStreak};
}
