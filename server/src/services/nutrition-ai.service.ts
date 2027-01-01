import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { parseNutritionEntry, scaleNutritionPortion, nutritionNameKey, parseNutritionGoals, goalLimits, isNutritionDay, summarizeNutrition, roundNutrition, nutritionLocalTime, nutritionPlannedAt } from '../lib/nutrition.js';
import { getNutritionCatalogProduct,catalogPortion } from './nutrition-catalog.service.js';
import {nutritionWarnings,nutritionWarningText} from './nutrition-exclusions.service.js';
import { publishWorkspaceChange } from '../lib/workspace-changes.js';

export const NUTRITION_CHAT_ID='nutrition-web-chat';
export const NUTRITION_PROJECT_ID='nutrition-web-project';
export const NUTRITION_AI_TOOLS=[
  {type:'function',name:'read_nutrition_exclusions',strict:true,description:'Прочитать личный список исключённых продуктов. Обязательно перед любым подбором еды, рецептов или планов.',parameters:{type:'object',properties:{},required:[],additionalProperties:false}},
  {type:'function',name:'remember_nutrition_exclusion',strict:true,description:'Сохранить явно названный пользователем продукт, который он не ест. Только явное утверждение о собственном ограничении, не догадки. reason: allergy, restriction или preference; не угадывай аллергию.',parameters:{type:'object',properties:{name:{type:'string'},reason:{type:'string',enum:['allergy','restriction','preference']},note:{type:['string','null']}},required:['name','reason','note'],additionalProperties:false}},
  {type:'function',name:'find_nutrition_dishes',strict:true,description:'Найти сохранённые блюда владельца по названию. Перед записью съеденного проверь, нет ли подходящего сохранённого блюда. Возвращает состав и пищевую ценность эталонной порции.',parameters:{type:'object',properties:{query:{type:'string'}},required:['query'],additionalProperties:false}},
  {type:'function',name:'find_nutrition_catalog',strict:true,description:'Поиск в локальном справочнике USDA SR Legacy по русскому или английскому названию. Значения на 100 г, различай сырые, сухие и приготовленные продукты. Возвращает fdcId и исходное название; используй только найденный подходящий продукт.',parameters:{type:'object',properties:{query:{type:'string'}},required:['query'],additionalProperties:false}},
  {type:'function',name:'find_nutrition_catalog_batch',strict:true,description:'Поиск нескольких продуктов одним вызовом. Передай отдельные короткие названия продуктов (до 10); результаты сгруппированы по запросу, КБЖУ на 100 г.',parameters:{type:'object',properties:{queries:{type:'array',items:{type:'string'}}},required:['queries'],additionalProperties:false}},
  {type:'function',name:'propose_nutrition_food',strict:true,description:'Подготовить чипы добавления съеденной еды, не записывать до принятия. entries_json: JSON-массив до 10 объектов с day (YYYY-MM-DD или null для выбранного дня), mealTime (HH:MM или null для текущего локального времени), meal (breakfast/lunch/dinner/snack), name, grams (вес всей порции в граммах), calories,protein,fat,carbs (значения всей порции, не на 100 г; неизвестные null), positions (массив объектов name,grams,calories,protein,fat,carbs или []), savedDishId (реальный ID из поиска или null). При savedDishId и grams сервер сам пересчитает эталон, прочие числа не нужны. Для продукта из find_nutrition_catalog передай catalogFdcId (числовой fdcId) и grams; сервер рассчитает КБЖУ. В составном блюде можно передавать catalogFdcId и grams для отдельных positions. Не записывай планы питания как съеденное.',parameters:{type:'object',properties:{entries_json:{type:'string'}},required:['entries_json'],additionalProperties:false}}
,
  {type:'function',name:'propose_nutrition_plan',strict:true,description:'Запланировать будущие приёмы пищи (1–10 за запрос), не записывая их как съеденные. entries_json: тот же массив, что propose_nutrition_food, но обязательны явные будущие day YYYY-MM-DD и mealTime HH:MM в локальной зоне, meal, name или savedDishId/catalogFdcId, вес и состав. При планировании по цели сначала read_nutrition_goals; учитывай предпочтения, не назначай опасные ограничения. План вступает в силу после подтверждения чипа. Время наступит — придёт отдельный чип для ручной записи факта.',parameters:{type:'object',properties:{entries_json:{type:'string'}},required:['entries_json'],additionalProperties:false}},
  {type:'function',name:'propose_nutrition_water',strict:true,description:'Подготовить запись фактически выпитой воды в дневник. entries_json: JSON-массив от 1 до 10 объектов с day (YYYY-MM-DD) и waterMl (объём в миллилитрах, целое положительное число). 1 л = 1000 мл. Если объём неизвестен, уточни; не путай воду с дневной целью и не записывай планы. Требуется принятие чипа либо включённое пользователем автоприменение.',parameters:{type:'object',properties:{entries_json:{type:'string'}},required:['entries_json'],additionalProperties:false}},
  {type:'function',name:'read_nutrition_progress',strict:true,description:'Прочитать фактически записанные калории, БЖУ и воду, цели, проценты выполнения, остатки и неполные данные за конкретный день пользователя. day: YYYY-MM-DD либо null для выбранного дня дневника. Вызывай перед ответом о выполнении целей, съеденном, выпитом или оставшихся калориях; только чтение, не создаёт запись.',parameters:{type:'object',properties:{day:{type:['string','null']}},required:['day'],additionalProperties:false}},
  {type:'function',name:'read_nutrition_goals',strict:true,description:'Прочитать текущие ежедневные ориентиры пользователя по калориям, белкам, жирам, углеводам и воде.',parameters:{type:'object',properties:{},required:[],additionalProperties:false}},
  {type:'function',name:'propose_nutrition_goals',strict:true,description:'Подготовить предложение изменения ежедневных целей питания. goals_json — JSON-объект только изменяемых полей: calories (ккал), protein,fat,carbs (г), waterMl (мл), положительные целые числа. null только при явной просьбе сбросить цель. Неуказанные поля сохраняются. Сначала прочитай текущие цели. Требуется принятие чипа.',parameters:{type:'object',properties:{goals_json:{type:'string'}},required:['goals_json'],additionalProperties:false}}
] as const;
export const NUTRITION_INSTRUCTION='Если пользователь явно говорит, что не ест продукт, вызови remember_nutrition_exclusion, сохрани причину, аллергию не угадывай. Перед рекомендациями, рецептами и планированием обязательно read_nutrition_exclusions; исключи эти продукты, их производные и возможные ингредиенты, при неизвестном составе уточни. Для аллергии не гарантируй безопасность, предупреждай о скрытых ингредиентах и перекрёстном контакте. Фактически съеденное записывай по факту, даже если нарушено ограничение, но предупреди. В entries_json для блюда и каждой позиции можно передать description (до 4000 символов), включая рецепт, способ приготовления и состав, не выдумывай факты. Для явного запроса записать съеденное, например «съел 250 г овсянки», сначала find_nutrition_dishes, затем propose_nutrition_food. При совпадении блюда используй savedDishId и новый вес: сервер пересчитает пищевую ценность. Если сохранённого блюда нет, используй find_nutrition_catalog по названию; для нескольких продуктов используй find_nutrition_catalog_batch одним вызовом, при необходимости на английском. Не расходуй все раунды на поиск: оставь вызов на propose_nutrition_food и исправление ошибок. Затем выбери подходящую форму приготовления; передай catalogFdcId и вес, сервер сам пересчитает. При неоднозначном совпадении уточни, не подменяй сухой продукт готовым. Если подходящего продукта нет, рассчитай значения на всю порцию из известных данных; при необходимости используй веб-поиск, если доступен. Не выдумывай точность и источники, обозначай оценку, неизвестное оставляй null. Для составного блюда передавай позиции с весом и КБЖУ каждой; сервер суммирует. Учитывай локальную дату и указанную пользователем дату; для указанного времени передавай mealTime в формате HH:MM, иначе сервер подставит текущее локальное время, при отсутствии приёма пищи выбери разумный или уточни. Если человек просто спрашивает про калории или просит только идеи, запись не создавай. Если явно просит запланировать приём пищи или расписание питания по цели, вызови propose_nutrition_plan (для цели сначала read_nutrition_goals), передай будущие дату и время каждого приёма в локальной зоне; не используй propose_nutrition_food для плана. При неуказанном времени предложи разумное будущее время. План не входит в фактические итоги; после наступления времени отдельный чип подтверждается вручную. Не создавай планы без просьбы пользователя. Чип — предложение, до принятия ничего не внесено. Не меняй питание без явной просьбы или в отдельном чате без сообщения о съеденной еде. Не давай лечебных рекомендаций, не стимулируй ограничения питания. При фото еды в Рационыче распознай видимые блюда и предложи запись, если пользователь хочет её внести. Вес и скрытые ингредиенты по фото приблизительны; при неразборчивом фото уточни. Если просят только проанализировать фото, ответь текстом. Для записи фактически выпитой воды (например «выпил пол-литра воды», «запиши 300 мл воды») вызови propose_nutrition_water: переведи известный объём в мл, не угадывай размер стакана, не записывай будущие планы. Не записывай воду как еду с нулевым КБЖУ и не меняй цель по воде вместо записи. В Рационыче для вопросов о фактическом питании, прогрессе, остатке или превышении цели сначала read_nutrition_progress за нужный день; при «сегодня» укажи сегодняшнюю локальную дату, без явной даты используй выбранный день. Используй реальные итоги и цели; при неизвестных КБЖУ явно поясняй неполноту, при отсутствующей цели не выдумывай процент или остаток. Непринятые предложения не входят в фактические итоги. Для установки ежедневных целей вызови read_nutrition_goals, затем propose_nutrition_goals; сохраняй неуказанные поля, воду передавай в мл. Если просят подобрать персональные нормы, а не задают числа сами, уточни возраст, рост, вес, активность и цель, не угадывай их; учитывай возраст до 18 лет и медицинские обстоятельства, не назначай опасные ограничения. Цели повторяются ежедневно, не создают запись съеденной еды и вступают в силу только после подтверждения.';
export const isNutritionTool=(name:string)=>NUTRITION_AI_TOOLS.some(tool=>tool.name===name);
import {recordNutritionStrike} from './nutrition-strike.service.js';
export type NutritionPayload=ReturnType<typeof parseNutritionEntry>&{source:'saved'|'estimate'|'manual'|'catalog';planned?:boolean;planEntryId?:string};
type GoalValues=ReturnType<typeof parseNutritionGoals>;
export type NutritionGoalPayload=GoalValues&{kind:'goals';before:GoalValues;beforeVersion:string|null};
export type NutritionChangePayload=NutritionPayload|NutritionGoalPayload;
const goalKeys=Object.keys(goalLimits) as (keyof GoalValues)[];
const goalValues=(profile:GoalValues|null):GoalValues=>Object.fromEntries(goalKeys.map(key=>[key,profile?.[key]??null])) as GoalValues;
export async function readNutritionGoals(userId:string){
 const profile=await prisma.nutritionProfile.findUnique({where:{userId}});
 return {goals:goalValues(profile),version:profile?.updatedAt.toISOString()??null};
}
export async function readNutritionProgress(userId:string,day:unknown){
 if(!isNutritionDay(day))throw new Error('Некорректная дата дневника');
 const [profile,entries]=await prisma.$transaction([
  prisma.nutritionProfile.findUnique({where:{userId},select:{calories:true,protein:true,fat:true,carbs:true,waterMl:true}}),
  prisma.nutritionEntry.findMany({where:{userId,day,plannedAt:null},select:{kind:true,name:true,description:true,positions:true,calories:true,protein:true,fat:true,carbs:true,waterMl:true}})
 ],{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
 const goals=goalValues(profile);
 const {total,missing}=summarizeNutrition(entries);
 const progress=Object.fromEntries(goalKeys.map(key=>{
  const goal=goals[key],consumed=roundNutrition(total[key]),unknown=key==='waterMl'?0:missing[key];
  return [key,{goal,consumed,missingEntries:unknown,percent:goal===null?null:roundNutrition(consumed/goal*100),remaining:goal===null?null:roundNutrition(Math.max(0,goal-consumed)),excess:goal===null?null:roundNutrition(Math.max(0,consumed-goal))}];
 })) as Record<keyof GoalValues,{goal:number|null;consumed:number;missingEntries:number;percent:number|null;remaining:number|null;excess:number|null}>;
 return {day,goals,total:Object.fromEntries(goalKeys.map(k=>[k,roundNutrition(total[k])])),missing,progress,entries:entries.filter(e=>e.kind==='food').slice(0,50),foodEntries:entries.filter(e=>e.kind==='food').length,waterEntries:entries.filter(e=>e.kind==='water').length,units:{calories:'kcal',protein:'g',fat:'g',carbs:'g',waterMl:'ml'},note:'Только сохранённые записи; при missingEntries > 0 итог учитывает лишь известные значения, остаток приблизительный.'};
}
export function prepareNutritionWater(raw:unknown):NutritionPayload[]{
 if(typeof raw!=='string'||raw.length>3000)throw new Error('Некорректные данные воды');
 const rows:unknown=JSON.parse(raw);
 if(!Array.isArray(rows)||!rows.length||rows.length>10)throw new Error('От 1 до 10 записей за запрос');
 return rows.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row))throw new Error('Некорректная запись воды');
  return {...parseNutritionEntry({kind:'water',day:row.day,waterMl:row.waterMl}),source:'manual' as const};
 });
}
export function mergeNutritionGoalPatch(before:GoalValues,raw:unknown):GoalValues{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Некорректные цели');
 const patch=raw as Record<string,unknown>;
 const keys=Object.keys(patch);
 if(!keys.length||keys.some(key=>!goalKeys.includes(key as keyof GoalValues)))throw new Error('Укажите только изменяемые цели питания');
 return parseNutritionGoals({...before,...patch});
}
export async function prepareNutritionGoals(userId:string,raw:unknown):Promise<NutritionGoalPayload>{
 if(typeof raw!=='string'||raw.length>2000)throw new Error('Некорректные цели питания');
 const {goals,version}=await readNutritionGoals(userId);
 const after=mergeNutritionGoalPatch(goals,JSON.parse(raw));
 if(goalKeys.every(k=>goals[k]===after[k]))throw new Error('Цели не изменились');
 return {kind:'goals',...after,before:goals,beforeVersion:version};
}
type ProposalRow={id:string;payload:Prisma.JsonValue;status:string;entryId:string|null;updatedAt:Date};
export function nutritionProposalView(row:ProposalRow){return {id:row.id,payload:row.payload as unknown as NutritionChangePayload,status:row.status,entryId:row.entryId,updatedAt:row.updatedAt.toISOString()};}
export type NutritionProposalView=ReturnType<typeof nutritionProposalView>;
export async function searchNutritionDishes(userId:string,query:unknown){
  if(typeof query!=='string'||query.trim().length>150)throw new Error('Некорректный поиск блюда');
  const key=nutritionNameKey(query);
  if(!key)return [];
  const words=key.split(/\s+/).filter(w=>w.length>=4).slice(0,5);
  return prisma.nutritionDish.findMany({where:{userId,OR:[{nameKey:{contains:key}},{name:{contains:query.trim(),mode:'insensitive'}},...words.map(word=>({nameKey:{contains:word}}))]},orderBy:{updatedAt:'desc'},take:12,select:{id:true,name:true,description:true,grams:true,calories:true,protein:true,fat:true,carbs:true,positions:true}});
}
export async function prepareNutritionFood(userId:string,raw:unknown,defaults?:{day:string;now:Date}):Promise<NutritionPayload[]>{
  if(typeof raw!=='string'||raw.length>45000)throw new Error('Некорректные данные питания');
  const rows:unknown=JSON.parse(raw);
  if(!Array.isArray(rows)||!rows.length||rows.length>10)throw new Error('От 1 до 10 записей за запрос');
  const user=await prisma.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}});
  return Promise.all(rows.map(async row=>{
    if(!row||typeof row!=='object'||Array.isArray(row))throw new Error('Некорректная запись');
    row={...row,day:row.day??defaults?.day,mealTime:row.mealTime??nutritionLocalTime(user.timeZone,defaults?.now)};
    if(row.savedDishId!=null){
      if(typeof row.savedDishId!=='string'||typeof row.grams!=='number'||!Number.isFinite(row.grams)||row.grams<.1||row.grams>20000)throw new Error('Укажите вес сохранённого блюда');
      const dish=await prisma.nutritionDish.findFirst({where:{id:row.savedDishId,userId}});
      if(!dish)throw new Error('Сохранённое блюдо не найдено');
      return {...parseNutritionEntry({day:row.day,mealTime:row.mealTime,meal:row.meal,kind:'food',name:dish.name,description:row.description??dish.description,...scaleNutritionPortion(dish,row.grams)}),source:'saved' as const};
    }
    if(row.catalogFdcId!=null){
      const product=await getNutritionCatalogProduct(row.catalogFdcId);if(!product)throw new Error('Продукт не найден в каталоге');
      return {...parseNutritionEntry({...row,kind:'food',...catalogPortion(product,row.grams)}),source:'catalog' as const};
    }
    if(Array.isArray(row.positions)&&row.positions.length<=30&&row.positions.some((p:unknown)=>p&&typeof p==='object'&&'catalogFdcId' in p&&p.catalogFdcId!=null)){
      const allCatalog=row.positions.every((p:unknown)=>p&&typeof p==='object'&&'catalogFdcId' in p&&p.catalogFdcId!=null);
      const positions=await Promise.all(row.positions.map(async(p:unknown)=>{
        if(!p||typeof p!=='object'||!('catalogFdcId' in p)||p.catalogFdcId==null)return p;
        const product=await getNutritionCatalogProduct(p.catalogFdcId);if(!product)throw new Error('Продукт не найден в каталоге');
        return {...catalogPortion(product,'grams' in p?p.grams:undefined),description:'description' in p?p.description:undefined};
      }));
      return {...parseNutritionEntry({...row,kind:'food',positions}),source:allCatalog?'catalog' as const:'estimate' as const};
    }
    const data=parseNutritionEntry({...row,kind:'food'});
    return {...data,source:'estimate' as const};
  }));
}
export async function prepareNutritionPlan(userId:string,raw:unknown,defaults?:{day:string;now:Date}):Promise<NutritionPayload[]>{
 if(typeof raw!=='string'||raw.length>45000)throw new Error('Некорректный план');
 const rows:unknown=JSON.parse(raw);
 if(!Array.isArray(rows)||!rows.length||rows.length>10)throw new Error('От 1 до 10 планов за запрос');
 const user=await prisma.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}});
 for(const row of rows){if(!row||typeof row!=='object')throw new Error('Некорректный план');nutritionPlannedAt(row.day,row.mealTime,user.timeZone,defaults?.now);}
 const prepared=await prepareNutritionFood(userId,raw,defaults);
 for(const payload of prepared){const warnings=await nutritionWarnings(userId,payload);if(warnings.length)throw new Error(nutritionWarningText(warnings));}
 return prepared.map(payload=>({...payload,planned:true}));
}
export async function saveNutritionProposals(userId:string,items:NutritionChangePayload[],autoApply=false){
  if(!items.length)return [];
  const rows=await prisma.$transaction(items.map(payload=>prisma.nutritionAiProposal.create({data:{userId,payload}})));
  if(!autoApply)return rows.map(nutritionProposalView);
  const result:NutritionProposalView[]=[];
  for(const row of rows){
    if((row.payload as unknown as NutritionPayload).planned||(row.payload as unknown as NutritionPayload).planEntryId){result.push(nutritionProposalView(row));continue;}
    try{const payload=row.payload as unknown as NutritionPayload;if(payload.kind==='food'&&(await nutritionWarnings(userId,payload)).length){result.push(nutritionProposalView(row));continue;}result.push(await mutateNutritionProposal(userId,row.id,'apply'));}
    catch(e){console.warn('[Nutrition AI] autoapply failed',{proposalId:row.id,errorType:e instanceof Error?e.name:'unknown'});result.push(nutritionProposalView(row));}
  }
  return result;
}
export function nutritionIds(value:unknown):string[]{return Array.isArray(value)?value.filter((v):v is string=>typeof v==='string').slice(0,500):[];}
export async function nutritionProposalsById(userId:string,ids:string[]){
  const rows=ids.length?await prisma.nutritionAiProposal.findMany({where:{userId,id:{in:[...new Set(ids)].slice(0,500)}}}):[];
  return new Map(rows.map(row=>[row.id,nutritionProposalView(row)]));
}
export async function nutritionHistory(userId:string){
  const messages=(await prisma.nutritionChatMessage.findMany({where:{userId},orderBy:[{createdAt:'desc'},{id:'desc'}],take:54})).reverse();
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
      const original=row.payload as unknown as NutritionChangePayload;
      let payload:NutritionChangePayload;
      try{if(original.kind==='goals'){const goal=original as NutritionGoalPayload;const values=Object.fromEntries(goalKeys.map(k=>[k,(body as Record<string,unknown>)[k]]));payload={...goal,...parseNutritionGoals(values)};}else{
        const food=original as NutritionPayload;
        const parsed=parseNutritionEntry({...food,...body,...(food.planEntryId?{day:food.day,mealTime:food.mealTime}:{}),kind:food.kind==='water'?'water':'food'});
        const edited:NutritionPayload={...parsed,source:'manual',...(food.planned?{planned:true}:{}),...(food.planEntryId?{planEntryId:food.planEntryId}:{})};
        if(food.planned){const user=await tx.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}});nutritionPlannedAt(edited.day,edited.mealTime,user.timeZone);}
        payload=edited;
      }}catch(e){throw new NutritionProposalError((e as Error).message,400);}
      const changed=await tx.nutritionAiProposal.updateMany({where:{id,userId,status:expected,updatedAt:row.updatedAt},data:{payload}});
      if(!changed.count)throw new NutritionProposalError('Предложение уже изменено');
    }else{
      const status=action==='apply'?'APPLIED':action==='reject'?'REJECTED':'UNDONE';
      const changed=await tx.nutritionAiProposal.updateMany({where:{id,userId,status:expected,updatedAt:row.updatedAt},data:{status}});
      if(!changed.count)throw new NutritionProposalError('Предложение уже изменено');
      const rawPayload=row.payload as unknown as NutritionChangePayload;
      if(rawPayload.kind==='goals'&&(action==='apply'||action==='undo')){
        const payload=rawPayload as NutritionGoalPayload;
        if(action==='apply'){
          const values=parseNutritionGoals(payload);
          if(payload.beforeVersion===null){
            const created=await tx.nutritionProfile.createMany({data:[{userId,...values}],skipDuplicates:true});
            if(!created.count)throw new NutritionProposalError('Цели уже изменены. Подготовьте новое предложение.');
          }else{
            const updated=await tx.nutritionProfile.updateMany({where:{userId,updatedAt:new Date(payload.beforeVersion)},data:values});
            if(!updated.count)throw new NutritionProposalError('Цели уже изменены. Подготовьте новое предложение.');
          }
          const profile=await tx.nutritionProfile.findUniqueOrThrow({where:{userId}});
          await tx.nutritionAiProposal.update({where:{id},data:{entryUpdatedAt:profile.updatedAt}});
        }else{
          if(!row.entryUpdatedAt)throw new NutritionProposalError('Цели недоступны для отмены');
          const where={userId,updatedAt:row.entryUpdatedAt};
          const result=payload.beforeVersion===null
            ?await tx.nutritionProfile.deleteMany({where})
            :await tx.nutritionProfile.updateMany({where,data:parseNutritionGoals(payload.before)});
          if(!result.count)throw new NutritionProposalError('Цели уже изменены вручную');
        }
        return tx.nutritionAiProposal.findUniqueOrThrow({where:{id}});
      }
      if(action==='apply'){
        const payload=rawPayload as NutritionPayload;
        const data=parseNutritionEntry(payload);
        let plannedAt:Date|null=null;
        if(payload.planned){const user=await tx.user.findUniqueOrThrow({where:{id:userId},select:{timeZone:true}});try{plannedAt=nutritionPlannedAt(data.day,data.mealTime,user.timeZone);}catch(e){throw new NutritionProposalError((e as Error).message,400);}}
        if(payload.planEntryId){
          const original=await tx.nutritionEntry.findFirst({where:{id:payload.planEntryId,userId,reminderProposalId:id,plannedAt:{lte:new Date()}}});
          if(!original)throw new NutritionProposalError('План уже изменён, подтверждён или удалён');
          const updated=await tx.nutritionEntry.updateMany({where:{id:original.id,userId,plannedAt:original.plannedAt,updatedAt:original.updatedAt},data:{...data,source:payload.source,plannedAt:null}});
          if(!updated.count)throw new NutritionProposalError('План изменился');
          const entry=await tx.nutritionEntry.findUniqueOrThrow({where:{id:original.id}});
          await recordNutritionStrike(tx,userId,entry.day);
          await tx.nutritionAiProposal.update({where:{id},data:{entryId:entry.id,entryUpdatedAt:entry.updatedAt}});
          return tx.nutritionAiProposal.findUniqueOrThrow({where:{id}});
        }
        const entry=await tx.nutritionEntry.create({data:{userId,...data,source:payload.source,plannedAt}});
         if(data.kind==='food'&&!plannedAt)await recordNutritionStrike(tx,userId,data.day);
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
