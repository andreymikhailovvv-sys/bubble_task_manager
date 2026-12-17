import {prisma} from '../db/prisma.js';
import {Prisma} from '@prisma/client';
import {randomUUID} from 'node:crypto';
import {workS3Config,workS3Request,readWorkS3File,storageHash,WorkS3Error} from './work-s3.js';
import {assertWorkSharedStorageCapacity} from './shared-storage-capacity.js';

export type SocialArea='plans'|'visuals';
export const socialRootFolderId=(organizationId:string)=>'work-social-root-'+organizationId;
export const socialFolderId=(organizationId:string,area:SocialArea)=>'work-social-'+area+'-'+organizationId;
export const socialFolderName=(area:SocialArea)=>area==='plans'?'Контент-планы':'Визуальный контент';
export const socialFileKey=(organizationId:string,area:SocialArea)=>'work/v1/'+organizationId+'/social/'+area+'/'+randomUUID();

export async function ensureSocialFolders(organizationId:string){
 const organization=await prisma.organization.findUnique({where:{id:organizationId},select:{enabledModules:true}});
 if(!organization?.enabledModules.includes('social'))return;
 await prisma.organization.updateMany({where:{id:organizationId,storageQuotaMiB:0},data:{storageQuotaMiB:100}});
 const parentId=socialRootFolderId(organizationId);
 await prisma.organizationStorageFolder.upsert({where:{id:parentId},create:{id:parentId,organizationId,name:'Социальные сети'},update:{name:'Социальные сети',parentId:null}});
 for(const area of ['plans','visuals'] as const){
  const id=socialFolderId(organizationId,area);
  await prisma.organizationStorageFolder.upsert({where:{id},create:{id,organizationId,parentId,name:socialFolderName(area)},update:{parentId,name:socialFolderName(area)}});
 }
}
export async function uploadSocialData(organizationId:string,area:SocialArea,name:string,content:unknown,actorUserId:string){
 const config=workS3Config();if(!config)throw new WorkS3Error(0);
 const bytes=Buffer.from(JSON.stringify(content),'utf8'),key=socialFileKey(organizationId,area),hash=storageHash(bytes);
 if(bytes.length<1||bytes.length>10*1024*1024)throw new Error('Слишком большой объект социального модуля');
 await ensureSocialFolders(organizationId);
 const pending=await prisma.$transaction(async tx=>{
  const organization=await tx.organization.findUniqueOrThrow({where:{id:organizationId},select:{storageQuotaMiB:true}});
  const used=await tx.organizationStorageFile.aggregate({where:{organizationId},_sum:{sizeBytes:true}});
  if((used._sum.sizeBytes??0)+bytes.length>organization.storageQuotaMiB*1024*1024)throw new Error('Недостаточно места в хранилище организации');
  await assertWorkSharedStorageCapacity(tx,bytes.length);
  return tx.organizationStorageFile.create({data:{organizationId,folderId:socialFolderId(organizationId,area),name,objectKey:key,sizeBytes:bytes.length,sha256:hash,state:'PENDING',createdByUserId:actorUserId}});
 },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
 const response=await workS3Request(config,'PUT',key,bytes);
 await response.body?.cancel().catch(()=>{});
 return prisma.organizationStorageFile.update({where:{id:pending.id},data:{state:'READY'}});
}
export async function readSocialData(organizationId:string,fileId:string){
 const item=await prisma.organizationStorageFile.findFirst({where:{id:fileId,organizationId,state:'READY'}});
 if(!item)throw new Error('Объект социального модуля не найден');
 const config=workS3Config();if(!config)throw new WorkS3Error(0);
 const bytes=await readWorkS3File(config,item.objectKey,item.sizeBytes,item.sha256);
 return JSON.parse(bytes.toString('utf8')) as unknown;
}
export async function removeSocialData(organizationId:string,fileId:string){
 const item=await prisma.organizationStorageFile.findFirst({where:{organizationId,id:fileId}});
 if(!item)return;
 const config=workS3Config();if(!config)throw new WorkS3Error(0);
 const response=await workS3Request(config,'DELETE',item.objectKey);await response.body?.cancel().catch(()=>{});
 await prisma.organizationStorageFile.deleteMany({where:{organizationId,id:fileId}});
}
