import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { STORAGE_KINDS, type StorageKind } from './personal-storage-quota.service.js';

export const MANAGER_CATEGORIES=['task','chat','ai','deleted'] as const;
type ManagerCategory=typeof MANAGER_CATEGORIES[number];
type FileRow = {category:ManagerCategory;id:string;kind:StorageKind;name:string;mimeType:string;size:number;createdAt:Date;taskId:string|null;taskTitle:string|null;projectId:string|null;chatId:string|null;messageId:string|null;ordinal:number|null};
function parseKind(value:unknown):StorageKind|'all' {
  if(value==='all'||STORAGE_KINDS.includes(value as StorageKind))return value as StorageKind|'all';
  throw new TypeError('Неизвестная категория файла.');
}

// Classify only in the file manager, not on the hot path for quota checks.
// Owner-scoped, bounded to this account's persisted project snapshot.
function managerFiles(userId:string) {
  return Prisma.sql`WITH projects AS (
    SELECT p.value AS project
    FROM "User" u CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(u."aiChatProjects")='array' THEN u."aiChatProjects" ELSE '[]'::jsonb END
    ) p WHERE u.id=${userId}
  ), chats AS (
    SELECT project->>'id' AS project_id, c.value AS chat
    FROM projects CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(project->'chats')='array' THEN project->'chats' ELSE '[]'::jsonb END
    ) c
  ), project_documents AS (
    SELECT DISTINCT m.value->'generatedDocument'->>'id' AS id
    FROM chats CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(chat->'messages')='array' THEN chat->'messages' ELSE '[]'::jsonb END
    ) m WHERE m.value->'generatedDocument'->>'id' IS NOT NULL
  ),
    raw_files AS (
      SELECT a.id, 'task' AS kind,a.name,a."mimeType",a.size,a."createdAt",a."taskId",t.title AS "taskTitle",NULL::text AS "projectId",NULL::text AS "chatId",NULL::text AS "messageId",NULL::integer AS ordinal
      FROM "TaskAttachment" a LEFT JOIN "Task" t ON a."taskId"=t.id WHERE a."userId"=${userId}
      UNION ALL
      SELECT a.id,'chat',a."fileName",a."mimeType",a.size,a."createdAt",a."taskId",t.title,a."projectId",a."chatId",a."messageId",a.ordinal
      FROM "AiConversationAttachment" a LEFT JOIN "Task" t ON a."taskId"=t.id WHERE a."userId"=${userId}
      UNION ALL
      SELECT a.id,CASE WHEN a."mimeType" LIKE 'image/%' THEN 'image' ELSE 'document' END,a."fileName",a."mimeType",a.size,a."createdAt",a."taskId",t.title,NULL,NULL,NULL,NULL
      FROM "AiGeneratedDocument" a LEFT JOIN "Task" t ON a."taskId"=t.id WHERE a."userId"=${userId}
    ),
    files AS (
      SELECT f.*, CASE
        WHEN f.kind='task' THEN 'task'
        WHEN f."taskId" IS NOT NULL THEN CASE WHEN f."taskTitle" IS NULL THEN 'deleted'
          WHEN f.kind='chat' AND EXISTS (SELECT 1 FROM "TaskAiMessage" m WHERE m."taskId"=f."taskId" AND m.id=f."messageId") THEN 'chat'
          WHEN f.kind<>'chat' AND EXISTS (SELECT 1 FROM "TaskAiMessage" m WHERE m."taskId"=f."taskId" AND m."generatedDocumentId"=f.id) THEN 'ai'
          ELSE 'deleted' END
        WHEN f.kind='chat' THEN CASE
          WHEN f."chatId" IS NOT NULL AND f."chatId"<>'quick-ai-requests'
            THEN CASE WHEN EXISTS (SELECT 1 FROM chats c WHERE c.project_id=f."projectId" AND c.chat->>'id'=f."chatId") THEN 'chat' ELSE 'deleted' END
          WHEN EXISTS (SELECT 1 FROM "GeneralAiMessage" m WHERE m."userId"=${userId} AND m.id=f."messageId") THEN 'chat'
          ELSE 'deleted' END
        WHEN EXISTS (SELECT 1 FROM "GeneralAiMessage" m WHERE m."userId"=${userId} AND m."generatedDocument"->>'id'=f.id)
          OR EXISTS (SELECT 1 FROM project_documents d WHERE d.id=f.id) THEN 'ai'
        ELSE 'deleted' END AS category
      FROM raw_files f
    )`;
}
export async function getManagerStorageCategories(userId:string){
  const rows=await prisma.$queryRaw<{kind:ManagerCategory;bytes:bigint;count:bigint}[]>`
    ${managerFiles(userId)} SELECT category AS kind, COALESCE(SUM(size),0)::bigint AS bytes, COUNT(*) AS count FROM files GROUP BY category
  `;
  return MANAGER_CATEGORIES.map(kind=>{const row=rows.find(r=>r.kind===kind);return {kind,usedBytes:Number(row?.bytes??0n),count:Number(row?.count??0n)};});
}

export async function listPersonalFiles(userId:string,input:{kind?:unknown;kinds?:unknown;categories?:unknown;search?:unknown;sort?:unknown;offset?:unknown}) {
  const kind=parseKind(input.kind??'all');
  const kinds=input.kinds===undefined?(kind==='all'?[...STORAGE_KINDS]:[kind]):typeof input.kinds==='string'?input.kinds.split(',').map(parseKind):[];
  if(!kinds.length||kinds.length>STORAGE_KINDS.length||kinds.some(k=>k==='all'))throw new TypeError('Неизвестная категория файла.');
  const categories=input.categories===undefined?[...MANAGER_CATEGORIES]:typeof input.categories==='string'?input.categories.split(','):[];
  if(!categories.length||categories.length>MANAGER_CATEGORIES.length||categories.some(c=>!MANAGER_CATEGORIES.includes(c as ManagerCategory)))throw new TypeError('Неизвестная категория файла.');
  const search=typeof input.search==='string'?input.search.trim().slice(0,180):'';
  const offset=Number(input.offset??0);
  if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)throw new TypeError('Некорректная страница.');
  const order=input.sort==='size'?Prisma.sql`"size" DESC, "createdAt" DESC, id DESC`:input.sort==='oldest'?Prisma.sql`"createdAt" ASC, id ASC`:Prisma.sql`"createdAt" DESC, id DESC`;
  const rows=await prisma.$queryRaw<FileRow[]>`
    ${managerFiles(userId)} SELECT * FROM files
    WHERE kind IN (${Prisma.join(kinds)}) AND category IN (${Prisma.join(categories)}) AND (strpos(lower(name),lower(${search}))>0 OR strpos(lower(COALESCE("taskTitle",'')),lower(${search}))>0 OR ${search}='')
    ORDER BY ${order} LIMIT 51 OFFSET ${offset}
  `;
  return {files:rows.slice(0,50),nextOffset:rows.length>50?offset+50:null};
}
// Existing task-only delete API remains unchanged for older clients. This
// explicit endpoint deletes only current-account file rows; S3 triggers enqueue cleanup.
export async function deletePersonalFiles(userId:string,input:unknown) {
  if(!input||typeof input!=='object')throw new TypeError('Выберите файлы.');
  const body=input as {kind?:unknown;all?:unknown;ids?:unknown};
  const kind=parseKind(body.kind);
  let ids:string[]|undefined;
  if(body.all===true) {
    if(body.ids!==undefined)throw new TypeError('Укажите один способ удаления.');
  } else {
    if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>100||body.ids.some(id=>typeof id!=='string'||!id||id.length>128))throw new TypeError('Выберите до 100 файлов.');
    ids=[...new Set(body.ids as string[])];
  }
  const where={userId,...(ids?{id:{in:ids}}:{})};
  return prisma.$transaction(async tx=>{
    let deletedCount=0;
    if(kind==='all'||kind==='task')deletedCount+=(await tx.taskAttachment.deleteMany({where})).count;
    if(kind==='all'||kind==='chat')deletedCount+=(await tx.aiConversationAttachment.deleteMany({where})).count;
    if(kind==='all'||kind==='image'||kind==='document')deletedCount+=(await tx.aiGeneratedDocument.deleteMany({where:{...where,...(kind==='image'?{mimeType:{startsWith:'image/'}}:kind==='document'?{NOT:{mimeType:{startsWith:'image/'}}}:{})}})).count;
    return {ok:true,deletedCount};
  });
}

// Read a bounded excerpt for an old quick-chat file; the file and anchor
// must belong to this account. No history is updated or supplied to the model.
export async function getPersonalQuickFileContext(userId:string,kindValue:unknown,id:string) {
  const kind=parseKind(kindValue);
  if(!id||id.length>128||kind==='all'||kind==='task')throw new TypeError('Неизвестный файл.');
  let messageId:string|undefined;
  if(kind==='chat'){
    const file=await prisma.aiConversationAttachment.findFirst({where:{id,userId,taskId:null,OR:[{chatId:null},{chatId:'quick-ai-requests'}]},select:{messageId:true}});
    if(!file)return {messages:[]};
    messageId=file.messageId;
  }else{
    const file=await prisma.aiGeneratedDocument.findFirst({where:{id,userId,taskId:null},select:{id:true}});
    if(!file)return {messages:[]};
  }
  const anchor=await prisma.generalAiMessage.findFirst({
    where:{userId,...(messageId?{id:messageId}:{generatedDocument:{path:['id'],equals:id}})},
    select:{id:true,createdAt:true}
  });
  if(!anchor)return {messages:[]};
  const select={id:true,role:true,content:true,createdAt:true,generatedDocument:true} as const;
  const [before,after]=await Promise.all([
    prisma.generalAiMessage.findMany({where:{userId},cursor:{id:anchor.id},orderBy:[{createdAt:'desc'},{id:'desc'}],take:25,select}),
    prisma.generalAiMessage.findMany({where:{userId},cursor:{id:anchor.id},orderBy:[{createdAt:'asc'},{id:'asc'}],skip:1,take:25,select})
  ]);
  return {messages:[...before.reverse(),...after]};
}
