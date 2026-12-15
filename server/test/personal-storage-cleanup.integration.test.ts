import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/db/prisma.js';
import { storageHash } from '../src/lib/work-s3.js';
import { personalObjectKey } from '../src/lib/personal-s3.js';
import { backupObjectKey, backupManifestKey } from '../src/lib/storage-backup-format.js';
import { backupFingerprint, storageBackupConfiguration } from '../src/lib/storage-backup-config.js';
import { controlCleanup,getCleanupStatus,tickCleanup } from '../src/services/personal-storage-cleanup.service.js';

for(const formatVersion of [1,2]) test('legacy cleanup v'+formatVersion+' requires a complete independent audit, explicit approval and fresh readback; never changes metadata or S3',async()=>{
  assert.ok(process.env.DATABASE_URL?.includes('economic_ci'));
  const env={
    WORK_S3_ENDPOINT:'https://source.example.test',WORK_S3_BUCKET:'source-bucket',WORK_S3_REGION:'ru-1',WORK_S3_ACCESS_KEY:'work-key',WORK_S3_SECRET_KEY:'work-secret',
    PERSONAL_S3_ENDPOINT:'https://source.example.test',PERSONAL_S3_BUCKET:'source-bucket',PERSONAL_S3_REGION:'ru-1',PERSONAL_S3_ACCESS_KEY:'personal-key',PERSONAL_S3_SECRET_KEY:'personal-secret',
    BACKUP_S3_ENDPOINT:'https://backup.example.test',BACKUP_S3_BUCKET:'backup-bucket',BACKUP_S3_REGION:'ru-1',BACKUP_S3_ACCESS_KEY:'backup-key',BACKUP_S3_SECRET_KEY:'backup-secret',
    PERSONAL_STORAGE_WRITE_MODE:'s3',PERSONAL_AI_STORAGE_WRITE_MODE:'s3',STORAGE_BACKUP_ENABLED:'true',STORAGE_BACKUP_DAILY:'true',STORAGE_BACKUP_RETENTION_CONFIRMED:'true'
  };
  const old=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);
  const oldFetch=globalThis.fetch;
  const owner=await prisma.user.create({data:{email:'cleanup-'+randomUUID()+'@example.test'}});
  const task=await prisma.task.create({data:{userId:owner.id,title:'Legacy cleanup'}});
  const bytes=Buffer.from('abc'),sha256=storageHash(bytes);
  const keys=[personalObjectKey('attachments'),personalObjectKey('ai-uploads'),personalObjectKey('ai-generated')];
  const common={userId:owner.id,size:3,mimeType:'text/plain',objectSha256:sha256,contentBase64:'YWJj'};
  const attachment=await prisma.taskAttachment.create({data:{...common,taskId:task.id,name:'task.txt',objectKey:keys[0]}});
  const upload=await prisma.aiConversationAttachment.create({data:{...common,messageId:randomUUID(),ordinal:0,fileName:'upload.txt',objectKey:keys[1]}});
  const generated=await prisma.aiGeneratedDocument.create({data:{...common,fileName:'generated.txt',objectKey:keys[2]}});
  const newFile=await prisma.aiGeneratedDocument.create({data:{...common,fileName:'new.txt',objectKey:personalObjectKey('ai-generated'),contentBase64:''}});
  const id=randomUUID(),startedAt=new Date(),cfg=storageBackupConfiguration().config!;
  const identity={id,startedAt,formatVersion};
  const entries=keys.map((sourceKey,i)=>({sourceKey,kind:['attachments','ai-uploads','ai-generated'][i],size:3,sha256,backupKey:backupObjectKey(identity,{sourceKey,size:3,sha256})}));
  const manifest=Buffer.from(JSON.stringify({version:formatVersion,runId:id,startedAt:startedAt.toISOString(),objects:entries}));
  const manifestKey=backupManifestKey(identity);
  await prisma.personalStorageMigration.create({data:{id:'legacy-copy-v1',status:'COMPLETE'}});
  const targets=new Map(entries.map(x=>[x.backupKey,bytes]));
  targets.set(manifestKey,manifest);
  let broken=false,missing=false,reads=0;
  globalThis.fetch=async(input,init)=>{
    assert.equal(init?.method,'GET','cleanup must never write or delete an object');
    const url=String(input);reads++;
    if(url.startsWith('https://source.example.test/source-bucket/')){
      assert.ok(keys.includes(url.slice('https://source.example.test/source-bucket/'.length)));
      return new Response(new Uint8Array(bytes));
    }
    assert.ok(url.startsWith('https://backup.example.test/backup-bucket/'));
    const key=url.slice('https://backup.example.test/backup-bucket/'.length);
    if(key!==manifestKey&&missing)return new Response(null,{status:404});
    if(key!==manifestKey&&broken)return new Response('bad');
    const value=targets.get(key);return value?new Response(new Uint8Array(value)):new Response(null,{status:404});
  };
  const confirm=(jobId:string|null)=>({jobId,confirmation:'ОЧИСТИТЬ POSTGRESQL',databaseBackupConfirmed:true,restoreConfirmed:true});
  const original=async()=>Promise.all([
    prisma.taskAttachment.findUniqueOrThrow({where:{id:attachment.id}}),
    prisma.aiConversationAttachment.findUniqueOrThrow({where:{id:upload.id}}),
    prisma.aiGeneratedDocument.findUniqueOrThrow({where:{id:generated.id}})
  ]);
  try{
    await tickCleanup();assert.equal(reads,0);
    await assert.rejects(controlCleanup('audit'),/резервная копия/i);
    await prisma.storageBackupRun.create({data:{id,formatVersion,status:'COMPLETE',startedAt,completedAt:new Date(),sourceHash:backupFingerprint(cfg.work),targetHash:backupFingerprint(cfg.target),manifestKey,manifestHash:storageHash(manifest),manifestSize:manifest.length}});
    await prisma.storageBackupItem.createMany({data:entries.map(({backupKey:_,...item})=>({...item,runId:id,verifiedAt:new Date()}))});
    let status=await controlCleanup('audit');assert.equal(status.totalCount,3);
    await assert.rejects(controlCleanup('clear',confirm(status.id)),/аудит/);
    missing=true;await tickCleanup();assert.equal((await getCleanupStatus()).status,'FAILED');assert.ok((await original()).every(x=>x.contentBase64==='YWJj'));
    missing=false;status=await controlCleanup('audit');
    for(let i=0;i<4;i++)await tickCleanup();
    status=await getCleanupStatus();assert.equal(status.status,'AUDITED');assert.equal(status.auditedCount,3);
    assert.ok((await original()).every(x=>x.contentBase64==='YWJj'));
    await assert.rejects(controlCleanup('clear',{jobId:status.id}),/Подтвердите/);
    await controlCleanup('clear',confirm(status.id));
    broken=true;await tickCleanup();assert.equal((await getCleanupStatus()).status,'FAILED');
    assert.ok((await original()).every(x=>x.contentBase64==='YWJj'));
    broken=false;await controlCleanup('audit');for(let i=0;i<4;i++)await tickCleanup();
    status=await getCleanupStatus();await controlCleanup('clear',confirm(status.id));
    await controlCleanup('pause',{jobId:status.id});await tickCleanup();assert.ok((await original()).every(x=>x.contentBase64==='YWJj'));
    await controlCleanup('audit');for(let i=0;i<4;i++)await tickCleanup();
    status=await getCleanupStatus();await controlCleanup('clear',confirm(status.id));
    for(let i=0;i<4;i++)await tickCleanup();
    status=await getCleanupStatus();assert.equal(status.status,'COMPLETE');assert.equal(status.clearedCount,3);assert.equal(status.clearedBytes,9);assert.equal(status.remainingCount,0);
    const rows=await original();
    assert.ok(rows.every(x=>x.contentBase64===''&&x.objectSha256===sha256));assert.deepEqual(rows.map(x=>x.objectKey),keys);
    assert.equal(rows[0].id,attachment.id);assert.equal((await prisma.taskAttachment.findUniqueOrThrow({where:{id:attachment.id}})).updatedAt.getTime(),attachment.updatedAt.getTime());
    assert.equal((await prisma.aiGeneratedDocument.findUniqueOrThrow({where:{id:generated.id}})).updatedAt.getTime(),generated.updatedAt.getTime());
    assert.equal((await prisma.aiGeneratedDocument.findUniqueOrThrow({where:{id:newFile.id}})).objectKey,newFile.objectKey);
  }finally{
    globalThis.fetch=oldFetch;
    await prisma.personalStorageCleanup.deleteMany({where:{backupRunId:id}});
    await prisma.storageBackupRun.deleteMany({where:{id}});
    await prisma.personalStorageMigration.deleteMany({where:{id:'legacy-copy-v1'}});
    await prisma.user.delete({where:{id:owner.id}});
    await prisma.personalTaskObjectReservation.deleteMany({where:{userId:owner.id}});
    for(const [key,value] of Object.entries(old)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  }
});
