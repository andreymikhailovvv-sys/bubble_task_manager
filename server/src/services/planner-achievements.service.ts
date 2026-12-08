import {Prisma} from '@prisma/client';
import {grantRatingOnce} from './ai-request-rating.service.js';
import type {EfficiencyBucketKey} from './efficiency-rating.service.js';
import {prisma} from '../db/prisma.js';

type Metric='workspaceEntry'|'firstTask'|'firstHabit'|'tasks'|'subtasks'|'combined'|'habitStreak'|'habitDays'|'notes'|'recurrences'|'aiProposals'|'rating';
type Definition={key:Metric;title:string;target:number;bonus:number;bucket:EfficiencyBucketKey};
const task=(target:number,bonus:number):Definition=>({key:'tasks',title:'Выполнить '+target+' задач',target,bonus,bucket:'task'});
const sub=(target:number,bonus:number):Definition=>({key:'subtasks',title:'Выполнить '+target+' подзадач',target,bonus,bucket:'task'});
const streak=(target:number,bonus:number):Definition=>({key:'habitStreak',title:'Серия привычки: '+target+' дней по расписанию',target,bonus,bucket:'habit'});
const habits=(target:number,bonus:number):Definition=>({key:'habitDays',title:'Выполнить привычки '+target+' раз',target,bonus,bucket:'habit'});
const ai=(target:number,bonus:number):Definition=>({key:'aiProposals',title:'Применить '+target+' предложений ИИ',target,bonus,bucket:'ai'});
const repeat=(target:number,bonus:number):Definition=>({key:'recurrences',title:'Выполнить '+target+' повторений регулярных задач',target,bonus,bucket:'task'});
const rating=(target:number,bonus:number):Definition=>({key:'rating',title:'Достичь рейтинга эффективности '+target+'%',target,bonus,bucket:'task'});
export const ACHIEVEMENT_LEVELS:readonly (readonly Definition[])[]=[
 [{key:'workspaceEntry',title:'Зайти в Планировыч AI',target:1,bonus:3,bucket:'task'},{key:'firstTask',title:'Создать первую задачу',target:1,bonus:4,bucket:'task'},{key:'firstHabit',title:'Создать первую привычку',target:1,bonus:5,bucket:'habit'}],
 [task(5,3),sub(10,4),streak(10,5)],
 [task(10,4),{key:'notes',title:'Создать 5 заметок',target:5,bonus:5,bucket:'task'},habits(15,6)],
 [sub(20,5),ai(5,6),streak(14,7)],
 [task(20,6),repeat(10,7),habits(30,8)],
 [sub(30,7),streak(21,8),rating(60,9)],
 [task(30,9),ai(15,10),habits(50,11)],
 [sub(50,11),streak(30,12),repeat(20,13)],
 [task(40,13),ai(25,14),rating(75,15)],
 [sub(60,15),streak(40,16),habits(100,17)],
 [{key:'combined',title:'Выполнить 100 задач и подзадач',target:100,bonus:19,bucket:'task'},streak(50,20),rating(90,21)]
];
type HabitRow={habitId:string;dateKey:string;amount:number;targetAtCompletion:number};
export function longestNewHabitStreak(rows:ReadonlyArray<HabitRow>){
 const habits=new Map<string,Map<string,{amount:number;target:number}>>();
 for(const row of rows){
   const dates=habits.get(row.habitId)??new Map<string,{amount:number;target:number}>();
   const day=dates.get(row.dateKey)??{amount:0,target:1};
   day.amount+=row.amount;day.target=Math.max(day.target,row.targetAtCompletion);
   dates.set(row.dateKey,day);habits.set(row.habitId,dates);
 }
 let best=0;
 for(const dates of habits.values()){
   let previous:number|undefined,series=0;
   for(const [key,day] of [...dates].sort(([a],[b])=>a.localeCompare(b))){
     if(day.amount<day.target)continue;
     const number=dayNumber(key);if(!Number.isFinite(number))continue;
     series=previous!==undefined&&number===previous+1?series+1:1;
     previous=number;best=Math.max(best,series);
   }
 }
 return Math.min(best,10);
}
const dayNumber=(key:string)=>Date.parse(key+'T00:00:00Z')/86400000;
function localKey(date:Date,timeZone:string){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const get=(type:string)=>parts.find(p=>p.type===type)?.value||'';
 return get('year')+'-'+get('month')+'-'+get('day');
}
type Day={habitId:string;dateKey:string;recurrenceType:string;weekdays:unknown;intervalDays:number|null;origin:string};
function isDay(value:unknown):value is Day{
 if(!value||typeof value!=='object')return false;
 const d=value as Partial<Day>;
 return typeof d.habitId==='string'&&typeof d.dateKey==='string'&&typeof d.origin==='string'&&typeof d.recurrenceType==='string';
}
function scheduled(day:number,d:Day){
 if(d.recurrenceType==='WEEKDAYS')return Array.isArray(d.weekdays)&&d.weekdays.includes(new Date(day*86400000).getUTCDay());
 if(d.recurrenceType==='INTERVAL')return (day-dayNumber(d.origin))%Math.max(1,d.intervalDays??1)===0;
 return true;
}
// Only a live series may carry into a new level; old broken series do not.
export function scheduledStreak(days:readonly Day[],start:string,today:string){
 const groups=new Map<string,Map<string,Day>>();
 for(const d of days){if(d.dateKey>today||!Number.isFinite(dayNumber(d.dateKey)))continue;const group=groups.get(d.habitId)??new Map<string,Day>();group.set(d.dateKey,d);groups.set(d.habitId,group);}
 let best=0;
 for(const group of groups.values()){
   let previous:Day|undefined,n=0;
   for(const d of [...group.values()].sort((a,b)=>a.dateKey.localeCompare(b.dateKey))){
     let missed=false;
     if(previous){for(let gap=dayNumber(previous.dateKey)+1;gap<dayNumber(d.dateKey);gap++){if(scheduled(gap,previous)){missed=true;break;}}}
     n=previous&&!missed?n+1:1;previous=d;
     if(d.dateKey>=start)best=Math.max(best,n);
   }
   if(previous){let live=true;for(let gap=dayNumber(previous.dateKey)+1;gap<dayNumber(today);gap++){if(scheduled(gap,previous)){live=false;break;}}if(live)best=Math.max(best,n);}
 }
 return Math.min(best,50);
}
const savedValues=(value:Prisma.JsonValue):Record<string,number>=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).filter((entry):entry is [string,number]=>typeof entry[1]==='number')):{};
const rewardKey=(level:number,key:Metric)=>'achievement:'+(level===1?'intro':level-1)+':'+(key==='habitStreak'?'habit-streak':key);
function itemsFor(level:number,values:Record<string,number>){
 return ACHIEVEMENT_LEVELS[level-1].map(({key,title,target})=>({key,title,target,value:Math.min(target,Math.max(0,values[key]??0))}));
}
export async function getPlannerAchievements(userId:string){
 const snapshot=await prisma.$transaction(async tx=>{
   // Lock the account before touching progress. Concurrent devices cannot unlock twice.
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`;
   const [activation,user]=await Promise.all([tx.plannerAchievementLevel.findUniqueOrThrow({where:{level:1}}),tx.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}})]);
   let tz=user.timeZone||'UTC';try{localKey(activation.activatedAt,tz);}catch{tz='UTC';}
   const now=new Date(),today=localKey(now,tz),launch=localKey(activation.activatedAt,tz);
   let progress=await tx.plannerAchievementProgress.findFirst({where:{userId},orderBy:{level:'desc'}});
   if(!progress)progress=await tx.plannerAchievementProgress.create({data:{userId,level:1,startedAt:now}});
   const rows=await tx.habitCompletion.findMany({where:{userId,source:'MANUAL',createdAt:{gte:activation.activatedAt},completedAt:{gte:activation.activatedAt,lte:now},dateKey:{gte:launch,lte:today}},select:{habitId:true,dateKey:true,amount:true,targetAtCompletion:true,createdAt:true,completedAt:true,habit:{select:{recurrenceType:true,weekdays:true,intervalDays:true,createdAt:true}}}});
   const historical=new Map<string,{day:Day;amount:number;target:number}>();
   for(const row of rows){
     if(localKey(row.createdAt,tz)!==row.dateKey||localKey(row.completedAt,tz)!==row.dateKey)continue;
     const key=row.habitId+':'+row.dateKey;
     const day:Day={habitId:row.habitId,dateKey:row.dateKey,recurrenceType:row.habit.recurrenceType,weekdays:row.habit.weekdays,intervalDays:row.habit.intervalDays,origin:localKey(row.habit.createdAt,tz)};
     if(!scheduled(dayNumber(day.dateKey),day))continue;
     const prior=historical.get(key)??{day,amount:0,target:1};
     prior.amount+=row.amount;prior.target=Math.max(prior.target,row.targetAtCompletion);historical.set(key,prior);
   }
   const dayEvents=await tx.plannerAchievementEvent.findMany({where:{userId,kind:'habitDays'},select:{data:true}});
   const days:Day[]=[...historical.values()].filter(r=>r.amount>=r.target).map(r=>r.day);
   for(const event of dayEvents){const data:unknown=event.data;if(isDay(data))days.push(data);}
   while(!progress.completedAt){
     const level:number=progress.level;
     const start:Date=progress.startedAt;
     const [tasks,subtasks,events]=await Promise.all([
       tx.plannerAchievementTask.count({where:{userId,level:1,isSubtask:false,completedAt:{gte:start}}}),
       tx.plannerAchievementTask.count({where:{userId,level:1,isSubtask:true,completedAt:{gte:start}}}),
       tx.plannerAchievementEvent.groupBy({by:['kind'],where:{userId,occurredAt:{gte:start}},_count:{_all:true}})
     ]);
     const counts=Object.fromEntries(events.map(row=>[row.kind,row._count._all]));
     const intro=level===1?await tx.plannerAchievementEvent.findMany({where:{userId,kind:{in:['workspaceEntry','firstTask','firstHabit']}},select:{kind:true}}):[];
     const introKinds=new Set(intro.map(e=>e.kind));
     const series=scheduledStreak(days,localKey(start,tz),today);
     const liveValues:Record<Metric,number>={workspaceEntry:Number(introKinds.has('workspaceEntry')),firstTask:Number(introKinds.has('firstTask')),firstHabit:Number(introKinds.has('firstHabit')),tasks,subtasks,combined:tasks+subtasks,notes:counts.notes??0,aiProposals:counts.aiProposals??0,recurrences:counts.recurrences??0,habitDays:counts.habitDays??0,habitStreak:Math.max(series,progress.bestHabitStreak,level===2?longestNewHabitStreak(rows.filter(row=>row.createdAt>=start)):0),rating:Math.floor(progress.peakRating)};
     const values=savedValues(progress.values);
     for(const def of ACHIEVEMENT_LEVELS[level-1])values[def.key]=Math.min(def.target,Math.max(values[def.key]??0,liveValues[def.key]));
     const complete=ACHIEVEMENT_LEVELS[level-1].every(d=>values[d.key]>=d.target);
     progress=await tx.plannerAchievementProgress.update({where:{userId_level:{userId,level}},data:{values,bestHabitStreak:values.habitStreak??progress.bestHabitStreak,...(complete?{completedAt:now}:{})}});
     if(!complete||level===ACHIEVEMENT_LEVELS.length)break;
     progress=await tx.plannerAchievementProgress.create({data:{userId,level:level+1,startedAt:now}});
   }
   const all=await tx.plannerAchievementProgress.findMany({where:{userId},orderBy:{level:'asc'}});
   const first=all.find(p=>p.level===2);
   const legacy=first?savedValues(first.values):{};
   const previous=all.find(p=>p.level===progress.level-1);
   const rewards=all.flatMap(p=>itemsFor(p.level,savedValues(p.values)).filter(i=>i.value>=i.target).map(i=>({level:p.level,def:ACHIEVEMENT_LEVELS[p.level-1].find(d=>d.key===i.key)!})));
   return {level:progress.level,activatedAt:progress.startedAt.toISOString(),tasks:legacy.tasks??0,subtasks:legacy.subtasks??0,habitStreak:legacy.habitStreak??0,items:itemsFor(progress.level,savedValues(progress.values)),finished:progress.level===ACHIEVEMENT_LEVELS.length&&!!progress.completedAt,previousCompleted:previous?{level:previous.level,items:itemsFor(previous.level,savedValues(previous.values))}:null,rewards};
 },{timeout:15000});
 // The existing unique rating grant guarantees exactly-once payouts, including on retry.
 const grants=await prisma.aiRequestRatingGrant.findMany({where:{userId,requestKey:{in:snapshot.rewards.map(({level,def})=>rewardKey(level,def.key))}},select:{requestKey:true}});
 const granted=new Set(grants.map(g=>g.requestKey));
 for(const {level,def} of snapshot.rewards){const key=rewardKey(level,def.key);if(!granted.has(key))await grantRatingOnce(userId,key,def.bonus,def.bucket);}
 const {rewards,...response}=snapshot;return response;
}
