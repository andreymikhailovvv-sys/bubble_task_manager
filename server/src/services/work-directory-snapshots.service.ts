import { assertWorkSharedStorageCapacity } from '../lib/shared-storage-capacity.js';
import {randomUUID} from 'node:crypto';
import {Prisma} from '@prisma/client';
import {prisma} from '../db/prisma.js';
import {buildExcelWorkbookBuffer,type ExcelValue} from './excel-workbook.service.js';
import {workS3Config,workS3Request,storageHash,fitsWorkStorage,type WorkS3Config} from '../lib/work-s3.js';

export const workDirectoryFolderId=(organizationId:string)=>'work-directory-'+organizationId;
const REFRESH_MS=15*60*1000;
const PAGE=1000;
const MAX_PAGES=200;
const systemUser='work-directory-worker';
let running=false;
type Dataset='customers'|'guides'|`remembered_${string}`;

async function writeSnapshot(config:WorkS3Config,organizationId:string,kind:Dataset,page:number,rows:ExcelValue[][],columns:string[],label:string){
 const folderId=workDirectoryFolderId(organizationId),id=folderId+'-'+kind+'-'+page;
 const name=label+(page===1?'':' ('+page+')')+'.xlsx';
 const bytes=buildExcelWorkbookBuffer({fileName:name,sheets:[{name:'Данные',columns,rows}]}).buffer;
 const sha256=storageHash(bytes),objectKey='work/v1/'+organizationId+'/directory/'+kind+'/'+page+'/'+randomUUID()+'.xlsx';
 let obsolete:string|null=null, attemptedUpload=false;
 try { await prisma.$transaction(async tx=>{
  // A tenant lock prevents concurrent workers from replacing the same snapshot.
  const [lock]=await tx.$queryRaw<{locked:boolean}[]>`SELECT pg_try_advisory_xact_lock(hashtext(${folderId})) AS locked`;
  if(!lock?.locked)return;
  const org=await tx.organization.findUnique({where:{id:organizationId},select:{enabledModules:true,storageQuotaMiB:true}});
  if(!org?.enabledModules.includes('schedule')||!org.enabledModules.includes('storage'))return;
  const previous=await tx.organizationStorageFile.findFirst({where:{id,organizationId,folderId}});
  if(previous?.sha256===sha256&&previous.state==='READY')return;
  const [usage]=await tx.$queryRaw<{total:bigint}[]>`SELECT COALESCE(SUM("sizeBytes"),0)::bigint AS total FROM "OrganizationStorageFile" WHERE "organizationId"=${organizationId}`;
  if(!fitsWorkStorage(Number(usage?.total??0n)-(previous?.sizeBytes??0),bytes.length,org.storageQuotaMiB))throw new Error('Directory snapshot exceeds quota');
  await assertWorkSharedStorageCapacity(tx,bytes.length);
  attemptedUpload=true;
  const response=await workS3Request(config,'PUT',objectKey,bytes);await response.body?.cancel().catch(()=>{});
  await tx.organizationStorageFile.upsert({where:{id},create:{id,organizationId,folderId,name,objectKey,sha256,sizeBytes:bytes.length,state:'READY',createdByUserId:systemUser},update:{objectKey,sha256,sizeBytes:bytes.length,state:'READY',name}});
  if(previous&&previous.objectKey!==objectKey)obsolete=previous.objectKey;
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:110000});
 } catch(error) {
  // A serializable conflict can happen after PUT. Only remove our unique unreferenced key.
  if(attemptedUpload){
   try {
    if(!await prisma.organizationStorageFile.findUnique({where:{objectKey},select:{id:true}})){
     const response=await workS3Request(config,'DELETE',objectKey);await response.body?.cancel().catch(()=>{});
    }
   } catch {console.warn('[Work] failed directory snapshot cleanup deferred to reconciliation');}
  }
  throw error;
 }
 // Old objects are never removed until the new DB reference has committed.
 // Do not delete an object if another snapshot has started referencing it.
 if(obsolete&&!await prisma.organizationStorageFile.findUnique({where:{objectKey:obsolete},select:{id:true}})){
  try{const response=await workS3Request(config,'DELETE',obsolete);await response.body?.cancel().catch(()=>{});}catch{console.warn('[Work] directory snapshot cleanup failed');}
 }
}

async function exportDataset(config:WorkS3Config,organizationId:string,kind:Dataset){
 const label=kind==='customers'?'Заказчики':'Экскурсоводы';
 let cursor:string|undefined;
 for(let page=1;page<=MAX_PAGES;page++){
  const records:({id:string;name:string;phone:string|null;email:string|null;notes:string|null}|{id:string;name:string;memberId:string|null})[]=kind==='customers'
    ?await prisma.organizationScheduleCustomer.findMany({where:{organizationId,archivedAt:null,...(cursor?{id:{gt:cursor}}:{})},orderBy:{id:'asc'},take:PAGE,select:{id:true,name:true,phone:true,email:true,notes:true}})
    :await prisma.organizationScheduleGuide.findMany({where:{organizationId,...(cursor?{id:{gt:cursor}}:{})},orderBy:{id:'asc'},take:PAGE,select:{id:true,name:true,memberId:true}});
  const rows=records.map(record=>'phone' in record?[record.name,record.phone,record.email,record.notes]:[record.name,record.memberId]);
  if(records.length||page===1)await writeSnapshot(config,organizationId,kind,page,rows,kind==='customers'?['Имя','Телефон','Почта','Заметки']:['Имя','ID сотрудника'],label);
  if(records.length<PAGE){
   // Remove no-longer-needed trailing pages only after the current pages are safely written.
   const folderId=workDirectoryFolderId(organizationId);
   const keep=records.length||page===1?page:page-1;
   const old=await prisma.organizationStorageFile.findMany({where:{organizationId,folderId,id:{startsWith:folderId+'-'+kind+'-'}}});
   for(const file of old.filter(f=>Number(f.id.slice(f.id.lastIndexOf('-')+1))>keep)){
    await prisma.$transaction(async tx=>{
     const [lock]=await tx.$queryRaw<{locked:boolean}[]>`SELECT pg_try_advisory_xact_lock(hashtext(${folderId})) AS locked`;
     if(!lock?.locked)return;
     const current=await tx.organizationStorageFile.findFirst({where:{id:file.id,organizationId,folderId,objectKey:file.objectKey}});
     if(!current)return;
     const result=await workS3Request(config,'DELETE',current.objectKey);await result.body?.cancel().catch(()=>{});
     await tx.organizationStorageFile.deleteMany({where:{id:current.id,organizationId,folderId,objectKey:current.objectKey}});
    },{timeout:110000});
   }
   return;
  }
  cursor=records[records.length-1].id;
 }
 throw new Error('Directory snapshot page limit exceeded');
}

export async function runWorkDirectorySnapshots(){
 if(running)return;running=true;
 try{
  const config=workS3Config();
  let cursor:string|undefined;
  do{
   const organizations:{id:string}[]=await prisma.organization.findMany({where:{enabledModules:{hasEvery:['schedule','storage']},...(cursor?{id:{gt:cursor}}:{})},orderBy:{id:'asc'},select:{id:true},take:50});
   if(!organizations.length)break;
   for(const {id:organizationId} of organizations){
    try{
     const id=workDirectoryFolderId(organizationId);
     await prisma.organizationStorageFolder.upsert({where:{id},create:{id,organizationId,parentId:null,name:'Данные'},update:{}});
     if(config){await exportDataset(config,organizationId,'customers');await exportDataset(config,organizationId,'guides');const dictionaries=await prisma.organizationDictionary.findMany({where:{organizationId,archivedAt:null,code:{startsWith:'remembered_'}},include:{items:{where:{archivedAt:null},orderBy:{label:'asc'},take:500}}});for(const dictionary of dictionaries)await writeSnapshot(config,organizationId,dictionary.code as Dataset,1,dictionary.items.map(i=>[i.label]),['Значение'],dictionary.name);}
    }catch{console.warn('[Work] directory snapshot failed for organization',organizationId);}
   }
   cursor=organizations[organizations.length-1].id;
  }while(cursor);
 }finally{running=false;}
}
export const WORK_DIRECTORY_REFRESH_MS=REFRESH_MS;
