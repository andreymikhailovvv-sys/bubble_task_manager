import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { telegramChatRequestIsSameOrigin } from '../lib/telegram-chat-origin.js';
import { isNutritionDay, parseNutritionEntry, parseNutritionGoals, summarizeNutrition, nutritionNameKey, nutritionLocalTime, nutritionCalendarTotals, nutritionRememberedPositions, nutritionPlannedAt, parseNutritionMealTime } from '../lib/nutrition.js';
import { nutritionHistory, nutritionProposalsById, mutateNutritionProposal, NutritionProposalError } from '../services/nutrition-ai.service.js';
import { searchNutritionCatalogPage,getNutritionCatalogProduct,catalogPortion } from '../services/nutrition-catalog.service.js';
import {readNutritionExclusions,rememberNutritionExclusion,nutritionWarnings,nutritionWarningText} from '../services/nutrition-exclusions.service.js';
import { publishWorkspaceChange } from '../lib/workspace-changes.js';

import { getNutritionStrike, recordNutritionStrike } from '../services/nutrition-strike.service.js';

export const nutritionRouter=Router();
nutritionRouter.use(requireAuth);
nutritionRouter.use((req,res,next)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&!telegramChatRequestIsSameOrigin(req.get('origin'),req.get('host'),req.get('sec-fetch-site'))){res.status(403).json({error:'Недопустимый источник запроса'});return;}
  next();
});
nutritionRouter.get('/exclusions',asyncHandler(async(req,res)=>{res.json({exclusions:await readNutritionExclusions(req.user!.id)});}));
nutritionRouter.post('/exclusions',asyncHandler(async(req,res)=>{
 try{res.status(201).json(await rememberNutritionExclusion(req.user!.id,req.body));}catch(e){res.status(400).json({error:(e as Error).message});}
}));
nutritionRouter.delete('/exclusions/:id',asyncHandler(async(req,res)=>{
 const userId=req.user!.id;
 const removed=await prisma.nutritionExclusion.deleteMany({where:{id:req.params.id,userId}});
 if(!removed.count){res.status(404).json({error:'Продукт не найден'});return;}
 publishWorkspaceChange(userId);res.json({ok:true});
}));
nutritionRouter.post('/check-exclusions',asyncHandler(async(req,res)=>{
 const warnings=await nutritionWarnings(req.user!.id,req.body??{});
 res.json({warnings,message:warnings.length?nutritionWarningText(warnings):null});
}));
nutritionRouter.get('/catalog',asyncHandler(async(req,res)=>{
  if(typeof req.query.q!=='string'||req.query.q.length>150){res.status(400).json({error:'Некорректный запрос каталога'});return;}
  const offset=req.query.offset===undefined?0:typeof req.query.offset==='string'&&/^\d+$/.test(req.query.offset)?Number(req.query.offset):NaN;
  if(!Number.isSafeInteger(offset)||offset<0||offset>100000){res.status(400).json({error:'Некорректная страница каталога'});return;}
  const page=await searchNutritionCatalogPage(req.query.q,offset);
  if(offset===0&&req.query.saved==='1'){
    const words=nutritionNameKey(req.query.q).split(' ').filter(Boolean);
    const savedDishes=words.length?await prisma.nutritionDish.findMany({where:{userId:req.user!.id,AND:words.map(word=>({nameKey:{contains:word}}))},orderBy:[{updatedAt:'desc'},{id:'asc'}],select:{id:true,name:true,description:true,grams:true,calories:true,protein:true,fat:true,carbs:true,positions:true}}):[];
    res.json({...page,savedDishes});return;
  }
  res.json(page);
}));
nutritionRouter.get('/day',asyncHandler(async(req,res)=>{
  const day=req.query.day;
  if(!isNutritionDay(day)){res.status(400).json({error:'Некорректная дата'});return;}
  const userId=req.user!.id;
  const [profile,entries,dishes,exclusions]=await Promise.all([
    prisma.nutritionProfile.findUnique({where:{userId}}),
    prisma.nutritionEntry.findMany({where:{userId,day},orderBy:[{createdAt:'asc'},{id:'asc'}]}),
    prisma.nutritionDish.findMany({where:{userId},orderBy:{updatedAt:'desc'},take:300}),readNutritionExclusions(userId)
  ]);
  res.json({goals:profile??{calories:null,protein:null,fat:null,carbs:null,waterMl:null},entries,dishes,exclusions,...summarizeNutrition(entries)});
}));
nutritionRouter.get('/calendar',asyncHandler(async(req,res)=>{
  const {start,end}=req.query;
  if(!isNutritionDay(start)||!isNutritionDay(end)||end<start||Date.parse(end)-Date.parse(start)>41*86400000){res.status(400).json({error:'Некорректный период календаря'});return;}
  const userId=req.user!.id;
  const [entries,profile]=await Promise.all([
    prisma.nutritionEntry.findMany({where:{userId,day:{gte:start,lte:end}},orderBy:[{day:'asc'},{mealTime:'asc'},{createdAt:'asc'},{id:'asc'}]}),
    prisma.nutritionProfile.findUnique({where:{userId},select:{calories:true,waterMl:true}})
  ]);
  res.json({entries:entries.filter(e=>e.kind==='food'),goals:profile??{calories:null,waterMl:null},totals:nutritionCalendarTotals(entries)});
}));
nutritionRouter.get('/reminders',asyncHandler(async(req,res)=>{
 const userId=req.user!.id;
 const notices=await prisma.systemNotification.findMany({where:{userId,eventKey:{startsWith:'nutrition-meal:'},createdAt:{lte:new Date()}},orderBy:{createdAt:'desc'},take:50});
 const byId=await nutritionProposalsById(userId,notices.map(n=>n.eventKey.slice('nutrition-meal:'.length)));
 res.json({notifications:notices.flatMap(n=>{const proposal=byId.get(n.eventKey.slice('nutrition-meal:'.length));return proposal?.status==='PENDING'?[{id:n.id,content:n.content,proposal}]:[];})});
}));
nutritionRouter.get('/strike',asyncHandler(async(req,res)=>{res.json(await getNutritionStrike(req.user!.id));}));
nutritionRouter.get('/entries/:id',asyncHandler(async(req,res)=>{
  const entry=await prisma.nutritionEntry.findFirst({where:{id:req.params.id,userId:req.user!.id}});
  if(!entry){res.status(404).json({error:'Запись не найдена'});return;}
  res.json(entry);
}));
nutritionRouter.put('/goals',asyncHandler(async(req,res)=>{
  let data;
  try{data=parseNutritionGoals(req.body??{});}catch(e){res.status(400).json({error:(e as Error).message});return;}
  const userId=req.user!.id;
  const goals=await prisma.nutritionProfile.upsert({where:{userId},create:{userId,...data},update:data});
  publishWorkspaceChange(userId);res.json(goals);
}));
async function parseFoodBody(body:Record<string,unknown>){
  if(body.kind==='food'&&body.catalogFdcId!=null){
    const product=await getNutritionCatalogProduct(body.catalogFdcId);
    if(!product)throw new Error('Продукт не найден в каталоге');
    return {data:parseNutritionEntry({...body,...catalogPortion(product,body.grams)}),source:'catalog'};
  }
  if(body.kind==='food'&&Array.isArray(body.positions)&&body.positions.length<=30&&body.positions.some(p=>p&&typeof p==='object'&&p.catalogFdcId!=null)){
    const positions=await Promise.all(body.positions.map(async p=>{
      if(!p||typeof p!=='object'||p.catalogFdcId==null)return p;
      const product=await getNutritionCatalogProduct(p.catalogFdcId);if(!product)throw new Error('Продукт не найден в каталоге');
      return {...catalogPortion(product,p.grams),description:p.description};
    }));
    return {data:parseNutritionEntry({...body,positions}),source:body.positions.every(p=>p&&typeof p==='object'&&p.catalogFdcId!=null)?'catalog':'manual'};
  }
  return {data:parseNutritionEntry(body),source:'manual'};
}
async function rememberDish(tx:Prisma.TransactionClient,userId:string,data:ReturnType<typeof parseNutritionEntry>,remember:boolean){
  if(!remember||data.kind!=='food'||!data.name||!data.grams)return;
  for(const dish of nutritionRememberedPositions(data)){
    const nameKey=nutritionNameKey(dish.name);
    await tx.nutritionDish.upsert({where:{userId_nameKey:{userId,nameKey}},create:{userId,nameKey,...dish},update:dish});
  }
}
nutritionRouter.post('/dishes',asyncHandler(async(req,res)=>{
  let parsed;
  try{parsed=await parseFoodBody({...req.body,kind:'food'});if(!parsed.data.grams)throw new Error('Укажите вес порции');}catch(e){res.status(400).json({error:(e as Error).message});return;}
  const userId=req.user!.id;
  const data=parsed.data;
  const name=data.name!,nameKey=nutritionNameKey(name);
  const dish={name,description:data.description,grams:data.grams!,calories:data.calories,protein:data.protein,fat:data.fat,carbs:data.carbs,positions:data.positions};
  await prisma.nutritionDish.upsert({where:{userId_nameKey:{userId,nameKey}},create:{userId,nameKey,...dish},update:dish});
  publishWorkspaceChange(userId);res.status(201).json({ok:true});
}));
nutritionRouter.put('/dishes/:id',asyncHandler(async(req,res)=>{
 const userId=req.user!.id;
 let parsed;
 try{parsed=await parseFoodBody({...req.body,kind:'food'});if(!parsed.data.grams)throw new Error('Укажите вес порции');}catch(e){res.status(400).json({error:(e as Error).message});return;}
 const data=parsed.data,name=data.name!,nameKey=nutritionNameKey(name);
 try{
 const result=await prisma.nutritionDish.updateMany({where:{id:req.params.id,userId},data:{name,nameKey,description:data.description,grams:data.grams!,calories:data.calories,protein:data.protein,fat:data.fat,carbs:data.carbs,positions:data.positions}});
 if(!result.count){res.status(404).json({error:'Блюдо не найдено'});return;}
 }catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002'){res.status(409).json({error:'Блюдо с таким названием уже существует'});return;}throw e;}
 publishWorkspaceChange(userId);res.json({ok:true});
}));
nutritionRouter.delete('/dishes/:id',asyncHandler(async(req,res)=>{
  const userId=req.user!.id;
  const deleted=await prisma.nutritionDish.deleteMany({where:{id:req.params.id,userId}});
  if(!deleted.count){res.status(404).json({error:'Блюдо не найдено'});return;}
  publishWorkspaceChange(userId);res.json({ok:true});
}));
nutritionRouter.post('/entries',asyncHandler(async(req,res)=>{
  let parsed;
  try{const body=req.body??{};const user=body.kind==='food'&&body.mealTime===undefined?await prisma.user.findUniqueOrThrow({where:{id:req.user!.id},select:{timeZone:true}}):null;parsed=await parseFoodBody(user?{...body,mealTime:nutritionLocalTime(user.timeZone)}:body);}catch(e){res.status(400).json({error:(e as Error).message});return;}
  const {data,source}=parsed;
  const userId=req.user!.id;
  let plannedAt:Date|null=null;
  try{if(req.body?.planned===true){if(data.kind!=='food')throw new Error('Можно планировать только еду');const user=await prisma.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}});plannedAt=nutritionPlannedAt(data.day,data.mealTime,user.timeZone);}}catch(e){res.status(400).json({error:(e as Error).message});return;}
  const entry=await prisma.$transaction(async tx=>{
    const row=await tx.nutritionEntry.create({data:{userId,...data,source,plannedAt}});
    await rememberDish(tx,userId,data,req.body?.remember===true);
    if(data.kind==='food'&&!plannedAt)await recordNutritionStrike(tx,userId,data.day);
    return row;
  });
  publishWorkspaceChange(userId);res.status(201).json(entry);
}));
nutritionRouter.put('/entries/:id',asyncHandler(async(req,res)=>{
  let parsed;
  try{parsed=await parseFoodBody(req.body??{});}catch(e){res.status(400).json({error:(e as Error).message});return;}
  const {data,source}=parsed;
  const userId=req.user!.id;
  try{
    await prisma.$transaction(async tx=>{
      const original=await tx.nutritionEntry.findFirst({where:{id:req.params.id,userId}});
      if(!original)throw new NutritionProposalError('Запись не найдена',404);
      const planned=original.plannedAt!==null||req.body?.planned===true;
      let plannedAt:Date|null=null;
      if(planned){
        if(data.kind!=='food')throw new NutritionProposalError('Можно планировать только еду',400);
        const user=await tx.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}});
        try{plannedAt=nutritionPlannedAt(data.day,req.body?.mealTime===undefined?original.mealTime:data.mealTime,user.timeZone);}catch(e){throw new NutritionProposalError((e as Error).message,400);}
      }
      const changed=await tx.nutritionEntry.updateMany({where:{id:original.id,userId,updatedAt:original.updatedAt},data:{...data,...(req.body?.description===undefined?{description:original.description}:{}),source,plannedAt,reminderProposalId:null,...(req.body?.mealTime===undefined?{mealTime:undefined}:{})}});
      if(!changed.count)throw new NutritionProposalError('Запись изменилась');
      if(original.reminderProposalId)await tx.nutritionAiProposal.updateMany({where:{id:original.reminderProposalId,userId,status:'PENDING'},data:{status:'REJECTED'}});
      await rememberDish(tx,userId,data,req.body?.remember===true);
      if(data.kind==='food'&&!plannedAt)await recordNutritionStrike(tx,userId,data.day);
    });
  }catch(e){if(e instanceof NutritionProposalError){res.status(e.status).json({error:e.message});return;}throw e;}
  publishWorkspaceChange(userId);res.json({ok:true});
}));
nutritionRouter.put('/entries/:id/schedule',asyncHandler(async(req,res)=>{
 const userId=req.user!.id;
 const day=req.body?.day;
 let mealTime:string|null;
 try{if(!isNutritionDay(day))throw new Error('Некорректная дата');mealTime=parseNutritionMealTime(req.body?.mealTime);}catch(e){res.status(400).json({error:(e as Error).message});return;}
 try{
  await prisma.$transaction(async tx=>{
   const row=await tx.nutritionEntry.findFirst({where:{id:req.params.id,userId,kind:'food'}});
   if(!row)throw new NutritionProposalError('Запись не найдена',404);
   if(req.body?.expectedUpdatedAt!==row.updatedAt.toISOString())throw new NutritionProposalError('Запись изменилась, обновите календарь');
   let plannedAt:Date|null=null;
   if(row.plannedAt){const user=await tx.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}});try{plannedAt=nutritionPlannedAt(day,mealTime,user.timeZone);}catch(e){throw new NutritionProposalError((e as Error).message,400);}}
   const changed=await tx.nutritionEntry.updateMany({where:{id:row.id,userId,updatedAt:row.updatedAt},data:{day,mealTime,plannedAt,reminderProposalId:null}});
   if(!changed.count)throw new NutritionProposalError('Запись изменилась');
   if(row.reminderProposalId)await tx.nutritionAiProposal.updateMany({where:{id:row.reminderProposalId,userId,status:'PENDING'},data:{status:'REJECTED'}});
   if(!plannedAt)await recordNutritionStrike(tx,userId,day);
  });
 }catch(e){if(e instanceof NutritionProposalError){res.status(e.status).json({error:e.message});return;}throw e;}
 publishWorkspaceChange(userId);res.json({ok:true});
}));
nutritionRouter.post('/entries/:id/confirm',asyncHandler(async(req,res)=>{
 const userId=req.user!.id;
 try{
  await prisma.$transaction(async tx=>{
   const row=await tx.nutritionEntry.findFirst({where:{id:req.params.id,userId}});
   if(!row?.plannedAt)throw new NutritionProposalError('План уже подтверждён или удалён');
   if(row.plannedAt>new Date())throw new NutritionProposalError('Время приёма пищи ещё не наступило');
   const updated=await tx.nutritionEntry.updateMany({where:{id:row.id,userId,plannedAt:row.plannedAt,updatedAt:row.updatedAt},data:{plannedAt:null}});
   if(!updated.count)throw new NutritionProposalError('План изменился');
   if(row.reminderProposalId)await tx.nutritionAiProposal.updateMany({where:{id:row.reminderProposalId,userId,status:'PENDING'},data:{status:'REJECTED'}});
   await recordNutritionStrike(tx,userId,row.day);
  });
 }catch(e){if(e instanceof NutritionProposalError){res.status(e.status).json({error:e.message});return;}throw e;}
 publishWorkspaceChange(userId);res.json({ok:true});
}));
nutritionRouter.delete('/entries/:id',asyncHandler(async(req,res)=>{
  const userId=req.user!.id;
  const result=await prisma.$transaction(async tx=>{
   const row=await tx.nutritionEntry.findFirst({where:{id:req.params.id,userId}});
   const removed=await tx.nutritionEntry.deleteMany({where:{id:req.params.id,userId}});
   if(row?.reminderProposalId)await tx.nutritionAiProposal.updateMany({where:{id:row.reminderProposalId,userId,status:'PENDING'},data:{status:'REJECTED'}});
   return removed;
  });
  if(!result.count){res.status(404).json({error:'Запись не найдена'});return;}
  publishWorkspaceChange(userId);res.json({ok:true});
}));

nutritionRouter.get('/chat/history',asyncHandler(async(req,res)=>{
  res.json({messages:await nutritionHistory(req.user!.id)});
}));
nutritionRouter.get('/preferences',asyncHandler(async(req,res)=>{
  const user=await prisma.user.findUniqueOrThrow({where:{id:req.user!.id},select:{nutritionAiAutoApply:true}});
  res.json({autoApply:user.nutritionAiAutoApply});
}));
nutritionRouter.put('/preferences',asyncHandler(async(req,res)=>{
  if(typeof req.body?.autoApply!=='boolean'){res.status(400).json({error:'Некорректная настройка'});return;}
  const user=await prisma.user.update({where:{id:req.user!.id},data:{nutritionAiAutoApply:req.body.autoApply},select:{nutritionAiAutoApply:true}});
  res.json({autoApply:user.nutritionAiAutoApply});
}));
nutritionRouter.get('/proposals/:id',asyncHandler(async(req,res)=>{
  const item=(await nutritionProposalsById(req.user!.id,[req.params.id])).get(req.params.id);
  if(!item){res.status(404).json({error:'Предложение не найдено'});return;}
  res.json(item);
}));
nutritionRouter.put('/proposals/:id',asyncHandler(async(req,res)=>{
  try{res.json(await mutateNutritionProposal(req.user!.id,req.params.id,'edit',req.body));}
  catch(e){if(e instanceof NutritionProposalError){res.status(e.status).json({error:e.message});return;}throw e;}
}));
nutritionRouter.post('/proposals/:id/:action',asyncHandler(async(req,res)=>{
  const action=req.params.action;
  if(action!=='apply'&&action!=='reject'&&action!=='undo'){res.status(400).json({error:'Неизвестное действие'});return;}
  try{res.json(await mutateNutritionProposal(req.user!.id,req.params.id,action,req.body));}
  catch(e){if(e instanceof NutritionProposalError){res.status(e.status).json({error:e.message});return;}throw e;}
}));
