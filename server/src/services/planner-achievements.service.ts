import {Prisma} from '@prisma/client';
import {grantRatingOnce} from './ai-request-rating.service.js';
import type {EfficiencyBucketKey} from './efficiency-rating.service.js';
import {prisma} from '../db/prisma.js';
import {ACHIEVEMENT_LEVELS_V2,type AchievementMetricV2} from '../config/planner-achievements-v2.js';
import {projectEfficiencyScores} from './efficiency-rating.service.js';
import {MASCOT_ACCESSORIES} from '../config/mascot-accessories.js';
import {MASCOT_SKINS} from '../config/mascot-skins.js';
import {syncPlannerStrike} from './planner-strike.service.js';
import {ratingStreakDays,readEventNumber} from './planner-achievement-metrics.js';

type Metric='workspaceEntry'|'firstTask'|'firstHabit'|'tasks'|'subtasks'|'combined'|'habitStreak'|'habitDays'|'notes'|'recurrences'|'aiProposals'|'rating';
type Definition={key:Metric;title:string;target:number;bonus:number;bucket:EfficiencyBucketKey};
const task=(target:number,bonus:number):Definition=>({key:'tasks',title:'Выполнить '+target+' задач',target,bonus,bucket:'task'});
const sub=(target:number,bonus:number):Definition=>({key:'subtasks',title:'Выполнить '+target+' подзадач',target,bonus,bucket:'task'});
const streak=(target:number,bonus:number):Definition=>({key:'habitStreak',title:'Серия привычки: '+target+' дней по расписанию',target,bonus,bucket:'habit'});
const habits=(target:number,bonus:number):Definition=>({key:'habitDays',title:'Выполнить привычки '+target+' раз',target,bonus,bucket:'habit'});
const ai=(target:number,bonus:number):Definition=>({key:'aiProposals',title:'Применить '+target+' предложений ИИ',target,bonus,bucket:'ai'});
const repeat=(target:number,bonus:number):Definition=>({key:'recurrences',title:'Выполнить '+target+' повторений регулярных задач',target,bonus,bucket:'task'});
const rating=(target:number,bonus:number):Definition=>({key:'rating',title:'Достичь рейтинга эффективности '+target+'%',target,bonus,bucket:'task'});
const LEGACY_ACHIEVEMENT_LEVELS:readonly (readonly Definition[])[]=[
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
export const ACHIEVEMENT_LEVELS=ACHIEVEMENT_LEVELS_V2.map(l=>l.items);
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
// Replaced challenges occupy the same reward slot; never pay twice for it.
const rewardKey=(level:number,key:string)=>'achievement:'+(level===1?'intro':level-1)+':'+(level===6&&key==='goalCreated'?'notes':key==='habitStreak'?'habit-streak':key==='strikeStreak'?(level===8?'rating':level===9?'ratingStreak':'subtasks'):key);
function itemsFor(level:number,values:Record<string,number>){
 return ACHIEVEMENT_LEVELS[level-1].map(({key,title,target,help})=>({key,title,target,...(help?{help}:{}),value:Math.min(target,Math.max(0,values[key]??0))}));
}
export async function getPlannerAchievements(userId:string){
 const snapshot=await prisma.$transaction(async tx=>{
   // Lock the account before touching progress. Concurrent devices cannot unlock twice.
   await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${userId} FOR UPDATE`;
   const [activation,v2Activation,user]=await Promise.all([tx.plannerAchievementLevel.findUniqueOrThrow({where:{level:1}}),tx.plannerAchievementLevel.findUniqueOrThrow({where:{level:2}}),tx.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true,efficiencyScore:true,efficiencyTaskScore:true,efficiencyHabitScore:true,efficiencyAiScore:true,efficiencyFocusScore:true,efficiencyLastActivityAt:true}})]);
   let tz=user.timeZone||'UTC';try{localKey(activation.activatedAt,tz);}catch{tz='UTC';}
   const now=new Date(),today=localKey(now,tz);
   const strike=await syncPlannerStrike(tx,userId,user,now);
   const activeHabits=await tx.habit.findMany({where:{userId,isArchived:false,isAutoCompleted:false,finishedAt:null},select:{id:true}});
   const activeHabitIds=new Set(activeHabits.map(h=>h.id));
   let progress=await tx.plannerAchievementProgress.findFirst({where:{userId,level:{lte:ACHIEVEMENT_LEVELS.length}},orderBy:{level:'desc'}});
   if(!progress)progress=await tx.plannerAchievementProgress.create({data:{userId,level:1,startedAt:now}});
   // A higher unlocked level is durable proof that the introduction is behind the user.
   // Repair missing or inconsistent intro rows without retroactive rating grants.
   if(progress.level>1){
     const intro=await tx.plannerAchievementProgress.findUnique({where:{userId_level:{userId,level:1}}});
     if(!intro?.completedAt){const data={values:{workspaceEntry:1,firstTask:1,firstHabit:1},completedAt:progress.startedAt,catalogVersion:0};
       await tx.plannerAchievementProgress.upsert({where:{userId_level:{userId,level:1}},create:{userId,level:1,startedAt:progress.startedAt,...data},update:data});}
   }
   const rows=await tx.habitCompletion.findMany({where:{userId,source:'MANUAL',habitId:{in:[...activeHabitIds]},completedAt:{lte:now},dateKey:{lte:today}},select:{habitId:true,dateKey:true,amount:true,targetAtCompletion:true,createdAt:true,completedAt:true,habit:{select:{recurrenceType:true,weekdays:true,intervalDays:true,createdAt:true}}}});
   const historical=new Map<string,{day:Day;amount:number;target:number}>();
   for(const row of rows){
     // A manual completion belongs to its selected calendar day, even when logged later.
     if(row.dateKey<localKey(row.habit.createdAt,tz))continue;
     const key=row.habitId+':'+row.dateKey;
     const day:Day={habitId:row.habitId,dateKey:row.dateKey,recurrenceType:row.habit.recurrenceType,weekdays:row.habit.weekdays,intervalDays:row.habit.intervalDays,origin:localKey(row.habit.createdAt,tz)};
     if(!scheduled(dayNumber(day.dateKey),day))continue;
     const prior=historical.get(key)??{day,amount:0,target:1};
     prior.amount+=row.amount;prior.target=Math.max(prior.target,row.targetAtCompletion);historical.set(key,prior);
   }
   const dayEvents=await tx.plannerAchievementEvent.findMany({where:{userId,kind:'habitDays'},select:{data:true}});
   const days:Day[]=[...historical.values()].filter(r=>r.amount>=r.target).map(r=>r.day);
   for(const event of dayEvents){const data:unknown=event.data;if(isDay(data)&&activeHabitIds.has(data.habitId))days.push(data);}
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
     const series=scheduledStreak(days,'0000-01-01',today);
     const metrics=ACHIEVEMENT_LEVELS[level-1];
     const has=(key:AchievementMetricV2)=>metrics.some(d=>d.key===key);
     const [goalEvents,focusEvents,ratingEvents]=await Promise.all([
       has('goalProgress')?tx.plannerAchievementEvent.findMany({where:{userId,kind:'goalProgress',occurredAt:{gte:start,lte:now}},select:{data:true}}):[],
       has('focusMinutes')?tx.plannerAchievementEvent.findMany({where:{userId,kind:'focusSeconds',occurredAt:{gte:start,lte:now}},select:{data:true}}):[],
       has('ratingStreak')?tx.plannerAchievementEvent.findMany({where:{userId,kind:'ratingHistory',occurredAt:{gte:new Date(Math.max(start.getTime(),v2Activation.activatedAt.getTime())),lte:now}},orderBy:{occurredAt:'asc'},select:{data:true,occurredAt:true}}):[]
     ]);
     const projected=projectEfficiencyScores({task:user.efficiencyTaskScore,habit:user.efficiencyHabitScore,ai:user.efficiencyAiScore,focus:user.efficiencyFocusScore},user.efficiencyLastActivityAt,now,tz);
     const rating=Math.floor(Math.min(100,Object.values(projected).reduce((a,b)=>a+b,0)));
     const goalProgress=Math.floor(goalEvents.reduce((max,e)=>Math.max(max,readEventNumber(e.data,'after')),0));
     const focusMinutes=Math.floor(focusEvents.reduce((sum,e)=>sum+readEventNumber(e.data,'seconds'),0)/60);
     const liveValues:Record<AchievementMetricV2,number>={
       workspaceEntry:Number(introKinds.has('workspaceEntry')),firstTask:Number(introKinds.has('firstTask')),firstHabit:Number(introKinds.has('firstHabit')),
       tasks,subtasks,notes:counts.notes??0,goalCreated:counts.goalCreated??0,aiTaskCreated:counts.aiTaskCreated??0,
       habitStreak:series,
       rating:Math.max(rating,Math.floor(progress.peakRating)),goalProgress,focusMinutes,
       strikeStreak:strike.best,
       ratingStreak:has('ratingStreak')?ratingStreakDays(ratingEvents,{score:user.efficiencyScore,activity:user.efficiencyLastActivityAt,zone:tz},new Date(Math.max(start.getTime(),v2Activation.activatedAt.getTime())),now):0
     };
     const values=savedValues(progress.values);
     // A completed former level-six challenge remains earned, including its
     // existing reward slot. Partial note counts do not count as a goal.
     if(level===6&&(values.notes??0)>=15)values.goalCreated=1;
     for(const def of ACHIEVEMENT_LEVELS[level-1])values[def.key]=Math.min(def.target,def.key==='habitStreak'&&(values[def.key]??0)<def.target?liveValues[def.key]:Math.max(values[def.key]??0,liveValues[def.key]));
     const complete=ACHIEVEMENT_LEVELS[level-1].every(d=>values[d.key]>=d.target);
     progress=await tx.plannerAchievementProgress.update({where:{userId_level:{userId,level}},data:{values,bestHabitStreak:values.habitStreak??progress.bestHabitStreak,...(complete?{completedAt:now}:{})}});
     if(!complete||level===ACHIEVEMENT_LEVELS.length)break;
     progress=await tx.plannerAchievementProgress.create({data:{userId,level:level+1,startedAt:now}});
   }
   const all=await tx.plannerAchievementProgress.findMany({where:{userId},orderBy:{level:'asc'}});
   const first=all.find(p=>p.level===2);
   const legacy=first?savedValues(first.values):{};
   const previous=all.find(p=>p.level===progress.level-1);
   const visibleItems=(p:NonNullable<typeof progress>)=>itemsFor(p.level,p.completedAt?Object.fromEntries(ACHIEVEMENT_LEVELS[p.level-1].map(d=>[d.key,d.target])):savedValues(p.values));
   const rewards=all.flatMap(p=>{
     if(p.catalogVersion===0)return []; // Courtesy intro unlock, not a new rating event.
     const defs=p.catalogVersion===1?LEGACY_ACHIEVEMENT_LEVELS[p.level-1]:ACHIEVEMENT_LEVELS[p.level-1];
     const values=savedValues(p.values);
     if(p.level===6&&p.catalogVersion>1&&(values.notes??0)>=15)values.goalCreated=1;
     return (defs??[]).filter(d=>(values[d.key]??0)>=d.target).map(def=>({level:p.level,def}));
   });
   const levels=ACHIEVEMENT_LEVELS_V2.map(l=>{
     const p=all.find(row=>row.level===l.level);
     return {level:l.level,title:l.title,status:p?.completedAt?'completed':p&&l.level===progress!.level?'active':'locked',
       grandfathered:!!p?.completedAt&&p.catalogVersion<=1,
       rewards:[...MASCOT_ACCESSORIES.filter(a=>a.level===l.level).map(a=>({id:a.id,variant:a.variant,kind:'accessory' as const,name:a.name})),...MASCOT_SKINS.filter(s=>s.achievementLevel===l.level).map(s=>({id:s.id,variant:s.variant,kind:'skin' as const,name:s.name}))],
       items:p?visibleItems(p):itemsFor(l.level,{})};
   });
   return {level:progress.level,levelTitle:ACHIEVEMENT_LEVELS_V2[progress.level-1].title,levels,activatedAt:progress.startedAt.toISOString(),
     tasks:Math.min(3,legacy.tasks??0),subtasks:Math.min(5,legacy.subtasks??0),habitStreak:Math.min(2,legacy.habitStreak??0),
     items:visibleItems(progress),finished:progress.level===ACHIEVEMENT_LEVELS.length&&!!progress.completedAt,
     previousCompleted:previous?{level:previous.level,title:ACHIEVEMENT_LEVELS_V2[previous.level-1].title,items:visibleItems(previous)}:null,rewards};
 },{timeout:15000});
 // The existing unique rating grant guarantees exactly-once payouts, including on retry.
 const grants=await prisma.aiRequestRatingGrant.findMany({where:{userId,requestKey:{in:snapshot.rewards.map(({level,def})=>rewardKey(level,def.key))}},select:{requestKey:true}});
 const granted=new Set(grants.map(g=>g.requestKey));
 for(const {level,def} of snapshot.rewards){const key=rewardKey(level,def.key);if(!granted.has(key))await grantRatingOnce(userId,key,def.bonus,def.bucket);}
 const {rewards,...response}=snapshot;return response;
}
