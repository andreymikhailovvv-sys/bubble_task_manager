import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { parseNutritionEntry, parseNutritionPositions, roundNutrition, nutritionNameKey, isNutritionDay } from '../lib/nutrition.js';
import { publishWorkspaceChange } from '../lib/workspace-changes.js';

export const NUTRITION_CHAT_ID='nutrition-web-chat';
export const NUTRITION_PROJECT_ID='nutrition-web-project';
export const NUTRITION_AI_TOOLS=[
  {type:'function',name:'find_nutrition_dishes',strict:true,description:'Найти сохранённые блюда владельца по названию. Перед записью съеденного проверь, нет ли подходящего сохранённого блюда. Возвращает состав и пищевую ценность эталонной порции.',parameters:{type:'object',properties:{query:{type:'string'}},required:['query'],additionalProperties:false}},
  {type:'function',name:'propose_nutrition_food',strict:true,description:'Подготовить чипы добавления съеденной еды, не записывать до принятия. entries_json: JSON-массив до 10 объектов с day (YYYY-MM-DD), meal (breakfast/lunch/dinner/snack), name, grams (вес всей порции в граммах), calories,protein,fat,carbs (значения всей порции, не на 100 г; неизвестные null), positions (массив объектов name,grams,calories,protein,fat,carbs или []), savedDishId (реальный ID из поиска или null). При savedDishId и grams сервер сам пересчитает эталон, прочие числа не нужны. Не записывай планы питания как съеденное.',parameters:{type:'object',properties:{entries_json:{type:'string'}},required:['entries_json'],additionalProperties:false}}
] as const;
export const NUTRITION_INSTRUCTION='Для явного запроса записать съеденное, например «съел 250 г овсянки», сначала find_nutrition_dishes, затем propose_nutrition_food. При совпадении блюда используй savedDishId и новый вес: сервер пересчитает пищевую ценность. Иначе рассчитай значения на всю порцию из известных данных; при необходимости используй веб-поиск, если доступен. Не выдумывай точность и источники, обозначай оценку, неизвестное оставляй null. Для составного блюда передавай позиции с весом и КБЖУ каждой; сервер суммирует. Учитывай локальную дату и указанную пользователем дату, при отсутствии приёма пищи выбери разумный или уточни. Если человек просто спрашивает про калории или планирует еду, запись не создавай. Чип — предложение, до принятия ничего не внесено. Не меняй питание без явной просьбы или в отдельном чате без сообщения о съеденной еде. Не давай лечебных рекомендаций, не стимулируй ограничения питания.';
export const isNutritionTool=(name:string)=>NUTRITION_AI_TOOLS.some(tool=>tool.name===name);
export type NutritionPayload=ReturnType<typeof parseNutritionEntry>&{source:'saved'|'estimate'|'manual'};
type ProposalRow={id:string;payload:Prisma.JsonValue;status:string;entryId:string|null;updatedAt:Date};
export function nutritionProposalView(row:ProposalRow){return {id:row.id,payload:row.payload as unknown as NutritionPayload,status:row.status,entryId:row.entryId,updatedAt:row.updatedAt.toISOString()};}
export type NutritionProposalView=ReturnType<typeof nutritionProposalView>;
export async function searchNutritionDishes(userId:string,query:unknown){
  if(typeof query!=='string'||query.trim().length>150)throw new Error('Некорректный поиск блюда');
  const key=nutritionNameKey(query);
  if(!key)return [];
  return prisma.nutritionDish.findMany({where:{userId,OR:[{nameKey:{contains:key}},{name:{contains:query.trim(),mode:'insensitive'}}]},orderBy:{updatedAt:'desc'},take:12,select:{id:true,name:true,grams:true,calories:true,protein:true,fat:true,carbs:true,positions:true}});
}
export async function prepareNutritionFood(userId:string,raw:unknown):Promise<NutritionPayload[]>{
  if(typeof raw!=='string'||raw.length>45000)throw new Error('Некорректные данные питания');
  const rows:unknown=JSON.parse(raw);
  if(!Array.isArray(rows)||!rows.length||rows.length>10)throw new Error('От 1 до 10 записей за запрос');
  return Promise.all(rows.map(async row=>{
    if(!row||typeof row!=='object'||Array.isArray(row))throw new Error('Некорректная запись');
    if(row.savedDishId!=null){
      if(typeof row.savedDishId!=='string'||typeof row.grams!=='number'||!Number.isFinite(row.grams)||row.grams<.1||row.grams>20000)throw new Error('Укажите вес сохранённого блюда');
      const dish=await prisma.nutritionDish.findFirst({where:{id:row.savedDishId,userId}});
      if(!dish)throw new Error('Сохранённое блюдо не найдено');
      const ratio=row.grams/dish.grams;
      const scale=(value:number|null)=>value===null?null:roundNutrition(value*ratio);
      const positions=parseNutritionPositions(dish.positions).map(p=>({...p,grams:scale(p.grams),calories:scale(p.calories),protein:scale(p.protein),fat:scale(p.fat),carbs:scale(p.carbs)}));
      return {...parseNutritionEntry({day:row.day,meal:row.meal,kind:'food',name:dish.name,grams:row.grams,calories:scale(dish.calories),protein:scale(dish.protein),fat:scale(dish.fat),carbs:scale(dish.carbs),positions}),source:'saved' as const};
    }
    const data=parseNutritionEntry({...row,kind:'food'});
    return {...data,source:'estimate' as const};
  }));
}
export async function saveNutritionProposals(userId:string,items:NutritionPayload[]){
  if(!items.length)return [];
  const rows=await prisma.$transaction(items.map(payload=>prisma.nutritionAiProposal.create({data:{userId,payload}})));
  return rows.map(nutritionProposalView);
}
export function nutritionIds(value:unknown):string[]{return Array.isArray(value)?value.filter((v):v is string=>typeof v==='string').slice(0,500):[];}
export async function nutritionProposalsById(userId:string,ids:string[]){
  const rows=ids.length?await prisma.nutritionAiProposal.findMany({where:{userId,id:{in:[...new Set(ids)].slice(0,500)}}}):[];
  return new Map(rows.map(row=>[row.id,nutritionProposalView(row)]));
}
export async function nutritionHistory(userId:string){
  const messages=(await prisma.nutritionChatMessage.findMany({where:{userId},orderBy:[{createdAt:'desc'},{id:'desc'}],take:50})).reverse();
  const byId=await nutritionProposalsById(userId,messages.flatMap(m=>nutritionIds(m.proposalIds)));
  return messages.map(m=>({id:m.id,role:m.role as 'user'|'assistant',content:m.content,createdAt:m.createdAt.toISOString(),creditsSpentMilli:m.creditsSpentMilli??undefined,
    webSearchUsed:m.webSearchUsed,webSources:Array.isArray(m.webSources)?m.webSources as unknown as {title:string;url:string}[]:undefined,
    webCitations:Array.isArray(m.webCitations)?m.webCitations as unknown as {startIndex:number;endIndex:number;sourceIndex:number}[]:undefined,
    nutritionProposals:nutritionIds(m.proposalIds).flatMap(id=>byId.get(id)??[])}));
}
export async function appendNutritionHistory(userId:string,question:string,result:{answer:string;billing:{creditsSpentMilli:number};nutritionProposals:NutritionProposalView[];webSearchUsed:boolean;webSources:{title:string;url:string}[];webCitations:{startIndex:number;endIndex:number;sourceIndex:number}[]},messageId?:string){
  await prisma.$transaction([
    prisma.nutritionChatMessage.create({data:{userId,role:'user',content:question,...(messageId?{id:messageId}:{}),createdAt:new Date()}}),
    prisma.nutritionChatMessage.create({data:{userId,role:'assistant',content:result.answer,creditsSpentMilli:result.billing.creditsSpentMilli,proposalIds:result.nutritionProposals.map(p=>p.id),webSearchUsed:result.webSearchUsed,webSources:result.webSources,webCitations:result.webCitations,createdAt:new Date(Date.now()+1)}})
  ]);
}
export class NutritionProposalError extends Error{constructor(message:string,public status=409){super(message);}}
export async function mutateNutritionProposal(userId:string,id:string,action:'edit'|'apply'|'reject'|'undo',body?:unknown){
  const result=await prisma.$transaction(async tx=>{
    const row=await tx.nutritionAiProposal.findFirst({where:{id,userId}});
    if(!row)throw new NutritionProposalError('Предложение не найдено',404);
    const expected=action==='undo'?'APPLIED':'PENDING';
    const version=body&&typeof body==='object'?(body as {expectedUpdatedAt?:unknown}).expectedUpdatedAt:undefined;
    if(version!==undefined&&version!==row.updatedAt.toISOString())throw new NutritionProposalError('Предложение изменилось. Откройте карточку заново.');
    if(row.status!==expected){
      if((action==='apply'&&row.status==='APPLIED')||(action==='reject'&&row.status==='REJECTED')||(action==='undo'&&row.status==='UNDONE'))return row;
      throw new NutritionProposalError('Статус предложения изменился');
    }
    if(action==='edit'){
      if(!body||typeof body!=='object'||Array.isArray(body))throw new NutritionProposalError('Некорректные данные',400);
      let payload:NutritionPayload;
      try{payload={...parseNutritionEntry({...body,kind:'food'}),source:'manual'};}catch(e){throw new NutritionProposalError((e as Error).message,400);}
      const changed=await tx.nutritionAiProposal.updateMany({where:{id,userId,status:expected,updatedAt:row.updatedAt},data:{payload}});
      if(!changed.count)throw new NutritionProposalError('Предложение уже изменено');
    }else{
      const status=action==='apply'?'APPLIED':action==='reject'?'REJECTED':'UNDONE';
      const changed=await tx.nutritionAiProposal.updateMany({where:{id,userId,status:expected,updatedAt:row.updatedAt},data:{status}});
      if(!changed.count)throw new NutritionProposalError('Предложение уже изменено');
      if(action==='apply'){
        const payload=row.payload as unknown as NutritionPayload;
        const data=parseNutritionEntry(payload);
        const entry=await tx.nutritionEntry.create({data:{userId,...data,source:payload.source}});
        await tx.nutritionAiProposal.update({where:{id},data:{entryId:entry.id,entryUpdatedAt:entry.updatedAt}});
      }
      if(action==='undo'){
        if(!row.entryId||!row.entryUpdatedAt)throw new NutritionProposalError('Запись недоступна для отмены');
        const removed=await tx.nutritionEntry.deleteMany({where:{id:row.entryId,userId,updatedAt:row.entryUpdatedAt}});
        if(!removed.count)throw new NutritionProposalError('Запись уже изменена или удалена вручную');
      }
    }
    return tx.nutritionAiProposal.findUniqueOrThrow({where:{id}});
  });
  publishWorkspaceChange(userId);return nutritionProposalView(result);
}
