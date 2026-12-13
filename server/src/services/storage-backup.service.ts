import { randomUUID } from 'node:crypto';
import { prisma } from '../db/prisma.js';
import { storageBackupConfiguration, backupFingerprint, BACKUP_PREFIX } from '../lib/storage-backup-config.js';
import { assertPersonalObjectKey, type PersonalFileKind } from '../lib/personal-s3.js';
import { readWorkS3File, workS3Request, storageHash, WORK_STORAGE_MAX_FILE, type WorkS3Config } from '../lib/work-s3.js';
import { serializableStorage } from './personal-task-object.service.js';

const DAY = 24 * 60 * 60_000;
const LEASE = 10 * 60_000;
const MAX_ITEMS = 10000;
const runSelect = { id:true,status:true,targetHash:true,sourceHash:true,startedAt:true,completedAt:true,leaseUntil:true,lastError:true,manifestKey:true,manifestHash:true } as const;
type Item = { sourceKey:string; kind:string; size:number; sha256:string };
export class StorageBackupControlError extends Error {}

function assertSource(item: Item) {
  if (!Number.isSafeInteger(item.size) || item.size < 1 || item.size > WORK_STORAGE_MAX_FILE || !/^[a-f0-9]{64}$/.test(item.sha256))
    throw new StorageBackupControlError('Некорректные метаданные исходного файла.');
  if (item.kind === 'work') {
    // Includes Work directory snapshots; never accept an arbitrary path or dot segment.
    if (!/^work\/v1\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.\/-]+$/.test(item.sourceKey) ||
        item.sourceKey.split('/').some(s=>!s || s==='.' || s==='..'))
      throw new StorageBackupControlError('Некорректный ключ корпоративного файла.');
  } else {
    if (!['attachments','ai-uploads','ai-generated'].includes(item.kind)) throw new StorageBackupControlError('Неизвестный тип файла.');
    assertPersonalObjectKey(item.sourceKey,item.kind as PersonalFileKind);
  }
}
function objectPath(runId:string, sourceKey:string) {
  return BACKUP_PREFIX + runId + '/objects/' + sourceKey;
}
async function putVerified(config: WorkS3Config, key:string, bytes:Buffer, hash:string) {
  const response = await workS3Request(config,'PUT',key,bytes);
  await response.body?.cancel().catch(()=>{});
  await readWorkS3File(config,key,bytes.length,hash);
}

async function startRun(automatic = false) {
  const settings = storageBackupConfiguration();
  if (!settings.config || (automatic && !settings.automatic)) throw new StorageBackupControlError(settings.reason ?? 'Автоматическое копирование отключено.');
  const { target, work } = settings.config;
  return serializableStorage(async tx=>{
    // Serialize starts independently of the worker lease.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(196745211)`;
    const latest = await tx.storageBackupRun.findFirst({orderBy:{startedAt:'desc'},select:runSelect});
    if (latest?.status==='RUNNING' || latest?.status==='PAUSED') return latest;
    if (automatic && latest && Date.now()-latest.startedAt.getTime()<DAY) return latest;
    // A repeatable inventory at start: all application-known, committed objects.
    const items = await tx.$queryRaw<Item[]>`
      SELECT * FROM (
        SELECT "objectKey" AS "sourceKey",'attachments' AS kind,"size","objectSha256" AS sha256 FROM "TaskAttachment" WHERE "objectKey" IS NOT NULL
        UNION ALL SELECT "objectKey",'ai-uploads',"size","objectSha256" FROM "AiConversationAttachment" WHERE "objectKey" IS NOT NULL
        UNION ALL SELECT "objectKey",'ai-generated',"size","objectSha256" FROM "AiGeneratedDocument" WHERE "objectKey" IS NOT NULL
        UNION ALL SELECT "objectKey",'work',"sizeBytes",sha256 FROM "OrganizationStorageFile" WHERE state='READY'
      ) AS inventory ORDER BY "sourceKey" LIMIT ${MAX_ITEMS+1}`;
    if (items.length>MAX_ITEMS) throw new StorageBackupControlError('Слишком много объектов для текущего формата копии. Требуется расширение лимита.');
    if (new Set(items.map(i=>i.sourceKey)).size!==items.length) throw new StorageBackupControlError('Повторяющийся ключ в исходных данных.');
    for (const item of items) assertSource(item);
    const id = randomUUID();
    const run = await tx.storageBackupRun.create({data:{id,targetHash:backupFingerprint(target),sourceHash:backupFingerprint(work)},select:runSelect});
    for(let i=0;i<items.length;i+=500) await tx.storageBackupItem.createMany({data:items.slice(i,i+500).map(item=>({...item,runId:id}))});
    return run;
  });
}

export async function getStorageBackupStatus() {
  const settings = storageBackupConfiguration();
  const [latest, completed] = await prisma.$transaction([
    prisma.storageBackupRun.findFirst({orderBy:{startedAt:'desc'},select:runSelect}),
    prisma.storageBackupRun.findFirst({where:{status:'COMPLETE'},orderBy:{completedAt:'desc'},select:runSelect})
  ]);
  const [totals] = latest ? await prisma.$queryRaw<{count:bigint;bytes:bigint;verifiedCount:bigint;verifiedBytes:bigint}[]>`
    SELECT COUNT(*) AS count, COALESCE(SUM("size"),0) AS bytes,
      COUNT(*) FILTER (WHERE "verifiedAt" IS NOT NULL) AS "verifiedCount",
      COALESCE(SUM("size") FILTER (WHERE "verifiedAt" IS NOT NULL),0) AS "verifiedBytes"
    FROM "StorageBackupItem" WHERE "runId"=${latest.id}` : [];
  const count = (value:bigint|undefined) => {
    const n=Number(value??0n);
    if(!Number.isSafeInteger(n)||n<0) throw new Error('Invalid backup total');
    return n;
  };
  const targetMatches = !!settings.config && !!completed && completed.targetHash===backupFingerprint(settings.config.target) && completed.sourceHash===backupFingerprint(settings.config.work);
  return { enabled:settings.enabled,automatic:settings.automatic,reason:settings.reason,
    status:latest?.status??'IDLE',runId:latest?.id??null,startedAt:latest?.startedAt??null,
    completedAt:latest?.completedAt??null,lastError:latest?.lastError??null,
    inFlight:!!latest?.leaseUntil && latest.leaseUntil>new Date(),
    count:count(totals?.count),bytes:count(totals?.bytes),
    verifiedCount:count(totals?.verifiedCount),verifiedBytes:count(totals?.verifiedBytes),
    lastSuccess:completed ? {id:completed.id,startedAt:completed.startedAt,completedAt:completed.completedAt,manifestKey:completed.manifestKey,manifestHash:completed.manifestHash,targetMatches,
      withinRetention:Date.now()-completed.startedAt.getTime()<13*DAY} : null };
}

export async function controlStorageBackup(action:'start'|'pause'|'resume'|'abandon') {
  if(action==='start') await startRun();
  else {
    const latest=await prisma.storageBackupRun.findFirst({orderBy:{startedAt:'desc'},select:runSelect});
    if(!latest) throw new StorageBackupControlError('Нет активного задания.');
    if(action==='pause') await prisma.storageBackupRun.updateMany({where:{id:latest.id,status:'RUNNING'},data:{status:'PAUSED'}});
    if(action==='resume') {
      const {config,reason}=storageBackupConfiguration();
      if(!config || latest.targetHash!==backupFingerprint(config.target) || latest.sourceHash!==backupFingerprint(config.work))
        throw new StorageBackupControlError(reason??'Настройки бакетов изменились. Создайте новую копию.');
      if(Date.now()-latest.startedAt.getTime()>=DAY) throw new StorageBackupControlError('Снимок устарел. Завершите задание и создайте новый.');
      await prisma.storageBackupRun.updateMany({where:{id:latest.id,status:'PAUSED'},data:{status:'RUNNING'}});
    }
    if(action==='abandon') {
      const changed=await prisma.storageBackupRun.updateMany({where:{id:latest.id,status:'PAUSED',OR:[{leaseUntil:null},{leaseUntil:{lte:new Date()}}]},data:{status:'FAILED',lastError:'Остановлено администратором; неполная копия не пригодна для восстановления.',leaseToken:null,leaseUntil:null}});
      if(!changed.count) throw new StorageBackupControlError('Сначала поставьте задание на паузу и дождитесь завершения текущего файла.');
    }
  }
  return getStorageBackupStatus();
}

let ticking=false;
export async function tickStorageBackup() {
  if(ticking) return;
  const settings=storageBackupConfiguration();
  if(!settings.config) return;
  const {target,personal,work}=settings.config;
  ticking=true;
  const token=randomUUID();
  let runId:string|null=null;
  try {
    let run=await prisma.storageBackupRun.findFirst({where:{status:'RUNNING'},select:runSelect});
    if(!run && settings.automatic) {
      const latest=await prisma.storageBackupRun.findFirst({orderBy:{startedAt:'desc'},select:{status:true,startedAt:true}});
      if(latest?.status==='PAUSED' || (latest && Date.now()-latest.startedAt.getTime()<DAY)) return;
      await startRun(true);
      run=await prisma.storageBackupRun.findFirst({where:{status:'RUNNING'},select:runSelect});
    }
    if(!run) return;
    const lease=await prisma.storageBackupRun.updateMany({where:{id:run.id,status:'RUNNING',OR:[{leaseUntil:null},{leaseUntil:{lte:new Date()}}]},data:{leaseToken:token,leaseUntil:new Date(Date.now()+LEASE)}});
    if(!lease.count) return;
    runId=run.id;
    const activeRunId=run.id;
    if(run.targetHash!==backupFingerprint(target)||run.sourceHash!==backupFingerprint(work)) throw new StorageBackupControlError('Настройки бакетов изменились.');
    if(Date.now()-run.startedAt.getTime()>=DAY) throw new StorageBackupControlError('Снимок не завершён в пределах суток.');
    const item=await prisma.storageBackupItem.findFirst({where:{runId:run.id,verifiedAt:null},orderBy:{sourceKey:'asc'}});
    if(item) {
      assertSource(item);
      // Do not fall back to PostgreSQL: this is an independent source audit.
      const bytes=await readWorkS3File(item.kind==='work'?work:personal,item.sourceKey,item.size,item.sha256);
      await putVerified(target,objectPath(run.id,item.sourceKey),bytes,item.sha256);
      await serializableStorage(async tx=>{
        const active=await tx.storageBackupRun.updateMany({where:{id:activeRunId,leaseToken:token,leaseUntil:{gt:new Date()},status:{in:['RUNNING','PAUSED']}},data:{leaseUntil:new Date(Date.now()+LEASE)}});
        if(!active.count) throw new StorageBackupControlError('Истекла аренда задания.');
        await tx.storageBackupItem.update({where:{runId_sourceKey:{runId:activeRunId,sourceKey:item.sourceKey}},data:{verifiedAt:new Date()}});
      });
      return;
    }
    // Manifest is the commit marker. Incomplete runs never get a successful status.
    const inventory=await prisma.storageBackupItem.findMany({where:{runId:run.id},orderBy:{sourceKey:'asc'},select:{sourceKey:true,kind:true,size:true,sha256:true}});
    const manifest=Buffer.from(JSON.stringify({version:1,runId:run.id,startedAt:run.startedAt.toISOString(),objects:inventory.map(i=>({...i,backupKey:objectPath(run.id,i.sourceKey)}))}));
    if(manifest.length>WORK_STORAGE_MAX_FILE) throw new StorageBackupControlError('Манифест превышает лимит.');
    const key=BACKUP_PREFIX+run.id+'/manifest.json',hash=storageHash(manifest);
    await putVerified(target,key,manifest,hash);
    const changed=await prisma.storageBackupRun.updateMany({where:{id:run.id,leaseToken:token,leaseUntil:{gt:new Date()},status:{in:['RUNNING','PAUSED']}},data:{status:'COMPLETE',completedAt:new Date(),manifestKey:key,manifestHash:hash,manifestSize:manifest.length}});
    if(!changed.count) throw new StorageBackupControlError('Истекла аренда задания.');
  } catch(error) {
    if(!runId) throw error;
    await prisma.storageBackupRun.updateMany({where:{id:runId,leaseToken:token,status:{in:['RUNNING','PAUSED']}},data:{status:'FAILED',lastError:error instanceof StorageBackupControlError?error.message:'Ошибка чтения источника, записи или SHA-256 резервной копии. Рабочие файлы не изменены.'}});
  } finally {
    try { if(runId) await prisma.storageBackupRun.updateMany({where:{id:runId,leaseToken:token},data:{leaseToken:null,leaseUntil:null}}); }
    finally {ticking=false;}
  }
}

export function startStorageBackupWorker() {
  const tick=()=>{void tickStorageBackup().catch(()=>console.warn('[storage-backup] iteration failed'));};
  tick();
  setInterval(tick,5000).unref();
}
