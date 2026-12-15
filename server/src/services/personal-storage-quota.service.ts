import type { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { MIB, readStoragePolicy, storagePlan, type StoragePlan } from '../lib/personal-storage-policy.js';

type Db = Prisma.TransactionClient;
export const STORAGE_KINDS = ['task','chat','image','document'] as const;
export type StorageKind = typeof STORAGE_KINDS[number];
type UsageRow = {kind:StorageKind;bytes:bigint;count:bigint};
export class TaskAttachmentQuotaError extends Error {
  readonly code: 'ATTACHMENT_STORAGE_LIMIT' | 'GUEST_ATTACHMENT_STORAGE_LIMIT';
  constructor(readonly usedBytes:number, readonly limitBytes:number, readonly plan:StoragePlan='free') {
    super(plan==='guest' ? 'Лимит вложений пробного режима достигнут. Войдите или зарегистрируйтесь, чтобы продолжить.' : 'Недостаточно места для вложения. Освободите место в настройках или измените тариф.');
    this.name='TaskAttachmentQuotaError';
    this.code=plan==='guest'?'GUEST_ATTACHMENT_STORAGE_LIMIT':'ATTACHMENT_STORAGE_LIMIT';
  }
}
export const isQuotaError = (error:unknown):error is TaskAttachmentQuotaError => error instanceof TaskAttachmentQuotaError;

export async function personalStorageUsage(db:Db,userId:string) {
  const [user,policy,rows] = await Promise.all([
    db.user.findUniqueOrThrow({where:{id:userId},select:{deviceId:true,username:true,passwordHash:true,googleSub:true,yandexSub:true,vkSub:true,email:true,telegramChatId:true,trialCreditsPendingEmailVerification:true,emailVerifiedAt:true,subscriptionPlan:true,subscriptionExpiresAt:true}}),
    readStoragePolicy(db),
    db.$queryRaw<UsageRow[]>`
      SELECT 'task' AS kind, COALESCE(SUM("size"),0)::bigint AS bytes, COUNT(*) AS count FROM "TaskAttachment" WHERE "userId"=${userId}
      UNION ALL SELECT 'chat',COALESCE(SUM("size"),0)::bigint,COUNT(*) FROM "AiConversationAttachment" WHERE "userId"=${userId}
      UNION ALL SELECT CASE WHEN "mimeType" LIKE 'image/%' THEN 'image' ELSE 'document' END,COALESCE(SUM("size"),0)::bigint,COUNT(*) FROM "AiGeneratedDocument" WHERE "userId"=${userId} GROUP BY 1
    `
  ]);
  const plan=storagePlan(user);
  const categories=STORAGE_KINDS.map(kind=>{const row=rows.find(r=>r.kind===kind);return {kind,usedBytes:Number(row?.bytes??0n),count:Number(row?.count??0n)};});
  const usedBytes=categories.reduce((n,row)=>n+row.usedBytes,0);
  const count=categories.reduce((n,row)=>n+row.count,0);
  const limitBytes=policy.limits[plan]*MIB;
  return {usedBytes,count,limitBytes,overLimit:usedBytes>limitBytes,plan,categories};
}
export function getPersonalStorageUsage(userId:string) {
  return prisma.$transaction(tx=>personalStorageUsage(tx,userId),{isolationLevel:'RepeatableRead'});
}
// Include all outstanding user uploads, not migration copies or deferred deletions.
// Called in SERIALIZABLE transactions on every writing path, including legacy DB mode.
export async function checkPersonalQuota(tx:Db,userId:string,size:number,ownReservationBytes=0) {
  const usage=await personalStorageUsage(tx,userId);
  const pending=await tx.personalTaskObjectReservation.aggregate({where:{userId,state:'PENDING',purpose:'upload'},_sum:{size:true}});
  const usedBytes=usage.usedBytes+(pending._sum.size??0)-ownReservationBytes;
  if (size>0 && usedBytes+size>usage.limitBytes) throw new TaskAttachmentQuotaError(usedBytes,usage.limitBytes,usage.plan);
  return usage;
}
export async function notifyStorageCrossing(tx:Db,userId:string,usage:Awaited<ReturnType<typeof personalStorageUsage>>,size:number) {
  if(size<=0 || usage.plan==='guest')return;
  const crossed=[80,90,100].filter(n=>usage.usedBytes*100<usage.limitBytes*n && (usage.usedBytes+size)*100>=usage.limitBytes*n);
  // One notification for the highest newly crossed level, deduplicated daily.
  const level=crossed[crossed.length-1];
  if(!level)return;
  const eventKey='personal-storage:'+userId+':'+level+':'+new Date().toISOString().slice(0,10);
  const content=level===100?'Хранилище вложений заполнено. Освободите место в настройках или измените тариф.':`Хранилище вложений заполнено на ${level}% или больше. Проверьте файлы в настройках.`;
  await tx.systemNotification.upsert({where:{eventKey},update:{},create:{userId,eventKey,content}});
}
