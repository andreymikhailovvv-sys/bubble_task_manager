import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/db/prisma.js';
import { finishIdentity, makeFlow, sealFlow, readFlow, authorizationUrl } from '../src/services/russian-id.service.js';
import { onboardingService } from '../src/services/onboarding.service.js';

test('OAuth state is provider-bound, expires, and cannot be tampered with', () => {
  process.env.JWT_SECRET ||= 'russian-id-test-only-secret';
  process.env.VK_CLIENT_ID ||= '12345';
  const flow = makeFlow('vk', 'user-1', 0, true);
  const cookie = sealFlow(flow);
  assert.deepEqual(readFlow(cookie, 'vk', flow.state), flow);
  assert.throws(() => readFlow(cookie, 'yandex', flow.state));
  assert.throws(() => readFlow(cookie, 'vk', 'other'));
  assert.throws(() => readFlow(cookie + 'a', 'vk', flow.state));
  assert.throws(() => readFlow(sealFlow({...flow,expires:Date.now()-1}), 'vk', flow.state));
  const url = new URL(authorizationUrl(flow));
  assert.equal(url.hostname,'id.vk.ru');
  assert.equal(url.searchParams.get('state'),flow.state);
  assert.equal(url.searchParams.get('redirect_uri'),'https://planirovych.ru/api/auth/vk/callback');
  assert.notEqual(url.searchParams.get('code_challenge'),flow.verifier);
});

test('database enforces guest quotas under parallel creation, and preserves tasks on two provider links', async () => {
  assert.ok(process.env.DATABASE_URL?.startsWith('postgresql://'));
  const guest = await prisma.user.create({data:{deviceId:randomUUID(),aiCredits:0,aiBonusCreditsMilli:0}});
  const other = await prisma.user.create({data:{username:'test-'+randomUUID()}});
  const subject = String(Date.now())+String(Math.floor(Math.random()*1e8));
  try {
    await onboardingService.ensureDefaultsForNewUser(guest.id);
    const createRoot=()=>prisma.task.create({data:{userId:guest.id,title:'Own task'}});
    const roots=await Promise.allSettled(Array.from({length:6},createRoot));
    const passed=roots.filter((r):r is PromiseFulfilledResult<Awaited<ReturnType<typeof createRoot>>>=>r.status==='fulfilled');
    assert.equal(passed.length,5);
    assert.equal(roots.filter(r=>r.status==='rejected').length,1);
    const parent=passed[0].value.id;
    for(let i=0;i<20;i++) await prisma.task.create({data:{userId:guest.id,parentTaskId:parent,title:'Child '+i}});
    await assert.rejects(()=>prisma.task.create({data:{userId:guest.id,parentTaskId:parent,title:'21st'}}),/BTM_GUEST_CREATION_LIMIT/);
    await prisma.habit.create({data:{userId:guest.id,name:'Habit'}});
    await assert.rejects(()=>prisma.habit.create({data:{userId:guest.id,name:'Second'}}),/BTM_GUEST_CREATION_LIMIT/);
    const flow=makeFlow('yandex',guest.id,guest.authVersion,false);
    const user=await finishIdentity(flow,{subject,name:'Test ID',email:null},guest.id,guest.deviceId);
    assert.equal(user.id,guest.id);
    assert.equal(user.deviceId,null);
    assert.equal(user.yandexSub,subject);
    assert.equal(user.aiBonusCreditsMilli,300000);
    const second=await finishIdentity(makeFlow('vk',user.id,user.authVersion,true),{subject,name:'VK',email:null},user.id,null);
    assert.equal(second.id,guest.id);
    assert.equal(second.vkSub,subject);
    assert.equal(second.aiBonusCreditsMilli,300000);
    await assert.rejects(()=>finishIdentity(makeFlow('vk',other.id,other.authVersion,true),{subject,name:'Conflict',email:null},other.id,null),/account_conflict/);
    await createRoot();
    await prisma.habit.create({data:{userId:guest.id,name:'Second'}});
    assert.equal(await prisma.task.count({where:{userId:guest.id,onboardingSample:false,parentTaskId:null}}),6);
  } finally { await prisma.user.deleteMany({where:{id:{in:[guest.id,other.id]}}}); }
});

test('unverified email registration retains quotas until activation',async()=>{
  const user=await prisma.user.create({data:{username:'pending-'+randomUUID(),trialCreditsPendingEmailVerification:true,pendingEmail:'pending-'+randomUUID()+'@example.test'}});
  try {
    await prisma.task.createMany({data:Array.from({length:5},()=>({userId:user.id,title:'Task'}))});
    await assert.rejects(()=>prisma.task.create({data:{userId:user.id,title:'Sixth'}}),/BTM_GUEST_CREATION_LIMIT/);
    await prisma.user.update({where:{id:user.id},data:{emailVerifiedAt:new Date(),trialCreditsPendingEmailVerification:false}});
    await prisma.task.create({data:{userId:user.id,title:'Sixth'}});
  } finally {await prisma.user.delete({where:{id:user.id}});}
});

test.after(async()=>{await prisma.$disconnect();});
