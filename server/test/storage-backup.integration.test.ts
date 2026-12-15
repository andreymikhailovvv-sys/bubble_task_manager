import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/db/prisma.js';
import { storageHash } from '../src/lib/work-s3.js';
import { personalObjectKey } from '../src/lib/personal-s3.js';
import { storageBackupConfiguration } from '../src/lib/storage-backup-config.js';
import { backupObjectKey, backupManifestKey, BACKUP_EPOCH_DAYS, INCREMENTAL_OBJECT_RETENTION_DAYS } from '../src/lib/storage-backup-format.js';
import { configureIncrementalBackup, controlStorageBackup, getStorageBackupStatus, tickStorageBackup } from '../src/services/storage-backup.service.js';

const env={
  WORK_S3_ENDPOINT:'https://source.example.test',WORK_S3_BUCKET:'source-bucket',WORK_S3_REGION:'ru-1',
  WORK_S3_ACCESS_KEY:'work-key',WORK_S3_SECRET_KEY:'work-secret',
  PERSONAL_S3_ENDPOINT:'https://source.example.test',PERSONAL_S3_BUCKET:'source-bucket',PERSONAL_S3_REGION:'ru-1',
  PERSONAL_S3_ACCESS_KEY:'personal-key',PERSONAL_S3_SECRET_KEY:'personal-secret',
  BACKUP_S3_ENDPOINT:'https://backup.example.test',BACKUP_S3_BUCKET:'backup-bucket',BACKUP_S3_REGION:'ru-1',
  BACKUP_S3_ACCESS_KEY:'backup-key',BACKUP_S3_SECRET_KEY:'backup-secret',
  STORAGE_BACKUP_ENABLED:'true',STORAGE_BACKUP_DAILY:'false',STORAGE_BACKUP_RETENTION_CONFIRMED:'true'
};

test('backup requires explicit enablement, independent credentials and retention',()=>{
  assert.ok(storageBackupConfiguration(env).config);
  for(const override of [{STORAGE_BACKUP_ENABLED:'false'},{STORAGE_BACKUP_RETENTION_CONFIRMED:'false'},{BACKUP_S3_BUCKET:'source-bucket'},{BACKUP_S3_ACCESS_KEY:'personal-key'},{BACKUP_S3_SECRET_KEY:'work-secret'}])
    assert.equal(storageBackupConfiguration({...env,...override}).config,null);
  assert.equal(storageBackupConfiguration({...env,STORAGE_BACKUP_DAILY:'true'}).automatic,true);
});

test('dedup keys are stable within an epoch, segregated by size and content, and rotate before referenced objects expire',()=>{
  const epochMs=BACKUP_EPOCH_DAYS*86400000;
  const start=new Date(epochMs*3000);
  const a={id:randomUUID(),startedAt:start,formatVersion:2};
  const b={id:randomUUID(),startedAt:new Date(start.getTime()+epochMs-1),formatVersion:2};
  const c={...b,startedAt:new Date(start.getTime()+epochMs)};
  const item={sourceKey:'personal/v1/attachments/first',sha256:storageHash('abc'),size:3};
  assert.equal(backupObjectKey(a,item),backupObjectKey(b,{...item,sourceKey:'work/v1/org/second'}));
  assert.notEqual(backupObjectKey(a,item),backupObjectKey(c,item));
  assert.notEqual(backupObjectKey(a,item),backupObjectKey(a,{...item,size:4}));
  assert.notEqual(backupObjectKey(a,item),backupObjectKey(a,{...item,sha256:storageHash('def')}));
  assert.notEqual(backupManifestKey(a),backupManifestKey(b));
  assert.ok(INCREMENTAL_OBJECT_RETENTION_DAYS>BACKUP_EPOCH_DAYS+1+14);
  assert.throws(()=>backupObjectKey(a,{...item,sha256:'../../escape'}));
});

test('PostgreSQL and mocked S3: verified personal + work snapshot, pause, manifest, failed backup and daily scheduling',async()=>{
  assert.ok(process.env.DATABASE_URL?.includes('economic_ci'));
  const owner=await prisma.user.create({data:{email:'storage-backup-'+randomUUID()+'@example.test'}});
  const task=await prisma.task.create({data:{userId:owner.id,title:'Backup'}});
  const org=await prisma.organization.create({data:{name:'Backup org',enabledModules:['storage'],storageQuotaMiB:10}});
  const bytes=Buffer.from('abc'),sha256=storageHash(bytes);
  const keys=[personalObjectKey('attachments'),personalObjectKey('ai-uploads'),personalObjectKey('ai-generated'),'work/v1/'+org.id+'/'+randomUUID()];
  const common={userId:owner.id,size:3,mimeType:'text/plain',objectSha256:sha256};
  const attachment=await prisma.taskAttachment.create({data:{...common,taskId:task.id,name:'old.txt',objectKey:keys[0],contentBase64:'YWJj'}});
  await prisma.aiConversationAttachment.create({data:{...common,messageId:randomUUID(),ordinal:0,fileName:'upload.txt',objectKey:keys[1],contentBase64:''}});
  await prisma.aiGeneratedDocument.create({data:{...common,fileName:'generated.txt',objectKey:keys[2],contentBase64:''}});
  await prisma.organizationStorageFile.create({data:{organizationId:org.id,name:'work.txt',objectKey:keys[3],sizeBytes:3,sha256,state:'READY',createdByUserId:owner.id}});
  const previous=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);
  const oldFetch=globalThis.fetch;
  const target=new Map<string,Uint8Array>();
  let corruptTarget=false,missingSource=false,denyTarget=false,puts=0;
  globalThis.fetch=async (input,init)=>{
    const url=String(input),method=init?.method??'GET';
    if(url.startsWith('https://source.example.test/source-bucket/')){
      assert.equal(method,'GET','source must never be changed');
      const key=url.slice('https://source.example.test/source-bucket/'.length);
      assert.ok(keys.includes(key));
      return missingSource?new Response(null,{status:404}):new Response(new Uint8Array(bytes));
    }
    assert.match(url,/^https:\/\/backup\.example\.test\/backup-bucket\/bubble-backups\/v[12]\//);
    if(method==='PUT'){puts++;target.set(url,new Uint8Array(init?.body as Uint8Array));return new Response(null,{status:204});}
    assert.equal(method,'GET','backup worker must not delete objects');
    if(denyTarget)return new Response(null,{status:403});
    if(corruptTarget)return new Response('bad');
    return target.has(url)?new Response(new Uint8Array(target.get(url)!)):new Response(null,{status:404});
  };
  try {
    await tickStorageBackup();assert.equal(puts,0);
    const started=await controlStorageBackup('start');assert.equal(started.count,4);
    await tickStorageBackup();assert.equal(puts,1);
    await controlStorageBackup('pause');await tickStorageBackup();assert.equal(puts,1);
    await controlStorageBackup('resume');
    for(let i=0;i<4;i++)await tickStorageBackup();
    const success=await getStorageBackupStatus();
    assert.equal(success.status,'COMPLETE');assert.equal(success.verifiedCount,4);assert.equal(success.verifiedBytes,12);assert.equal(puts,5);
    assert.ok(success.lastSuccess?.targetMatches);
    const manifestBytes=target.get('https://backup.example.test/backup-bucket/'+success.lastSuccess!.manifestKey)!;
    assert.equal(storageHash(Buffer.from(manifestBytes)),success.lastSuccess!.manifestHash);
    const manifest=JSON.parse(Buffer.from(manifestBytes).toString('utf8')) as {objects:{sourceKey:string;backupKey:string;sha256:string}[]};
    assert.deepEqual(manifest.objects.map(x=>x.sourceKey).sort(),[...keys].sort());
    for(const entry of manifest.objects)assert.equal(storageHash(Buffer.from(target.get('https://backup.example.test/backup-bucket/'+entry.backupKey)!)),entry.sha256);
    await controlStorageBackup('start');corruptTarget=true;await tickStorageBackup();
    const failed=await getStorageBackupStatus();assert.equal(failed.status,'FAILED');assert.equal(failed.verifiedCount,0);assert.equal(failed.lastSuccess?.id,success.runId);
    corruptTarget=false;await controlStorageBackup('start');missingSource=true;await tickStorageBackup();
    assert.equal((await getStorageBackupStatus()).status,'FAILED','must not use legacy DB fallback');
    missingSource=false;
    assert.equal((await prisma.taskAttachment.findUniqueOrThrow({where:{id:attachment.id}})).contentBase64,'YWJj');
    // V2 is opt-in and does not invalidate full snapshots.
    await assert.rejects(configureIncrementalBackup(true,false),/жизненного цикла/);
    await configureIncrementalBackup(true,true);
    const firstV2=await controlStorageBackup('start');
    assert.equal(firstV2.formatVersion,2);
    const pinned=await prisma.storageBackupRun.findUniqueOrThrow({where:{id:firstV2.runId!}});
    await assert.rejects(configureIncrementalBackup(false,false),/текущее задание/);
    const beforeV2=puts;
    for(let i=0;i<5;i++)await tickStorageBackup();
    const v2=await getStorageBackupStatus();
    assert.equal(v2.status,'COMPLETE');assert.equal(v2.uploadedBytes,3);assert.equal(v2.reusedBytes,9);assert.equal(puts,beforeV2+2);
    const v2Manifest=JSON.parse(Buffer.from(target.get('https://backup.example.test/backup-bucket/'+v2.lastSuccess!.manifestKey)!).toString('utf8'));
    assert.equal(v2Manifest.version,2);assert.equal(v2Manifest.objects.length,4);
    assert.equal(new Set(v2Manifest.objects.map((x:{backupKey:string})=>x.backupKey)).size,1);
    const nextV2=await controlStorageBackup('start');
    await prisma.storageBackupRun.update({where:{id:nextV2.runId!},data:{startedAt:new Date(pinned.startedAt.getTime()+1)}});
    for(let i=0;i<5;i++)await tickStorageBackup();
    const reused=await getStorageBackupStatus();
    assert.equal(reused.status,'COMPLETE');assert.equal(reused.uploadedBytes,0);assert.equal(reused.reusedBytes,12);assert.equal(puts,beforeV2+3);
    const corrupted=await controlStorageBackup('start');
    await prisma.storageBackupRun.update({where:{id:corrupted.runId!},data:{startedAt:new Date(pinned.startedAt.getTime()+2)}});
    corruptTarget=true;await tickStorageBackup();corruptTarget=false;
    assert.equal((await getStorageBackupStatus()).status,'FAILED');assert.equal(puts,beforeV2+3);
    await controlStorageBackup('start');denyTarget=true;await tickStorageBackup();denyTarget=false;
    assert.equal((await getStorageBackupStatus()).status,'FAILED');assert.equal(puts,beforeV2+3);
    await configureIncrementalBackup(false,false);
    process.env.STORAGE_BACKUP_DAILY='true';
    const before=puts;await tickStorageBackup();assert.equal(puts,before,'not due yet');
    await prisma.storageBackupRun.updateMany({data:{startedAt:new Date(Date.now()-25*60*60_000)}});
    await tickStorageBackup();assert.equal(puts,before+1);
    assert.equal((await getStorageBackupStatus()).status,'RUNNING');
  } finally {
    globalThis.fetch=oldFetch;
    await prisma.storageBackupPolicy.deleteMany({where:{id:'incremental-v2'}});
    await prisma.storageBackupRun.deleteMany();
    await prisma.organization.delete({where:{id:org.id}});
    await prisma.user.delete({where:{id:owner.id}});
    await prisma.personalTaskObjectReservation.deleteMany({where:{userId:owner.id}});
    for(const [key,value] of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  }
});
