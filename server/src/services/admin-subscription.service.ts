import { enqueueSubscriptionWelcome } from './subscription-welcome.service.js';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { getSubscriptionPlanByKey, subscriptionEndDate } from '../config/subscription-plans.js';
import { currentAiCreditsPeriod } from './ai-credit-wallet.service.js';
import { isGuestAccount } from '../lib/guest-account.js';

export class AdminSubscriptionError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

const walletSelect = {
  id: true, subscriptionPlan: true, subscriptionExpiresAt: true, aiCreditsPeriod: true, subscriptionAllowanceMilli: true,
  aiCredits: true, aiIncludedCreditsMilli: true, aiBonusCreditsMilli: true, aiPurchasedCreditsMilli: true,
  deviceId: true, username: true, passwordHash: true, googleSub: true, email: true, telegramChatId: true
} satisfies Prisma.UserSelect;
type Wallet = Prisma.UserGetPayload<{ select: typeof walletSelect }>;

function snapshot(user: Wallet) {
  return {
    id: user.id, subscriptionPlan: user.subscriptionPlan, subscriptionExpiresAt: user.subscriptionExpiresAt,
    aiCreditsPeriod: user.aiCreditsPeriod, aiCredits: user.aiCredits, subscriptionAllowanceMilli:user.subscriptionAllowanceMilli,
    aiIncludedCreditsMilli: user.aiIncludedCreditsMilli, aiBonusCreditsMilli: user.aiBonusCreditsMilli,
    aiPurchasedCreditsMilli: user.aiPurchasedCreditsMilli, isGuest: isGuestAccount(user)
  };
}

export type AdminSubscriptionInput = {
  userId: string; subscriptionPlan: string; requestId: string; expectedPeriod: string;
  expectedPlan: string; expectedExpiresAt: string | null; reason: string;
};

export async function setAdminSubscription(input: AdminSubscriptionInput, db: Pick<typeof prisma, '$transaction'> = prisma, clock = () => new Date()) {
  const plan = getSubscriptionPlanByKey(input.subscriptionPlan);
  if (!plan && input.subscriptionPlan !== 'free') throw new AdminSubscriptionError(400, 'Неизвестный тариф');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId) ||
      typeof input.expectedPeriod !== 'string' || typeof input.expectedPlan !== 'string' ||
      !(input.expectedExpiresAt === null || typeof input.expectedExpiresAt === 'string') ||
      typeof input.reason !== 'string' || input.reason.length > 500) {
    throw new AdminSubscriptionError(400, 'Некорректные параметры изменения подписки');
  }
  return db.$transaction(async tx => {
    // Same row lock as payment checkout, activation, debit and refund.
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id" = ${input.userId} FOR UPDATE`);
    const user = await tx.user.findUnique({ where: { id: input.userId }, select: walletSelect });
    if (!user) throw new AdminSubscriptionError(404, 'Пользователь не найден');
    const replay = await tx.adminSubscriptionChange.findUnique({ where: { id: input.requestId } });
    if (replay) {
      if (replay.userId !== user.id || replay.nextPlan !== input.subscriptionPlan)
        throw new AdminSubscriptionError(409, 'Идентификатор операции уже использован');
      return { user: snapshot(user), changed: false, replay: true };
    }
    if (user.aiCreditsPeriod !== input.expectedPeriod || user.subscriptionPlan !== input.expectedPlan ||
        (user.subscriptionExpiresAt?.toISOString() ?? null) !== input.expectedExpiresAt) {
      throw new AdminSubscriptionError(409, 'Подписка изменилась. Обновите список пользователей перед повторной операцией.');
    }
    if (plan && isGuestAccount(user)) throw new AdminSubscriptionError(403, 'Сначала пользователь должен зарегистрироваться');
    const now = clock();
    const active = Boolean(user.subscriptionExpiresAt && user.subscriptionExpiresAt > now);
    const unchanged = user.subscriptionPlan === input.subscriptionPlan &&
      (plan ? active : !user.subscriptionExpiresAt && user.aiIncludedCreditsMilli === 0);
    let updated = user;
    if (!unchanged) {
      const pending = await tx.subscriptionPurchase.findFirst({ where: {
        userId: user.id, status: { in: ['created', 'pending', 'create_failed'] }
      }, select: { id: true } });
      if (pending) throw new AdminSubscriptionError(409, 'Есть незавершённая оплата подписки. Дождитесь подтверждения или отмены платежа.');
      const included = plan ? plan.creditsAmount * 1000 : 0;
      updated = await tx.user.update({
        where: { id: user.id }, select: walletSelect,
        data: {
          subscriptionPlan: input.subscriptionPlan,
          subscriptionExpiresAt: plan ? subscriptionEndDate(now) : null,
          aiCreditsPeriod: plan ? `admin-subscription:${input.requestId}` : `free:${currentAiCreditsPeriod(now)}:${input.requestId}`,
          aiIncludedCreditsMilli: included,
          subscriptionAllowanceMilli: included,
          aiCredits: Math.floor((included + user.aiBonusCreditsMilli + user.aiPurchasedCreditsMilli) / 1000)
        }
      });
    }
    if (!unchanged && plan) await enqueueSubscriptionWelcome(tx, user.id, plan.key, `admin:${input.requestId}`);
    await tx.adminSubscriptionChange.create({ data: {
      id: input.requestId, userId: user.id,
      action: unchanged ? 'noop' : !plan ? 'cancel' : active ? 'replace' : 'grant',
      previousPlan: user.subscriptionPlan, nextPlan: updated.subscriptionPlan,
      previousExpiresAt: user.subscriptionExpiresAt, nextExpiresAt: updated.subscriptionExpiresAt,
      previousIncludedMilli: user.aiIncludedCreditsMilli, nextIncludedMilli: updated.aiIncludedCreditsMilli,
      previousPeriod: user.aiCreditsPeriod, nextPeriod: updated.aiCreditsPeriod,
      reason: input.reason.trim(), createdAt: now
    } });
    return { user: snapshot(updated), changed: !unchanged, replay: false };
  });
}

/** Adjust only the active prepaid term. Preserve charged usage, reservations, expiry and paid/bonus balances. */
export async function setAdminSubscriptionAllowance(input:{userId:string;credits:unknown;expectedPeriod:unknown;expectedAllowanceMilli:unknown;requestId:string;reason:unknown}){
  if(typeof input.credits!=='number'||!Number.isInteger(input.credits)||input.credits<1||input.credits>1000000||typeof input.expectedPeriod!=='string'||typeof input.expectedAllowanceMilli!=='number'||!Number.isInteger(input.expectedAllowanceMilli)||typeof input.reason!=='string'||input.reason.length>500||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId))throw new AdminSubscriptionError(400,'Некорректный лимит или параметры операции');
  const nextAllowance=input.credits*1000;
  return prisma.$transaction(async tx=>{
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id"=${input.userId} FOR UPDATE`);
    const user=await tx.user.findUnique({where:{id:input.userId},select:walletSelect});
    if(!user)throw new AdminSubscriptionError(404,'Пользователь не найден');
    const replay=await tx.adminSubscriptionChange.findUnique({where:{id:input.requestId}});
    if(replay){if(replay.userId!==user.id||replay.action!=='limit')throw new AdminSubscriptionError(409,'Идентификатор уже использован');return {user:snapshot(user),changed:false,replay:true};}
    const plan=getSubscriptionPlanByKey(user.subscriptionPlan);
    if(!plan||!user.subscriptionExpiresAt||user.subscriptionExpiresAt<=new Date()||isGuestAccount(user))throw new AdminSubscriptionError(409,'Требуется активная подписка');
    if(user.aiCreditsPeriod!==input.expectedPeriod||user.subscriptionAllowanceMilli!==input.expectedAllowanceMilli)throw new AdminSubscriptionError(409,'Лимит изменился. Обновите список пользователей.');
    const previous=user.subscriptionAllowanceMilli||plan.creditsAmount*1000;
    const spent=Math.max(0,previous-user.aiIncludedCreditsMilli);
    if(nextAllowance<spent)throw new AdminSubscriptionError(409,'Новый лимит меньше уже использованной и зарезервированной суммы');
    const remaining=nextAllowance-spent;
    const updated=await tx.user.update({where:{id:user.id},select:walletSelect,data:{subscriptionAllowanceMilli:nextAllowance,aiIncludedCreditsMilli:remaining,aiCredits:Math.floor((remaining+user.aiBonusCreditsMilli+user.aiPurchasedCreditsMilli)/1000)}});
    await tx.adminSubscriptionChange.create({data:{id:input.requestId,userId:user.id,action:'limit',previousPlan:user.subscriptionPlan,nextPlan:user.subscriptionPlan,previousExpiresAt:user.subscriptionExpiresAt,nextExpiresAt:user.subscriptionExpiresAt,previousIncludedMilli:user.aiIncludedCreditsMilli,nextIncludedMilli:remaining,previousPeriod:user.aiCreditsPeriod,nextPeriod:user.aiCreditsPeriod,reason:('Лимит '+previous/1000+' → '+nextAllowance/1000+'. '+String(input.reason)).slice(0,500)}});
    return {user:snapshot(updated),changed:previous!==nextAllowance,replay:false};
  });
}

/** Reset only today's settled usage counter. Open reservations and the weekly
 * and monthly allowance remain charged. Use the same wallet lock as spending. */
export async function resetAdminDailySubscriptionLimit(input:{userId:string;expectedPeriod:unknown;requestId:string;reason:unknown}){
 if(typeof input.expectedPeriod!=='string'||typeof input.reason!=='string'||input.reason.length>500||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId))throw new AdminSubscriptionError(400,'Некорректные параметры сброса');
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "User" WHERE "id"=${input.userId} FOR UPDATE`);
  const user=await tx.user.findUnique({where:{id:input.userId},select:walletSelect});
  if(!user)throw new AdminSubscriptionError(404,'Пользователь не найден');
  const replay=await tx.adminSubscriptionChange.findUnique({where:{id:input.requestId}});
  if(replay){if(replay.userId!==user.id||replay.action!=='daily-reset')throw new AdminSubscriptionError(409,'Идентификатор уже использован');return {user:snapshot(user),changed:false,replay:true};}
  const now=new Date();
  if(!getSubscriptionPlanByKey(user.subscriptionPlan)||!user.subscriptionExpiresAt||user.subscriptionExpiresAt<=now||isGuestAccount(user))throw new AdminSubscriptionError(409,'Требуется активная подписка');
  if(user.aiCreditsPeriod!==input.expectedPeriod)throw new AdminSubscriptionError(409,'Подписка изменилась. Обновите список пользователей.');
  await tx.user.update({where:{id:user.id},data:{subscriptionDailyResetAt:now}});
  await tx.adminSubscriptionChange.create({data:{id:input.requestId,userId:user.id,action:'daily-reset',previousPlan:user.subscriptionPlan,nextPlan:user.subscriptionPlan,previousExpiresAt:user.subscriptionExpiresAt,nextExpiresAt:user.subscriptionExpiresAt,previousIncludedMilli:user.aiIncludedCreditsMilli,nextIncludedMilli:user.aiIncludedCreditsMilli,previousPeriod:user.aiCreditsPeriod,nextPeriod:user.aiCreditsPeriod,reason:('Сброс дневного лимита. '+String(input.reason)).slice(0,500)}});
  return {user:snapshot(user),changed:true,replay:false};
 });
}
