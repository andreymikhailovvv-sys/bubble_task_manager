import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { STORAGE_KINDS, type StorageKind } from './personal-storage-quota.service.js';

type FileRow = {id:string;kind:StorageKind;name:string;mimeType:string;size:number;createdAt:Date;taskId:string|null;taskTitle:string|null;projectId:string|null;chatId:string|null;messageId:string|null;ordinal:number|null};
function parseKind(value:unknown):StorageKind|'all' {
  if(value==='all'||STORAGE_KINDS.includes(value as StorageKind))return value as StorageKind|'all';
  throw new TypeError('Неизвестная категория файла.');
}
export async function listPersonalFiles(userId:string,input:{kind?:unknown;kinds?:unknown;search?:unknown;sort?:unknown;offset?:unknown}) {
  const kind=parseKind(input.kind??'all');
  const kinds=input.kinds===undefined?(kind==='all'?[...STORAGE_KINDS]:[kind]):typeof input.kinds==='string'?input.kinds.split(',').map(parseKind):[];
  if(!kinds.length||kinds.length>STORAGE_KINDS.length||kinds.some(k=>k==='all'))throw new TypeError('Неизвестная категория файла.');
  const search=typeof input.search==='string'?input.search.trim().slice(0,180):'';
  const offset=Number(input.offset??0);
  if(!Number.isSafeInteger(offset)||offset<0||offset>1000000)throw new TypeError('Некорректная страница.');
  const order=input.sort==='size'?Prisma.sql`"size" DESC, "createdAt" DESC, id DESC`:input.sort==='oldest'?Prisma.sql`"createdAt" ASC, id ASC`:Prisma.sql`"createdAt" DESC, id DESC`;
  const rows=await prisma.$queryRaw<FileRow[]>`
    SELECT * FROM (
      SELECT a.id, 'task' AS kind,a.name,a."mimeType",a.size,a."createdAt",a."taskId",t.title AS "taskTitle",NULL::text AS "projectId",NULL::text AS "chatId",NULL::text AS "messageId",NULL::integer AS ordinal
      FROM "TaskAttachment" a LEFT JOIN "Task" t ON a."taskId"=t.id WHERE a."userId"=${userId}
      UNION ALL
      SELECT a.id,'chat',a."fileName",a."mimeType",a.size,a."createdAt",a."taskId",t.title,a."projectId",a."chatId",a."messageId",a.ordinal
      FROM "AiConversationAttachment" a LEFT JOIN "Task" t ON a."taskId"=t.id WHERE a."userId"=${userId}
      UNION ALL
      SELECT a.id,CASE WHEN a."mimeType" LIKE 'image/%' THEN 'image' ELSE 'document' END,a."fileName",a."mimeType",a.size,a."createdAt",a."taskId",t.title,NULL,NULL,NULL,NULL
      FROM "AiGeneratedDocument" a LEFT JOIN "Task" t ON a."taskId"=t.id WHERE a."userId"=${userId}
    ) files
    WHERE kind IN (${Prisma.join(kinds)}) AND (strpos(lower(name),lower(${search}))>0 OR strpos(lower(COALESCE("taskTitle",'')),lower(${search}))>0 OR ${search}='')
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
