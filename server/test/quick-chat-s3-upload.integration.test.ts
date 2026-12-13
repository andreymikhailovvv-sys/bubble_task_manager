import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { prisma } from '../src/db/prisma.js';
import { apiRouter } from '../src/routes/api.js';
import { aiAssistantService } from '../src/services/ai-assistant.service.js';
import { loadAiFileCatalog } from '../src/services/ai-file-catalog.service.js';
import { executeAiFileTool } from '../src/services/ai-file-operations.service.js';
import { drainPersonalTaskCleanup } from '../src/services/personal-task-object.service.js';
import { getPersonalStorageAdminStatus } from '../src/services/personal-storage-admin.service.js';

test('projectless quick chat persists S3 uploads, stable history IDs and authorized downloads', async () => {
  assert.ok(process.env.DATABASE_URL?.includes('economic_ci'));
  const owner = await prisma.user.create({data:{email:'quick-upload-'+randomUUID()+'@example.test'}});
  const other = await prisma.user.create({data:{email:'quick-other-'+randomUUID()+'@example.test'}});
  const env = {
    WORK_S3_ENDPOINT:'https://s3.example.test', WORK_S3_BUCKET:'shared-bucket', WORK_S3_REGION:'ru-1',
    WORK_S3_ACCESS_KEY:'work-key', WORK_S3_SECRET_KEY:'work-secret',
    PERSONAL_S3_ENDPOINT:'https://s3.example.test', PERSONAL_S3_BUCKET:'shared-bucket', PERSONAL_S3_REGION:'ru-1',
    PERSONAL_S3_ACCESS_KEY:'personal-key', PERSONAL_S3_SECRET_KEY:'personal-secret',
    PERSONAL_S3_SHARED_CAPACITY_BYTES:'100000000000',
    PERSONAL_AI_STORAGE_WRITE_MODE:'canary', PERSONAL_AI_STORAGE_CANARY_USER_IDS:owner.id
  };
  const oldEnv = Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
  Object.assign(process.env,env);
  const oldFetch = globalThis.fetch;
  const oldAsk = aiAssistantService.askAiChat;
  const objects = new Map<string,Uint8Array>();
  let putCount=0, modelCalls=0;
  globalThis.fetch=async (input,init)=>{
    const url=String(input), method=init?.method??'GET';
    if (!url.startsWith('https://s3.example.test/')) return oldFetch(input,init);
    assert.ok(url.startsWith('https://s3.example.test/shared-bucket/personal/v1/ai-uploads/'));
    if(method==='PUT'){putCount++;objects.set(url,new Uint8Array(init?.body as Uint8Array));return new Response(null,{status:204});}
    if(method==='GET')return objects.has(url)?new Response(new Uint8Array(objects.get(url)!)):new Response(null,{status:404});
    assert.equal(method,'DELETE');objects.delete(url);return new Response(null,{status:204});
  };
  // Only the external paid AI call is stubbed; actual controller, router,
  // idempotency, history persistence, database and storage adapters run.
  aiAssistantService.askAiChat = async (input) => {
    modelCalls++;
    assert.equal(input.chatId,'quick-ai-requests');
    return {answer:'Ответ',billing:{creditsSpentMilli:0}} as Awaited<ReturnType<typeof oldAsk>>;
  };
  const app=express();
  app.use(express.json({limit:'1mb'}));
  app.use((req,_res,next)=>{
    const actor=req.header('x-test-actor');
    if(actor===owner.id||actor===other.id)req.user={id:actor} as typeof req.user;
    next();
  });
  app.use('/api',apiRouter);
  const server=app.listen(0,'127.0.0.1');
  const messageId=randomUUID();
  const file={name:'test.txt',mimeType:'text/plain',size:3,contentBase64:'YWJj'};
  const body={clientRequestId:messageId,question:'Прочитай файл',chatId:'quick-ai-requests',clientSurface:'web',simpleWorkspace:true,attachments:[file],history:[]};
  try {
    await once(server,'listening');
    const base='http://127.0.0.1:'+(server.address() as AddressInfo).port+'/api';
    const headers={'Content-Type':'application/json','x-test-actor':owner.id};
    const before=(await getPersonalStorageAdminStatus()).personal.find(row=>row.kind==='ai-uploads')!;
    const posted=await oldFetch(base+'/ai-chat',{method:'POST',headers,body:JSON.stringify(body)});
    assert.equal(posted.status,200,await posted.text());
    const upload=await prisma.aiConversationAttachment.findFirstOrThrow({where:{userId:owner.id,messageId}});
    assert.equal(upload.projectId,null);assert.equal(upload.chatId,'quick-ai-requests');
    assert.equal(upload.contentBase64,'');assert.ok(upload.objectKey);
    const after=(await getPersonalStorageAdminStatus()).personal.find(row=>row.kind==='ai-uploads')!;
    assert.equal(after.s3Bytes,before.s3Bytes+3);
    const history=await oldFetch(base+'/ai-general-chat',{headers});
    assert.equal(history.status,200);
    const json=await history.json() as {messages:Array<{id:string;role:string;content:string}>};
    const turn=json.messages.find(m=>m.role==='user');
    assert.equal(turn?.id,messageId);
    assert.equal(turn?.content,'Прочитай файл\n\n📎 Файлы: test.txt');
    const url=base+'/ai-chat/uploaded-attachments/'+turn!.id+'/0/download';
    const download=await oldFetch(url,{headers});
    assert.equal(download.status,200);assert.equal(await download.text(),'abc');
    assert.equal((await oldFetch(url,{headers:{'x-test-actor':other.id}})).status,404);
    assert.equal((await oldFetch(url)).status,401);
    const catalog=await loadAiFileCatalog({userId:owner.id,chatId:'quick-ai-requests',history:[]});
    const item=catalog.items.find(entry=>entry.source==='chat_upload');
    assert.equal(item?.sourceMessageId,messageId);
    const read=await executeAiFileTool({userId:owner.id,chatId:'quick-ai-requests',catalog,model:'test',apiKey:'',actionId:'ci',dynamicBilling:false},'read',{fileId:item!.fileId});
    assert.equal(read.response.text,'abc');
    const isolated=await loadAiFileCatalog({userId:other.id,chatId:'quick-ai-requests',quotedMessageId:messageId});
    assert.equal(isolated.items.length,0);
    const project=await loadAiFileCatalog({userId:owner.id,projectId:'project',chatId:'chat',quotedMessageId:messageId});
    assert.equal(project.items.length,0);
    const replay=await oldFetch(base+'/ai-chat',{method:'POST',headers,body:JSON.stringify(body)});
    assert.equal(replay.status,200);assert.equal(putCount,1);assert.equal(modelCalls,1);
    // Non-canary user still gets durable projectless history and DB-backed download.
    const otherMessage=randomUUID();
    const otherHeaders={'Content-Type':'application/json','x-test-actor':other.id};
    const dbPost=await oldFetch(base+'/ai-chat',{method:'POST',headers:otherHeaders,body:JSON.stringify({...body,clientRequestId:otherMessage})});
    assert.equal(dbPost.status,200,await dbPost.text());
    const dbUpload=await prisma.aiConversationAttachment.findFirstOrThrow({where:{userId:other.id,messageId:otherMessage}});
    assert.equal(dbUpload.objectKey,null);assert.equal(dbUpload.contentBase64,'YWJj');
    assert.equal(putCount,1);
    const dbDownload=await oldFetch(base+'/ai-chat/uploaded-attachments/'+otherMessage+'/0/download',{headers:otherHeaders});
    assert.equal(dbDownload.status,200);assert.equal(await dbDownload.text(),'abc');
    await prisma.user.delete({where:{id:owner.id}});
    await drainPersonalTaskCleanup();
    assert.equal(objects.size,0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    aiAssistantService.askAiChat=oldAsk;
    globalThis.fetch=oldFetch;
    await prisma.user.deleteMany({where:{id:{in:[owner.id,other.id]}}});
    await prisma.personalTaskObjectReservation.deleteMany({where:{userId:owner.id}});
    for(const [key,value] of Object.entries(oldEnv)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  }
});
