import type { Prisma } from '@prisma/client';
import { getSubscriptionPlanByKey } from '../config/subscription-plans.js';

type SubscriptionWallet = {
  id: string;
  subscriptionPlan?: string;
  subscriptionExpiresAt?: Date | null;
  aiCreditsPeriod?: string;
  aiIncludedCreditsMilli?: number;
  subscriptionAllowanceMilli?: number;
  subscriptionDailyResetAt?: Date | null;
};

export function subscriptionWindowBounds(now: Date) {
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const weekStart = new Date(dayStart);
  weekStart.setUTCDate(weekStart.getUTCDate() - (weekStart.getUTCDay() + 6) % 7);
  const dayEnd = new Date(dayStart);
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);
  const weekEnd = new Date(weekStart);
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
  return { dayStart, weekStart, dayEnd, weekEnd };
}

export async function getSubscriptionWindowLimits(
  db: Pick<Prisma.TransactionClient, 'aiCreditReservationRecord'>,
  wallet: SubscriptionWallet, now = new Date()
) {
  const plan = getSubscriptionPlanByKey(wallet.subscriptionPlan ?? '');
  if (!plan || !wallet.subscriptionExpiresAt || wallet.subscriptionExpiresAt <= now || !wallet.aiCreditsPeriod) return null;
  const { dayStart, weekStart, dayEnd, weekEnd } = subscriptionWindowBounds(now);
  const records = await db.aiCreditReservationRecord.findMany({
    where: { userId: wallet.id, period: wallet.aiCreditsPeriod, createdAt: { gte: weekStart }, status: { in: ['RESERVED', 'SETTLED'] } },
    select: { createdAt: true, status: true, includedMilli: true, chargedMilli: true }
  });
  const dailyUsageStart=wallet.subscriptionDailyResetAt&&wallet.subscriptionDailyResetAt>dayStart&&wallet.subscriptionDailyResetAt<=now?wallet.subscriptionDailyResetAt:dayStart;
  let dailyUsed = 0, weeklyUsed = 0, dailyReserved = 0, weeklyReserved = 0;
  for (const record of records) {
    if (record.status === 'RESERVED') {
      weeklyReserved += record.includedMilli;
      if (record.createdAt >= dayStart) dailyReserved += record.includedMilli;
    } else {
      const used = Math.min(record.includedMilli, record.chargedMilli);
      weeklyUsed += used;
      if (record.createdAt >= dailyUsageStart) dailyUsed += used;
    }
  }
  const allowance = wallet.subscriptionAllowanceMilli || plan.creditsAmount * 1000;
  const weeklyCap = Math.floor(allowance / 4);
  const dailyCap = Math.floor(allowance / 20);
  const monthlyRemaining = Math.max(0, wallet.aiIncludedCreditsMilli ?? 0);
  const weeklyOwnRemaining = Math.max(0, weeklyCap - weeklyUsed - weeklyReserved);
  const dailyOwnRemaining = Math.max(0, dailyCap - dailyUsed - dailyReserved);
  const weeklyRemaining = Math.min(weeklyOwnRemaining, monthlyRemaining);
  const dailyRemaining = Math.min(dailyOwnRemaining, weeklyRemaining);
  const window = (capMilli: number, remainingMilli: number, usedMilli: number, reservedMilli: number, ownRemainingMilli: number, resetsAt: Date) => ({
    capMilli, remainingMilli, remainingPercent: Math.ceil(remainingMilli * 100 / capMilli),
    usedMilli, reservedMilli, ownRemainingMilli,
    settledRemainingPercent: Math.ceil(Math.max(0, capMilli - usedMilli) * 100 / capMilli),
    resetsAt: new Date(Math.min(resetsAt.getTime(), wallet.subscriptionExpiresAt!.getTime())).toISOString()
  });
  return {
    daily: window(dailyCap, dailyRemaining, dailyUsed, dailyReserved, dailyOwnRemaining, dayEnd),
    weekly: window(weeklyCap, weeklyRemaining, weeklyUsed, weeklyReserved, weeklyOwnRemaining, weekEnd),
    monthlyRemainingMilli: monthlyRemaining,
    calculatedAt: now.toISOString()
  };
}
