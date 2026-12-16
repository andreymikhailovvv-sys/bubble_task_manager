import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {prisma} from '../src/db/prisma.js';
import {taskService} from '../src/services/task.service.js';

test('daily recurring completion survives rollover and a fresh task listing',async()=>{
 const suffix=randomUUID();
 const owner=await prisma.user.create({data:{email:'recurring-progress-'+suffix+'@example.test',timeZone:'UTC'}});
 const other=await prisma.user.create({data:{email:'other-recurring-'+suffix+'@example.test',timeZone:'UTC'}});
 try{
   const due=new Date();due.setUTCHours(12,0,0,0);
   const task=await prisma.task.create({data:{userId:owner.id,title:'Recurring test',taskType:'TASK',
     status:'TODO',isRecurring:true,dueDate:due,recurrenceJson:{rrule:'FREQ=DAILY',timezone:'UTC',slots:[{time:'12:00'}]}}});
   const before=await taskService.list(owner.id);
   assert.deepEqual(before.find(t=>t.id===task.id)?.completedRecurringDueDates,[]);
   await taskService.update(task.id,owner.id,{status:'DONE'});
   const persisted=await prisma.task.findUniqueOrThrow({where:{id:task.id}});
   assert.equal(persisted.status,'TODO');
   assert.equal(persisted.dueDate?.toISOString(),new Date(due.getTime()+86400000).toISOString());
   const fresh=await taskService.list(owner.id);
   assert.deepEqual(fresh.find(t=>t.id===task.id)?.completedRecurringDueDates,[due.toISOString()]);
   assert.equal(fresh.find(t=>t.id===task.id)?.status,'TODO');
   assert.ok(!(await taskService.list(other.id)).some(t=>t.id===task.id));
 }finally{
   await prisma.user.deleteMany({where:{id:{in:[owner.id,other.id]}}});
   await prisma.$disconnect();
 }
});
