import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prisma} from '../src/db/prisma.js';
import {getPlannerAchievements} from '../src/services/planner-achievements.service.js';
test('task migration excludes old events while habit streaks include historical scheduled days',async()=>{
 assert.ok(process.env.DATABASE_URL?.startsWith('postgresql://'));
 const activation=await prisma.plannerAchievementLevel.findUniqueOrThrow({where:{level:1}});
 const user=await prisma.user.create({data:{email:'achievement-'+randomUUID()+'@example.test',timeZone:'UTC'}});
 try{
   await prisma.plannerAchievementProgress.create({data:{userId:user.id,level:2,startedAt:activation.activatedAt}});
   const task=await prisma.task.create({data:{userId:user.id,title:'Root'}});
   const subtask=await prisma.task.create({data:{userId:user.id,title:'Child',parentTaskId:task.id}});
   const event=await prisma.task.create({data:{userId:user.id,title:'Event',taskType:'EVENT'}});
   const old=new Date(activation.activatedAt.getTime()-1000);
   const completion=(taskId:string,createdAt?:Date)=>prisma.taskActivityEvent.create({data:{taskId,actorId:user.id,type:'status_changed',details:{beforeStatus:'TODO',afterStatus:'DONE'},...(createdAt?{createdAt}:{})}});
   await completion(task.id,old);
   assert.equal((await getPlannerAchievements(user.id)).tasks,0);
   await completion(task.id);await completion(task.id);await completion(subtask.id);await completion(event.id);
   let progress=await getPlannerAchievements(user.id);
   assert.equal(progress.tasks,1);assert.equal(progress.subtasks,1);assert.equal(progress.habitStreak,0);
   const yesterday=new Date(Date.now()-86400000);
   const historicalKey=yesterday.toISOString().slice(0,10);
   const habit=await prisma.habit.create({data:{userId:user.id,name:'Habit',targetCount:2,createdAt:new Date(yesterday.getTime()-86400000)}});
   const today=new Date().toISOString().slice(0,10);
   await prisma.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:historicalKey,amount:2,targetAtCompletion:2,createdAt:yesterday,completedAt:yesterday}});
   assert.equal((await getPlannerAchievements(user.id)).habitStreak,1,'A genuine historical completion counts without a post-launch event');
   await prisma.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:today,amount:1,targetAtCompletion:2}});
   assert.equal((await getPlannerAchievements(user.id)).habitStreak,1,'An incomplete current day does not extend the series');
   assert.equal(await prisma.plannerAchievementEvent.count({where:{userId:user.id,kind:'habitDays'}}),0);
   // A real completion can arrive after a transaction starts. The old trigger
   // compared against the frozen transaction timestamp and lost the day.
   await prisma.$transaction(async tx=>{
     await tx.$queryRaw`SELECT 1::integer AS ok FROM pg_sleep(0.03)`;
     const [clock]=await tx.$queryRaw<Array<{completedAt:Date;startedAt:Date}>>`SELECT (clock_timestamp() AT TIME ZONE 'UTC')::TIMESTAMP(3) AS "completedAt", (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::TIMESTAMP(3) AS "startedAt"`;
     assert.ok(clock.completedAt.getTime()>clock.startedAt.getTime());
     await tx.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:today,amount:1,targetAtCompletion:2,completedAt:clock.completedAt}});
   });
   progress=await getPlannerAchievements(user.id);
   assert.equal(await prisma.plannerAchievementEvent.count({where:{userId:user.id,kind:'habitDays'}}),1);
   assert.equal(progress.habitStreak,2,'Completing today extends yesterday’s series');
   const futureHabit=await prisma.habit.create({data:{userId:user.id,name:'Future',targetCount:1}});
   await prisma.habitCompletion.create({data:{userId:user.id,habitId:futureHabit.id,dateKey:today,amount:1,targetAtCompletion:1,completedAt:new Date(Date.now()+60_000)}});
   assert.equal(await prisma.plannerAchievementEvent.count({where:{userId:user.id,kind:'habitDays'}}),1);
   await prisma.task.delete({where:{id:task.id}});
   progress=await getPlannerAchievements(user.id);
   assert.equal(progress.tasks,1);assert.equal(progress.subtasks,1);
 }finally{await prisma.user.delete({where:{id:user.id}});await prisma.$disconnect();}
});

test('unlock is per-account, preserves completed rewards and deduplicates new note events',async()=>{
 const activation=await prisma.plannerAchievementLevel.findUniqueOrThrow({where:{level:1}});
 const user=await prisma.user.create({data:{email:'achievement-levels-'+randomUUID()+'@example.test',timeZone:'UTC'}});
 try{
   await prisma.plannerAchievementProgress.create({data:{userId:user.id,level:2,startedAt:activation.activatedAt,bestHabitStreak:10}});
   for(let i=0;i<15;i++){
     const task=await prisma.task.create({data:{userId:user.id,title:'Task '+i}});
     await prisma.plannerAchievementTask.create({data:{userId:user.id,level:1,taskId:task.id,isSubtask:i>=5}});
   }
   const stale=await getPlannerAchievements(user.id);
   assert.equal(stale.level,2,'A cached streak without an active habit must not unlock a level');
   assert.equal(stale.items.find(i=>i.key==='habitStreak')?.value,0);
   const base=Date.now();
   const habit=await prisma.habit.create({data:{userId:user.id,name:'Active historical habit',targetCount:1,createdAt:new Date(base-6*86400000)}});
   for(const offset of [4,3]){
     const completedAt=new Date(base-offset*86400000);
     await prisma.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:completedAt.toISOString().slice(0,10),amount:1,targetAtCompletion:1,createdAt:completedAt,completedAt}});
   }
   const first=await getPlannerAchievements(user.id);
   assert.equal(first.level,3,'The best historical series counts even after a break');
   assert.equal(first.levels[0].status,'completed');
   assert.deepEqual(first.levels[0].items.map(i=>i.value),[1,1,1]);
   assert.equal(first.levels[0].rewards.length,2);
   assert.equal(first.levels[4].rewards.filter(r=>r.kind==='skin').length,2);
   assert.equal(first.levels[5].rewards.find(r=>r.id==='maestro')?.kind,'skin');
   assert.deepEqual(first.levels[7].rewards.map(r=>r.id),['gandalf']);
   assert.deepEqual(first.levels[8].rewards.map(r=>r.id),['potter']);
   assert.deepEqual(first.levels[9].rewards.map(r=>r.id),['jedi','doctor-finance']);
   assert.equal(first.previousCompleted?.level,2);
   assert.equal(first.tasks,3);
   assert.equal(first.items.find(i=>i.key==='tasks')?.value,0);
   const grantCount=await prisma.aiRequestRatingGrant.count({where:{userId:user.id,requestKey:{startsWith:'achievement:'}}});
   assert.equal(grantCount,3);
   await getPlannerAchievements(user.id);
   assert.equal(await prisma.aiRequestRatingGrant.count({where:{userId:user.id,requestKey:{startsWith:'achievement:'}}}),3);
   const note=await prisma.standaloneNote.create({data:{userId:user.id,title:'Note'}});
   await prisma.standaloneNote.update({where:{id:note.id},data:{title:'Edited'}});
   await prisma.standaloneNote.delete({where:{id:note.id}});
   const next=await getPlannerAchievements(user.id);
   assert.equal(next.items.find(i=>i.key==='notes')?.value,1);
   assert.equal((await prisma.user.findUniqueOrThrow({where:{id:user.id}})).aiBonusCreditsMilli,user.aiBonusCreditsMilli);
 }finally{await prisma.user.delete({where:{id:user.id}});await prisma.$disconnect();}
});

test('intro uses durable first actions, not starter tasks, and unlocks once',async()=>{
 const user=await prisma.user.create({data:{email:'intro-'+randomUUID()+'@example.test',timeZone:'UTC'}});
 try{
   await prisma.task.create({data:{userId:user.id,title:'Обучение: Добавить первую задачу'}});
   await prisma.plannerAchievementEvent.create({data:{userId:user.id,kind:'workspaceEntry',key:'first'}});
   const before=await getPlannerAchievements(user.id);
   assert.equal(before.level,1);
   assert.deepEqual(before.items.map(i=>i.value),[1,0,0]);
   const task=await prisma.task.create({data:{userId:user.id,title:'My task'}});
   await prisma.task.delete({where:{id:task.id}});
   const middle=await getPlannerAchievements(user.id);
   assert.deepEqual(middle.items.map(i=>i.value),[1,1,0]);
   await prisma.habit.create({data:{userId:user.id,name:'My habit'}});
   const after=await getPlannerAchievements(user.id);
   assert.equal(after.level,2);
   assert.deepEqual(after.previousCompleted?.items.map(i=>i.value),[1,1,1]);
   await getPlannerAchievements(user.id);
   assert.equal(await prisma.aiRequestRatingGrant.count({where:{userId:user.id,requestKey:{startsWith:'achievement:intro:'}}}),3);
 }finally{await prisma.user.delete({where:{id:user.id}});await prisma.$disconnect();}
});

test('a late manual habit completion fills a missed calendar day in the achievement series',async()=>{
 const user=await prisma.user.create({data:{email:'late-habit-'+randomUUID()+'@example.test',timeZone:'UTC'}});
 try{
   const now=new Date(),date=(offset:number)=>new Date(now.getTime()-offset*86400000);
   const key=(offset:number)=>date(offset).toISOString().slice(0,10);
   await prisma.plannerAchievementProgress.create({data:{userId:user.id,level:2,startedAt:date(7)}});
   const habit=await prisma.habit.create({data:{userId:user.id,name:'Late completion',targetCount:2,createdAt:date(5)}});
   for(const offset of [3,1])await prisma.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:key(offset),amount:2,targetAtCompletion:2,createdAt:date(offset),completedAt:date(offset)}});
   assert.equal((await getPlannerAchievements(user.id)).habitStreak,1);
   // Yesterday's record is entered today; a partial target still does not count.
   for(const amount of [1,1]){
     await prisma.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:key(2),amount,targetAtCompletion:2,createdAt:now,completedAt:now}});
     const count=await prisma.habitCompletion.count({where:{userId:user.id,habitId:habit.id,dateKey:key(2)}});
     assert.equal((await getPlannerAchievements(user.id)).habitStreak,count===1?1:2);
   }
 }finally{await prisma.user.delete({where:{id:user.id}});await prisma.$disconnect();}
});

test('shorter habit series unlock levels 4, 5 and 7 at their new targets, exactly once',async()=>{
 const cases=[
   {level:4,target:3,other:{aiTaskCreated:1,focusMinutes:15}},
   {level:5,target:5,other:{notes:10,rating:60}},
   {level:7,target:7,other:{goalProgress:1,rating:100}}
 ];
 try{
   for(const {level,target,other} of cases){
     const user=await prisma.user.create({data:{email:'reduced-streak-'+randomUUID()+'@example.test',timeZone:'UTC'}});
     try{
       const date=(offset:number)=>new Date(Date.now()-offset*86400000);
       await prisma.plannerAchievementProgress.create({data:{userId:user.id,level,startedAt:date(target+3),values:other}});
       const habit=await prisma.habit.create({data:{userId:user.id,name:'Daily habit',targetCount:1,createdAt:date(target+2)}});
       const addDay=async(offset:number)=>{
         const completedAt=date(offset);
         await prisma.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:completedAt.toISOString().slice(0,10),amount:1,targetAtCompletion:1,createdAt:completedAt,completedAt}});
       };
       for(let offset=target;offset>1;offset--)await addDay(offset);
       const key='achievement:'+(level-1)+':habit-streak';
       const before=await getPlannerAchievements(user.id);
       assert.equal(before.level,level);
       assert.equal(before.items.find(i=>i.key==='habitStreak')?.target,target);
       assert.equal(before.items.find(i=>i.key==='habitStreak')?.value,target-1);
       assert.equal(await prisma.aiRequestRatingGrant.count({where:{userId:user.id,requestKey:key}}),0);
       await addDay(1);
       const after=await getPlannerAchievements(user.id);
       assert.equal(after.level,level+1);
       assert.equal(after.previousCompleted?.items.find(i=>i.key==='habitStreak')?.value,target);
       assert.equal(await prisma.aiRequestRatingGrant.count({where:{userId:user.id,requestKey:key}}),1);
       // Removing a habit later cannot revoke a completed level or reissue the reward.
       await prisma.habit.update({where:{id:habit.id},data:{isArchived:true}});
       const repeated=await getPlannerAchievements(user.id);
       assert.equal(repeated.levels[level-1].status,'completed');
       assert.equal(await prisma.aiRequestRatingGrant.count({where:{userId:user.id,requestKey:key}}),1);
     }finally{await prisma.user.delete({where:{id:user.id}});}
   }
 }finally{await prisma.$disconnect();}
});


test('raised rating targets respect historical progress and previously granted rewards',async()=>{
 const cases=[
   {level:5,old:40,target:60,other:{notes:10,habitStreak:5}},
   {level:6,old:60,target:80,other:{tasks:10,notes:15}},
   {level:7,old:80,target:100,other:{habitStreak:7,goalProgress:1}}
 ];
 try{
   for(const {level,old,target,other} of cases){
     const user=await prisma.user.create({data:{email:'raised-rating-'+randomUUID()+'@example.test',timeZone:'UTC'}});
     try{
       const key='achievement:'+(level-1)+':rating';
       await prisma.plannerAchievementProgress.create({data:{userId:user.id,level,values:{...other,rating:old},peakRating:old}});
       // Users who already received the earlier rating reward keep that grant.
       await prisma.aiRequestRatingGrant.create({data:{userId:user.id,requestKey:key}});
       const before=await getPlannerAchievements(user.id);
       assert.equal(before.level,level);
       assert.equal(before.items.find(i=>i.key==='rating')?.value,old);
       assert.equal(before.items.find(i=>i.key==='rating')?.target,target);
       await prisma.plannerAchievementProgress.update({where:{userId_level:{userId:user.id,level}},data:{peakRating:target}});
       const after=await getPlannerAchievements(user.id);
       assert.equal(after.level,level+1);
       assert.equal(after.previousCompleted?.items.find(i=>i.key==='rating')?.value,target);
       assert.equal(await prisma.aiRequestRatingGrant.count({where:{userId:user.id,requestKey:key}}),1);
       const repeated=await getPlannerAchievements(user.id);
       assert.equal(repeated.levels[level-1].status,'completed');
       assert.equal(await prisma.aiRequestRatingGrant.count({where:{userId:user.id,requestKey:key}}),1);
     }finally{await prisma.user.delete({where:{id:user.id}});}
   }
 }finally{await prisma.$disconnect();}
});


test('level six counts only goals created after unlock and keeps the original reward slot',async()=>{
 const cases=[{notes:14,expected:0},{notes:15,expected:1}];
 try{
   for(const {notes,expected} of cases){
     const user=await prisma.user.create({data:{email:'goal-level-six-'+randomUUID()+'@example.test',timeZone:'UTC'}});
     try{
       const start=new Date(Date.now()-10000);
       await prisma.plannerGoal.create({data:{userId:user.id,title:'Old goal',kind:'quantity',actionLabel:'Выполнить этап',target:5,dueDate:new Date(Date.now()+86400000),createdAt:new Date(start.getTime()-1000)}});
       await prisma.plannerAchievementProgress.create({data:{userId:user.id,level:6,startedAt:start,values:{notes,tasks:0,rating:0}}});
       const reward='achievement:5:notes';
       if(expected)await prisma.aiRequestRatingGrant.create({data:{userId:user.id,requestKey:reward}});
       const before=await getPlannerAchievements(user.id);
       assert.equal(before.items.find(i=>i.key==='goalCreated')?.value,expected);
       assert.equal(before.items.some(i=>i.key==='notes'),false);
       const goal=await prisma.plannerGoal.create({data:{userId:user.id,title:'New goal',kind:'quantity',actionLabel:'Выполнить этап',target:5,dueDate:new Date(Date.now()+86400000)}});
       await prisma.plannerGoal.delete({where:{id:goal.id}});
       const after=await getPlannerAchievements(user.id);
       assert.equal(after.items.find(i=>i.key==='goalCreated')?.value,1);
       await getPlannerAchievements(user.id);
       assert.equal(await prisma.aiRequestRatingGrant.count({where:{userId:user.id,requestKey:reward}}),1);
       assert.equal(await prisma.aiRequestRatingGrant.count({where:{userId:user.id,requestKey:'achievement:5:goalCreated'}}),0);
     }finally{await prisma.user.delete({where:{id:user.id}});}
   }
 }finally{await prisma.$disconnect();}
});
