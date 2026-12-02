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
   const habit=await prisma.habit.create({data:{userId:user.id,name:'Habit',targetCount:1}});
   const today=new Date().toISOString().slice(0,10);
   await prisma.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:today,amount:1,targetAtCompletion:1,createdAt:old,completedAt:old}});
   assert.equal((await getPlannerAchievements(user.id)).habitStreak,0);
   await prisma.habitCompletion.create({data:{userId:user.id,habitId:habit.id,dateKey:today,amount:1,targetAtCompletion:1}});
   progress=await getPlannerAchievements(user.id);
   assert.equal(progress.habitStreak,1);
   await prisma.task.delete({where:{id:task.id}});
   progress=await getPlannerAchievements(user.id);
   assert.equal(progress.tasks,1);assert.equal(progress.subtasks,1);
 }finally{await prisma.user.delete({where:{id:user.id}});await prisma.$disconnect();}
});
