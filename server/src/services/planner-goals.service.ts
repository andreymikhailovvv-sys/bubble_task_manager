import {Prisma} from '@prisma/client';
import {prisma} from '../db/prisma.js';
import {taskService} from './task.service.js';
import {grantGoalCompletionRating} from './ai-request-rating.service.js';

type Db=Prisma.TransactionClient;
const selectTasks={id:true,title:true,status:true,sphereId:true,dueDate:true} as const;
const goalInclude={tasks:{select:selectTasks,orderBy:{createdAt:'asc' as const}}};
type GoalInput={icon:string;title:string;description:string|null;sphereId:string|null;dueDate:Date;kind:'quantity'|'stages';actionLabel:string|null;target:number|null};
export type GoalAction=Record<string,unknown>&{operation:'goal_action';action:'create'|'attach'|'create_task'|'adjust'|'complete_task';goalId:string|null;title:string|null;description:string|null;sphereId:string|null;dueDate:string|null;kind:'quantity'|'stages'|null;actionLabel:string|null;target:number|null;delta:number|null;taskId:string|null;taskTitles:string[];taskIds:string[];expectedUpdatedAt?:string};
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw new TypeError('Некорректные параметры цели.');return value as Record<string,unknown>;}
function string(value:unknown,label:string,max:number,optional=false):string|null{if(optional&&(value===null||value===undefined||value===''))return null;if(typeof value!=='string'||!value.trim()||value.length>max)throw new TypeError(label);return value.trim();}
function integer(value:unknown,min:number,max:number,label:string){if(typeof value!=='number'||!Number.isSafeInteger(value)||value<min||value>max)throw new TypeError(label);return value;}
function date(value:unknown){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T/.test(value)||!/(Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))throw new TypeError('Укажите дату достижения цели с часовым поясом.');return new Date(value);}
export function normalizeGoalInput(raw:unknown):GoalInput{
 const a=object(raw),kind=a.kind;
 if(kind!=='quantity'&&kind!=='stages')throw new TypeError('Выберите вид цели.');
 const allowedIcons=new Set(['target','flag','trophy','graduation-cap','dumbbell','briefcase-business','piggy-bank','heart','plane','book-open','house','rocket']);
 const icon=a.icon===undefined||a.icon===null?'target':a.icon;
 if(typeof icon!=='string'||!allowedIcons.has(icon))throw new TypeError('Выберите допустимую иконку цели.');
 return {icon,title:string(a.title,'Укажите название цели (до 180 символов).',180)!,description:string(a.description,'Описание слишком длинное.',100000,true),sphereId:string(a.sphereId,'Некорректный сектор.',160,true),dueDate:date(a.dueDate),kind,actionLabel:kind==='quantity'?string(a.actionLabel,'Укажите действие.',100):null,target:kind==='quantity'?integer(a.target,1,1000000000,'Укажите количество от 1 до 1 000 000 000.'):null};
}
async function ownSphere(db:Db,userId:string,id:string|null){if(id&&!await db.sphere.findFirst({where:{id,userId},select:{id:true}}))throw new TypeError('Сектор недоступен.');}
async function ownGoal(db:Db,userId:string,id:string){const goal=await db.plannerGoal.findFirst({where:{id,userId},include:goalInclude});if(!goal)throw new TypeError('Цель не найдена или недоступна.');return goal;}
async function attach(db:Db,userId:string,goal:Awaited<ReturnType<typeof ownGoal>>,taskIds:string[]){
 if(goal.kind!=='stages')throw new TypeError('К количественной цели нельзя добавлять задачи.');
 for(const id of [...new Set(taskIds)]){
  const found=await db.task.findFirst({where:{id,userId,taskType:'TASK',parentTaskId:null,collaborationId:null,isRecurring:false,sphereId:goal.sphereId},select:{goalId:true,status:true}});
  if(!found||found.status==='DONE'&&found.goalId!==goal.id||found.goalId&&found.goalId!==goal.id)throw new TypeError('Выберите личную основную задачу из сектора цели, не связанную с другой целью.');
  await db.task.update({where:{id},data:{goalId:goal.id}});
 }
}
async function createSteps(db:Db,userId:string,goal:Awaited<ReturnType<typeof ownGoal>>,titles:string[]){
 if(goal.kind!=='stages'&&titles.length)throw new TypeError('Количественная цель не содержит этапов.');
 for(const title of titles)await db.task.create({data:{title,userId,sphereId:goal.sphereId,goalId:goal.id,taskType:'TASK',status:'TODO',aiNotificationsEnabled:false}});
}
function strings(value:unknown,max:number,label:string){if(value===undefined||value===null)return [];if(!Array.isArray(value)||value.length>50)throw new TypeError(label);return [...new Set(value.map(v=>string(v,label,max)!))];}
function serial<T>(fn:(db:Db)=>Promise<T>){return prisma.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});}
export const plannerGoalsService={
 list:(userId:string)=>prisma.plannerGoal.findMany({where:{userId},include:goalInclude,orderBy:{createdAt:'desc'}}),
 get:(userId:string,id:string)=>ownGoal(prisma,userId,id),
 async create(userId:string,raw:unknown){const a=object(raw),payload=normalizeGoalInput(a),taskIds=strings(a.taskIds,160,'Некорректные задачи.'),titles=strings(a.taskTitles,180,'Некорректное название задачи.');
  return serial(async db=>{await ownSphere(db,userId,payload.sphereId);const row=await db.plannerGoal.create({data:{...payload,userId},include:goalInclude});if(taskIds.length)await attach(db,userId,row,taskIds);await createSteps(db,userId,row,titles);return ownGoal(db,userId,row.id);});},
 async update(userId:string,id:string,raw:unknown){const payload=normalizeGoalInput(raw);return serial(async db=>{const goal=await ownGoal(db,userId,id);if((raw as Record<string,unknown>).icon===undefined)payload.icon=goal.icon;await ownSphere(db,userId,payload.sphereId);
  if(goal.kind!==payload.kind)throw new TypeError('Вид созданной цели изменить нельзя.');
  if(goal.tasks.length&&goal.sphereId!==payload.sphereId)throw new TypeError('Сначала отвяжите задачи, чтобы сменить сектор цели.');
  return db.plannerGoal.update({where:{id},data:{...payload,count:payload.kind==='quantity'?Math.min(goal.count,payload.target!):0},include:goalInclude});});},
 async remove(userId:string,id:string){return serial(async db=>{await ownGoal(db,userId,id);await db.plannerGoal.delete({where:{id}});return {ok:true};});},
 async adjust(userId:string,id:string,delta:unknown,expected?:string){const amount=integer(delta,-1000000000,1000000000,'Некорректное изменение количества.');if(!amount)throw new TypeError('Укажите ненулевое количество.');
  for(let i=0;i<4;i++){try{return await serial(async db=>{const goal=await ownGoal(db,userId,id);if(expected&&goal.updatedAt.toISOString()!==expected)throw new TypeError('Цель изменилась. Получите её заново.');if(goal.kind!=='quantity'||goal.target===null)throw new TypeError('Цель не количественная.');const count=Math.max(0,Math.min(goal.target,goal.count+amount));const updated=await db.plannerGoal.update({where:{id},data:{count},include:goalInclude});if(goal.count<goal.target&&count>=goal.target)await grantGoalCompletionRating(db,userId,id);return updated;});}catch(e){if(!(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2034')||i===3)throw e;}}throw new Error('Не удалось изменить количество.');},
 async add(userId:string,id:string,raw:unknown,expected?:string){const a=object(raw),ids=strings(a.taskIds,160,'Некорректные задачи.'),titles=strings(a.taskTitles,180,'Некорректное название задачи.');
  if(!ids.length&&!titles.length)throw new TypeError('Выберите или создайте задачу.');
  return serial(async db=>{const goal=await ownGoal(db,userId,id);if(expected&&goal.updatedAt.toISOString()!==expected)throw new TypeError('Цель изменилась. Получите её заново.');if(ids.length)await attach(db,userId,goal,ids);await createSteps(db,userId,goal,titles);await db.plannerGoal.update({where:{id},data:{updatedAt:new Date()}});return ownGoal(db,userId,id);});},
 async detach(userId:string,id:string,taskId:string){return serial(async db=>{await ownGoal(db,userId,id);const result=await db.task.updateMany({where:{id:taskId,userId,goalId:id},data:{goalId:null}});if(!result.count)throw new TypeError('Задача не найдена в цели.');await db.plannerGoal.update({where:{id},data:{updatedAt:new Date()}});return ownGoal(db,userId,id);});},
 async completeStep(userId:string,id:string,taskId:string,expected?:string){const goal=await ownGoal(prisma,userId,id);if(expected&&goal.updatedAt.toISOString()!==expected)throw new TypeError('Цель изменилась. Получите её заново.');if(goal.kind!=='stages'||!goal.tasks.some(t=>t.id===taskId))throw new TypeError('Задача не относится к цели.');await taskService.update(taskId,userId,{status:'DONE'});return ownGoal(prisma,userId,id);}
};
export const isGoalAction=(a:Record<string,unknown>):a is GoalAction=>a.operation==='goal_action';
export const GOAL_TOOL_NAMES=['list_goals','goal_action'] as const;
const nullableText={type:['string','null']};
const nullableInt={type:['integer','null']};
export const GOAL_TOOLS=[
 {type:'function',name:'list_goals',strict:true,description:'Получить реальные цели пользователя и их этапы с ID, количеством, сроком и прогрессом. Перед изменением обязательно прочитай цели.',parameters:{type:'object',additionalProperties:false,properties:{},required:[]}},
 {type:'function',name:'goal_action',strict:true,description:'Подготовить изменение цели для обычной карточки подтверждения. create: название, kind quantity/stages, dueDate ISO с часовым поясом, sphereId из list_sectors; quantity: actionLabel,target; stages: taskTitles для новых этапов, taskIds из поиска для существующих. attach: goalId, taskIds; create_task: goalId, taskTitles; adjust: goalId, delta (прибавить количество); complete_task: goalId, taskId (из list_goals). Неиспользуемые поля null или пустые массивы. Существующие задачи — личные основные неповторяющиеся из сектора цели.',parameters:{type:'object',additionalProperties:false,required:['action','goalId','title','description','sphereId','dueDate','kind','actionLabel','target','delta','taskId','taskTitles','taskIds'],properties:{action:{type:'string',enum:['create','attach','create_task','adjust','complete_task']},goalId:nullableText,title:nullableText,description:nullableText,sphereId:nullableText,dueDate:nullableText,kind:{type:['string','null'],enum:['quantity','stages',null]},actionLabel:nullableText,target:nullableInt,delta:nullableInt,taskId:nullableText,taskTitles:{type:'array',items:{type:'string'}},taskIds:{type:'array',items:{type:'string'}}}}}
] as const;
export async function prepareGoalAction(userId:string,raw:unknown,readGoals:Map<string,string>,resolvedItems:Set<string>,resolvedSpheres:Set<string>):Promise<GoalAction>{
 const a=object(raw),action=a.action;
 if(!['create','attach','create_task','adjust','complete_task'].includes(String(action)))throw new TypeError('Некорректное действие с целью.');
 const taskIds=strings(a.taskIds,160,'Некорректные задачи.'),taskTitles=strings(a.taskTitles,180,'Некорректные названия задач.');
 if(taskIds.some(id=>!resolvedItems.has(id)))throw new TypeError('Сначала найдите существующие задачи.');
 const goalId=string(a.goalId,'Некорректная цель.',160,true),taskId=string(a.taskId,'Некорректная задача.',160,true);
 let payload:GoalInput|null=null,expectedUpdatedAt:string|undefined;
 if(action==='create'){
  payload=normalizeGoalInput(a);if(payload.sphereId&&!resolvedSpheres.has(payload.sphereId))throw new TypeError('Сначала найдите сектор.');
  if(payload.kind==='quantity'&&(taskIds.length||taskTitles.length))throw new TypeError('Количественная цель не содержит этапов.');
 }else{
  if(!goalId||!readGoals.has(goalId))throw new TypeError('Сначала получите список целей.');
  expectedUpdatedAt=readGoals.get(goalId);
 }
 const result:GoalAction={operation:'goal_action',action:action as GoalAction['action'],goalId:action==='create'?null:goalId,title:payload?.title??null,description:payload?.description??null,sphereId:payload?.sphereId??null,dueDate:payload?.dueDate.toISOString()??null,kind:payload?.kind??null,actionLabel:payload?.actionLabel??null,target:payload?.target??null,delta:action==='adjust'?integer(a.delta,-1000000000,1000000000,'Некорректное количество.'):null,taskId:action==='complete_task'?taskId:null,taskIds:action==='attach'||action==='create'?taskIds:[],taskTitles:action==='create_task'||action==='create'?taskTitles:[],...(expectedUpdatedAt?{expectedUpdatedAt}:{})};
 await describeGoalAction(userId,result);
 return result;
}
export async function describeGoalAction(userId:string,a:GoalAction){
 const goal=a.goalId?await ownGoal(prisma,userId,a.goalId):null;
 if(goal&&a.expectedUpdatedAt!==goal.updatedAt.toISOString())throw new TypeError('Цель изменилась. Получите её заново.');
 const payload=a.action==='create'?normalizeGoalInput(a):null;
 if(payload?.kind==='quantity'&&(a.taskIds.length||a.taskTitles.length))throw new TypeError('Количественная цель не содержит этапов.');
 if(payload)await ownSphere(prisma,userId,payload.sphereId);
 if(a.action==='adjust'&&(!goal||goal.kind!=='quantity'||!a.delta))throw new TypeError('Укажите изменение количества для количественной цели.');
 if(['attach','create_task','complete_task'].includes(a.action)&&goal?.kind!=='stages')throw new TypeError('Выберите этапную цель.');
 if(a.action==='complete_task'&&!goal?.tasks.some(t=>t.id===a.taskId))throw new TypeError('Задача не относится к цели.');
 const ids=a.taskIds;
 let attachedTitles:string[]=[];
 if(ids.length){const rows=await prisma.task.findMany({where:{id:{in:ids},userId,sphereId:payload?payload.sphereId:goal?.sphereId??null,parentTaskId:null,taskType:'TASK',status:{not:'DONE'},isRecurring:false,collaborationId:null,OR:[{goalId:null},...(goal?[{goalId:goal.id}]:[])]},select:{id:true,title:true}});if(rows.length!==ids.length)throw new TypeError('Выберите свободные личные задачи из сектора цели.');attachedTitles=rows.map(row=>row.title);}
 if(a.action==='attach'&&!ids.length||a.action==='create_task'&&!a.taskTitles.length)throw new TypeError('Укажите задачи.');
 const details=[...(payload?[payload.kind==='quantity'?'Количественная: '+payload.target+' '+payload.actionLabel:'Этапная','Срок: '+payload.dueDate.toISOString()]:[]),...(a.delta?[('Количество: '+(a.delta>0?'+':'')+a.delta)]:[]),...a.taskTitles.map(t=>'Новая задача: '+t),...attachedTitles.map(title=>'Привязать задачу: '+title),...(a.taskId?['Выполнить: '+goal?.tasks.find(t=>t.id===a.taskId)?.title]:[])];
 return {type:'goal_'+a.action,title:payload?.title??goal?.title??'Цель',details};
}
export async function applyGoalAction(userId:string,a:GoalAction){
 await describeGoalAction(userId,a);
 if(a.action==='create')return plannerGoalsService.create(userId,a);
 const id=a.goalId!;
 if(a.action==='adjust')return plannerGoalsService.adjust(userId,id,a.delta,a.expectedUpdatedAt);
 if(a.action==='complete_task')return plannerGoalsService.completeStep(userId,id,a.taskId!,a.expectedUpdatedAt);
 return plannerGoalsService.add(userId,id,a,a.expectedUpdatedAt);
}

export function sameGoalAction(a:Record<string,unknown>,b:GoalAction){return isGoalAction(a)&&((!!a.goalId&&a.goalId===b.goalId&&(a.action!=='complete_task'||b.action!=='complete_task'||a.taskId===b.taskId))||(!a.goalId&&!b.goalId&&a.title===b.title));}
