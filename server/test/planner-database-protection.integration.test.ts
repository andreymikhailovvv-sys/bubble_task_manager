import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/db/prisma.js';
import { getDatabaseMonitoring } from '../src/services/database-monitoring.service.js';
import { plannerDataLimitError } from '../src/lib/planner-data-limits.js';

test('planner counters handle bulk, parallel writes, reparenting, deletes and text limits',async()=>{
  const user=await prisma.user.create({data:{username:'limit-'+randomUUID()}});
  try {
    const root=await prisma.task.create({data:{userId:user.id,title:'Root'}});
    const second=await prisma.task.create({data:{userId:user.id,title:'Second'}});
    await prisma.task.createMany({data:Array.from({length:499},()=>({userId:user.id,parentTaskId:root.id,title:'Child'}))});
    const attempts=await Promise.allSettled([1,2].map(()=>prisma.task.create({data:{userId:user.id,parentTaskId:root.id,title:'Last'}})));
    assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
    const rejected=attempts.find(r=>r.status==='rejected');
    assert.ok(rejected?.status==='rejected');
    assert.match(String(rejected.reason),/BTM_SUBTASK_COUNT_LIMIT/);
    const child=await prisma.task.create({data:{userId:user.id,parentTaskId:second.id,title:'Move'}});
    await assert.rejects(()=>prisma.task.update({where:{id:child.id},data:{parentTaskId:root.id}}),/BTM_SUBTASK_COUNT_LIMIT/);
    await prisma.task.delete({where:{id:child.id}});
    await prisma.task.createMany({data:Array.from({length:2497},()=>({userId:user.id,title:'Completed',status:'DONE' as const}))});
    assert.equal(await prisma.task.count({where:{userId:user.id}}),2999);
    const results=await Promise.allSettled([1,2].map(()=>prisma.task.create({data:{userId:user.id,title:'Last'}})));
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    const failure=results.find(r=>r.status==='rejected');
    assert.ok(failure?.status==='rejected');
    assert.match(String(failure.reason),/BTM_TASK_COUNT_LIMIT/);
    assert.equal(plannerDataLimitError(failure.reason)?.code,'TASK_COUNT_LIMIT');
    await prisma.task.update({where:{id:root.id},data:{description:'я'.repeat(120000)}});
    await assert.rejects(()=>prisma.task.update({where:{id:root.id},data:{description:'я'.repeat(120001)}}),/BTM_TEXT_LIMIT/);
    await assert.rejects(()=>prisma.task.update({where:{id:root.id},data:{title:'a'.repeat(1001)}}),/BTM_TEXT_LIMIT/);
    await prisma.task.delete({where:{id:root.id}});
    assert.equal(await prisma.task.count({where:{userId:user.id}}),2499);
    await prisma.task.create({data:{userId:user.id,title:'Allowed again'}});
    assert.equal((await prisma.plannerTaskCounter.findUniqueOrThrow({where:{scope_key:{scope:'owner',key:user.id}}})).count,2500);
    const monitor=await getDatabaseMonitoring();
    assert.ok(monitor.bytes>0);
    assert.ok(monitor.tables.length>0);
    assert.ok(monitor.history.length>0);
    assert.doesNotThrow(()=>JSON.stringify(monitor));
  } finally {await prisma.user.delete({where:{id:user.id}});}
  assert.equal(await prisma.plannerTaskCounter.findUnique({where:{scope_key:{scope:'owner',key:user.id}}}),null);
});
test.after(async()=>{await prisma.$disconnect();});
