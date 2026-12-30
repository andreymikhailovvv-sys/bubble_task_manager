import {randomUUID} from 'node:crypto';
import {prisma} from '../db/prisma.js';
import {publishWorkspaceChange} from '../lib/workspace-changes.js';
import {parseNutritionEntry} from '../lib/nutrition.js';
// Only the website feed: mark native push channels dispatched at creation.
// One transaction claims the plan and persists both chip and notice. A restart
// or a competing worker cannot duplicate the reminder.
export async function dispatchNutritionPlanReminders(now=new Date(),userId?:string){
 const due=await prisma.nutritionEntry.findMany({where:{...(userId?{userId}:{}),kind:'food',plannedAt:{lte:now},reminderProposalId:null},orderBy:{plannedAt:'asc'},take:100});
 for(const row of due){
  const id=randomUUID();
  const created=await prisma.$transaction(async tx=>{
   const claimed=await tx.nutritionEntry.updateMany({where:{id:row.id,userId:row.userId,plannedAt:row.plannedAt,updatedAt:row.updatedAt,reminderProposalId:null},data:{reminderProposalId:id}});
   if(!claimed.count)return false;
   const data=parseNutritionEntry({...row,kind:'food'});
   await tx.nutritionAiProposal.create({data:{id,userId:row.userId,payload:{...data,source:row.source,planEntryId:row.id}}});
   await tx.systemNotification.create({data:{userId:row.userId,eventKey:'nutrition-meal:'+id,content:'Рационыч: время запланированного приёма пищи «'+row.name+'». Подтвердите, только если действительно поели.',createdAt:now,pushDispatchedAt:now,iosPushDispatchedAt:now}});
   return true;
  });
  if(created)publishWorkspaceChange(row.userId);
 }
}
export function startNutritionPlanWorker(){
 let running=false;
 const run=async()=>{if(running)return;running=true;try{await dispatchNutritionPlanReminders();}catch(e){console.error('[Nutrition] meal reminder worker failed',e);}finally{running=false;}};
 void run();setInterval(()=>void run(),15000).unref();
}
