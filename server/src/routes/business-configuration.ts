import {Router,type Request,type Response} from 'express';
import {Prisma} from '@prisma/client';
import {prisma} from '../db/prisma.js';
import {requireAuth} from '../middleware/auth.js';
import {asyncHandler} from '../middleware/async-handler.js';
import {applySchedulePreset} from '../lib/work-schedule-presets.js';
import {recordWorkAudit} from '../lib/work-audit.js';
import {permissionFields,customRoleFields,canManageCustomRoles,hasWorkPermission,parseWorkPermissions} from '../lib/work-permissions.js';
import {normalizeDepartmentName} from '../lib/work-company-roles.js';
import {randomUUID} from 'node:crypto';

export const workConfigurationRouter=Router();
workConfigurationRouter.use(requireAuth,(_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
const roleName=(input:unknown)=>{
 const name=normalizeDepartmentName(input);
 return name&&!['владелец','администратор','руководитель','сотрудник','наблюдатель','owner','admin','manager','member','viewer'].includes(name.toLocaleLowerCase('ru-RU'))?name:null;
};
const fieldKinds=['text','number','list','employee'] as const;
const order=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=10000?v:null;
const color=(v:unknown)=>v===null||v===undefined?null:typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():undefined;
class ConfigurationError extends Error{constructor(public status:number,message:string){super(message);}}
const bad=(message:string):never=>{throw new ConfigurationError(400,message);};
const missing=():never=>{throw new ConfigurationError(404,'Запись не найдена');};
const conflict=(message:string):never=>{throw new ConfigurationError(409,message);};
async function member(tx:Prisma.TransactionClient,req:Request){
 const actor=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId:req.params.organizationId,userId:req.user!.id}},select:permissionFields});
 if(!actor)throw new ConfigurationError(404,'Организация не найдена');
 return actor;
}
function write(kind:'roles'|'catalog',handler:(tx:Prisma.TransactionClient,req:Request)=>Promise<unknown>){
 return asyncHandler(async(req,res)=>{
  if(req.method!=='DELETE'&&!req.is('application/json')){res.status(415).json({error:'Нужен Content-Type: application/json'});return;}
  try{
   const result=await prisma.$transaction(async tx=>{
    const actor=await member(tx,req);
    if(!(kind==='roles'?canManageCustomRoles(actor):hasWorkPermission(actor,'catalog.manage')))throw new ConfigurationError(403,'Недостаточно прав');
    return handler(tx,req);
   },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
   res.json(result);
  }catch(error){respondError(res,error);}
 });
}
function respondError(res:Response,error:unknown){
 if(error instanceof ConfigurationError){res.status(error.status).json({error:error.message});return;}
 if(error instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(error.code)){res.status(409).json({error:'Запись уже существует или данные изменились. Обновите список.'});return;}
 throw error;
}
workConfigurationRouter.get('/:organizationId/configuration',asyncHandler(async(req,res)=>{
 try{
  const actor=await member(prisma,req);
  const organizationId=actor.organizationId;
  const [roles,dictionaries,fields]=await Promise.all([
   prisma.organizationCustomRole.findMany({where:{organizationId,archivedAt:null},select:customRoleFields,orderBy:{name:'asc'}}),
   prisma.organizationDictionary.findMany({where:{organizationId,archivedAt:null},include:{items:{where:{archivedAt:null},orderBy:[{sortOrder:'asc'},{label:'asc'}]}},orderBy:{name:'asc'}}),
   prisma.organizationFieldDefinition.findMany({where:{organizationId,archivedAt:null},orderBy:[{scope:'asc'},{sortOrder:'asc'},{name:'asc'}]})
  ]);
  res.json({roles,dictionaries,fields});
 }catch(error){respondError(res,error);}
}));
async function saveRole(tx:Prisma.TransactionClient,req:Request){
 const organizationId=req.params.organizationId;
 const name=roleName(req.body?.name),permissions=parseWorkPermissions(req.body?.permissions);
 if(!name||!permissions)return bad('Укажите уникальное название и корректный набор прав');
 const existing=await tx.organizationCustomRole.findMany({where:{organizationId},select:{id:true,name:true}});
 if(existing.some(r=>r.id!==req.params.roleId&&r.name.toLocaleLowerCase('ru-RU')===name.toLocaleLowerCase('ru-RU')))return conflict('Роль с таким названием уже существует');
 if(req.params.roleId){
  const current=await tx.organizationCustomRole.findFirst({where:{id:req.params.roleId,organizationId,archivedAt:null}});
  if(!current)return missing();
  const role=await tx.organizationCustomRole.update({where:{id:current.id},data:{name,permissions}});
  await tx.organizationInvitation.updateMany({where:{organizationId,customRoleId:role.id,usedAt:null,revokedAt:null},data:{revokedAt:new Date()}});
  await recordWorkAudit(tx,organizationId,req.user!.id,'ROLE_UPDATED',role.id,{name,permissions});
  return {role};
 }
 if(existing.length>=200)return conflict('Лимит 200 ролей организации');
 const role=await tx.organizationCustomRole.create({data:{organizationId,name,permissions}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'ROLE_CREATED',role.id,{name,permissions});
 return {role};
}
workConfigurationRouter.post('/:organizationId/roles',write('roles',saveRole));
workConfigurationRouter.patch('/:organizationId/roles/:roleId',write('roles',saveRole));
workConfigurationRouter.delete('/:organizationId/roles/:roleId',write('roles',async(tx,req)=>{
 const organizationId=req.params.organizationId;
 const role=await tx.organizationCustomRole.findFirst({where:{id:req.params.roleId,organizationId,archivedAt:null}});
 if(!role)return missing();
 if(await tx.organizationMember.count({where:{organizationId,customRoleId:role.id}}))return conflict('Сначала назначьте сотрудникам другую роль');
 await tx.organizationInvitation.updateMany({where:{organizationId,customRoleId:role.id,usedAt:null,revokedAt:null},data:{revokedAt:new Date()}});
 await tx.organizationCustomRole.update({where:{id:role.id},data:{archivedAt:new Date()}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'ROLE_ARCHIVED',role.id,{name:role.name});return {ok:true};
}));
async function dictionaryFor(tx:Prisma.TransactionClient,req:Request){
 const dictionary=await tx.organizationDictionary.findFirst({where:{id:req.params.dictionaryId,organizationId:req.params.organizationId,archivedAt:null}});
 if(!dictionary)return missing();
 return dictionary;
}
workConfigurationRouter.post('/:organizationId/dictionaries',write('catalog',async(tx,req)=>{
 const organizationId=req.params.organizationId,name=normalizeDepartmentName(req.body?.name);
 if(!name)return bad('Название справочника: 2–80 символов');
 if(await tx.organizationDictionary.count({where:{organizationId,archivedAt:null}})>=100)return conflict('Лимит 100 справочников');
 const dictionary=await tx.organizationDictionary.create({data:{organizationId,name,code:'custom_'+randomUUID()}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'DICTIONARY_UPDATED',dictionary.id,{name});return {dictionary};
}));
workConfigurationRouter.patch('/:organizationId/dictionaries/:dictionaryId',write('catalog',async(tx,req)=>{
 const dictionary=await dictionaryFor(tx,req),name=normalizeDepartmentName(req.body?.name);
 if(!name)return bad('Название справочника: 2–80 символов');
 await tx.organizationDictionary.update({where:{id:dictionary.id},data:{name}});
 await recordWorkAudit(tx,dictionary.organizationId,req.user!.id,'DICTIONARY_UPDATED',dictionary.id,{name});return {ok:true};
}));
workConfigurationRouter.delete('/:organizationId/dictionaries/:dictionaryId',write('catalog',async(tx,req)=>{
 const dictionary=await dictionaryFor(tx,req);
 if(await tx.organizationFieldDefinition.count({where:{organizationId:dictionary.organizationId,dictionaryId:dictionary.id,archivedAt:null}}))return conflict('Справочник используется в полях');
 await tx.organizationDictionary.update({where:{id:dictionary.id},data:{archivedAt:new Date()}});
 await recordWorkAudit(tx,dictionary.organizationId,req.user!.id,'DICTIONARY_UPDATED',dictionary.id,{archived:true});return {ok:true};
}));
async function saveItem(tx:Prisma.TransactionClient,req:Request){
 const dictionary=await dictionaryFor(tx,req),label=dictionary.code.startsWith('remembered_')?(typeof req.body?.label==='string'&&req.body.label.trim().length>=1&&req.body.label.trim().length<=240&&!/[\u0000-\u001f\u007f]/.test(req.body.label)?req.body.label.trim():null):normalizeDepartmentName(req.body?.label),sortOrder=order(req.body?.sortOrder??0),shade=color(req.body?.color);
 if(!label||sortOrder===null||shade===undefined)return bad('Укажите название, порядок и корректный цвет');
 const data={label,sortOrder,color:shade};
 let item;
 if(req.params.itemId){
  const current=await tx.organizationDictionaryItem.findFirst({where:{id:req.params.itemId,dictionaryId:dictionary.id,archivedAt:null}});
  if(!current)return missing();
  item=await tx.organizationDictionaryItem.update({where:{id:current.id},data});
 }else{
  if(await tx.organizationDictionaryItem.count({where:{dictionaryId:dictionary.id,archivedAt:null}})>=500)return conflict('Лимит 500 значений');
  item=await tx.organizationDictionaryItem.create({data:{dictionaryId:dictionary.id,...data}});
 }
 await recordWorkAudit(tx,dictionary.organizationId,req.user!.id,'DICTIONARY_ITEM_UPDATED',item.id,{dictionaryId:dictionary.id,label});return {item};
}
workConfigurationRouter.post('/:organizationId/dictionaries/:dictionaryId/items',write('catalog',saveItem));
workConfigurationRouter.patch('/:organizationId/dictionaries/:dictionaryId/items/:itemId',write('catalog',saveItem));
workConfigurationRouter.delete('/:organizationId/dictionaries/:dictionaryId/items/:itemId',write('catalog',async(tx,req)=>{
 const dictionary=await dictionaryFor(tx,req);
 const changed=await tx.organizationDictionaryItem.updateMany({where:{id:req.params.itemId,dictionaryId:dictionary.id,archivedAt:null},data:{archivedAt:new Date()}});
 if(!changed.count)return missing();
 await recordWorkAudit(tx,dictionary.organizationId,req.user!.id,'DICTIONARY_ITEM_UPDATED',req.params.itemId,{archived:true});return {ok:true};
}));
async function saveField(tx:Prisma.TransactionClient,req:Request){
 const organizationId=req.params.organizationId,b=req.body||{},name=normalizeDepartmentName(b.name),sortOrder=order(b.sortOrder??0);
 if(!name||b.scope!=='excursion'||!fieldKinds.includes(b.kind)||typeof b.required!=='boolean'||typeof b.visible!=='boolean'||sortOrder===null||b.required&&!b.visible)return bad('Некорректные параметры поля');
 const dictionaryId=b.kind==='list'?b.dictionaryId:null;
 if(b.kind==='list'&&(typeof dictionaryId!=='string'||!await tx.organizationDictionary.findFirst({where:{id:dictionaryId,organizationId,archivedAt:null}})))return bad('Выберите справочник этой организации');
 const data={name,scope:'excursion',kind:b.kind as string,required:b.required as boolean,visible:b.visible as boolean,sortOrder,dictionaryId:dictionaryId as string|null};
 let field;
 if(req.params.fieldId){
  const current=await tx.organizationFieldDefinition.findFirst({where:{id:req.params.fieldId,organizationId,archivedAt:null}});
  if(!current)return missing();
  if(current.kind!==data.kind||current.dictionaryId!==data.dictionaryId)return conflict('Тип и справочник созданного поля неизменны. Создайте новое поле.');
  field=await tx.organizationFieldDefinition.update({where:{id:current.id},data});
 }else{
  if(await tx.organizationFieldDefinition.count({where:{organizationId,archivedAt:null}})>=100)return conflict('Лимит 100 полей');
  field=await tx.organizationFieldDefinition.create({data:{organizationId,...data}});
 }
 if(b.remember===true&&field.kind==='text')await tx.organizationDictionary.upsert({where:{organizationId_code:{organizationId,code:'remembered_'+field.id}},create:{organizationId,code:'remembered_'+field.id,name:field.name},update:{name:field.name,archivedAt:null}});
 else if(b.remember===false)await tx.organizationDictionary.updateMany({where:{organizationId,code:'remembered_'+field.id},data:{archivedAt:new Date()}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'FIELD_UPDATED',field.id,{name,kind:field.kind});return {field};
}
workConfigurationRouter.post('/:organizationId/fields',write('catalog',saveField));
workConfigurationRouter.patch('/:organizationId/fields/:fieldId',write('catalog',saveField));
workConfigurationRouter.delete('/:organizationId/fields/:fieldId',write('catalog',async(tx,req)=>{
 const organizationId=req.params.organizationId;
 const changed=await tx.organizationFieldDefinition.updateMany({where:{id:req.params.fieldId,organizationId,archivedAt:null},data:{archivedAt:new Date()}});
 if(!changed.count)return missing();
 await tx.organizationDictionary.updateMany({where:{organizationId,code:'remembered_'+req.params.fieldId},data:{archivedAt:new Date()}});
 await recordWorkAudit(tx,organizationId,req.user!.id,'FIELD_UPDATED',req.params.fieldId,{archived:true});return {ok:true};
}));
workConfigurationRouter.post('/:organizationId/catalog-template',write('catalog',async(tx,req)=>{
 const organizationId=req.params.organizationId,preset=req.body?.preset??'cosmos';
 if(preset!=='cosmos'&&preset!=='territory')return bad('Неизвестный шаблон');
 await applySchedulePreset(tx,organizationId,preset);
 await recordWorkAudit(tx,organizationId,req.user!.id,'CATALOG_TEMPLATE_APPLIED',organizationId,{template:preset});return {ok:true};
}));
