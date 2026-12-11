import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prisma} from '../src/db/prisma.js';
import {getPlannerAchievements} from '../src/services/planner-achievements.service.js';
test('achievement migration excludes history and preserves unique post-launch task completions',async()=>{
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
   const habit=await prisma.habit.create({data:{userId:user.id,name:'Habit',targetCount:2}});
   const today=new Date().toISOString().slice(0,10);
   await prisma.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:today,amount:2,targetAtCompletion:2,createdAt:old,completedAt:old}});
   assert.equal((await getPlannerAchievements(user.id)).habitStreak,0);
   await prisma.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:today,amount:1,targetAtCompletion:2}});
   assert.equal((await getPlannerAchievements(user.id)).habitStreak,0);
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
   assert.equal(progress.habitStreak,1);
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
   const first=await getPlannerAchievements(user.id);
   assert.equal(first.level,3);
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
