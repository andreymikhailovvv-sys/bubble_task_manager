import { randomUUID } from 'node:crypto';
import { Prisma, type PersonalStorageCleanup } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { storageHash, readWorkS3File, WORK_STORAGE_MAX_FILE } from '../lib/work-s3.js';
import { backupFingerprint, storageBackupConfiguration } from '../lib/storage-backup-config.js';
import { assertPersonalObjectKey, type PersonalFileKind } from '../lib/personal-s3.js';
import { backupManifestKey, backupObjectKey, type BackupIdentity } from '../lib/storage-backup-format.js';
import { migrationPrerequisiteError } from './personal-storage-migration.service.js';
import { serializableStorage } from './personal-task-object.service.js';

const DAY=86400000, LEASE=600000, MAX_ITEMS=10000;
const active=['AUDITING','AUDITED','CLEARING'];
const tables={
  attachments:Prisma.sql`"TaskAttachment"`,
  'ai-uploads':Prisma.sql`"AiConversationAttachment"`,
  'ai-generated':Prisma.sql`"AiGeneratedDocument"`
};
type Item={kind:string;fileId:string;sourceKey:string;size:number;sha256:string};
type Db=Prisma.TransactionClient;
export class CleanupControlError extends Error {}
const ensure=(value:unknown,message:string)=>{if(!value)throw new CleanupControlError(message);};
function table(item:Item) {
  ensure(Object.prototype.hasOwnProperty.call(tables,item.kind),'Неизвестная категория файла.');
  return tables[item.kind as PersonalFileKind];
}
function validate(item:Item){
  table(item);
  ensure(item.sourceKey && /^[a-f0-9]{64}$/.test(item.sha256) && Number.isSafeInteger(item.size) && item.size>0 && item.size<=WORK_STORAGE_MAX_FILE,'Некорректные метаданные или файл не перенесён.');
  assertPersonalObjectKey(item.sourceKey,item.kind as PersonalFileKind);
}
function settings(){
  const {config,reason,automatic}=storageBackupConfiguration();
  if(!config || !automatic)throw new CleanupControlError(reason??'Включите ежедневное резервное копирование S3.');
  const blocker=migrationPrerequisiteError();
  if(blocker)throw new CleanupControlError(blocker);
  return config;
}
async function inventory(tx:Db):Promise<Item[]> {
  const rows=await tx.$queryRaw<Item[]>`
    SELECT * FROM (
      SELECT 'attachments' AS kind,"id" AS "fileId","objectKey" AS "sourceKey","size","objectSha256" AS sha256 FROM "TaskAttachment" WHERE "contentBase64"<>''
      UNION ALL SELECT 'ai-uploads',"id","objectKey","size","objectSha256" FROM "AiConversationAttachment" WHERE "contentBase64"<>''
      UNION ALL SELECT 'ai-generated',"id","objectKey","size","objectSha256" FROM "AiGeneratedDocument" WHERE "contentBase64"<>''
    ) AS items ORDER BY "sourceKey" LIMIT ${MAX_ITEMS+1}`;
  ensure(rows.length<=MAX_ITEMS,'Превышен лимит аудита 10 000 файлов.');
  for(const item of rows)validate(item);
  ensure(new Set(rows.map(i=>i.sourceKey)).size===rows.length,'Обнаружены повторяющиеся ключи.');
  return rows;
}
const digest=(items:Item[])=>storageHash(JSON.stringify(items.map(i=>[i.kind,i.fileId,i.sourceKey,i.size,i.sha256])));
async function backupRun(id?:string){
  const cfg=settings();
  const run=await prisma.storageBackupRun.findFirst({where:{...(id?{id}:{}),status:'COMPLETE',
    startedAt:{gte:new Date(Date.now()-2*DAY)},targetHash:backupFingerprint(cfg.target),sourceHash:backupFingerprint(cfg.work)},orderBy:{completedAt:'desc'}});
  if(!run || !run.manifestKey || !run.manifestHash || !run.manifestSize || run.manifestKey!==backupManifestKey(run))
    throw new CleanupControlError('Нужна завершённая резервная копия S3 не старше 48 часов с корректным манифестом.');
  return {cfg,run,manifestKey:run.manifestKey,manifestHash:run.manifestHash,manifestSize:run.manifestSize};
}
async function checkManifest(id?:string){
  const b=await backupRun(id);
  const bytes=await readWorkS3File(b.cfg.target,b.manifestKey,b.manifestSize,b.manifestHash);
  const data=JSON.parse(bytes.toString('utf8')) as {version:number;runId:string;objects:(Item & {backupKey:string})[]};
  ensure(data.version===b.run.formatVersion && data.runId===b.run.id && (data as {startedAt?:string}).startedAt===b.run.startedAt.toISOString() && Array.isArray(data.objects) && data.objects.length<=MAX_ITEMS,'Некорректный манифест резервной копии.');
  const entries=new Map(data.objects.map(i=>[i.sourceKey,i]));
  ensure(entries.size===data.objects.length,'Повторяющийся ключ в манифесте.');
  return {...b,entries};
}
async function assertCovered(tx:Db,backup:BackupIdentity,items:Item[],entries:Map<string,Item & {backupKey:string}>){
  const saved=await tx.storageBackupItem.findMany({where:{runId:backup.id,verifiedAt:{not:null}},select:{sourceKey:true,kind:true,size:true,sha256:true}});
  const map=new Map(saved.map(i=>[i.sourceKey,i]));
  for(const i of items){
    const row=map.get(i.sourceKey),manifest=entries.get(i.sourceKey);
    ensure(row && manifest && row.kind===i.kind && row.size===i.size && row.sha256===i.sha256 &&
      manifest.kind===i.kind && manifest.size===i.size && manifest.sha256===i.sha256 &&
      manifest.backupKey===backupObjectKey(backup,i),'Резервная копия не покрывает все исходные файлы. Создайте новый бэкап.');
  }
}
async function prerequisites(tx:Db){
  const migration=await tx.personalStorageMigration.findUnique({where:{id:'legacy-copy-v1'}});
  ensure(migration?.status==='COMPLETE' && (!migration.leaseUntil || migration.leaseUntil<=new Date()),'Сначала завершите перенос старых файлов.');
}
export async function getCleanupStatus(){
  const job=await prisma.personalStorageCleanup.findFirst({orderBy:{auditStartedAt:'desc'}});
  let blocker:string|null=null;
  try{
    await backupRun(job?.status==='AUDITED'||job?.status==='CLEARING'?job.backupRunId:undefined);
    await prerequisites(prisma);
  }catch(e){blocker=e instanceof CleanupControlError?e.message:'Не удалось проверить готовность.';}
  const rows=await prisma.$queryRaw<{count:bigint;bytes:bigint}[]>`
    SELECT COUNT(*) AS count, COALESCE(SUM("size"),0) AS bytes FROM (
      SELECT "size" FROM "TaskAttachment" WHERE "contentBase64"<>''
      UNION ALL SELECT "size" FROM "AiConversationAttachment" WHERE "contentBase64"<>''
      UNION ALL SELECT "size" FROM "AiGeneratedDocument" WHERE "contentBase64"<>''
    ) AS remaining`;
  return {id:job?.id??null,status:job?.status??'IDLE',backupRunId:job?.backupRunId??null,totalCount:job?.totalCount??0,
    auditedCount:job?.auditedCount??0,clearedCount:job?.clearedCount??0,clearedBytes:Number(job?.clearedBytes??0n),
    remainingCount:Number(rows[0]?.count??0n),remainingBytes:Number(rows[0]?.bytes??0n),
    auditStartedAt:job?.auditStartedAt??null,auditedAt:job?.auditedAt??null,lastError:job?.lastError??null,
    inFlight:!!job?.leaseUntil && job.leaseUntil>new Date(),blocker};
}
export async function controlCleanup(action:'audit'|'clear'|'pause',input:{jobId?:unknown;confirmation?:unknown;databaseBackupConfirmed?:unknown;restoreConfirmed?:unknown}={}){
  if(action==='pause'){
    if(typeof input.jobId!=='string')throw new CleanupControlError('Выберите актуальное задание.');
    await prisma.personalStorageCleanup.updateMany({where:{id:input.jobId,status:{in:active}},data:{status:'PAUSED'}});
    return getCleanupStatus();
  }
  if(action==='audit'){
    const b=await checkManifest();
    await serializableStorage(async tx=>{
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(196745212)`;
      ensure(!await tx.personalStorageCleanup.findFirst({where:{OR:[{status:{in:active}},{leaseUntil:{gt:new Date()}}]}}),'Сначала остановите предыдущее задание.');
      await prerequisites(tx);
      const items=await inventory(tx);
      ensure(items.length>0,'Старых оригиналов для очистки нет.');
      await assertCovered(tx,b.run,items,b.entries);
      const id=randomUUID();
      await tx.personalStorageCleanup.create({data:{id,status:'AUDITING',backupRunId:b.run.id,inventoryHash:digest(items),totalCount:items.length}});
      for(let i=0;i<items.length;i+=500)await tx.personalStorageCleanupItem.createMany({data:items.slice(i,i+500).map(item=>({...item,runId:id}))});
    });
  }else{
    if(input.confirmation!=='ОЧИСТИТЬ POSTGRESQL' || input.databaseBackupConfirmed!==true || input.restoreConfirmed!==true || typeof input.jobId!=='string')
      throw new CleanupControlError('Подтвердите актуальный бэкап PostgreSQL, тестовое восстановление БД и S3 и введите фразу подтверждения.');
    const job=await prisma.personalStorageCleanup.findUnique({where:{id:input.jobId}});
    if(!job || job.status!=='AUDITED' || !job.auditedAt || Date.now()-job.auditedAt.getTime()>DAY || job.auditedCount!==job.totalCount)
      throw new CleanupControlError('Требуется новый завершённый аудит.');
    const b=await checkManifest(job.backupRunId);
    await serializableStorage(async tx=>{
      await prerequisites(tx);
      const items=await inventory(tx);
      ensure(digest(items)===job.inventoryHash && items.length===job.totalCount,'Состав файлов изменился. Запустите аудит заново.');
      await assertCovered(tx,b.run,items,b.entries);
      const changed=await tx.personalStorageCleanup.updateMany({where:{id:job.id,status:'AUDITED',auditedCount:job.totalCount,OR:[{leaseUntil:null},{leaseUntil:{lte:new Date()}}]},data:{status:'CLEARING',cleanupStartedAt:new Date()}});
      ensure(changed.count===1,'Состояние задания изменилось.');
    });
  }
  return getCleanupStatus();
}

async function verify(item:Item,job:PersonalStorageCleanup){
  validate(item);
  const b=await backupRun(job.backupRunId);
  const metadata=await prisma.storageBackupItem.findUnique({where:{runId_sourceKey:{runId:b.run.id,sourceKey:item.sourceKey}}});
  ensure(metadata && metadata.verifiedAt && metadata.kind===item.kind && metadata.size===item.size && metadata.sha256===item.sha256,'Резервный файл не подтверждён.');
  const [row]=await prisma.$queryRaw<{contentBase64:string}[]>`
    SELECT "contentBase64" FROM ${table(item)} WHERE "id"=${item.fileId} AND "objectKey"=${item.sourceKey}
      AND "objectSha256"=${item.sha256} AND "size"=${item.size} AND "contentBase64"<>''
      AND length("contentBase64")<=${Math.ceil(WORK_STORAGE_MAX_FILE/3)*4}`;
  ensure(row && /^[A-Za-z0-9+/]+={0,2}$/.test(row.contentBase64),'Оригинал отсутствует или изменился.');
  const bytes=Buffer.from(row.contentBase64,'base64');
  ensure(bytes.length===item.size && storageHash(bytes)===item.sha256,'Контрольная сумма оригинала PostgreSQL не совпадает.');
  await readWorkS3File(b.cfg.personal,item.sourceKey,item.size,item.sha256);
  await readWorkS3File(b.cfg.target,backupObjectKey(b.run,item),item.size,item.sha256);
  return row.contentBase64;
}
let ticking=false;
export async function tickCleanup(){
  if(ticking)return;
  ticking=true;
  const token=randomUUID();
  let claimedId:string|null=null;
  try{
    const job=await prisma.personalStorageCleanup.findFirst({where:{status:{in:['AUDITING','CLEARING']}}});
    if(!job)return;
    const lease=await prisma.personalStorageCleanup.updateMany({where:{id:job.id,status:job.status,OR:[{leaseUntil:null},{leaseUntil:{lte:new Date()}}]},data:{leaseToken:token,leaseUntil:new Date(Date.now()+LEASE)}});
    if(!lease.count)return;
    claimedId=job.id;
    await backupRun(job.backupRunId);
    await prerequisites(prisma);
    const clearing=job.status==='CLEARING';
    const started=clearing?job.cleanupStartedAt:job.auditStartedAt;
    ensure(started && Date.now()-started.getTime()<DAY,'Задание устарело. Нужен новый аудит.');
    const item=await prisma.personalStorageCleanupItem.findFirst({where:{runId:job.id,...(clearing?{clearedAt:null}:{auditedAt:null})},orderBy:{sourceKey:'asc'}});
    if(!item){
      // Check candidate inventory again before reporting audit completion. A new
      // legacy row is never silently included in a destructive operation.
      await serializableStorage(async tx=>{
        const current=await inventory(tx);
        ensure(clearing?current.length===0:digest(current)===job.inventoryHash,'Состав файлов изменился. Нужен новый аудит.');
        const changed=await tx.personalStorageCleanup.updateMany({where:{id:job.id,status:job.status,leaseToken:token,leaseUntil:{gt:new Date()}},data:clearing?{status:'COMPLETE'}:{status:'AUDITED',auditedAt:new Date()}});
        ensure(changed.count===1,'Задание остановлено.');
      });
      return;
    }
    const original=await verify(item,job);
    // No network calls in this transaction; a fenced CAS makes concurrent updates,
    // deletions, pauses and stale workers fail closed. No metadata or S3 changes.
    await serializableStorage(async tx=>{
      const fence=await tx.personalStorageCleanup.updateMany({where:{id:job.id,status:job.status,leaseToken:token,leaseUntil:{gt:new Date()}},data:{lastKey:item.sourceKey}});
      ensure(fence.count===1,'Задание остановлено или истекла аренда.');
      if(clearing){
        ensure(item.auditedAt,'Файл не прошёл предварительный аудит.');
        const count=await tx.$executeRaw`
          UPDATE ${table(item)} SET "contentBase64"=''
          WHERE "id"=${item.fileId} AND "objectKey"=${item.sourceKey} AND "objectSha256"=${item.sha256}
            AND "size"=${item.size} AND "contentBase64"=${original}`;
        ensure(count===1,'Оригинал изменился во время проверки.');
        await tx.personalStorageCleanupItem.update({where:{runId_sourceKey:{runId:job.id,sourceKey:item.sourceKey}},data:{clearedAt:new Date()}});
        await tx.personalStorageCleanup.update({where:{id:job.id},data:{clearedCount:{increment:1},clearedBytes:{increment:BigInt(item.size)}}});
      }else{
        await tx.personalStorageCleanupItem.update({where:{runId_sourceKey:{runId:job.id,sourceKey:item.sourceKey}},data:{auditedAt:new Date()}});
        await tx.personalStorageCleanup.update({where:{id:job.id},data:{auditedCount:{increment:1}}});
      }
    });
  }catch(e){
    if(!claimedId)throw e;
    await prisma.personalStorageCleanup.updateMany({where:{id:claimedId,leaseToken:token,status:{in:['AUDITING','CLEARING']}},data:{status:'FAILED',lastError:e instanceof CleanupControlError?e.message:'Ошибка чтения, контрольной суммы или базы. Очистка остановлена; текущий оригинал не удалён.'}});
  }finally{
    try{if(claimedId)await prisma.personalStorageCleanup.updateMany({where:{id:claimedId,leaseToken:token},data:{leaseToken:null,leaseUntil:null}});}
    finally{ticking=false;}
  }
}
export function startPersonalCleanupWorker(){
  const tick=()=>{void tickCleanup().catch(()=>console.warn('[personal-storage-cleanup] iteration failed'));};
  tick();setInterval(tick,5000).unref();
}
