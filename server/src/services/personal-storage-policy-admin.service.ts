import { prisma } from '../db/prisma.js';
import { readStoragePolicy, validateStoragePolicy, STORAGE_POLICY_ID, DEFAULT_STORAGE_LIMITS, MIB, type StoragePlan } from '../lib/personal-storage-policy.js';
import { sharedStorageCapacity } from '../lib/shared-storage-capacity.js';

export async function getStoragePolicyAdmin() {
  const [policy,rows] = await prisma.$transaction(async tx=>Promise.all([
    readStoragePolicy(tx),
    tx.$queryRaw<{plan:StoragePlan;accounts:bigint;usedBytes:bigint;activeAccounts:bigint}[]>`
      WITH usage AS (
        SELECT "userId",SUM(bytes)::bigint AS bytes FROM (
          SELECT "userId",SUM(size)::bigint AS bytes FROM "TaskAttachment" GROUP BY "userId"
          UNION ALL SELECT "userId",SUM(size)::bigint FROM "AiConversationAttachment" GROUP BY "userId"
          UNION ALL SELECT "userId",SUM(size)::bigint FROM "AiGeneratedDocument" GROUP BY "userId"
        ) f GROUP BY "userId"
      ), accounts AS (
        SELECT CASE WHEN (u."deviceId" IS NOT NULL AND u.username IS NULL AND u."passwordHash" IS NULL AND u.email IS NULL AND u."googleSub" IS NULL AND u."telegramChatId" IS NULL AND u."yandexSub" IS NULL AND u."vkSub" IS NULL)
          OR (u."trialCreditsPendingEmailVerification" AND u."emailVerifiedAt" IS NULL AND u."yandexSub" IS NULL AND u."vkSub" IS NULL) THEN 'guest'
          WHEN u."subscriptionExpiresAt">NOW() AND u."subscriptionPlan" IN ('start','pro','max') THEN u."subscriptionPlan" ELSE 'free' END AS plan,
          COALESCE(usage.bytes,0) AS bytes FROM "User" u LEFT JOIN usage ON usage."userId"=u.id
      )
      SELECT plan,COUNT(*) AS accounts,COALESCE(SUM(bytes),0)::bigint AS "usedBytes",COUNT(*) FILTER (WHERE bytes>0) AS "activeAccounts" FROM accounts GROUP BY plan
    `
  ]),{isolationLevel:'RepeatableRead'});
  return {...policy,effectiveCapacityBytes:policy.capacityBytes??sharedStorageCapacity(),plans:(Object.keys(DEFAULT_STORAGE_LIMITS) as StoragePlan[]).map(plan=>{
    const row=rows.find(r=>r.plan===plan);
    const accounts=Number(row?.accounts??0n),usedBytes=Number(row?.usedBytes??0n);
    return {plan,accounts,usedBytes,activeAccounts:Number(row?.activeAccounts??0n),potentialBytes:accounts*policy.limits[plan]*MIB};
  })};
}
export async function updateStoragePolicyAdmin(input:unknown) {
  const data=validateStoragePolicy(input);
  await prisma.personalStoragePolicy.upsert({where:{id:STORAGE_POLICY_ID},create:{id:STORAGE_POLICY_ID,...data},update:data});
  return getStoragePolicyAdmin();
}
