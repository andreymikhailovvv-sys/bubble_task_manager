import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { telegramChatRequestIsSameOrigin } from '../lib/telegram-chat-origin.js';
import { isNutritionDay, parseNutritionEntry, parseNutritionGoals, summarizeNutrition } from '../lib/nutrition.js';
import { publishWorkspaceChange } from '../lib/workspace-changes.js';

export const nutritionRouter=Router();
nutritionRouter.use(requireAuth);
nutritionRouter.use((req,res,next)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&!telegramChatRequestIsSameOrigin(req.get('origin'),req.get('host'),req.get('sec-fetch-site'))){res.status(403).json({error:'Недопустимый источник запроса'});return;}
  next();
});
nutritionRouter.get('/day',asyncHandler(async(req,res)=>{
  const day=req.query.day;
  if(!isNutritionDay(day)){res.status(400).json({error:'Некорректная дата'});return;}
  const userId=req.user!.id;
  const [profile,entries]=await Promise.all([
    prisma.nutritionProfile.findUnique({where:{userId}}),
    prisma.nutritionEntry.findMany({where:{userId,day},orderBy:[{createdAt:'asc'},{id:'asc'}]})
  ]);
  res.json({goals:profile??{calories:null,protein:null,fat:null,carbs:null,waterMl:null},entries,...summarizeNutrition(entries)});
}));
nutritionRouter.put('/goals',asyncHandler(async(req,res)=>{
  let data;
  try{data=parseNutritionGoals(req.body??{});}catch(e){res.status(400).json({error:(e as Error).message});return;}
  const userId=req.user!.id;
  const goals=await prisma.nutritionProfile.upsert({where:{userId},create:{userId,...data},update:data});
  publishWorkspaceChange(userId);res.json(goals);
}));
nutritionRouter.post('/entries',asyncHandler(async(req,res)=>{
  let data;
  try{data=parseNutritionEntry(req.body??{});}catch(e){res.status(400).json({error:(e as Error).message});return;}
  const userId=req.user!.id;
  const entry=await prisma.nutritionEntry.create({data:{userId,...data}});
  publishWorkspaceChange(userId);res.status(201).json(entry);
}));
nutritionRouter.put('/entries/:id',asyncHandler(async(req,res)=>{
  let data;
  try{data=parseNutritionEntry(req.body??{});}catch(e){res.status(400).json({error:(e as Error).message});return;}
  const userId=req.user!.id;
  const result=await prisma.nutritionEntry.updateMany({where:{id:req.params.id,userId},data});
  if(!result.count){res.status(404).json({error:'Запись не найдена'});return;}
  publishWorkspaceChange(userId);res.json({ok:true});
}));
nutritionRouter.delete('/entries/:id',asyncHandler(async(req,res)=>{
  const userId=req.user!.id;
  const result=await prisma.nutritionEntry.deleteMany({where:{id:req.params.id,userId}});
  if(!result.count){res.status(404).json({error:'Запись не найдена'});return;}
  publishWorkspaceChange(userId);res.json({ok:true});
}));
