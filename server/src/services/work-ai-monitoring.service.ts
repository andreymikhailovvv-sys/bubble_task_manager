import crypto from 'node:crypto';
import { prisma } from '../db/prisma.js';

let processing=false;
export const workDeadlineEventKey=(taskId:string,revision:number)=>'work:deadline:'+taskId+':'+revision;
export async function configureWorkTaskMonitoring(organizationId:string,taskId:string,enabled:boolean){
  if(enabled)throw new Error('Автомониторинг отключён');
  return prisma.$transaction(async tx=>{
    const task=await tx.organizationWorkTask.findFirst({where:{id:taskId,project:{organizationId}},
      select:{id:true,dueAt:true,status:true,aiMonitoringRevision:true}});
    if(!task)throw new Error('Задача не найдена');
    const revision=task.aiMonitoringRevision+1;
    await tx.organizationWorkTask.update({where:{id:taskId},data:{aiMonitoringEnabled:enabled,aiMonitoringRevision:revision}});
    await tx.organizationAiMonitoringJob.updateMany({where:{taskId,state:'PENDING'},data:{state:'CANCELLED'}});
    if(enabled&&task.dueAt&&task.status!=='DONE'){
      await tx.organizationAiMonitoringJob.create({data:{
        organizationId,taskId,eventKey:workDeadlineEventKey(taskId,revision),
        dueAt:task.dueAt,instruction:'Проверь просроченную корпоративную задачу и предложи один следующий шаг.'
      }});
    }
    return {enabled,revision};
  });
}
export async function rescheduleWorkMonitoringAfterTaskChange(organizationId:string,taskId:string){
  return prisma.$transaction(async tx=>{
    const task=await tx.organizationWorkTask.findFirst({where:{id:taskId,project:{organizationId}},
      select:{dueAt:true,status:true,aiMonitoringEnabled:true,aiMonitoringRevision:true}});
    if(!task||!task.aiMonitoringEnabled)return;
    const revision=task.aiMonitoringRevision+1;
    await tx.organizationWorkTask.update({where:{id:taskId},data:{aiMonitoringRevision:revision}});
    await tx.organizationAiMonitoringJob.updateMany({where:{taskId,state:'PENDING'},data:{state:'CANCELLED'}});
    if(task.dueAt&&task.status!=='DONE')await tx.organizationAiMonitoringJob.create({data:{
      taskId,organizationId,dueAt:task.dueAt,eventKey:workDeadlineEventKey(taskId,revision),
      instruction:'Проверь корпоративную задачу после наступления её срока и предложи следующие шаги.'
    }});
  });
}
export async function createWorkFollowup(organizationId:string,taskId:string,dueAt:Date,instruction:string){
  const active=await prisma.organizationWorkTask.findFirst({where:{
    id:taskId,project:{organizationId},aiMonitoringEnabled:true,status:{not:'DONE'}
  },select:{id:true}});
  if(!active)throw new Error('Автомониторинг задачи не включён');
  return prisma.organizationAiMonitoringJob.create({data:{
    organizationId,taskId,eventKey:'work:trigger:'+crypto.randomUUID(),dueAt,instruction
  },select:{id:true,dueAt:true,instruction:true,state:true}});
}
export async function pollCorporateMonitoring(now=new Date()){
  if(processing)return;
  processing=true;
  try{await prisma.organizationAiMonitoringJob.updateMany({where:{state:'PENDING',dueAt:{lte:now}},data:{state:'CANCELLED'}});}
  finally{processing=false;}
}
export async function recoverCorporateMonitoring(){
  // Never automatically retry a processing job after restart: at-most-once
  // AI billing is safer than duplicate external calls.
  await prisma.organizationAiMonitoringJob.updateMany({where:{
    state:'PROCESSING',updatedAt:{lt:new Date(Date.now()-20*60_000)}
  },data:{state:'FAILED'}});
  await pollCorporateMonitoring();
}
