import type { Prisma } from '@prisma/client';
import { isGuestAccount, type GuestIdentity } from './guest-account.js';

export const MIB = 1024 * 1024;
export const DEFAULT_STORAGE_LIMITS = { guest: 5, free: 50, start: 100, pro: 200, max: 400 } as const;
export type StoragePlan = keyof typeof DEFAULT_STORAGE_LIMITS;
export type StorageLimits = Record<StoragePlan, number>;
type PolicyDb = Pick<Prisma.TransactionClient, 'personalStoragePolicy'>;
export const STORAGE_POLICY_ID = 'personal-v1';
export type StorageIdentity = GuestIdentity & {
  subscriptionPlan?: string | null; subscriptionExpiresAt?: Date | null;
  trialCreditsPendingEmailVerification?: boolean; emailVerifiedAt?: Date | null;
};
export function storagePlan(user: StorageIdentity, now = new Date()): StoragePlan {
  if (isGuestAccount(user) || (user.trialCreditsPendingEmailVerification && !user.emailVerifiedAt && !user.yandexSub && !user.vkSub)) return 'guest';
  return user.subscriptionExpiresAt && user.subscriptionExpiresAt > now &&
    (user.subscriptionPlan === 'start' || user.subscriptionPlan === 'pro' || user.subscriptionPlan === 'max') ? user.subscriptionPlan : 'free';
}
export async function readStoragePolicy(db: PolicyDb) {
  const row = await db.personalStoragePolicy.findUnique({where:{id:STORAGE_POLICY_ID}});
  return { limits: row ? { guest:row.guestMiB, free:row.freeMiB, start:row.startMiB, pro:row.proMiB, max:row.maxMiB } : {...DEFAULT_STORAGE_LIMITS},
    capacityBytes: row?.capacityBytes == null ? null : Number(row.capacityBytes) };
}
export function validateStoragePolicy(input: unknown) {
  if (!input || typeof input !== 'object') throw new TypeError('Укажите лимиты хранилища.');
  const {limits,capacityBytes} = input as {limits?: Partial<StorageLimits>;capacityBytes?: number|null};
  const keys = Object.keys(DEFAULT_STORAGE_LIMITS) as StoragePlan[];
  if (!limits || keys.some(k => !Number.isSafeInteger(limits[k]) || limits[k]! < 1 || limits[k]! > 1048576) ||
      keys.some((k,i)=>i>0 && limits[k]! < limits[keys[i-1]]!))
    throw new TypeError('Лимиты должны быть целыми положительными числами и возрастать по тарифам.');
  if (capacityBytes !== null && (!Number.isSafeInteger(capacityBytes) || capacityBytes! < 1)) throw new TypeError('Некорректная ёмкость S3.');
  return {guestMiB:limits.guest!,freeMiB:limits.free!,startMiB:limits.start!,proMiB:limits.pro!,maxMiB:limits.max!,capacityBytes:capacityBytes===null?null:BigInt(capacityBytes!)};
}
