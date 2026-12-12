import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { prisma } from '../src/db/prisma.js';
import { personalAiWriteTarget } from '../src/lib/personal-ai-storage-mode.js';
import { saveConversationUploads, AI_CHAT_ATTACHMENT_RETENTION_BYTES } from '../src/services/ai-conversation-attachments.service.js';
import { createGeneratedAiFile, hydrateAiFile } from '../src/services/personal-ai-object.service.js';
import { wordDocumentService } from '../src/services/word-document.service.js';
import { excelWorkbookService } from '../src/services/excel-workbook.service.js';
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
    PERSONAL_AI_STORAGE_WRITE_MODE:'database', PERSONAL_AI_STORAGE_CANARY_USER_IDS:owner.id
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
    // Retention must enqueue deletion for an expired S3 upload, not just delete its row.
    // Establish a deterministic order: new upload > filler > legacy > expired S3.
    // The existing greedy retention policy skips oversized candidates, so an
    // accidentally newer legacy file would cause the filler itself to be skipped.
    await prisma.aiConversationAttachment.updateMany({where:{userId:owner.id,objectKey:null},data:{createdAt:new Date(1000)}});
    await prisma.aiConversationAttachment.update({where:{id:upload.id},data:{createdAt:new Date(0)}});
    const filler=await prisma.aiConversationAttachment.create({data:{userId:owner.id,projectId:'project',chatId:'chat',messageId:randomUUID(),ordinal:0,fileName:'quota fixture',mimeType:'text/plain',size:AI_CHAT_ATTACHMENT_RETENTION_BYTES-3,contentBase64:'fixture',createdAt:new Date(2000)}});
    const newestMessageId=randomUUID();
    await saveConversationUploads({...scope,messageId:newestMessageId});
    assert.equal(await prisma.aiConversationAttachment.findUnique({where:{id:upload.id}}),null);
    const retained=await prisma.aiConversationAttachment.findMany({where:{userId:owner.id},select:{id:true,messageId:true,size:true}});
    assert.equal(retained.length,2);
    assert.ok(retained.some(row=>row.id===filler.id));
    assert.ok(retained.some(row=>row.messageId===newestMessageId));
    assert.equal(retained.reduce((sum,row)=>sum+row.size,0),AI_CHAT_ATTACHMENT_RETENTION_BYTES);
    const deletion=await prisma.personalTaskObjectReservation.findUniqueOrThrow({where:{objectKey:upload.objectKey!}});
    assert.equal(deletion.state,'CLEANUP');
    await drainPersonalTaskCleanup();
    assert.ok(![...objects.keys()].some(key=>key.endsWith(upload.objectKey!)));
    await prisma.aiConversationAttachment.delete({where:{id:filler.id}});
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
