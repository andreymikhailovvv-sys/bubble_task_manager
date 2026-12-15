import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/db/prisma.js';
import { personalAiWriteTarget } from '../src/lib/personal-ai-storage-mode.js';
import { saveConversationUploads } from '../src/services/ai-conversation-attachments.service.js';
import { createGeneratedAiFile, hydrateAiFile } from '../src/services/personal-ai-object.service.js';
import { wordDocumentService } from '../src/services/word-document.service.js';
import { excelWorkbookService } from '../src/services/excel-workbook.service.js';
import { getPersonalStorageUsage, TaskAttachmentQuotaError } from '../src/services/personal-storage-quota.service.js';
import { deletePersonalFiles, listPersonalFiles, getPersonalQuickFileContext, getManagerStorageCategories } from '../src/services/personal-file-manager.service.js';
import { taskAttachmentService } from '../src/services/task-attachment.service.js';
import { drainPersonalTaskCleanup } from '../src/services/personal-task-object.service.js';

test('AI activation is independent of task mode and canary is allowlisted', () => {
  assert.equal(personalAiWriteTarget('a', { PERSONAL_STORAGE_WRITE_MODE:'s3' }), 'database');
  assert.equal(personalAiWriteTarget('a', { PERSONAL_AI_STORAGE_WRITE_MODE:'canary', PERSONAL_STORAGE_CANARY_USER_IDS:'a' }), 's3');
  assert.equal(personalAiWriteTarget('b', { PERSONAL_AI_STORAGE_WRITE_MODE:'canary', PERSONAL_STORAGE_CANARY_USER_IDS:'a' }), 'database');
  assert.equal(personalAiWriteTarget('a', { PERSONAL_AI_STORAGE_WRITE_MODE:'paused' }), 'paused');
});

test('PostgreSQL + mock S3: generated files, retained uploads, duplicate messages, retention and deletion', async () => {
  const owner = await prisma.user.create({data:{email:'ai-storage-'+randomUUID()+'@example.test'}});
  const other = await prisma.user.create({data:{email:'ai-storage-other-'+randomUUID()+'@example.test'}});
  const env = {
    WORK_S3_ENDPOINT:'https://s3.example.test', WORK_S3_BUCKET:'shared-bucket', WORK_S3_REGION:'ru-1',
    WORK_S3_ACCESS_KEY:'work-key', WORK_S3_SECRET_KEY:'work-secret',
    PERSONAL_S3_ENDPOINT:'https://s3.example.test', PERSONAL_S3_BUCKET:'shared-bucket', PERSONAL_S3_REGION:'ru-1',
    PERSONAL_S3_ACCESS_KEY:'personal-key', PERSONAL_S3_SECRET_KEY:'personal-secret',
    PERSONAL_S3_SHARED_CAPACITY_BYTES:'100000000000',
    PERSONAL_STORAGE_WRITE_MODE:'database', PERSONAL_AI_STORAGE_WRITE_MODE:'database', PERSONAL_AI_STORAGE_CANARY_USER_IDS:owner.id
  };
  const oldEnv = Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);
  const oldFetch = globalThis.fetch;
  const objects = new Map<string,Uint8Array>();
  let putCount=0, failPut=false;
  globalThis.fetch=async (input,init)=>{
    const url=String(input), method=init?.method??'GET';
    assert.match(url,/^https:\/\/s3\.example\.test\/shared-bucket\/personal\/v1\/ai-(uploads|generated)\//);
    if(method==='PUT'){putCount++;objects.set(url,new Uint8Array(init?.body as Uint8Array));if(failPut)throw new Error('ambiguous PUT');return new Response(null,{status:204});}
    if(method==='GET')return objects.has(url)?new Response(new Uint8Array(objects.get(url)!)):new Response(null,{status:404});
    assert.equal(method,'DELETE');objects.delete(url);return new Response(null,{status:204});
  };
  const select={id:true,fileName:true,mimeType:true,size:true} as const;
  const file={name:'test.txt',mimeType:'text/plain',size:3,contentBase64:'YWJj'};
  const generated={userId:owner.id,fileName:'test.png',mimeType:'image/png',size:3,contentBase64:'YWJj'};
  const scope={userId:owner.id,projectId:'project',chatId:'chat',messageId:randomUUID(),files:[file]};
  try {
    const legacy=await createGeneratedAiFile({data:generated,select});
    await saveConversationUploads({...scope,messageId:randomUUID()});
    assert.equal(putCount,0);
    process.env.PERSONAL_AI_STORAGE_WRITE_MODE='canary';
    const png=await createGeneratedAiFile({data:generated,select});
    const word=await wordDocumentService.create({userId:owner.id,spec:{fileName:'Test.docx',blocks:[{type:'paragraph',text:'Storage test'}]}});
    const excel=await excelWorkbookService.create({userId:owner.id,spec:{fileName:'Test.xlsx',sheets:[{name:'Data',columns:['Value'],rows:[[1]]}]}});
    const otherDoc=await createGeneratedAiFile({data:{...generated,userId:other.id},select});
    assert.equal(putCount,3);
    for(const doc of [png,word,excel]){
      const row=await prisma.aiGeneratedDocument.findUniqueOrThrow({where:{id:doc.id}});
      assert.equal(row.contentBase64,'');assert.ok(row.objectKey?.startsWith('personal/v1/ai-generated/'));
      const read=await wordDocumentService.getForDownload(owner.id,doc.id);
      assert.ok(read);assert.equal(Buffer.from(read.contentBase64,'base64').length,doc.size);
      assert.equal(await wordDocumentService.getForDownload(other.id,doc.id),null);
    }
    assert.equal((await wordDocumentService.getForDownload(owner.id,png.id))?.contentBase64,'YWJj');
    assert.equal((await wordDocumentService.getForDownload(owner.id,legacy.id))?.contentBase64,'YWJj');
    assert.equal((await prisma.aiGeneratedDocument.findUniqueOrThrow({where:{id:otherDoc.id}})).objectKey,null);
    await saveConversationUploads(scope);
    assert.equal(putCount,4);
    await saveConversationUploads(scope);
    assert.equal(putCount,4);
    const upload=await prisma.aiConversationAttachment.findFirstOrThrow({where:{userId:owner.id,messageId:scope.messageId}});
    assert.equal(upload.contentBase64,'');
    assert.equal((await hydrateAiFile('ai-uploads',upload)).contentBase64,'YWJj');
    assert.equal(await prisma.personalTaskObjectReservation.count({where:{userId:owner.id}}),0);
    // The limit spans task uploads, generated documents and chat uploads.
    // Pre-existing files must remain intact when a new upload is rejected.
    const task=await prisma.task.create({data:{userId:owner.id,title:'Quota test'}});
    const usage=await getPersonalStorageUsage(owner.id);
    assert.equal(usage.plan,'free');
    assert.equal(usage.categories.reduce((n,c)=>n+c.usedBytes,0),usage.usedBytes);
    const filler=await prisma.taskAttachment.create({data:{userId:owner.id,taskId:task.id,name:'quota fixture',mimeType:'text/plain',size:usage.limitBytes-usage.usedBytes,contentBase64:'fixture'}});
    const previousPuts=putCount;
    await assert.rejects(saveConversationUploads({...scope,messageId:randomUUID()}),TaskAttachmentQuotaError);
    await assert.rejects(createGeneratedAiFile({data:generated,select}),TaskAttachmentQuotaError);
    assert.equal(putCount,previousPuts);
    assert.ok(await prisma.aiConversationAttachment.findUnique({where:{id:upload.id}}));
    assert.ok(await prisma.aiGeneratedDocument.findUnique({where:{id:png.id}}));
    assert.equal((await deletePersonalFiles(other.id,{kind:'chat',ids:[upload.id]})).deletedCount,0);
    const page=await listPersonalFiles(owner.id,{kind:'chat',search:'test.txt',sort:'size'});
    assert.ok(page.files.some(f=>f.id===upload.id));
    const generatedOnly=await listPersonalFiles(owner.id,{kinds:'image,document'});
    assert.ok(generatedOnly.files.some(f=>f.id===png.id));
    assert.ok(generatedOnly.files.some(f=>f.id===word.id));
    assert.ok(generatedOnly.files.every(f=>f.kind==='image'||f.kind==='document'));
    const combined=await listPersonalFiles(owner.id,{kinds:'task,chat'});
    assert.ok(combined.files.some(f=>f.id===upload.id));
    assert.ok(combined.files.some(f=>f.id===filler.id));
    assert.ok(combined.files.every(f=>f.kind==='task'||f.kind==='chat'));
    await assert.rejects(listPersonalFiles(owner.id,{kinds:'image,all'}),TypeError);
    const oldAnchor=await prisma.generalAiMessage.create({data:{userId:owner.id,role:'assistant',content:'Historical generated file',generatedDocument:{id:png.id,fileName:'test.png',mimeType:'image/png',size:3},createdAt:new Date('2025-01-01T00:00:00Z')}});
    const orphanFiles=await listPersonalFiles(owner.id,{categories:'deleted'});
    assert.ok(orphanFiles.files.some(f=>f.id===word.id));
    assert.ok(orphanFiles.files.some(f=>f.id===upload.id));
    assert.ok(!orphanFiles.files.some(f=>f.id===png.id));
    assert.ok((await listPersonalFiles(owner.id,{categories:'task,ai'})).files.some(f=>f.id===png.id));
    await prisma.user.update({where:{id:owner.id},data:{aiChatProjects:[{id:scope.projectId,chats:[{id:scope.chatId,messages:[{id:scope.messageId,role:'user',content:'File'}]}]}]}});
    assert.ok((await listPersonalFiles(owner.id,{categories:'chat'})).files.some(f=>f.id===upload.id));
    const breakdown=await getManagerStorageCategories(owner.id);
    const quota=await getPersonalStorageUsage(owner.id);
    assert.equal(breakdown.reduce((sum,c)=>sum+c.usedBytes,0),quota.usedBytes);
    assert.equal(breakdown.reduce((sum,c)=>sum+c.count,0),quota.count);
    assert.ok(!(await listPersonalFiles(other.id,{categories:'deleted'})).files.some(f=>f.id===word.id));
    const excerpt=await getPersonalQuickFileContext(owner.id,'image',png.id);
    assert.ok(excerpt.messages.some(m=>m.id===oldAnchor.id));
    assert.deepEqual((await getPersonalQuickFileContext(other.id,'image',png.id)).messages,[]);
    assert.equal((await deletePersonalFiles(owner.id,{kind:'chat',ids:[upload.id]})).deletedCount,1);
    const deletion=await prisma.personalTaskObjectReservation.findUniqueOrThrow({where:{objectKey:upload.objectKey!}});
    assert.equal(deletion.state,'CLEANUP');
    await drainPersonalTaskCleanup();
    assert.ok(![...objects.keys()].some(key=>key.endsWith(upload.objectKey!)));
    await prisma.taskAttachment.delete({where:{id:filler.id}});
    // Concurrent writes across the two database-backed categories cannot both
    // spend the same final three bytes.
    process.env.PERSONAL_AI_STORAGE_WRITE_MODE='database';
    const current=await getPersonalStorageUsage(owner.id);
    const raceFiller=await prisma.taskAttachment.create({data:{userId:owner.id,taskId:task.id,name:'race fixture',mimeType:'text/plain',size:current.limitBytes-current.usedBytes-3,contentBase64:'fixture'}});
    const race=await Promise.allSettled([
      taskAttachmentService.create(task.id,owner.id,file),
      createGeneratedAiFile({data:generated,select})
    ]);
    assert.equal(race.filter(row=>row.status==='fulfilled').length,1);
    assert.equal((await getPersonalStorageUsage(owner.id)).usedBytes,current.limitBytes);
    await prisma.taskAttachment.delete({where:{id:raceFiller.id}});
    process.env.PERSONAL_AI_STORAGE_WRITE_MODE='canary';
    // Guests have a real 5 MiB quota in the database fallback path too.
    const guest=await prisma.user.create({data:{deviceId:randomUUID()}});
    try{
      const guestTask=await prisma.task.create({data:{userId:guest.id,title:'Guest task'}});
      const size=5*1024*1024+1;
      await assert.rejects(taskAttachmentService.create(guestTask.id,guest.id,{name:'guest.txt',mimeType:'text/plain',size,contentBase64:Buffer.alloc(size,97).toString('base64')}), (error:unknown)=>error instanceof TaskAttachmentQuotaError && error.code==='GUEST_ATTACHMENT_STORAGE_LIMIT');
    }finally{await prisma.user.delete({where:{id:guest.id}});}
    // Ambiguous failed write must remain reserved until cleanup.
    failPut=true;
    await assert.rejects(createGeneratedAiFile({data:generated,select}));
    failPut=false;
    assert.equal(await prisma.personalTaskObjectReservation.count({where:{userId:owner.id,state:'PENDING'}}),1);
    await prisma.personalTaskObjectReservation.updateMany({where:{userId:owner.id},data:{nextAttemptAt:new Date(0)}});
    await drainPersonalTaskCleanup();
    process.env.PERSONAL_AI_STORAGE_WRITE_MODE='database';
    assert.equal((await wordDocumentService.getForDownload(owner.id,png.id))?.contentBase64,'YWJj');
    await prisma.user.delete({where:{id:owner.id}});
    await drainPersonalTaskCleanup();
    assert.equal(objects.size,0);
    assert.equal(await prisma.personalTaskObjectReservation.count({where:{userId:owner.id}}),0);
  } finally {
    globalThis.fetch=oldFetch;
    await prisma.user.deleteMany({where:{id:{in:[owner.id,other.id]}}});
    await prisma.personalTaskObjectReservation.deleteMany({where:{userId:owner.id}});
    for(const [key,value] of Object.entries(oldEnv)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  }
});
