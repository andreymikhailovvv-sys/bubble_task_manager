import {Router,type Request,type Response} from 'express';
import {Prisma} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {GoogleSheetError,googleAccount,inspectGoogleAccount,spreadsheetId,parseGoogleConfig,readGoogleValues,parseGoogleRows,googleGridLabels,type GoogleRecord} from '../lib/work-google-sheets.js';
import {prisma} from '../db/prisma.js';
import {requireAuth} from '../middleware/auth.js';
import {asyncHandler} from '../middleware/async-handler.js';
import {permissionFields,hasWorkPermission} from '../lib/work-permissions.js';
import {workModuleEnabled} from '../lib/work-modules.js';
import {validShiftDay,shiftDay,shiftDistance,shiftConflict} from '../lib/work-shifts.js';
import {inferShiftRoster} from '../lib/work-shift-inference.js';
import {assignSheetColumns,parseSheetStyle} from '../lib/work-sheet.js';
import {summarizeWorkSchedule,reportSheetRows,REPORT_COLUMNS,REPORT_DIMENSIONS,type ReportDimension} from '../lib/work-schedule-report.js';
import {buildExcelWorkbookBuffer,EXCEL_MIME} from '../services/excel-workbook.service.js';
import {jsonObject,parseScheduleLayout,mergeSheetText} from '../lib/work-schedule-presets.js';
import {recordWorkAudit} from '../lib/work-audit.js';
import {scheduleDate,scheduleZone,scheduleOccurrences,SCHEDULE_KINDS,SCHEDULE_STATUSES} from '../lib/work-schedule.js';

export const workScheduleRouter=Router();
workScheduleRouter.use(requireAuth,(_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
class ScheduleError extends Error{constructor(public status:number,message:string){super(message);}}
const bad=(message:string):never=>{throw new ScheduleError(400,message);};
const missing=():never=>{throw new ScheduleError(404,'Запись не найдена');};
const conflict=(message:string):never=>{throw new ScheduleError(409,message);};
const id=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=128?v:null;
function text(v:unknown,max:number,required=false):string|null{
 if(v===undefined||v===null||v===''){if(required)return bad('Заполните название');return null;}
 if(typeof v!=='string'||v.length>max)return bad('Некорректное текстовое поле');
 const result=v.trim();if(required&&result.length<2)return bad('Название: минимум 2 символа');return result||null;
}
function count(v:unknown,max=100000):number|null{
 if(v===null||v===undefined)return null;
 if(typeof v!=='number'||!Number.isInteger(v)||v<0||v>max)return bad('Некорректное количество участников');
 return v;
}
async function access(tx:Prisma.TransactionClient,req:Request,write=false){
 const organizationId=req.params.organizationId;
 const actor=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId,userId:req.user!.id}},select:{id:true,...permissionFields,organization:{select:{enabledModules:true}}}});
 if(!actor)throw new ScheduleError(404,'Организация не найдена');
 if(!workModuleEnabled(actor.organization.enabledModules,'schedule'))throw new ScheduleError(403,'Модуль расписания отключён');
 if(!hasWorkPermission(actor,write?'schedule.manage':'schedule.read'))throw new ScheduleError(403,'Недостаточно прав на расписание');
 return actor;
}
function respond(res:Response,error:unknown){
 if(error instanceof ScheduleError){res.status(error.status).json({error:error.message});return;}
 if(error instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(error.code)){res.status(409).json({error:'Данные изменились одновременно. Обновите расписание и повторите действие.'});return;}
 throw error;
}
function write(handler:(tx:Prisma.TransactionClient,req:Request)=>Promise<unknown>){
 return asyncHandler(async(req,res)=>{
  if(!req.is('application/json')){res.status(415).json({error:'Нужен Content-Type: application/json'});return;}
  try{res.json(await prisma.$transaction(async tx=>{await access(tx,req,true);return handler(tx,req);},{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}));}
  catch(e){respond(res,e);}
 });
}
async function dictionaryItem(tx:Prisma.TransactionClient,organizationId:string,value:unknown,code?:string,dictionaryId?:string){
 if(value===null||value===undefined||value==='')return null;
 const key=id(value);if(!key)return bad('Некорректное значение справочника');
 const item=await tx.organizationDictionaryItem.findFirst({where:{id:key,archivedAt:null,dictionary:{organizationId,archivedAt:null,...(code?{code}:{}),...(dictionaryId?{id:dictionaryId}:{})}}});
 if(!item)return bad('Значение не принадлежит действующему справочнику организации');
 return item.id;
}
async function memberIds(tx:Prisma.TransactionClient,organizationId:string,value:unknown){
 if(value===undefined||value===null)return [];
 if(!Array.isArray(value)||value.length>50||value.some(v=>!id(v))||new Set(value).size!==value.length)return bad('Некорректный список экскурсоводов');
 const ids=value as string[];
 if(await tx.organizationMember.count({where:{organizationId,id:{in:ids}}})!==ids.length)return bad('Сотрудник не принадлежит организации');
 return ids;
}
async function customValues(tx:Prisma.TransactionClient,organizationId:string,value:unknown,required:boolean,previous?:Prisma.JsonValue,freeText:Record<string,string>={}){
 if(value!==undefined&&value!==null&&(typeof value!=='object'||Array.isArray(value)))return bad('Некорректные дополнительные поля');
 const incoming=(value??{}) as Record<string,unknown>;
 const old=previous&&typeof previous==='object'&&!Array.isArray(previous)?previous as Record<string,Prisma.JsonValue>:{};
 const definitions=await tx.organizationFieldDefinition.findMany({where:{organizationId,scope:'excursion',archivedAt:null}});
 const entries:Record<string,Prisma.InputJsonValue>={};
 // Historical values for archived fields survive updates, but cannot be supplied by a client.
 for(const [key,v] of Object.entries(old))if(!definitions.some(f=>f.id===key)&&v!==null)entries[key]=v as Prisma.InputJsonValue;
 for(const key of Object.keys(incoming))if(!definitions.some(f=>f.id===key&&f.visible))return bad('Неизвестное или скрытое поле');
 for(const field of definitions){
  const v=Object.prototype.hasOwnProperty.call(incoming,field.id)?incoming[field.id]:old[field.id];
  if(v===undefined||v===null||v===''){if(required&&field.visible&&field.required&&!freeText['custom:'+field.id])return bad('Заполните поле «'+field.name+'»');continue;}
  if(!field.visible){if(old[field.id]!==undefined&&old[field.id]!==null)entries[field.id]=old[field.id] as Prisma.InputJsonValue;continue;}
  if(field.kind==='text'){const val=text(v,4000);if(val!==null){entries[field.id]=val;if(Object.prototype.hasOwnProperty.call(incoming,field.id)&&val.length<=240){const dictionary=await tx.organizationDictionary.findUnique({where:{organizationId_code:{organizationId,code:'remembered_'+field.id}}});if(dictionary&&!dictionary.archivedAt){const found=await tx.organizationDictionaryItem.findFirst({where:{dictionaryId:dictionary.id,label:{equals:val,mode:'insensitive'}}});if(!found&&await tx.organizationDictionaryItem.count({where:{dictionaryId:dictionary.id}})<500)await tx.organizationDictionaryItem.create({data:{dictionaryId:dictionary.id,label:val}});}}}else if(required&&field.required)return bad('Заполните поле «'+field.name+'»');}
  else if(field.kind==='number'){if(typeof v!=='number'||!Number.isFinite(v))return bad('Поле «'+field.name+'» должно быть числом');entries[field.id]=v;}
  else if(field.kind==='list'){
   if(!field.dictionaryId)return bad('Поле не связано со справочником');
   if(v===old[field.id]&&!Object.prototype.hasOwnProperty.call(incoming,field.id)){entries[field.id]=v as Prisma.InputJsonValue;continue;}
   const val=await dictionaryItem(tx,organizationId,v,undefined,field.dictionaryId);if(val)entries[field.id]=val;
  }else if(field.kind==='employee'){
   if(v===old[field.id]&&!Object.prototype.hasOwnProperty.call(incoming,field.id)){entries[field.id]=v as Prisma.InputJsonValue;continue;}
   const val=await memberIds(tx,organizationId,[v]);entries[field.id]=val[0];
  }else return bad('Тип поля не поддерживается');
 }
 return entries;
}
type EventRow=Prisma.OrganizationScheduleEventGetPayload<{}>;
function guideName(value:string){return value.trim().replace(/\s+/g,' ');}
async function rememberGuide(tx:Prisma.TransactionClient,organizationId:string,name:string,memberId:string|null=null,explicitLink=false){
 const label=guideName(name);if(!label||label.length>160)return null;
 const normalizedName=label.toLocaleLowerCase('ru-RU');
 const base=await tx.organizationScheduleGuide.findUnique({where:{organizationId_normalizedName:{organizationId,normalizedName}}});
 if(memberId){
  const linked=await tx.organizationScheduleGuide.findFirst({where:{organizationId,memberId}});
  if(explicitLink&&base&&!base.memberId){
   const oldId='guide:'+base.id;
   const [oldPattern,newPattern,oldExceptions,newExceptions]=await Promise.all([tx.organizationShiftPattern.findUnique({where:{organizationId_memberId:{organizationId,memberId:oldId}}}),tx.organizationShiftPattern.findUnique({where:{organizationId_memberId:{organizationId,memberId}}}),tx.organizationShiftException.findMany({where:{organizationId,memberId:oldId},select:{day:true}}),tx.organizationShiftException.findMany({where:{organizationId,memberId},select:{day:true}})]);
   if(oldPattern&&newPattern||oldExceptions.some(a=>newExceptions.some(b=>a.day===b.day)))return conflict('У этих учётных записей уже есть разные смены или исключения. Сначала согласуйте графики.');
   await tx.organizationShiftPattern.updateMany({where:{organizationId,memberId:oldId},data:{memberId}});
   await tx.organizationShiftException.updateMany({where:{organizationId,memberId:oldId},data:{memberId}});
   const events=await tx.organizationScheduleEvent.findMany({where:{organizationId,guideMemberIds:{has:oldId}},select:{id:true,guideMemberIds:true}});
   for(const event of events)await tx.organizationScheduleEvent.update({where:{id:event.id},data:{guideMemberIds:[...new Set(event.guideMemberIds.map(id=>id===oldId?memberId:id))],revision:{increment:1}}});
   return tx.organizationScheduleGuide.update({where:{id:base.id},data:{memberId}});
  }
  if(linked)return linked;
 }else if(base)return base;
 const key=memberId&&base?normalizedName+'#member:'+memberId:normalizedName;
 if(await tx.organizationScheduleGuide.count({where:{organizationId}})>=5000)return conflict('Лимит экскурсоводов организации');
 return tx.organizationScheduleGuide.upsert({where:{organizationId_normalizedName:{organizationId,normalizedName:key}},create:{organizationId,name:label,normalizedName:key,memberId},update:{}});
}
async function scheduleGuideIds(tx:Prisma.TransactionClient,organizationId:string,value:unknown){
 if(value===undefined||value===null)return [];
 if(!Array.isArray(value)||value.length>50||value.some(v=>!id(v))||new Set(value).size!==value.length)return bad('Некорректный список экскурсоводов');
 const ids:string[]=value, result:string[]=[];
 for(const guideId of ids){
  if(guideId.startsWith('guide:')){
   const guide=await tx.organizationScheduleGuide.findFirst({where:{id:guideId.slice(6),organizationId}});
   if(!guide)return bad('Экскурсовод не принадлежит организации');
   if(guide.memberId){await memberIds(tx,organizationId,[guide.memberId]);result.push(guide.memberId);}else result.push(guideId);
  }else{await memberIds(tx,organizationId,[guideId]);result.push(guideId);}
 }
 return [...new Set(result)];
}
async function rememberEventGuides(tx:Prisma.TransactionClient,organizationId:string,guideMemberIds:string[],freeText:string|undefined){
 const assigned=[...guideMemberIds],unresolved:string[]=[];
 const names=(freeText??'').split(/[;\n]+/).map(guideName).filter(Boolean);
 for(const name of names){
  if(name.length>160||assigned.length>=50){unresolved.push(name);continue;}
  const candidates=await tx.organizationScheduleGuide.findMany({where:{organizationId,name:{equals:name,mode:'insensitive'}},take:3});
  // Never guess which of two identically named legacy guides is intended.
  const identities=new Set(candidates.map(g=>g.memberId??'guide:'+g.id));
  if(identities.size>1){unresolved.push(name);continue;}
  const guide=candidates[0]??await rememberGuide(tx,organizationId,name);
  if(!guide){unresolved.push(name);continue;}
  if(guide.memberId&&!await tx.organizationMember.findFirst({where:{organizationId,id:guide.memberId},select:{id:true}})){unresolved.push(name);continue;}
  const key=guide.memberId??'guide:'+guide.id;if(!assigned.includes(key))assigned.push(key);
 }
 const members=await tx.organizationMember.findMany({where:{organizationId,id:{in:assigned.filter(id=>!id.startsWith('guide:'))}},select:{id:true,user:{select:{name:true,username:true}}}});
 for(const m of members)await rememberGuide(tx,organizationId,m.user.name||m.user.username||m.id,m.id);
 return {assigned,unresolved};
}
async function eventData(tx:Prisma.TransactionClient,req:Pick<Request,'params'|'body'>,previous?:EventRow,allowDraft=false){
 const organizationId=req.params.organizationId,b=req.body||{};
 const get=(k:keyof EventRow,initial:unknown=null)=>Object.prototype.hasOwnProperty.call(b,k)?b[k]:previous?.[k]??initial;
 const startsAt=Object.prototype.hasOwnProperty.call(b,'startsAt')?scheduleDate(b.startsAt):previous?.startsAt;
 const endsAt=Object.prototype.hasOwnProperty.call(b,'endsAt')?scheduleDate(b.endsAt):previous?.endsAt;
 const timeZone=scheduleZone(get('timeZone','Europe/Moscow'));
 if(!startsAt||!endsAt||!timeZone||!scheduleOccurrences(startsAt,endsAt,timeZone,null))return bad('Укажите корректные дату, время и часовой пояс');
 const kind=get('kind','excursion');
 if(!SCHEDULE_KINDS.includes(kind as typeof SCHEDULE_KINDS[number]))return bad('Неизвестный вид записи');
 const resourceId=get('resourceId');
 const resource=resourceId?await tx.organizationScheduleResource.findFirst({where:{id:id(resourceId)??'',organizationId,...(previous?.resourceId===resourceId&&!Object.prototype.hasOwnProperty.call(b,'resourceId')?{}:{archivedAt:null})}}):null;
 if(resourceId&&!resource)return bad('Ресурс не принадлежит организации');
 const lookup=async(k:'venueItemId'|'typeItemId'|'paymentItemId'|'sourceItemId',code:string)=>{
  if(previous&&!Object.prototype.hasOwnProperty.call(b,k))return previous[k];
  return dictionaryItem(tx,organizationId,get(k),code);
 };
 const venueItemId=await lookup('venueItemId','venues')??resource?.venueItemId??null;
 if(resource?.venueItemId&&venueItemId!==resource.venueItemId)return bad('Ресурс относится к другой площадке');
 const plannedParticipants=count(get('plannedParticipants')),actualParticipants=count(get('actualParticipants'));
 if(resource?.capacity&&((plannedParticipants!==null&&plannedParticipants>resource.capacity)||(actualParticipants!==null&&actualParticipants>resource.capacity)))return bad('Превышена вместимость ресурса');
 let guideMemberIds=previous&&!Object.prototype.hasOwnProperty.call(b,'guideMemberIds')?previous.guideMemberIds:await scheduleGuideIds(tx,organizationId,get('guideMemberIds',[]));
 const fields=await tx.organizationFieldDefinition.findMany({where:{organizationId,scope:'excursion',visible:true,archivedAt:null},select:{id:true}});
 const sheetText=mergeSheetText(previous?.sheetText,b.sheetText,['title','customerName','customerPhone','participantDetails','paymentComment','transport','notes','paymentItemId','typeItemId','sourceItemId','guideMemberIds','recordedByMemberId','time',...fields.map(f=>'custom:'+f.id)]);
 if(!sheetText)return bad('Некорректный свободный текст');
 const customerId=get('customerId');
 let customer=customerId?await tx.organizationScheduleCustomer.findFirst({where:{id:id(customerId)??'',organizationId,...(previous?.customerId===customerId?{}:{archivedAt:null})}}):null;
 if(customerId&&!customer)return bad('Заказчик не принадлежит организации');
 const customerName=text(get('customerName'),240),customerPhone=text(get('customerPhone'),80);
 if(kind==='excursion'&&(!previous||Object.prototype.hasOwnProperty.call(b,'customerName')||Object.prototype.hasOwnProperty.call(b,'customerPhone')||Object.prototype.hasOwnProperty.call(b,'customerId'))){
  if(customerName&&customerName.length>=2&&(!customer||customer.name.toLocaleLowerCase('ru-RU')!==customerName.toLocaleLowerCase('ru-RU')||customerPhone&&customer.phone&&customer.phone!==customerPhone)){
   customer=await tx.organizationScheduleCustomer.findFirst({where:{organizationId,archivedAt:null,name:{equals:customerName,mode:'insensitive'},...(customerPhone?{OR:[{phone:customerPhone},{phone:null}]}:{})},orderBy:{createdAt:'asc'}});
   if(!customer)customer=await tx.organizationScheduleCustomer.create({data:{organizationId,name:customerName,phone:customerPhone}});
  }
  if(customer&&customerPhone&&!customer.phone)customer=await tx.organizationScheduleCustomer.update({where:{id:customer.id},data:{phone:customerPhone,revision:{increment:1}}});
  if(!customerName&&Object.prototype.hasOwnProperty.call(b,'customerName'))customer=null;
 }
 if(kind==='excursion'&&(!previous||Object.prototype.hasOwnProperty.call(b,'guideMemberIds')||Object.prototype.hasOwnProperty.call(b.sheetText??{},'guideMemberIds'))){
  const result=await rememberEventGuides(tx,organizationId,guideMemberIds,sheetText.guideMemberIds);
  guideMemberIds=result.assigned;
  if(result.unresolved.length)sheetText.guideMemberIds=result.unresolved.join('; ');else delete sheetText.guideMemberIds;
 }
 return {title:allowDraft?(text(get('title'),240)??''):text(get('title'),240,true)!,customerId:customer?.id??null,kind:kind as string,startsAt,endsAt,timeZone,resourceId:resource?.id??null,venueItemId,
 typeItemId:await lookup('typeItemId','excursion_types'),paymentItemId:await lookup('paymentItemId','payment_types'),sourceItemId:await lookup('sourceItemId','booking_sources'),
 customerName,customerPhone,plannedParticipants,actualParticipants,guideMemberIds,notes:text(get('notes'),20000),
 participantDetails:text(get('participantDetails'),500),paymentComment:text(get('paymentComment'),4000),transport:text(get('transport'),2000),recordedByMemberId:previous&&!Object.prototype.hasOwnProperty.call(b,'recordedByMemberId')?previous.recordedByMemberId:get('recordedByMemberId')?(await memberIds(tx,organizationId,[get('recordedByMemberId')]))[0]:null,
 sheetText,customValues:kind==='excursion'?await customValues(tx,organizationId,b.customValues,!allowDraft,previous?.customValues,sheetText):await customValues(tx,organizationId,b.customValues,false,previous?.customValues,sheetText)};
}
type EventData=Awaited<ReturnType<typeof eventData>>;
async function ensureSlot(tx:Prisma.TransactionClient,organizationId:string,data:EventData,excludeId?:string,checkShifts=true){
 if(checkShifts&&data.kind==='excursion'&&data.guideMemberIds.length){
  const [patterns,exceptions]=await Promise.all([tx.organizationShiftPattern.findMany({where:{organizationId,autoDisabled:false,memberId:{in:data.guideMemberIds}}}),tx.organizationShiftException.findMany({where:{organizationId,memberId:{in:data.guideMemberIds},day:{gte:shiftDay(data.startsAt),lte:shiftDay(data.endsAt)}}})]);
  for(const guide of data.guideMemberIds){const day=shiftConflict(guide,data.startsAt,data.endsAt,patterns,exceptions);if(day)conflict('Экскурсовод недоступен по графику: '+day+'. Измените назначение или оформите замену в сменах.');}
 }
 const or:Prisma.OrganizationScheduleEventWhereInput[]=[];
 if(data.resourceId)or.push({resourceId:data.resourceId});
 if(data.guideMemberIds.length)or.push({guideMemberIds:{hasSome:data.guideMemberIds}});
 if(!or.length||data.kind==='service_note')return;
 const collision=await tx.organizationScheduleEvent.findFirst({where:{organizationId,id:excludeId?{not:excludeId}:undefined,status:{in:['SCHEDULED','HELD']},isDraft:false,kind:'excursion',startsAt:{lt:data.endsAt},endsAt:{gt:data.startsAt},OR:or},select:{id:true}});
 if(collision)conflict('Ресурс или экскурсовод уже занят в этот интервал');
}
async function existingEvent(tx:Prisma.TransactionClient,req:Request){
 const current=await tx.organizationScheduleEvent.findFirst({where:{id:req.params.eventId,organizationId:req.params.organizationId}});
 if(!current)return missing();
 if(!Number.isInteger(req.body?.revision)||req.body.revision!==current.revision)return conflict('Запись уже изменена. Обновите расписание.');
 return current;
}
workScheduleRouter.post('/:organizationId/schedule/excursion-types',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,actor=await access(tx,req,true);
 if(!hasWorkPermission(actor,'catalog.manage'))throw new ScheduleError(403,'Нет прав на настройку видов экскурсий');
 const label=text(req.body?.label,80,true)!;
 const dictionary=await tx.organizationDictionary.upsert({where:{organizationId_code:{organizationId,code:'excursion_types'}},create:{organizationId,code:'excursion_types',name:'Виды экскурсий'},update:{archivedAt:null}});
 const old=await tx.organizationDictionaryItem.findFirst({where:{dictionaryId:dictionary.id,label:{equals:label,mode:'insensitive'}}});
 if(old)return {item:old.archivedAt?await tx.organizationDictionaryItem.update({where:{id:old.id},data:{archivedAt:null}}):old};
 if(await tx.organizationDictionaryItem.count({where:{dictionaryId:dictionary.id,archivedAt:null}})>=500)return conflict('Лимит 500 значений');
 const item=await tx.organizationDictionaryItem.create({data:{dictionaryId:dictionary.id,label}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'DICTIONARY_ITEM_UPDATED',item.id,{dictionaryId:dictionary.id,label});return {item};
}));
workScheduleRouter.get('/:organizationId/schedule/resources',asyncHandler(async(req,res)=>{
 try{await access(prisma,req);res.json({resources:await prisma.organizationScheduleResource.findMany({where:{organizationId:req.params.organizationId,archivedAt:null},orderBy:{name:'asc'},take:500})});}catch(e){respond(res,e);}
}));
workScheduleRouter.post('/:organizationId/schedule/resources',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,name=text(req.body?.name,100,true)!,capacity=count(req.body?.capacity);
 if(capacity===0)return bad('Вместимость должна быть больше нуля');
 const resource=await tx.organizationScheduleResource.create({data:{organizationId,name,capacity,venueItemId:await dictionaryItem(tx,organizationId,req.body?.venueItemId,'venues')}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'SCHEDULE_RESOURCE_UPDATED',resource.id,{name});return {resource};
}));
workScheduleRouter.patch('/:organizationId/schedule/resources/:resourceId',write(async(tx,req)=>{
 const organizationId=req.params.organizationId;
 const current=await tx.organizationScheduleResource.findFirst({where:{id:req.params.resourceId,organizationId,archivedAt:null}});
 if(!current)return missing();
 const name=text(req.body?.name??current.name,100,true)!,capacity=count(req.body?.capacity===undefined?current.capacity:req.body.capacity);
 if(capacity===0)return bad('Вместимость должна быть больше нуля');
 const venueItemId=req.body?.venueItemId===undefined?current.venueItemId:await dictionaryItem(tx,organizationId,req.body.venueItemId,'venues');
 if(venueItemId!==current.venueItemId&&await tx.organizationScheduleEvent.count({where:{organizationId,resourceId:current.id}}))return conflict('Нельзя изменить площадку используемого ресурса');
 const resource=await tx.organizationScheduleResource.update({where:{id:current.id},data:{name,capacity,venueItemId,...(req.body?.archive===true?{archivedAt:new Date()}:{})}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'SCHEDULE_RESOURCE_UPDATED',resource.id,{name,archived:req.body?.archive===true});return {resource};
}));
workScheduleRouter.get('/:organizationId/schedule/events',asyncHandler(async(req,res)=>{
 try{
  const actor=await access(prisma,req);
  const from=scheduleDate(req.query.from),to=scheduleDate(req.query.to);
  if(!from||!to||to<=from||to.getTime()-from.getTime()>93*86400000)return bad('Период расписания: не более 93 дней');
  const organizationId=req.params.organizationId;
  const venueItemId=req.query.venueItemId===undefined?undefined:id(req.query.venueItemId);
  if(venueItemId===null)return bad('Некорректная площадка');
  const rows=await prisma.organizationScheduleEvent.findMany({where:{organizationId,...(req.query.includeDrafts==='true'&&hasWorkPermission(actor,'schedule.manage')?{}:{isDraft:false}),startsAt:{lt:to},endsAt:{gt:from},...(venueItemId?{venueItemId}:{})},orderBy:[{startsAt:'asc'},{id:'asc'}],take:2001});
  res.json({events:rows.slice(0,2000),hasMore:rows.length>2000});
 }catch(e){respond(res,e);}
}));
workScheduleRouter.get('/:organizationId/schedule/events/:eventId',asyncHandler(async(req,res)=>{
 try{const actor=await access(prisma,req);const event=await prisma.organizationScheduleEvent.findFirst({where:{id:req.params.eventId,organizationId:req.params.organizationId,...(hasWorkPermission(actor,'schedule.manage')?{}:{isDraft:false})}});if(!event)return missing();res.json({event});}catch(e){respond(res,e);}
}));
workScheduleRouter.post('/:organizationId/schedule/events',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,userId=req.user!.id,data=await eventData(tx,req);
 if(!Object.prototype.hasOwnProperty.call(req.body??{},'recordedByMemberId')){const member=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId,userId}},select:{id:true}});data.recordedByMemberId=member?.id??null;}
 const occurrences=scheduleOccurrences(data.startsAt,data.endsAt,data.timeZone,req.body?.recurrence);
 if(!occurrences)return bad('Некорректное повторение: до 60 записей в пределах года');
 const seriesId=occurrences.length>1?randomUUID():null;
 const events=[];
 for(const [i,slot] of occurrences.entries()){
  const entry={...data,...slot};
  await ensureSlot(tx,organizationId,entry);
  const event=await tx.organizationScheduleEvent.create({data:{...entry,organizationId,seriesId,occurrence:seriesId?i+1:null,createdByUserId:userId,updatedByUserId:userId}});
  events.push(event);await notifyGuides(tx,organizationId,event,'ASSIGNED',userId);
 }
 await recordWorkAudit(tx,organizationId,userId,'SCHEDULE_CREATED',events[0].id,{seriesId,count:events.length});return {events};
}));
async function draftReady(tx:Prisma.TransactionClient,organizationId:string,data:EventData){
 if(data.title.trim().length<2||data.sheetText.time)return false;
 if(data.kind!=='excursion')return true;
 const fields=await tx.organizationFieldDefinition.findMany({where:{organizationId,scope:'excursion',visible:true,required:true,archivedAt:null},select:{id:true}});
 return fields.every(f=>!!data.sheetText['custom:'+f.id]||(data.customValues[f.id]!==undefined&&data.customValues[f.id]!==null&&data.customValues[f.id]!==''));
}
async function notifyGuides(tx:Prisma.TransactionClient,organizationId:string,event:{id:string;title:string;guideMemberIds:string[]},kind:string,actorUserId:string,extra:string[]=[]){
 const recipients=await tx.organizationMember.findMany({where:{organizationId,id:{in:[...new Set([...event.guideMemberIds,...extra])]},userId:{not:actorUserId}},select:{id:true}});
 if(recipients.length)await tx.organizationScheduleNotice.createMany({data:recipients.map(m=>({organizationId,recipientMemberId:m.id,eventId:event.id,kind,title:event.title}))});
}
workScheduleRouter.post('/:organizationId/schedule/sheet/records',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,userId=req.user!.id,b=req.body||{},column=b.sheetColumn;
 if(!Number.isInteger(column)||column<0||column>1999)return bad('Некорректная колонка');
 const data=await eventData(tx,req,undefined,true);
 const start=new Date(Math.floor(data.startsAt.getTime()/60000)*60000);
 if(start.getTime()!==data.startsAt.getTime())return bad('Некорректное время ячейки');
 const rows=await tx.organizationScheduleEvent.findMany({where:{organizationId,...(data.venueItemId?{venueItemId:data.venueItemId}:{}),startsAt:{gte:start,lt:new Date(start.getTime()+60000)}},select:{id:true,sheetColumn:true,startsAt:true,venueItemId:true}});
 const occupied=assignSheetColumns(rows);
 if(occupied.has(column))return conflict('Ячейка уже занята. Обновите таблицу.');
 for(const [position,row] of occupied)if(row.venueItemId===data.venueItemId&&row.sheetColumn!==position)await tx.organizationScheduleEvent.update({where:{id:row.id},data:{sheetColumn:position}});
 if(!Object.prototype.hasOwnProperty.call(b,'recordedByMemberId')){const member=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId,userId}},select:{id:true}});data.recordedByMemberId=member?.id??null;}
 const ready=await draftReady(tx,organizationId,data);
 if(ready)await ensureSlot(tx,organizationId,data);
 const event=await tx.organizationScheduleEvent.create({data:{...data,organizationId,sheetColumn:column,isDraft:!ready,createdByUserId:userId,updatedByUserId:userId}});
 if(ready)await notifyGuides(tx,organizationId,event,'ASSIGNED',userId);
 await recordWorkAudit(tx,organizationId,userId,'SCHEDULE_CREATED',event.id,{draft:!ready});return {event};
}));
workScheduleRouter.patch('/:organizationId/schedule/events/:eventId',write(async(tx,req)=>{
 const current=await existingEvent(tx,req),organizationId=current.organizationId;
 if(current.status==='CANCELLED'||current.status==='MOVED')return conflict('Запись отменена или перенесена');
 const status=req.body?.status??current.status;
 if(!SCHEDULE_STATUSES.includes(status))return bad('Некорректный статус');
 if(status==='CANCELLED'){if(current.isDraft)return conflict('Черновик можно удалить из таблицы');if(current.status!=='SCHEDULED')return conflict('Отменять можно только запланированные записи');const event=await tx.organizationScheduleEvent.update({where:{id:current.id},data:{status:'CANCELLED',revision:{increment:1},updatedByUserId:req.user!.id}});if(!current.isDraft)await notifyGuides(tx,organizationId,event,'CANCELLED',req.user!.id);await recordWorkAudit(tx,organizationId,req.user!.id,'SCHEDULE_CANCELLED',event.id,{status});return {event};}
 const data=await eventData(tx,req,current,current.isDraft);
 const ready=!current.isDraft||await draftReady(tx,organizationId,data);
 if(!ready&&status==='HELD')return bad('Сначала заполните обязательные поля записи');
 if(ready)await ensureSlot(tx,organizationId,data,current.id,current.isDraft||current.startsAt.getTime()!==data.startsAt.getTime()||current.endsAt.getTime()!==data.endsAt.getTime()||current.kind!==data.kind||JSON.stringify(current.guideMemberIds)!==JSON.stringify(data.guideMemberIds));
 const event=await tx.organizationScheduleEvent.update({where:{id:current.id},data:{...data,status,isDraft:!ready,sheetColumn:current.startsAt.getTime()===data.startsAt.getTime()?current.sheetColumn:null,revision:{increment:1},updatedByUserId:req.user!.id}});
 if(ready&&(current.isDraft||JSON.stringify(current.guideMemberIds)!==JSON.stringify(data.guideMemberIds)||current.startsAt.getTime()!==data.startsAt.getTime()||current.endsAt.getTime()!==data.endsAt.getTime()))await notifyGuides(tx,organizationId,event,'UPDATED',req.user!.id,current.isDraft?[]:current.guideMemberIds);
 await recordWorkAudit(tx,organizationId,req.user!.id,'SCHEDULE_UPDATED',event.id,{status});return {event};
}));
workScheduleRouter.post('/:organizationId/schedule/events/:eventId/move',write(async(tx,req)=>{
 const current=await existingEvent(tx,req),organizationId=current.organizationId,userId=req.user!.id;
 if(current.isDraft||current.status!=='SCHEDULED')return conflict('Переносить можно только запланированные записи');
 if(!req.body?.startsAt||!req.body?.endsAt)return bad('Укажите новое время');
 const data=await eventData(tx,req,current);await ensureSlot(tx,organizationId,data,current.id);
 await tx.organizationScheduleEvent.update({where:{id:current.id},data:{status:'MOVED',revision:{increment:1},updatedByUserId:userId}});
 const event=await tx.organizationScheduleEvent.create({data:{...data,organizationId,seriesId:current.seriesId,occurrence:current.occurrence,movedFromId:current.id,createdByUserId:userId,updatedByUserId:userId}});
 await tx.organizationScheduleTaskLink.updateMany({where:{eventId:current.id},data:{eventId:event.id}});
 await notifyGuides(tx,organizationId,event,'MOVED',userId,current.guideMemberIds);
 await recordWorkAudit(tx,organizationId,userId,'SCHEDULE_MOVED',current.id,{newEventId:event.id});return {event};
}));
workScheduleRouter.post('/:organizationId/schedule/events/:eventId/cancel',write(async(tx,req)=>{
 const current=await existingEvent(tx,req),organizationId=current.organizationId;
 if(current.isDraft||current.status!=='SCHEDULED')return conflict('Отменять можно только запланированные записи');
 const scope=req.body?.scope??'single';
 if(!['single','future','series'].includes(scope)||scope!=='single'&&!current.seriesId)return bad('Некорректная область отмены');
 const where:Prisma.OrganizationScheduleEventWhereInput={organizationId,status:'SCHEDULED',...(scope==='single'?{id:current.id}:{seriesId:current.seriesId,...(scope==='future'?{occurrence:{gte:current.occurrence??0}}:{})})};
 const affected=await tx.organizationScheduleEvent.findMany({where:{...where,isDraft:false}});
 const changed=await tx.organizationScheduleEvent.updateMany({where,data:{status:'CANCELLED',revision:{increment:1},updatedByUserId:req.user!.id}});
 for(const event of affected)await notifyGuides(tx,organizationId,event,'CANCELLED',req.user!.id);
 await recordWorkAudit(tx,organizationId,req.user!.id,'SCHEDULE_CANCELLED',current.id,{scope,count:changed.count});return {count:changed.count};
}));

function shiftHours(start:unknown,end:unknown){
 if(typeof start!=='number'||typeof end!=='number'||!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>1440||start>=end)return bad('Укажите рабочие часы в пределах суток');
 return {startMinute:start,endMinute:end};
}
async function shiftMember(tx:Prisma.TransactionClient,organizationId:string,value:unknown){
 const memberId=id(value);
 if(!memberId||(!await tx.organizationMember.findFirst({where:{id:memberId,organizationId}})&&!(memberId.startsWith('guide:')&&await tx.organizationScheduleGuide.findFirst({where:{id:memberId.slice(6),organizationId,memberId:null}}))))return bad('Сотрудник не принадлежит организации');
 return memberId;
}
workScheduleRouter.get('/:organizationId/schedule/shifts',asyncHandler(async(req,res)=>{
 try{
  await access(prisma,req);
  const from=req.query.from,to=req.query.to;
  if(!validShiftDay(from)||!validShiftDay(to)||shiftDistance(from,to)<0||shiftDistance(from,to)>92)return bad('Некорректный период смен');
  const organizationId=req.params.organizationId;
  const [patterns,exceptions,members,guides]=await Promise.all([prisma.organizationShiftPattern.findMany({where:{organizationId}}),prisma.organizationShiftException.findMany({where:{organizationId,day:{gte:from,lte:to}}}),prisma.organizationMember.findMany({where:{organizationId},select:{id:true}}),prisma.organizationScheduleGuide.findMany({where:{organizationId},orderBy:{name:'asc'},take:5000})]);
  const ids=new Set([...members.map(m=>m.id),...guides.filter(g=>!g.memberId).map(g=>'guide:'+g.id)]);
  // A bounded evidence window, stable within the selected month; drafts and cancellations are not proof of work.
  const monthStart=Date.parse(from.slice(0,7)+'-01T00:00:00+03:00');
  const evidenceFrom=new Date(monthStart-28*86400000),evidenceTo=new Date(Math.max(monthStart+62*86400000,Date.parse(to+'T00:00:00+03:00')+86400000));
  const evidence=await prisma.organizationScheduleEvent.findMany({where:{organizationId,kind:'excursion',isDraft:false,status:{in:['SCHEDULED','HELD']},venueItemId:{not:null},startsAt:{gte:evidenceFrom,lt:evidenceTo},NOT:{guideMemberIds:{isEmpty:true}}},select:{venueItemId:true,guideMemberIds:true,startsAt:true,endsAt:true},orderBy:[{startsAt:'asc'},{id:'asc'}],take:10001});
  const eligible=patterns.filter(p=>ids.has(p.memberId));
  const roster=evidence.length<=10000?inferShiftRoster(evidence,eligible,ids):{patterns:eligible.filter(p=>!p.autoDisabled),observed:[]};
  res.json({guides,...roster,inferenceLimited:evidence.length>10000,exceptions:exceptions.filter(e=>ids.has(e.memberId)).map(e=>({...e,note:null}))});
 }catch(e){respond(res,e);}
}));
workScheduleRouter.post('/:organizationId/schedule/shifts/pattern',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,b=req.body||{},memberId=await shiftMember(tx,organizationId,b.memberId);
 if(b.clear===true){await tx.organizationShiftPattern.upsert({where:{organizationId_memberId:{organizationId,memberId}},create:{organizationId,memberId,teamName:'',anchorDay:shiftDay(new Date()),workDays:2,offDays:2,startMinute:660,endMinute:1260,autoDisabled:true},update:{autoDisabled:true}});await recordWorkAudit(tx,organizationId,req.user!.id,'SHIFT_UPDATED',memberId,{cleared:true});return {ok:true};}
 if(!validShiftDay(b.anchorDay)||!Number.isInteger(b.workDays)||b.workDays<1||b.workDays>31||!Number.isInteger(b.offDays)||b.offDays<0||b.offDays>31)return bad('Некорректный цикл смен');
 const data={autoDisabled:false,teamName:text(b.teamName,80)??'',anchorDay:b.anchorDay,workDays:b.workDays as number,offDays:b.offDays as number,...shiftHours(b.startMinute,b.endMinute)};
 await tx.organizationShiftPattern.upsert({where:{organizationId_memberId:{organizationId,memberId}},create:{organizationId,memberId,...data},update:data});
 await recordWorkAudit(tx,organizationId,req.user!.id,'SHIFT_UPDATED',memberId,{anchorDay:data.anchorDay});return {ok:true};
}));
workScheduleRouter.post('/:organizationId/schedule/shifts/exception',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,b=req.body||{},memberId=await shiftMember(tx,organizationId,b.memberId);
 if(!validShiftDay(b.day))return bad('Некорректная дата');
 const day=b.day;
 if(b.clear===true){await tx.organizationShiftException.deleteMany({where:{organizationId,memberId,day}});}
 else{
  if(!['WORK','OFF','LEAVE','SICK'].includes(b.kind))return bad('Некорректный статус смены');
  const data={kind:b.kind as string,...(b.kind==='WORK'?shiftHours(b.startMinute,b.endMinute):{startMinute:null,endMinute:null}),note:null};
  await tx.organizationShiftException.upsert({where:{organizationId_memberId_day:{organizationId,memberId,day}},create:{organizationId,memberId,day,...data},update:data});
 }
 await recordWorkAudit(tx,organizationId,req.user!.id,'SHIFT_UPDATED',memberId,{day});return {ok:true};
}));

workScheduleRouter.post('/:organizationId/schedule/sheet/records/:eventId/discard',write(async(tx,req)=>{
 const event=await existingEvent(tx,req);
 if(!event.isDraft)return conflict('Удалять можно только черновик');
 await tx.organizationScheduleEvent.delete({where:{id:event.id}});
 await recordWorkAudit(tx,event.organizationId,req.user!.id,'SHEET_UPDATED',event.id,{discarded:true});return {ok:true};
}));
function sheetMonth(v:unknown){return typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);}
async function sheetScope(tx:Prisma.TransactionClient,organizationId:string,value:unknown){
 if(value==='all'||value===undefined)return 'all';
 const venue=await dictionaryItem(tx,organizationId,value,'venues');if(!venue)return bad('Некорректная площадка');return venue;
}
function validSheetKey(key:unknown,month:string){
 if(typeof key!=='string'||key.length>220)return false;
 const m=/^(row|cell)\/(\d{4}-\d{2}-\d{2}|all)\/(\d{1,4})\/(\d{1,4}|all)\/([a-zA-Z0-9_:.-]{1,140})$/.exec(key);
 return !!m&&Number(m[3])<=1439&&(m[1]==='row'?m[2]==='all'&&m[4]==='all':validShiftDay(m[2])&&m[2].startsWith(month)&&m[4]!=='all'&&Number(m[4])<=1999);
}
workScheduleRouter.get('/:organizationId/schedule/sheet/annotations',asyncHandler(async(req,res)=>{
 try{await access(prisma,req);const organizationId=req.params.organizationId,month=req.query.month;
 if(!sheetMonth(month))return bad('Некорректный месяц');
 const venueScope=await sheetScope(prisma,organizationId,req.query.venue);
 const annotations=await prisma.organizationScheduleAnnotation.findMany({where:{organizationId,month:month as string,venueScope},select:{cellKey:true,style:true,comments:true},take:20001});
 if(annotations.length>20000)return bad('Слишком много оформленных ячеек');
 res.json({annotations});}catch(e){respond(res,e);}
}));
workScheduleRouter.post('/:organizationId/schedule/sheet/annotations',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,b=req.body||{};
 if(!sheetMonth(b.month)||!validSheetKey(b.cellKey,b.month))return bad('Некорректная ячейка');
 const month=b.month as string,cellKey=b.cellKey as string,venueScope=await sheetScope(tx,organizationId,b.venue);
 const style=b.style===undefined?undefined:parseSheetStyle(b.style);
 if(style===null)return bad('Некорректное оформление');
 const key={organizationId,month,venueScope,cellKey};
 const current=await tx.organizationScheduleAnnotation.findUnique({where:{organizationId_month_venueScope_cellKey:key}});
 const oldStyle=current?.style&&typeof current.style==='object'&&!Array.isArray(current.style)?current.style:{};
 let comments=(Array.isArray(current?.comments)?current.comments:[]) as Prisma.JsonArray;
 if(b.comment!==undefined){const message=text(b.comment,4000,true)!;if(comments.length>=100)return conflict('Лимит комментариев к ячейке');comments=[...comments,{id:randomUUID(),authorUserId:req.user!.id,text:message,createdAt:new Date().toISOString()}];}
 if(b.deleteCommentId!==undefined){const comment=comments.find(c=>c&&typeof c==='object'&&!Array.isArray(c)&&c.id===b.deleteCommentId);if(!comment||typeof comment!=='object'||Array.isArray(comment)||comment.authorUserId!==req.user!.id)return missing();comments=comments.filter(c=>c!==comment);}
 if(!current&&await tx.organizationScheduleAnnotation.count({where:{organizationId,month,venueScope}})>=20000)return conflict('Лимит оформленных ячеек');
 const data={style:(b.clearStyle===true?{}:{...oldStyle,...style}) as Prisma.InputJsonObject,comments:comments as Prisma.InputJsonArray};
 const annotation=await tx.organizationScheduleAnnotation.upsert({where:{organizationId_month_venueScope_cellKey:key},create:{...key,...data},update:data,select:{cellKey:true,style:true,comments:true}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'SHEET_UPDATED',undefined,{month,cellKey});return {annotation};
}));
workScheduleRouter.get('/:organizationId/schedule/customers',asyncHandler(async(req,res)=>{
 try{await access(prisma,req);const organizationId=req.params.organizationId,q=typeof req.query.q==='string'?req.query.q.trim().slice(0,200):'';
 const customers=await prisma.organizationScheduleCustomer.findMany({where:{organizationId,archivedAt:null,...(q?{OR:[{name:{contains:q,mode:'insensitive'}},{phone:{contains:q}},{email:{contains:q,mode:'insensitive'}}]}:{})},orderBy:{name:'asc'},take:201});
 res.json({customers:customers.slice(0,200),hasMore:customers.length>200});}catch(e){respond(res,e);}
}));
workScheduleRouter.post('/:organizationId/schedule/customers',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,b=req.body||{};
 const customer=await tx.organizationScheduleCustomer.create({data:{organizationId,name:text(b.name,240,true)!,phone:text(b.phone,80),email:text(b.email,240),notes:text(b.notes,20000)}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'CUSTOMER_UPDATED',customer.id);return {customer};
}));
workScheduleRouter.patch('/:organizationId/schedule/customers/:customerId',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,b=req.body||{};
 const old=await tx.organizationScheduleCustomer.findFirst({where:{organizationId,id:req.params.customerId,archivedAt:null}});
 if(!old)return missing();if(b.revision!==old.revision)return conflict('Карточка заказчика изменена');
 const customer=await tx.organizationScheduleCustomer.update({where:{id:old.id},data:{name:text(b.name??old.name,240,true)!,phone:b.phone===undefined?old.phone:text(b.phone,80),email:b.email===undefined?old.email:text(b.email,240),notes:b.notes===undefined?old.notes:text(b.notes,20000),...(b.archive===true?{archivedAt:new Date()}:{}),revision:{increment:1}}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'CUSTOMER_UPDATED',customer.id);return {customer};
}));
workScheduleRouter.get('/:organizationId/schedule/customers/:customerId/events',asyncHandler(async(req,res)=>{
 try{await access(prisma,req);const organizationId=req.params.organizationId,customerId=req.params.customerId;
 if(!await prisma.organizationScheduleCustomer.findFirst({where:{organizationId,id:customerId}}))return missing();
 const events=await prisma.organizationScheduleEvent.findMany({where:{organizationId,customerId,isDraft:false},orderBy:{startsAt:'desc'},take:100});res.json({events});}catch(e){respond(res,e);}
}));
workScheduleRouter.get('/:organizationId/schedule/events/:eventId/links',asyncHandler(async(req,res)=>{
 try{const actor=await access(prisma,req);const organizationId=req.params.organizationId;
 if(!workModuleEnabled(actor.organization.enabledModules,'projects')||!hasWorkPermission(actor,'projects.read')){res.json({links:[]});return;}
 const event=await prisma.organizationScheduleEvent.findFirst({where:{id:req.params.eventId,organizationId,isDraft:false}});if(!event)return missing();
 const links=await prisma.organizationScheduleTaskLink.findMany({where:{eventId:event.id,task:{project:{organizationId},...(hasWorkPermission(actor,'projects.manage')?{}:{OR:[{assignedMemberId:actor.id},{createdByMemberId:actor.id}]})}},select:{id:true,task:{select:{id:true,projectId:true,title:true,status:true,project:{select:{name:true}}}}},take:100});res.json({links});}catch(e){respond(res,e);}
}));
workScheduleRouter.post('/:organizationId/schedule/events/:eventId/links',write(async(tx,req)=>{
 const actor=await access(tx,req,true),organizationId=req.params.organizationId,b=req.body||{};
 if(!workModuleEnabled(actor.organization.enabledModules,'projects')||!hasWorkPermission(actor,'projects.manage'))throw new ScheduleError(403,'Нет прав на управление поручениями');
 const event=await tx.organizationScheduleEvent.findFirst({where:{id:req.params.eventId,organizationId,isDraft:false}});if(!event)return missing();
 const task=await tx.organizationWorkTask.findFirst({where:{id:id(b.taskId)??'',project:{organizationId,isArchived:false}}});if(!task)return missing();
 if(b.remove===true)await tx.organizationScheduleTaskLink.deleteMany({where:{eventId:event.id,taskId:task.id}});
 else await tx.organizationScheduleTaskLink.upsert({where:{eventId_taskId:{eventId:event.id,taskId:task.id}},create:{eventId:event.id,taskId:task.id},update:{}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'SCHEDULE_LINK_UPDATED',event.id,{taskId:task.id,removed:b.remove===true});return {ok:true};
}));
workScheduleRouter.get('/:organizationId/schedule/notices',asyncHandler(async(req,res)=>{
 try{const actor=await access(prisma,req);const notices=await prisma.organizationScheduleNotice.findMany({where:{organizationId:req.params.organizationId,recipientMemberId:actor.id},orderBy:{createdAt:'desc'},take:100});res.json({notices});}catch(e){respond(res,e);}
}));
workScheduleRouter.post('/:organizationId/schedule/notices/read',asyncHandler(async(req,res)=>{
 try{const actor=await access(prisma,req);await prisma.organizationScheduleNotice.updateMany({where:{organizationId:req.params.organizationId,recipientMemberId:actor.id,readAt:null,...(typeof req.body?.id==='string'?{id:req.body.id}:{})},data:{readAt:new Date()}});res.json({ok:true});}catch(e){respond(res,e);}
}));

async function scheduleReport(req:Request){
 await access(prisma,req);
 const organizationId=req.params.organizationId,from=req.query.from,to=req.query.to;
 if(!validShiftDay(from)||!validShiftDay(to)||shiftDistance(from,to)<0||shiftDistance(from,to)>92)return bad('Период отчёта: от 1 до 93 дней');
 // Current business calendar uses Moscow civil days. End is inclusive.
 const start=new Date(from+'T00:00:00+03:00'),end=new Date(new Date(to+'T00:00:00+03:00').getTime()+86400000);
 const filters:{venueItemId?:string;typeItemId?:string;paymentItemId?:string;guideMemberIds?:{has:string}}={};
 for(const [key,code] of [['venueItemId','venues'],['typeItemId','excursion_types'],['paymentItemId','payment_types']] as const){
  if(req.query[key]!==undefined&&req.query[key]!==''){const value=id(req.query[key]);if(!value||!await prisma.organizationDictionaryItem.findFirst({where:{id:value,dictionary:{organizationId,code}}}))return bad('Некорректный фильтр отчёта');filters[key]=value;}
 }
 if(req.query.guide!==undefined&&req.query.guide!==''){const guide=id(req.query.guide);if(!guide)return bad('Некорректный экскурсовод');const resolved=await scheduleGuideIds(prisma,organizationId,[guide]);filters.guideMemberIds={has:resolved[0]};}
 const [events,dictionaries,members,guideDirectory]=await Promise.all([
  prisma.organizationScheduleEvent.findMany({where:{organizationId,isDraft:false,kind:'excursion',startsAt:{gte:start,lt:end},...filters},select:{id:true,startsAt:true,status:true,plannedParticipants:true,actualParticipants:true,venueItemId:true,typeItemId:true,paymentItemId:true,guideMemberIds:true},orderBy:{startsAt:'asc'},take:5001}),
  prisma.organizationDictionary.findMany({where:{organizationId,code:{in:['venues','excursion_types','payment_types']}},select:{code:true,items:{select:{id:true,label:true}}}}),
  prisma.organizationMember.findMany({where:{organizationId},select:{id:true,user:{select:{name:true,username:true}}}}),prisma.organizationScheduleGuide.findMany({where:{organizationId},select:{id:true,name:true,memberId:true}})
 ]);
 if(events.length>5000)return bad('Более 5000 экскурсий. Сократите период или уточните фильтры.');
 const labelsFor=(code:string)=>Object.fromEntries(dictionaries.filter(d=>d.code===code).flatMap(d=>d.items.map(i=>[i.id,i.label])));
 const guideLabels=Object.fromEntries([...members.map(m=>[m.id,m.user.name||m.user.username||'Сотрудник']),...guideDirectory.map(g=>[g.memberId??'guide:'+g.id,g.name])]);
 const result=summarizeWorkSchedule(events,{venue:labelsFor('venues'),type:labelsFor('excursion_types'),payment:labelsFor('payment_types'),guide:guideLabels});
 const selectedFilters=[filters.venueItemId?labelsFor('venues')[filters.venueItemId]:null,filters.typeItemId?labelsFor('excursion_types')[filters.typeItemId]:null,filters.paymentItemId?labelsFor('payment_types')[filters.paymentItemId]:null,filters.guideMemberIds?guideLabels[filters.guideMemberIds.has]||'Выбранный экскурсовод':null].filter(Boolean).join(' · ');
 return {from,to,filtersLabel:selectedFilters||'Все экскурсии',...result};
}
workScheduleRouter.get('/:organizationId/schedule/report',asyncHandler(async(req,res)=>{
 try{res.json(await scheduleReport(req));}catch(e){respond(res,e);}
}));
workScheduleRouter.get('/:organizationId/schedule/report.xlsx',asyncHandler(async(req,res)=>{
 try{
  const report=await scheduleReport(req);
  const sheets=[{name:'Итоги',columns:REPORT_COLUMNS,rows:reportSheetRows([{key:'total',label:report.from+' — '+report.to+' · '+report.filtersLabel,...report.totals}])},...(Object.keys(REPORT_DIMENSIONS) as ReportDimension[]).map(d=>({name:REPORT_DIMENSIONS[d],columns:REPORT_COLUMNS,rows:reportSheetRows(report.groups[d])})),{name:'Методика',columns:['Показатель','Правило'],rows:[['Период','Даты начала, включительно, МСК'],['Фильтры',report.filtersLabel],['План','Запланированные и проведённые; только заполненные числовые значения'],['Факт','Только проведённые; только заполненные числовые значения'],['Неизвестное число','Не включено в сумму; число заполненных записей указано отдельно'],['Переносы и отмены','Не включены в посещаемость'],['Экскурсоводы','Одна экскурсия может присутствовать в нескольких группах; не суммировать по экскурсоводам'],['Оплата','Категории; денежная выручка не рассчитывается'],['Исключения','Черновики и служебные записи исключены']]}];
  if(sheets.some(s=>s.rows.length>1000)||sheets.reduce((n,s)=>n+(s.rows.length+1)*s.columns.length,0)>10000)return bad('Слишком много групп для Excel. Сократите период или уточните фильтры.');
  let buffer:Buffer;try{buffer=buildExcelWorkbookBuffer({fileName:'work-schedule-report.xlsx',sheets}).buffer;}catch(e){if(e instanceof TypeError)return bad('Отчёт слишком велик для Excel. Сократите период.');throw e;}
  res.setHeader('Content-Type',EXCEL_MIME);res.setHeader('Content-Disposition','attachment; filename="work-schedule-report-'+report.from+'-'+report.to+'.xlsx"');res.send(buffer);
 }catch(e){respond(res,e);}
}));

workScheduleRouter.get('/:organizationId/schedule/layout',asyncHandler(async(req,res)=>{
 try{await access(prisma,req);const organizationId=req.params.organizationId,scope=await sheetScope(prisma,organizationId,req.query.venue);
 const org=await prisma.organization.findUniqueOrThrow({where:{id:organizationId},select:{scheduleLayouts:true}});
 const layouts=jsonObject(org.scheduleLayouts);res.json({layout:layouts[scope]??(jsonObject(layouts.all).preset==='cosmos'?layouts.all:null)});}catch(e){respond(res,e);}
}));
workScheduleRouter.post('/:organizationId/schedule/layout',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,actor=await access(tx,req,true);
 if(!hasWorkPermission(actor,'catalog.manage'))throw new ScheduleError(403,'Нет прав на настройку формата таблицы');
 const scope=await sheetScope(tx,organizationId,req.body?.venue),layout=parseScheduleLayout(req.body?.layout);
 if(!layout)return bad('Некорректный формат таблицы');
 const org=await tx.organization.findUniqueOrThrow({where:{id:organizationId},select:{scheduleLayouts:true}});
 const existingPreset=jsonObject(jsonObject(org.scheduleLayouts)[scope]).preset;
 if(existingPreset==='cosmos'||existingPreset==='territory')layout.preset=existingPreset;else delete layout.preset;
 const fields=await tx.organizationFieldDefinition.findMany({where:{organizationId,scope:'excursion',visible:true,archivedAt:null},select:{id:true}});
 if(layout.rows.some(k=>k.startsWith('custom:')&&!fields.some(f=>'custom:'+f.id===k)))return bad('Неизвестное поле');
 await tx.organization.update({where:{id:organizationId},data:{scheduleLayouts:{...jsonObject(org.scheduleLayouts),[scope]:layout} as Prisma.InputJsonObject}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'SHEET_UPDATED',undefined,{scope,action:'layout'});return {layout};
}));

workScheduleRouter.post('/:organizationId/schedule/sheet/selection',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,b=req.body||{};
 if(!sheetMonth(b.month)||!Array.isArray(b.cellKeys)||!b.cellKeys.length||b.cellKeys.length>500||b.cellKeys.some((k:unknown)=>!validSheetKey(k,b.month)))return bad('Некорректное выделение');
 const venueScope=await sheetScope(tx,organizationId,b.venue),month=b.month as string;
 if(venueScope==='all')return bad('Выберите площадку');
 const style=b.style===undefined?undefined:parseSheetStyle(b.style);if(style===null||(!style&&b.clearStyle!==true))return bad('Некорректное оформление');
 const keys=[...new Set<string>(b.cellKeys)],existing=await tx.organizationScheduleAnnotation.findMany({where:{organizationId,month,venueScope,cellKey:{in:keys}}}),byKey=new Map(existing.map(a=>[a.cellKey,a]));
 if(await tx.organizationScheduleAnnotation.count({where:{organizationId,month,venueScope}})+keys.length-existing.length>20000)return conflict('Лимит оформленных ячеек');
 const annotations=[];for(const cellKey of keys){const key={organizationId,month,venueScope,cellKey},current=byKey.get(cellKey),data={style:(b.clearStyle===true?{}:{...jsonObject(current?.style),...style}) as Prisma.InputJsonObject};annotations.push(await tx.organizationScheduleAnnotation.upsert({where:{organizationId_month_venueScope_cellKey:key},create:{...key,...data,comments:[]},update:data,select:{cellKey:true,style:true,comments:true}}));}
 await recordWorkAudit(tx,organizationId,req.user!.id,'SHEET_UPDATED',undefined,{month,count:keys.length});return {annotations};
}));

workScheduleRouter.get('/:organizationId/schedule/guides',asyncHandler(async(req,res)=>{
 try{await access(prisma,req);res.json({guides:await prisma.organizationScheduleGuide.findMany({where:{organizationId:req.params.organizationId},orderBy:{name:'asc'},take:5000})});}catch(e){respond(res,e);}
}));
workScheduleRouter.patch('/:organizationId/schedule/guides/:guideId',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,name=guideName(text(req.body?.name,160,true)!);
 const old=await tx.organizationScheduleGuide.findFirst({where:{id:req.params.guideId,organizationId}});
 if(!old)return missing();
 const normalizedName=name.toLocaleLowerCase('ru-RU');
 const duplicate=await tx.organizationScheduleGuide.findFirst({where:{organizationId,normalizedName,id:{not:old.id}}});
 if(duplicate)return conflict('Такое имя уже существует');
 const guide=await tx.organizationScheduleGuide.update({where:{id:old.id},data:{name,normalizedName}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'SHIFT_UPDATED',guide.id,{action:'guide_renamed'});return {guide};
}));
workScheduleRouter.get('/:organizationId/schedule/directory.xlsx',asyncHandler(async(req,res)=>{
 try{await access(prisma,req);const organizationId=req.params.organizationId;
 const [customers,guides]=await Promise.all([prisma.organizationScheduleCustomer.findMany({where:{organizationId,archivedAt:null},orderBy:{name:'asc'},take:1001}),prisma.organizationScheduleGuide.findMany({where:{organizationId},orderBy:{name:'asc'},take:1001})]);
 if(customers.length>1000||guides.length>1000)return bad('Выгрузка ограничена 1000 строками на справочник');
 const sheets=[{name:'Заказчики',columns:['Имя','Телефон','Почта','Заметки'],rows:customers.map(c=>[c.name,c.phone,c.email,c.notes])},{name:'Экскурсоводы',columns:['Имя','ID сотрудника'],rows:guides.map(g=>[g.name,g.memberId])}];
 const buffer=buildExcelWorkbookBuffer({fileName:'work-directory.xlsx',sheets}).buffer;
 res.setHeader('Content-Type',EXCEL_MIME);res.setHeader('Content-Disposition','attachment; filename="work-directory.xlsx"');res.send(buffer);
 }catch(e){respond(res,e);}
}));
workScheduleRouter.post('/:organizationId/schedule/guides',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,b=req.body||{};const name=text(b.name,160,true)!;
 const memberId=b.memberId?await shiftMember(tx,organizationId,b.memberId):null;
 if(memberId?.startsWith('guide:'))return bad('Выберите учётную запись сотрудника');
 await rememberGuide(tx,organizationId,name,memberId,true);
 await recordWorkAudit(tx,organizationId,req.user!.id,'SHIFT_UPDATED',undefined,{action:'guide_added'});return {ok:true};
}));
workScheduleRouter.post('/:organizationId/schedule/shifts/team',write(async(tx,req)=>{
 const organizationId=req.params.organizationId,b=req.body||{},venueItemId=await dictionaryItem(tx,organizationId,b.venueItemId,'venues');
 if(!venueItemId)return bad('Выберите площадку');if(!['1 смена','2 смена'].includes(b.teamName)||!validShiftDay(b.anchorDay)||![[2,2],[5,2]].some(([w,o])=>b.workDays===w&&b.offDays===o)||!Array.isArray(b.memberIds)||b.memberIds.length>200)return bad('Некорректная смена');
 const ids=[...new Set<string>(b.memberIds)];const guides=await tx.organizationScheduleGuide.findMany({where:{organizationId}});
 const allowed=new Set(guides.map(g=>g.memberId??'guide:'+g.id));if(ids.some(id=>!allowed.has(id)))return bad('Экскурсовод не принадлежит организации');
 for(const memberId of ids){await shiftMember(tx,organizationId,memberId);const old=await tx.organizationShiftPattern.findUnique({where:{organizationId_memberId:{organizationId,memberId}}});if(old&&!old.autoDisabled&&old.venueItemId&&old.venueItemId!==venueItemId&&b.allowTransfer!==true)return conflict('Экскурсовод уже назначен на смену другой площадки. Подтвердите перенос.');}
 const data={autoDisabled:false,venueItemId,teamName:b.teamName as string,anchorDay:b.anchorDay as string,workDays:b.workDays as number,offDays:b.offDays as number,...shiftHours(b.startMinute,b.endMinute)};
 const exclusions:unknown=b.excludedMemberIds??[];if(!Array.isArray(exclusions)||exclusions.length>200||exclusions.some(x=>typeof x!=='string'||!allowed.has(x)))return bad('Некорректный список исключений');
 await tx.organizationShiftPattern.updateMany({where:{organizationId,venueItemId,teamName:data.teamName,memberId:{notIn:ids}},data:{autoDisabled:true}});
 for(const memberId of new Set<string>(exclusions)){
  if(ids.includes(memberId))continue;
  await shiftMember(tx,organizationId,memberId);
  const old=await tx.organizationShiftPattern.findUnique({where:{organizationId_memberId:{organizationId,memberId}}});
  if(old&&!old.autoDisabled&&(old.venueItemId!==venueItemId||old.teamName!==data.teamName))continue;
  await tx.organizationShiftPattern.upsert({where:{organizationId_memberId:{organizationId,memberId}},create:{organizationId,memberId,...data,autoDisabled:true},update:{autoDisabled:true}});
 }
 for(const memberId of ids)await tx.organizationShiftPattern.upsert({where:{organizationId_memberId:{organizationId,memberId}},create:{organizationId,memberId,...data},update:data});
 await recordWorkAudit(tx,organizationId,req.user!.id,'SHIFT_UPDATED',undefined,{venueItemId,teamName:data.teamName,count:ids.length,allowTransfer:b.allowTransfer===true});return {ok:true};
}));

const googlePublicSelect={id:true,venueItemId:true,spreadsheetId:true,sheetName:true,config:true,enabled:true,nextRunAt:true,lastRunAt:true,lastResult:true,previewAt:true,leaseUntil:true} as const;
function requireGoogleAdmin(actor:Awaited<ReturnType<typeof access>>){
 if(!hasWorkPermission(actor,'catalog.manage'))throw new ScheduleError(403,'Недостаточно прав на интеграции');
}
function googleError(e:unknown){return e instanceof GoogleSheetError?e.message:'Не удалось получить данные Google. Проверьте настройки и повторите позже.';}
async function googleSource(tx:Prisma.TransactionClient,organizationId:string,sourceId:string){
 const s=await tx.organizationGoogleScheduleSource.findFirst({where:{id:sourceId,organizationId}});if(!s)return missing();return s;
}
workScheduleRouter.get('/:organizationId/schedule/google',asyncHandler(async(req,res)=>{
 try{requireGoogleAdmin(await access(prisma,req,true));const organizationId=req.params.organizationId;
 const inspected=inspectGoogleAccount(organizationId);
 res.json({organizationId,configurationIssue:inspected.issue,account:inspected.account?.client_email??null,sources:await prisma.organizationGoogleScheduleSource.findMany({where:{organizationId},select:googlePublicSelect,orderBy:{createdAt:'asc'},take:100})});}catch(e){respond(res,e);}
}));
workScheduleRouter.post('/:organizationId/schedule/google',write(async(tx,req)=>{
 requireGoogleAdmin(await access(tx,req,true));const organizationId=req.params.organizationId,b=req.body||{};
 if(!googleAccount(organizationId))return bad('Google ещё не настроен для организации');
 const venueItemId=await dictionaryItem(tx,organizationId,b.venueItemId,'venues');if(!venueItemId)return bad('Выберите площадку');
 const spreadsheet=spreadsheetId(b.spreadsheet),sheetName=text(b.sheetName,100,true)!;if(!spreadsheet)return bad('Некорректная ссылка Google Таблицы');
 let config;try{config=parseGoogleConfig(b.config);}catch(e){return bad(googleError(e));}
 const sourceId=id(b.id);
 if(sourceId){
  const old=await googleSource(tx,organizationId,sourceId);
  if(old.enabled||old.leaseUntil&&old.leaseUntil>new Date())return conflict('Приостановите синхронизацию');
  if(await tx.organizationGoogleScheduleRecord.count({where:{sourceId}}))return conflict('После импорта привязка неизменна. Для другого листа создайте отдельное подключение.');
  const source=await tx.organizationGoogleScheduleSource.update({where:{id:sourceId},data:{venueItemId,spreadsheetId:spreadsheet,sheetName,config:config as Prisma.InputJsonObject,previewAt:null,lastResult:Prisma.DbNull,actorUserId:req.user!.id},select:googlePublicSelect});
  return {source};
 }
 if(await tx.organizationGoogleScheduleSource.count({where:{organizationId}})>=100)return bad('Лимит подключений Google');
 const source=await tx.organizationGoogleScheduleSource.create({data:{organizationId,venueItemId,spreadsheetId:spreadsheet,sheetName,config:config as Prisma.InputJsonObject,actorUserId:req.user!.id},select:googlePublicSelect});
 await recordWorkAudit(tx,organizationId,req.user!.id,'SHEET_UPDATED',source.id,{action:'google_connected',venueItemId});return {source};
}));
// Read-only inspection of the configured label column; credentials stay on the server.
workScheduleRouter.post('/:organizationId/schedule/google/labels',asyncHandler(async(req,res)=>{
 try{
  requireGoogleAdmin(await access(prisma,req,true));
  const b=req.body||{},organizationId=req.params.organizationId,spreadsheet=spreadsheetId(b.spreadsheet),sheetName=text(b.sheetName,100,true)!;
  if(!spreadsheet)return bad('Некорректная ссылка Google Таблицы');
  const config=parseGoogleConfig({...jsonObject(b.config),fields:{title:'__inspect__'}});
  if(config.mode!=='grid')return bad('Выберите горизонтальный формат');
  const values=await readGoogleValues(organizationId,spreadsheet,sheetName,config);
  res.json({labels:googleGridLabels(values,config),scannedRows:values.length});
 }catch(e){if(e instanceof ScheduleError)return respond(res,e);res.status(400).json({error:googleError(e)});}
}));
workScheduleRouter.post('/:organizationId/schedule/google/:sourceId/preview',asyncHandler(async(req,res)=>{
 try{
  requireGoogleAdmin(await access(prisma,req,true));const organizationId=req.params.organizationId,s=await googleSource(prisma,organizationId,req.params.sourceId);
  const config=parseGoogleConfig(s.config),parsed=parseGoogleRows(await readGoogleValues(organizationId,s.spreadsheetId,s.sheetName,config),config);
  // Successful preview is tied to the exact configuration revision.
  await prisma.organizationGoogleScheduleSource.updateMany({where:{id:s.id,organizationId,updatedAt:s.updatedAt},data:{previewAt:parsed.blocking?null:new Date()}});
  res.json({count:parsed.records.length,issueCount:parsed.issueCount,blocking:parsed.blocking,scannedRows:parsed.scannedRows,issues:parsed.issues,samples:parsed.records.slice(0,5).map(r=>({label:r.label,title:r.fields.title,startsAt:r.startsAt,endsAt:r.endsAt}))});
 }catch(e){if(e instanceof ScheduleError)return respond(res,e);res.status(400).json({error:googleError(e)});}
}));
workScheduleRouter.post('/:organizationId/schedule/google/:sourceId/control',write(async(tx,req)=>{
 requireGoogleAdmin(await access(tx,req,true));const organizationId=req.params.organizationId,s=await googleSource(tx,organizationId,req.params.sourceId),action=req.body?.action;
 if(action==='pause'){await tx.organizationGoogleScheduleSource.update({where:{id:s.id},data:{enabled:false,leaseToken:null,leaseUntil:null}});}
 else if(action==='enable'||action==='sync'){
  if(!s.previewAt)return bad('Сначала выполните успешный предпросмотр');
  if(!googleAccount(organizationId))return bad('Google не настроен');
  if(action==='sync'&&!s.enabled)return bad('Сначала включите синхронизацию');
  if(!await dictionaryItem(tx,organizationId,s.venueItemId,'venues'))return bad('Площадка недоступна');
  await tx.organizationGoogleScheduleSource.update({where:{id:s.id},data:{enabled:true,actorUserId:req.user!.id,nextRunAt:new Date()}});
 }else if(action==='acknowledge'){
  if(s.leaseUntil&&s.leaseUntil>new Date())return conflict('Дождитесь завершения текущего запуска или поставьте его на паузу');
  if(!s.missingKeys.length)return bad('Нет исчезнувших записей для сверки');
  await tx.organizationGoogleScheduleSource.update({where:{id:s.id},data:{acknowledgedMissingKeys:s.missingKeys,nextRunAt:new Date()}});
 }else if(action==='delete'){
  if(s.enabled||s.leaseUntil&&s.leaseUntil>new Date()||await tx.organizationGoogleScheduleRecord.count({where:{sourceId:s.id}}))return conflict('Удалять можно только неиспользованные подключения. Использованное подключение можно приостановить.');
  await tx.organizationGoogleScheduleSource.delete({where:{id:s.id}});
 }else return bad('Неизвестное действие');
 await recordWorkAudit(tx,organizationId,req.user!.id,'SHEET_UPDATED',s.id,{action:'google_'+action});return {ok:true};
}));
type GoogleSourceRow=Prisma.OrganizationGoogleScheduleSourceGetPayload<{}>;
async function assertGoogleActor(tx:Prisma.TransactionClient,s:GoogleSourceRow){
 const actor=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId:s.organizationId,userId:s.actorUserId}},select:{...permissionFields,organization:{select:{enabledModules:true}}}});
 if(!actor||!workModuleEnabled(actor.organization.enabledModules,'schedule')||!hasWorkPermission(actor,'schedule.manage')||!hasWorkPermission(actor,'catalog.manage'))throw new GoogleSheetError('Нет действующего руководителя подключения или модуль отключён');
 if(!await dictionaryItem(tx,s.organizationId,s.venueItemId,'venues'))throw new GoogleSheetError('Площадка недоступна');
}
async function googleEventBody(tx:Prisma.TransactionClient,s:GoogleSourceRow,r:GoogleRecord){
 const body:Record<string,unknown>={kind:'excursion',venueItemId:s.venueItemId,startsAt:r.startsAt,endsAt:r.endsAt,timeZone:'Europe/Moscow'},sheetText:Record<string,string|null>={};
 for(const [k,value] of Object.entries(r.fields)){
  if(k==='guideMemberIds'){body.guideMemberIds=[];sheetText[k]=value||null;continue;}
  if(k==='paymentItemId'||k==='recordedByMemberId'){
   const matches=k==='paymentItemId'?await tx.organizationDictionaryItem.findMany({where:{label:{equals:value,mode:'insensitive'},archivedAt:null,dictionary:{organizationId:s.organizationId,code:'payment_types',archivedAt:null}},select:{id:true},take:2}):await tx.organizationMember.findMany({where:{organizationId:s.organizationId,user:{OR:[{name:{equals:value,mode:'insensitive'}},{username:{equals:value,mode:'insensitive'}}]}},select:{id:true},take:2});
   body[k]=value&&matches.length===1?matches[0].id:null;sheetText[k]=value&&matches.length!==1?value:null;continue;
  }
  body[k]=value||null;sheetText[k]=null;
  if(k==='participantDetails'){
   const n=/^\d+$/.test(value)&&Number(value)<=100000?Number(value):null;
   if(parseGoogleConfig(s.config).mode==='records')body.actualParticipants=n;else body.plannedParticipants=n;
  }
 }
 body.sheetText=sheetText;return body;
}
type GoogleImportState='unchanged'|'conflict'|'held'|'invalid'|'created'|'updated';
async function importGoogleRecord(s:GoogleSourceRow,leaseToken:string,r:GoogleRecord,holdNew:boolean):Promise<GoogleImportState>{
 return prisma.$transaction<GoogleImportState>(async tx=>{
  // Lock/renew only our own active source; pause or another worker invalidates the lease.
  const leased=await tx.organizationGoogleScheduleSource.updateMany({where:{id:s.id,organizationId:s.organizationId,enabled:true,leaseToken,leaseUntil:{gt:new Date()},actorUserId:s.actorUserId},data:{leaseUntil:new Date(Date.now()+300000)}});
  if(!leased.count)throw new GoogleSheetError('Синхронизация остановлена');
  await assertGoogleActor(tx,s);
  const link=await tx.organizationGoogleScheduleRecord.findUnique({where:{sourceId_sourceKey:{sourceId:s.id,sourceKey:r.key}}});
  if(link?.fingerprint===r.fingerprint)return 'unchanged';
  const previous=link?await tx.organizationScheduleEvent.findFirst({where:{id:link.eventId,organizationId:s.organizationId,venueItemId:s.venueItemId}}):null;
  if(link&&(!previous||previous.revision!==link.eventRevision||previous.status!=='SCHEDULED'))return 'conflict';
  if(!link&&holdNew)return 'held';
  const req={params:{organizationId:s.organizationId},body:await googleEventBody(tx,s,r)};
  const data=await eventData(tx,req,previous??undefined,true);
  const ready=await draftReady(tx,s.organizationId,data);if(!ready)throw new ScheduleError(400,'Не заполнены обязательные поля экскурсии (проверьте обязательные дополнительные поля организации)');
  const matching=await tx.organizationScheduleEvent.findMany({where:{organizationId:s.organizationId,venueItemId:s.venueItemId,startsAt:data.startsAt,title:{equals:data.title,mode:'insensitive'},status:{in:['SCHEDULED','HELD']},...(previous?{id:{not:previous.id}}:{})},select:{id:true},take:101});
  if(matching.length){
   if(matching.length>100)return 'conflict';
   const own=await tx.organizationGoogleScheduleRecord.findMany({where:{sourceId:s.id,eventId:{in:matching.map(e=>e.id)}},select:{eventId:true}});
   // Parallel excursions from the same source may have identical titles and start times.
   // Never adopt or duplicate an unlinked event or a record imported from a different source.
   if(own.length!==matching.length)return 'conflict';
  }
  await ensureSlot(tx,s.organizationId,data,previous?.id);
  if(previous&&link){
   const event=await tx.organizationScheduleEvent.update({where:{id:previous.id},data:{...data,sheetColumn:previous.startsAt.getTime()===data.startsAt.getTime()?previous.sheetColumn:null,revision:{increment:1},updatedByUserId:s.actorUserId}});
   await tx.organizationGoogleScheduleRecord.update({where:{id:link.id},data:{fingerprint:r.fingerprint,eventRevision:event.revision}});return 'updated';
  }
  const event=await tx.organizationScheduleEvent.create({data:{...data,organizationId:s.organizationId,isDraft:false,createdByUserId:s.actorUserId,updatedByUserId:s.actorUserId}});
  await tx.organizationGoogleScheduleRecord.create({data:{sourceId:s.id,sourceKey:r.key,eventId:event.id,eventRevision:event.revision,fingerprint:r.fingerprint}});return 'created';
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000});
}
let googleWorkerRunning=false;
export async function runWorkGoogleScheduleSync(){
 if(googleWorkerRunning||!process.env.WORK_GOOGLE_SHEETS_ACCOUNTS)return;
 googleWorkerRunning=true;
 try{
  const now=new Date(),sources=await prisma.organizationGoogleScheduleSource.findMany({where:{enabled:true,nextRunAt:{lte:now},OR:[{leaseUntil:null},{leaseUntil:{lte:now}}]},orderBy:{nextRunAt:'asc'},take:3});
  for(const s of sources){
   const leaseToken=randomUUID(),claim=await prisma.organizationGoogleScheduleSource.updateMany({where:{id:s.id,updatedAt:s.updatedAt,enabled:true,nextRunAt:{lte:now},OR:[{leaseUntil:null},{leaseUntil:{lte:now}}]},data:{leaseToken,leaseUntil:new Date(Date.now()+300000)}});
   if(!claim.count)continue;
   const result={created:0,updated:0,unchanged:0,conflict:0,held:0,invalid:0,missing:0,found:0,scannedRows:0,issues:[] as string[],error:''};
   let missingKeys=s.missingKeys,acknowledgedMissingKeys=s.acknowledgedMissingKeys;
   try{
    await assertGoogleActor(prisma,s);
    const config=parseGoogleConfig(s.config),parsed=parseGoogleRows(await readGoogleValues(s.organizationId,s.spreadsheetId,s.sheetName,config),config);
    result.invalid=parsed.issueCount;result.issues=parsed.issues;result.found=parsed.records.length;result.scannedRows=parsed.scannedRows;
    if(parsed.blocking)throw new GoogleSheetError('Не удалось безопасно распознать таблицу. Импорт остановлен без изменений. Проверьте сообщения ниже.');
    const known=await prisma.organizationGoogleScheduleRecord.findMany({where:{sourceId:s.id},select:{sourceKey:true,fingerprint:true}}),keys=new Set(parsed.records.map(r=>r.key)),fingerprints=new Map(known.map(k=>[k.sourceKey,k.fingerprint]));
    const absent=known.filter(k=>!keys.has(k.sourceKey)).map(k=>k.sourceKey);
    // A malformed row is not evidence that an existing booking disappeared.
    if(!parsed.issueCount){missingKeys=absent;const missingSet=new Set(missingKeys);acknowledgedMissingKeys=acknowledgedMissingKeys.filter(k=>missingSet.has(k));}
    result.missing=missingKeys.length;const acknowledged=new Set(acknowledgedMissingKeys);
    // Without a stable external ID a moved/renamed row cannot safely be distinguished from deletion + creation.
    const holdNew=!config.idColumn&&absent.some(k=>!acknowledged.has(k));
    for(const r of parsed.records){
     // A healthy unchanged source is one API read and one link query, not thousands of writes.
     if(fingerprints.get(r.key)===r.fingerprint){result.unchanged++;continue;}
     try{const state=await importGoogleRecord(s,leaseToken,r,holdNew);result[state]++;if(['conflict','held','invalid'].includes(state)&&result.issues.length<20)result.issues.push(r.label+': '+(state==='held'?(parsed.issueCount?'новая запись удержана: исправьте ошибки разбора, чтобы безопасно сверить исчезнувшие строки':'новая запись удержана до сверки исчезнувших строк'):state==='invalid'?'не заполнены обязательные поля':'локальная запись уже существует или была изменена'));}
     catch(e){if(e instanceof GoogleSheetError)throw e;if(e instanceof ScheduleError&&e.status===400)result.invalid++;else result.conflict++;if(result.issues.length<20)result.issues.push(r.label+': '+(e instanceof ScheduleError?e.message:'конфликт сохранения или ошибка базы данных'));}
    }
   }catch(e){result.error=e instanceof ScheduleError?e.message:googleError(e);}
   await prisma.$transaction(async tx=>{
    const changed=await tx.organizationGoogleScheduleSource.updateMany({where:{id:s.id,leaseToken},data:{leaseToken:null,leaseUntil:null,lastRunAt:new Date(),lastResult:result,missingKeys,acknowledgedMissingKeys,nextRunAt:new Date(Date.now()+(result.error?300000:60000))}});
    if(changed.count&&(result.created||result.updated||result.error))await recordWorkAudit(tx,s.organizationId,s.actorUserId,'SHEET_UPDATED',s.id,{action:'google_sync',created:result.created,updated:result.updated,conflicts:result.conflict,missing:result.missing,failed:!!result.error});
   });
  }
 }finally{googleWorkerRunning=false;}
}
