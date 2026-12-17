import { assertWorkSharedStorageCapacity, SharedStorageCapacityError } from '../lib/shared-storage-capacity.js';
import express,{Router,type Request,type Response,type NextFunction} from 'express';
import {Prisma} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {prisma} from '../db/prisma.js';
import {requireAuth} from '../middleware/auth.js';
import {asyncHandler} from '../middleware/async-handler.js';
import {permissionFields,hasWorkPermission} from '../lib/work-permissions.js';
import {workModuleEnabled} from '../lib/work-modules.js';
import {workDirectoryFolderId} from '../services/work-directory-snapshots.service.js';
import {ensureSocialFolders,socialFolderId,socialRootFolderId,removeSocialData} from '../lib/work-social-s3.js';
import {recordWorkAudit} from '../lib/work-audit.js';
import {workS3Config,workS3Request,readWorkS3File,storageHash,WorkS3Error,WORK_STORAGE_MAX_FILE,fitsWorkStorage} from '../lib/work-s3.js';

export const workStorageRouter=Router();
workStorageRouter.use('/:organizationId/storage',requireAuth,(_req,res,next)=>{res.set('Cache-Control','private, no-store');next();});
class StorageError extends Error{constructor(public status:number,message:string){super(message);}}
const fail=(status:number,message:string):never=>{throw new StorageError(status,message);};
const missing=()=>fail(404,'Файл или папка не найдены');
const cleanName=(value:unknown)=>{if(typeof value!=='string')return fail(400,'Укажите имя');const name=value.trim();if(!name||name.length>240||/[\u0000-\u001f\u007f/\\]/.test(name)||name==='.'||name==='..')return fail(400,'Недопустимое имя файла или папки');return name;};
const optionalId=(value:unknown)=>{if(value===null||value===undefined||value==='')return null;if(typeof value!=='string'||value.length>128)return fail(400,'Некорректная папка');return value;};
const publicFile={id:true,folderId:true,name:true,sizeBytes:true,state:true,createdAt:true,updatedAt:true} as const;
async function access(tx:Prisma.TransactionClient,req:Request,write=false){
 const organizationId=req.params.organizationId;
 const member=await tx.organizationMember.findUnique({where:{organizationId_userId:{organizationId,userId:req.user!.id}},select:{id:true,...permissionFields,organization:{select:{enabledModules:true,storageQuotaMiB:true}}}});
 if(!member)return fail(404,'Организация не найдена');
 if(!workModuleEnabled(member.organization.enabledModules,'storage')||!hasWorkPermission(member,write?'storage.manage':'storage.read'))return fail(403,'Недостаточно прав на хранилище');
 return member;
}
const isDirectory=(organizationId:string,folderId:string|null)=>folderId===workDirectoryFolderId(organizationId);
const canReadDirectory=(actor:Awaited<ReturnType<typeof access>>)=>workModuleEnabled(actor.organization.enabledModules,'schedule')&&hasWorkPermission(actor,'schedule.read');
function guardDirectoryWrite(organizationId:string,folderId:string|null){if(folderId===socialRootFolderId(organizationId)||folderId===socialFolderId(organizationId,'plans')||folderId===socialFolderId(organizationId,'visuals'))return fail(403,'Системная папка социальных сетей');if(isDirectory(organizationId,folderId))return fail(403,'Папка Данные обновляется автоматически');}
const transaction=<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>)=>prisma.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
function respond(res:Response,error:unknown){
 if(error instanceof SharedStorageCapacityError){res.status(409).json({error:error.message});return;}
 if(error instanceof StorageError){res.status(error.status).json({error:error.message});return;}
 if(error instanceof WorkS3Error){res.status(502).json({error:'Хранилище S3 недоступно. Проверьте конфигурацию и права доступа.'});return;}
 if(error instanceof Prisma.PrismaClientKnownRequestError&&['P2002','P2034'].includes(error.code)){res.status(409).json({error:'Данные изменились одновременно. Обновите хранилище.'});return;}
 throw error;
}
const handle=(fn:(req:Request,res:Response)=>Promise<void>)=>asyncHandler(async(req,res)=>{try{await fn(req,res);}catch(e){respond(res,e);}});
async function folder(tx:Prisma.TransactionClient,organizationId:string,id:string|null){
 if(!id)return null;const item=await tx.organizationStorageFolder.findFirst({where:{id,organizationId}});if(!item)return missing();return item;
}
async function file(tx:Prisma.TransactionClient,organizationId:string,id:string){
 const item=await tx.organizationStorageFile.findFirst({where:{id,organizationId}});if(!item)return missing();return item;
}
async function usage(tx:Prisma.TransactionClient,organizationId:string){
 const rows=await tx.$queryRaw<Array<{total:bigint}>>`SELECT COALESCE(SUM("sizeBytes"),0)::bigint AS total FROM "OrganizationStorageFile" WHERE "organizationId"=${organizationId}`;
 return Number(rows[0]?.total??0n);
}
async function breadcrumbs(tx:Prisma.TransactionClient,organizationId:string,id:string|null){
 const result:Awaited<ReturnType<typeof folder>>[]=[];const seen=new Set<string>();let parent=id;
 while(parent){if(seen.has(parent)||result.length>=20)return fail(400,'Слишком глубокая вложенность папок');seen.add(parent);const item=await folder(tx,organizationId,parent);if(!item)break;result.unshift(item);parent=item.parentId;}
 return result;
}
workStorageRouter.get('/:organizationId/storage',handle(async(req,res)=>{
 const actor=await access(prisma,req),organizationId=req.params.organizationId,folderId=optionalId(req.query.folderId);
 await ensureSocialFolders(organizationId);
 if(isDirectory(organizationId,folderId)&&!canReadDirectory(actor))return fail(403,'Нет доступа к справочникам');
 const path=await breadcrumbs(prisma,organizationId,folderId);
 const [folders,files,usedBytes]=await Promise.all([
  prisma.organizationStorageFolder.findMany({where:{organizationId,parentId:folderId,...(!canReadDirectory(actor)?{id:{not:workDirectoryFolderId(organizationId)}}:{})},orderBy:{name:'asc'},take:501}),
  prisma.organizationStorageFile.findMany({where:{organizationId,folderId,...(hasWorkPermission(actor,'storage.manage')?{}:{state:'READY'})},select:publicFile,orderBy:{name:'asc'},take:501}),
  usage(prisma,organizationId)
 ]);
 const sized=await Promise.all(folders.slice(0,500).map(async f=>{
  const socialRoot=f.id===socialRootFolderId(organizationId);
  const scope=socialRoot?{organizationId,folderId:{in:[socialFolderId(organizationId,'plans'),socialFolderId(organizationId,'visuals')]}}:{organizationId,folderId:f.id};
  const tally=await prisma.organizationStorageFile.aggregate({where:scope,_sum:{sizeBytes:true}});
  return {...f,sizeBytes:tally._sum.sizeBytes??0,protectedSocial:f.id===socialFolderId(organizationId,'plans')||f.id===socialFolderId(organizationId,'visuals'),managedSocial:socialRoot};
 }));
 res.json({configured:!!workS3Config(),quotaMiB:actor.organization.storageQuotaMiB,usedBytes,maxFileBytes:WORK_STORAGE_MAX_FILE,folders:sized,files:files.slice(0,500),path,hasMore:folders.length>500||files.length>500});
}));
workStorageRouter.post('/:organizationId/storage/folders',handle(async(req,res)=>{
 const organizationId=req.params.organizationId,name=cleanName(req.body?.name),parentId=optionalId(req.body?.parentId);
 const created=await transaction(async tx=>{await access(tx,req,true);guardDirectoryWrite(organizationId,parentId);if(!parentId&&['данные','социальные сети'].includes(name.toLocaleLowerCase('ru-RU')))return fail(409,'Название зарезервировано для справочников');const path=await breadcrumbs(tx,organizationId,parentId);if(path.length>=20)return fail(400,'Максимум 20 уровней папок');
 if(await tx.organizationStorageFolder.count({where:{organizationId,parentId}})>=500)return fail(409,'В папке уже 500 подпапок');
 if(await tx.organizationStorageFolder.findFirst({where:{organizationId,parentId,name:{equals:name,mode:'insensitive'}}}))return fail(409,'Папка с таким именем уже есть');
 const item=await tx.organizationStorageFolder.create({data:{organizationId,parentId,name}});await recordWorkAudit(tx,organizationId,req.user!.id,'STORAGE_UPDATED',item.id,{action:'folder_created'});return item;});res.json({folder:created});
}));
workStorageRouter.patch('/:organizationId/storage/folders/:folderId',handle(async(req,res)=>{
 const organizationId=req.params.organizationId,name=cleanName(req.body?.name);
 const updated=await transaction(async tx=>{await access(tx,req,true);const item=await folder(tx,organizationId,req.params.folderId);if(!item)return missing();guardDirectoryWrite(organizationId,item.id);if(!item.parentId&&name.toLocaleLowerCase('ru-RU')==='данные')return fail(409,'Название зарезервировано для справочников');if(await tx.organizationStorageFolder.findFirst({where:{organizationId,parentId:item.parentId,id:{not:item.id},name:{equals:name,mode:'insensitive'}}}))return fail(409,'Папка с таким именем уже есть');const result=await tx.organizationStorageFolder.update({where:{id:item.id},data:{name}});await recordWorkAudit(tx,organizationId,req.user!.id,'STORAGE_UPDATED',item.id,{action:'folder_renamed'});return result;});res.json({folder:updated});
}));
workStorageRouter.delete('/:organizationId/storage/folders/:folderId',handle(async(req,res)=>{
 const organizationId=req.params.organizationId;
 await transaction(async tx=>{await access(tx,req,true);const item=await folder(tx,organizationId,req.params.folderId);if(!item)return missing();guardDirectoryWrite(organizationId,item.id);if(await tx.organizationStorageFolder.count({where:{organizationId,parentId:item.id}})||await tx.organizationStorageFile.count({where:{organizationId,folderId:item.id}}))return fail(409,'Сначала очистите папку');await tx.organizationStorageFolder.delete({where:{id:item.id}});await recordWorkAudit(tx,organizationId,req.user!.id,'STORAGE_UPDATED',item.id,{action:'folder_deleted'});});res.json({ok:true});
}));
workStorageRouter.delete('/:organizationId/storage/social/:area',handle(async(req,res)=>{
 const organizationId=req.params.organizationId,area=req.params.area;
 if(area!=='plans'&&area!=='visuals')return fail(400,'Неизвестный раздел');
 const actor=await access(prisma,req,true);
 if(!hasWorkPermission(actor,'social.review'))return fail(403,'Очистка социального контента доступна только управляющему редактору');
 if(req.body?.confirm!==true)return fail(400,'Подтвердите очистку папки');
 await ensureSocialFolders(organizationId);
 const folderId=socialFolderId(organizationId,area);
 const count=await prisma.organizationStorageFile.count({where:{organizationId,folderId}});
 if(count>5000)return fail(409,'Слишком много объектов для одной операции очистки. Уменьшите количество объектов.');
 const files=await prisma.organizationStorageFile.findMany({where:{organizationId,folderId},select:{id:true},take:5000});
 // Remove S3 bytes first; never leave DB references to deleted content in successful response.
 for(const item of files)await removeSocialData(organizationId,item.id);
 if(area==='plans'){
  await prisma.$transaction(async tx=>{
   await tx.organizationSocialPost.deleteMany({where:{organizationId}});
   await tx.organizationSocialPlan.deleteMany({where:{organizationId}});
  });
 }else{
  await prisma.organizationSocialPost.updateMany({where:{organizationId},data:{visual:Prisma.DbNull,visualPhotos:Prisma.DbNull}});
  await prisma.organization.update({where:{id:organizationId},data:{socialVisualTemplates:{},socialVisualBranding:{}}});
 }
 res.json({ok:true});
}));
let activeTransfers=0;
function transferLimit(_req:Request,res:Response,next:NextFunction){if(activeTransfers>=4){res.status(429).json({error:'Слишком много одновременных передач. Повторите позже.'});return;}activeTransfers++;let released=false;const release=()=>{if(!released){released=true;activeTransfers--;}};res.once('finish',release);res.once('close',release);next();}
const raw=express.raw({type:'application/octet-stream',limit:WORK_STORAGE_MAX_FILE,inflate:false});
workStorageRouter.post('/:organizationId/storage/files',asyncHandler(async(req,res,next)=>{
 try{await access(prisma,req,true);if(!workS3Config())return fail(503,'S3 ещё не настроено на сервере');if(!req.is('application/octet-stream'))return fail(415,'Нужен двоичный файл');if(req.headers['content-encoding']&&req.headers['content-encoding']!=='identity')return fail(415,'Сжатая загрузка не поддерживается');next();}catch(e){respond(res,e);}
}),transferLimit,(req,res,next)=>raw(req,res,e=>{if(e){res.status(413).json({error:'Файл больше допустимого размера или не удалось прочитать загрузку'});return;}next();}),handle(async(req,res)=>{
 const organizationId=req.params.organizationId,config=workS3Config();if(!config)return fail(503,'S3 не настроено');
 const name=cleanName(req.query.name),folderId=optionalId(req.query.folderId),bytes=req.body;
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>WORK_STORAGE_MAX_FILE)return fail(400,'Файл должен быть от 1 байта до 25 МиБ');
 const hash=storageHash(bytes),objectKey='work/v1/'+organizationId+'/'+randomUUID();
 const pending=await transaction(async tx=>{
  const actor=await access(tx,req,true);guardDirectoryWrite(organizationId,folderId);await folder(tx,organizationId,folderId);
  if(await tx.organizationStorageFile.count({where:{organizationId,folderId}})>=500)return fail(409,'В папке уже 500 файлов');
  if(!fitsWorkStorage(await usage(tx,organizationId),bytes.length,actor.organization.storageQuotaMiB))return fail(409,'Недостаточно места в хранилище');
  await assertWorkSharedStorageCapacity(tx,bytes.length);
  return tx.organizationStorageFile.create({data:{organizationId,folderId,name,objectKey,sizeBytes:bytes.length,sha256:hash,createdByUserId:req.user!.id}});
 });
 // Reservation is retained on ambiguous network errors until explicit cleanup; it prevents exceeding quota.
 try{const response=await workS3Request(config,'PUT',objectKey,bytes);await response.body?.cancel().catch(()=>{});}
 catch(e){throw e instanceof WorkS3Error?e:new WorkS3Error(0);}
 const ready=await transaction(async tx=>{await access(tx,req,true);const current=await file(tx,organizationId,pending.id);if(current.state!=='PENDING')return fail(409,'Загрузка уже изменилась');
 const saved=await tx.organizationStorageFile.update({where:{id:pending.id},data:{state:'READY'},select:publicFile});await recordWorkAudit(tx,organizationId,req.user!.id,'STORAGE_UPDATED',pending.id,{action:'file_uploaded',sizeBytes:bytes.length});return saved;});
 res.status(201).json({file:ready});
}));
workStorageRouter.patch('/:organizationId/storage/files/:fileId',handle(async(req,res)=>{
 const organizationId=req.params.organizationId,name=cleanName(req.body?.name);
 const updated=await transaction(async tx=>{await access(tx,req,true);const item=await file(tx,organizationId,req.params.fileId);guardDirectoryWrite(organizationId,item.folderId);if(item.state!=='READY')return fail(409,'Файл ещё не готов');const saved=await tx.organizationStorageFile.update({where:{id:item.id},data:{name},select:publicFile});await recordWorkAudit(tx,organizationId,req.user!.id,'STORAGE_UPDATED',item.id,{action:'file_renamed'});return saved;});res.json({file:updated});
}));
workStorageRouter.get('/:organizationId/storage/files/:fileId/download',transferLimit,handle(async(req,res)=>{
 const actor=await access(prisma,req);const config=workS3Config();if(!config)return fail(503,'S3 не настроено');const item=await file(prisma,req.params.organizationId,req.params.fileId);if(isDirectory(req.params.organizationId,item.folderId)&&!canReadDirectory(actor))return fail(403,'Нет доступа к справочникам');if(item.state!=='READY')return missing();
 const bytes=await readWorkS3File(config,item.objectKey,item.sizeBytes,item.sha256);
 const verified=await access(prisma,req);if(isDirectory(req.params.organizationId,item.folderId)&&!canReadDirectory(verified))return fail(403,'Нет доступа к справочникам');
 res.set('X-Content-Type-Options','nosniff');res.set('Content-Type','application/octet-stream');res.attachment(item.name);res.set('Content-Type','application/octet-stream');res.send(bytes);
}));
workStorageRouter.delete('/:organizationId/storage/files/:fileId',handle(async(req,res)=>{
 const organizationId=req.params.organizationId,config=workS3Config();if(!config)return fail(503,'S3 не настроено');
 const item=await transaction(async tx=>{await access(tx,req,true);const row=await file(tx,organizationId,req.params.fileId);guardDirectoryWrite(organizationId,row.folderId);
  if(row.state==='PENDING'&&Date.now()-row.updatedAt.getTime()<10*60*1000)return fail(409,'Дождитесь окончания загрузки или повторите удаление через 10 минут');
  return tx.organizationStorageFile.update({where:{id:row.id},data:{state:'DELETING'}});
 });
 const response=await workS3Request(config,'DELETE',item.objectKey);await response.body?.cancel().catch(()=>{});
 await transaction(async tx=>{await access(tx,req,true);await tx.organizationStorageFile.deleteMany({where:{organizationId,id:item.id,state:'DELETING'}});await recordWorkAudit(tx,organizationId,req.user!.id,'STORAGE_UPDATED',item.id,{action:'file_deleted'});});res.json({ok:true});
}));
