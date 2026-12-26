import crypto from 'node:crypto';
import { getSubscriptionWindowLimits } from './subscription-window-limits.service.js';
import { recordAiCreditCharge } from './ai-usage-metering.service.js';
type ChargeTracking = Omit<Parameters<typeof recordAiCreditCharge>[0], 'userId' | 'creditsSpentMilli'>;
import { getSubscriptionPlanByKey } from '../config/subscription-plans.js';
import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { isGuestAccount, type GuestIdentity } from '../lib/guest-account.js';

export const AI_CREDIT_MILLI_PER_CREDIT = 1000;
export const MONTHLY_INCLUDED_CREDITS_MILLI = 100_000;

export type AiCreditBuckets = {
  aiIncludedCreditsMilli: number;
  aiBonusCreditsMilli: number;
  aiPurchasedCreditsMilli: number;
};

export type AiCreditReservation = {
  id: string;
  userId: string;
  period: string;
  includedMilli: number;
  bonusMilli: number;
  purchasedMilli: number;
  totalMilli: number;
};

type WalletRow = AiCreditBuckets & GuestIdentity & { id: string; aiCreditsPeriod: string; subscriptionPlan: string; subscriptionExpiresAt?: Date | null; subscriptionAllowanceMilli?: number; subscriptionDailyResetAt?:Date|null };
type WalletTransaction = Prisma.TransactionClient;
type WalletDatabase = Pick<PrismaClient, '$transaction'>;

export const currentAiCreditsPeriod = (now = new Date()) =>
  `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

export const getTotalAiCreditsMilli = (wallet: AiCreditBuckets) =>
  wallet.aiIncludedCreditsMilli + wallet.aiBonusCreditsMilli + wallet.aiPurchasedCreditsMilli;

export const creditsToMilli = (credits: number) => credits * AI_CREDIT_MILLI_PER_CREDIT;

export function calculateDebitBreakdown(wallet: AiCreditBuckets, amountMilli: number) {
  if (!Number.isSafeInteger(amountMilli) || amountMilli <= 0) throw new TypeError('amountMilli must be a positive safe integer');
  if (getTotalAiCreditsMilli(wallet) < amountMilli) return null;
  const includedMilli = Math.min(wallet.aiIncludedCreditsMilli, amountMilli);
  const afterIncluded = amountMilli - includedMilli;
  const bonusMilli = Math.min(wallet.aiBonusCreditsMilli, afterIncluded);
  return {
    includedMilli,
    bonusMilli,
    purchasedMilli: afterIncluded - bonusMilli,
    totalMilli: amountMilli
  };
}

const selectWalletForUpdate = async (tx: WalletTransaction, userId: string): Promise<WalletRow | null> => {
  const rows = await tx.$queryRaw<WalletRow[]>(Prisma.sql`
    SELECT "id", "aiCreditsPeriod", "aiIncludedCreditsMilli", "aiBonusCreditsMilli", "aiPurchasedCreditsMilli",
           "deviceId", "username", "passwordHash", "googleSub", "email", "telegramChatId", "subscriptionPlan", "subscriptionExpiresAt", "subscriptionAllowanceMilli", "subscriptionDailyResetAt"
    FROM "User"
    WHERE "id" = ${userId}
    FOR UPDATE
  `);
  return rows[0] ?? null;
};

const updateWallet = async (tx: WalletTransaction, userId: string, wallet: AiCreditBuckets, period?: string) => {
  const totalMilli = getTotalAiCreditsMilli(wallet);
  return tx.user.update({
    where: { id: userId },
    data: {
      aiIncludedCreditsMilli: wallet.aiIncludedCreditsMilli,
      aiBonusCreditsMilli: wallet.aiBonusCreditsMilli,
      aiPurchasedCreditsMilli: wallet.aiPurchasedCreditsMilli,
      ...(period === undefined ? {} : { aiCreditsPeriod: period }),
      aiCredits: Math.floor(totalMilli / AI_CREDIT_MILLI_PER_CREDIT)
    }
  });
};

const refreshLockedWallet = async (tx: WalletTransaction, row: WalletRow, period: string): Promise<WalletRow> => {
  // Device-only guests must never receive the monthly included allowance.
  // Do not erase legacy/purchased records: mask them until registration logic
  // explicitly determines how to handle conversion.
  if (isGuestAccount(row)) return row;
  if (row.subscriptionExpiresAt) {
    if (row.subscriptionExpiresAt.getTime() > Date.now()) return row;
    // An expired prepaid term must not refresh into another month's credits.
    const expired = { ...row, subscriptionPlan: 'free', subscriptionExpiresAt: null,
      aiIncludedCreditsMilli: 0, aiCreditsPeriod: period };
    await updateWallet(tx, row.id, expired, period);
    await tx.user.update({ where: { id: row.id },
      data: { subscriptionPlan: 'free', subscriptionExpiresAt: null, subscriptionAllowanceMilli: 0 } });
    return expired;
  }
  if (row.aiCreditsPeriod === period || (row.subscriptionPlan === 'free' && row.aiCreditsPeriod.startsWith(`free:${period}:`))) return row;
  // Free accounts get a one-time trial (bonus bucket), never a recurring
  // monthly free grant. Keep existing included balances until their own
  // period rolls over. Paid plan behavior remains unchanged.
  const includedMilli = row.subscriptionPlan === 'free' ? 0 : MONTHLY_INCLUDED_CREDITS_MILLI;
  const refreshed = { ...row, aiIncludedCreditsMilli: includedMilli, aiCreditsPeriod: period };
  await updateWallet(tx, row.id, refreshed, period);
  return refreshed;
};

export async function getAiCreditWallet(userId: string, db: WalletDatabase = prisma) {
  return db.$transaction(async (tx) => {
    const row = await selectWalletForUpdate(tx, userId);
    if (!row) throw new Error('User not found');
    const wallet = await refreshLockedWallet(tx, row, currentAiCreditsPeriod());
    if (isGuestAccount(wallet)) {
      return {
        ...wallet,
        aiIncludedCreditsMilli: 0, aiBonusCreditsMilli: 0, aiPurchasedCreditsMilli: 0,
        aiCreditsMilli: 0, aiCredits: 0
      };
    }
    return { ...wallet, aiCreditsMilli: getTotalAiCreditsMilli(wallet), aiCredits: Math.floor(getTotalAiCreditsMilli(wallet) / 1000) };
  });
}

export const refreshIncludedCreditsPeriod = getAiCreditWallet;

// Snapshot balances and reservation rows while holding the same wallet lock
// used by reserve/settle. A concurrent settlement cannot mix two moments.
export async function getSubscriptionWindowSnapshot(userId: string, db: WalletDatabase = prisma) {
  return db.$transaction(async tx => {
    const row = await selectWalletForUpdate(tx, userId);
    if (!row) return null;
    const wallet = await refreshLockedWallet(tx, row, currentAiCreditsPeriod());
    const windows = isGuestAccount(wallet) ? null : await getSubscriptionWindowLimits(tx, wallet);
    if (windows && windows.weekly.remainingPercent <= 10 && windows.weekly.settledRemainingPercent > 10) {
      console.info('[AI wallet] weekly availability constrained', {
        userId, period: wallet.aiCreditsPeriod, calculatedAt: windows.calculatedAt,
        weekly: windows.weekly, monthlyRemainingMilli: windows.monthlyRemainingMilli
      });
    }
    return { wallet, windows };
  });
}

// The real wallet is never truncated: only the included amount eligible for
// this reservation is limited. Bonus and purchased credits remain available.
// Additional balance restores the normal mode; reservations do not trigger a permanent downgrade.
export async function isLunaEcoMode(userId: string, db: WalletDatabase = prisma): Promise<boolean> {
  const snapshot = await getSubscriptionWindowSnapshot(userId, db);
  return Boolean(snapshot?.windows && snapshot.windows.weekly.remainingMilli <= 0 &&
    snapshot.wallet.aiBonusCreditsMilli + snapshot.wallet.aiPurchasedCreditsMilli <= 0);
}

export type AiCreditWindowMode = 'standard' | 'basic' | 'premium';
// Only explicit, server-selected inexpensive models can spend from the monthly
// balance after a short window expires. Unknown models fail closed.
export function modelCreditWindowMode(model: string): AiCreditWindowMode {
  return /^(gpt-6-luna|gpt-5-nano)(?:-\d{4}-\d{2}-\d{2})?$/i.test(model.trim()) ? 'basic' : 'premium';
}
async function spendableWallet(tx: WalletTransaction, wallet: WalletRow, mode: AiCreditWindowMode): Promise<AiCreditBuckets> {
  if (mode === 'basic') return wallet;
  const limits = await getSubscriptionWindowLimits(tx, wallet);
  if (!limits) return wallet;
  return { ...wallet, aiIncludedCreditsMilli: limits.weekly.remainingMilli };
}

export async function reserveAiCreditsMilli(userId: string, amountMilli: number, db: WalletDatabase = prisma, mode: AiCreditWindowMode = 'standard'): Promise<AiCreditReservation> {
  return db.$transaction(async (tx) => {
    const row = await selectWalletForUpdate(tx, userId);
    if (!row) throw new Error('User not found');
    if (isGuestAccount(row)) throw new Error('Недостаточно AI кредитов');
    const wallet = await refreshLockedWallet(tx, row, currentAiCreditsPeriod());
    const period = wallet.aiCreditsPeriod;
    const debit = calculateDebitBreakdown(await spendableWallet(tx, wallet, mode), amountMilli);
    if (!debit) throw new Error('Недостаточно AI кредитов');
    const next = {
      aiIncludedCreditsMilli: wallet.aiIncludedCreditsMilli - debit.includedMilli,
      aiBonusCreditsMilli: wallet.aiBonusCreditsMilli - debit.bonusMilli,
      aiPurchasedCreditsMilli: wallet.aiPurchasedCreditsMilli - debit.purchasedMilli
    };
    await updateWallet(tx, userId, next, period);
    const id = crypto.randomUUID();
    await tx.aiCreditReservationRecord.create({ data: { id, userId, period, ...debit } });
    console.info('[AI wallet] debited', { userId, amountMilli, includedSpentMilli: debit.includedMilli, bonusSpentMilli: debit.bonusMilli, purchasedSpentMilli: debit.purchasedMilli, totalAfterMilli: getTotalAiCreditsMilli(next) });
    return { id, userId, period, ...debit };
  });
}

/**
 * Atomic reservation with a caller-owned side effect (e.g. a per-chat spending
 * cap and durable call ledger). User wallet row is always locked FIRST.
 * An exception in work rolls back BOTH the wallet debit and caller's ledger.
 */
export async function reserveAiCreditsMilliWithTransaction<T>(
  userId: string, amountMilli: number,
  work: (tx: Prisma.TransactionClient, reservation: AiCreditReservation) => Promise<T>,
  db: WalletDatabase = prisma, mode: AiCreditWindowMode = 'standard'
): Promise<{ reservation: AiCreditReservation; result: T }> {
  if (!Number.isSafeInteger(amountMilli) || amountMilli <= 0) {
    throw new TypeError('amountMilli must be a positive safe integer');
  }
  return db.$transaction(async tx => {
    const row = await selectWalletForUpdate(tx, userId);
    if (!row) throw new Error('User not found');
    if (isGuestAccount(row)) throw new Error('Недостаточно AI кредитов');
    const wallet = await refreshLockedWallet(tx, row, currentAiCreditsPeriod());
    const period = wallet.aiCreditsPeriod;
    const debit = calculateDebitBreakdown(await spendableWallet(tx, wallet, mode), amountMilli);
    if (!debit) throw new Error('Недостаточно AI кредитов');
    const id = crypto.randomUUID();
    const reservation: AiCreditReservation = { id, userId, period, ...debit };
    await updateWallet(tx, userId, {
      aiIncludedCreditsMilli: wallet.aiIncludedCreditsMilli - debit.includedMilli,
      aiBonusCreditsMilli: wallet.aiBonusCreditsMilli - debit.bonusMilli,
      aiPurchasedCreditsMilli: wallet.aiPurchasedCreditsMilli - debit.purchasedMilli
    }, period);
    await tx.aiCreditReservationRecord.create({ data: { id, userId, period, ...debit } });
    const result = await work(tx, reservation);
    return { reservation, result };
  });
}

export async function reserveAiCreditsMilliUpTo(userId: string, minimumMilli: number, desiredMilli: number, db: WalletDatabase = prisma, mode: AiCreditWindowMode = 'standard'): Promise<AiCreditReservation> {
  if (!Number.isSafeInteger(minimumMilli) || minimumMilli <= 0 || !Number.isSafeInteger(desiredMilli) || desiredMilli < minimumMilli) {
    throw new TypeError('Invalid AI credit reservation range');
  }
  return db.$transaction(async (tx) => {
    const row = await selectWalletForUpdate(tx, userId);
    if (!row) throw new Error('User not found');
    if (isGuestAccount(row)) throw new Error('Недостаточно AI кредитов');
    const wallet = await refreshLockedWallet(tx, row, currentAiCreditsPeriod());
    const period = wallet.aiCreditsPeriod;
    const eligible = await spendableWallet(tx, wallet, mode);
    const balance = getTotalAiCreditsMilli(eligible);
    if (balance < minimumMilli) throw new Error('Недостаточно AI кредитов');
    const amountMilli = Math.min(balance, desiredMilli);
    const debit = calculateDebitBreakdown(eligible, amountMilli)!;
    const next = {
      aiIncludedCreditsMilli: wallet.aiIncludedCreditsMilli - debit.includedMilli,
      aiBonusCreditsMilli: wallet.aiBonusCreditsMilli - debit.bonusMilli,
      aiPurchasedCreditsMilli: wallet.aiPurchasedCreditsMilli - debit.purchasedMilli
    };
    await updateWallet(tx, userId, next, period);
    const id = crypto.randomUUID();
    await tx.aiCreditReservationRecord.create({ data: { id, userId, period, ...debit } });
    return { id, userId, period, ...debit };
  });
}

/**
 * Release the unused part of a completed provider call without settling the
 * workflow. The retained amount stays RESERVED (and refundable), so another
 * worker cannot spend it before the caller decides to commit or roll back.
 * Use the persisted breakdown, never a possibly stale caller-side snapshot.
 */
export async function retainActualAiCreditReservation(
  reservation: AiCreditReservation, actualCreditsMilli: number, db: WalletDatabase = prisma
): Promise<AiCreditReservation> {
  if (!Number.isSafeInteger(actualCreditsMilli) || actualCreditsMilli < 0) {
    throw new TypeError('actualCreditsMilli must be a non-negative safe integer');
  }
  // The ledger requires positive totalMilli. A zero-cost response has no
  // amount left to hold, so use the existing idempotent refund transition.
  if (actualCreditsMilli === 0) {
    await refundAiCreditReservation(reservation, db);
    return { ...reservation, includedMilli: 0, bonusMilli: 0, purchasedMilli: 0, totalMilli: 0 };
  }
  return db.$transaction(async tx => {
    const row = await selectWalletForUpdate(tx, reservation.userId);
    if (!row) throw new Error('User not found');
    const wallet = await refreshLockedWallet(tx, row, currentAiCreditsPeriod());
    const saved = await tx.aiCreditReservationRecord.findUnique({ where: { id: reservation.id } });
    if (!saved || saved.userId !== reservation.userId) throw new Error('AI credit reservation not found');
    if (saved.status !== 'RESERVED') throw new Error('AI credit reservation is no longer active');
    // Preserve the existing settlement cap; shrinking can never increase a hold.
    const retained = calculateDebitBreakdown({
      aiIncludedCreditsMilli: saved.includedMilli,
      aiBonusCreditsMilli: saved.bonusMilli,
      aiPurchasedCreditsMilli: saved.purchasedMilli
    }, Math.min(actualCreditsMilli, saved.totalMilli))!;
    const result = { id: saved.id, userId: saved.userId, period: saved.period, ...retained };
    if (retained.totalMilli === saved.totalMilli) return result;
    const unusedIncluded = saved.includedMilli - retained.includedMilli;
    const expiredIncludedMilli = saved.period === wallet.aiCreditsPeriod ? 0 : unusedIncluded;
    const creditedIncluded = unusedIncluded - expiredIncludedMilli;
    const unusedBonus = saved.bonusMilli - retained.bonusMilli;
    const unusedPurchased = saved.purchasedMilli - retained.purchasedMilli;
    const next = {
      aiIncludedCreditsMilli: wallet.aiIncludedCreditsMilli + creditedIncluded,
      aiBonusCreditsMilli: wallet.aiBonusCreditsMilli + unusedBonus,
      aiPurchasedCreditsMilli: wallet.aiPurchasedCreditsMilli + unusedPurchased
    };
    await updateWallet(tx, reservation.userId, next, wallet.aiCreditsPeriod);
    // Keep the original reservation identity and creation time. Window limits
    // and pending-usage accounting already read the current RESERVED buckets.
    await tx.aiCreditReservationRecord.update({ where: { id: saved.id }, data: retained });
    console.info('[AI wallet] unused reservation released', {
      userId: reservation.userId, reservationId: saved.id,
      previousTotalMilli: saved.totalMilli, retainedMilli: retained.totalMilli,
      refundedMilli: creditedIncluded + unusedBonus + unusedPurchased,
      expiredIncludedMilli, totalAfterMilli: getTotalAiCreditsMilli(next)
    });
    return result;
  });
}

export const debitAiCreditsMilli = reserveAiCreditsMilli;

// Lock order is User row first, then this user's reservation. Every competing
// debit/finalization follows the same lock order, even across server workers.
type Finalization = {
  applied: boolean;
  chargedMilli: number;
  refundedMilli: number;
  expiredIncludedMilli: number;
  totalAfterMilli: number;
};

async function finalizeAiCreditReservation(
  reservation: AiCreditReservation,
  requestedChargeMilli: number,
  status: 'REFUNDED' | 'SETTLED',
  db: WalletDatabase = prisma,
  tracking?: ChargeTracking
): Promise<Finalization> {
  if (!Number.isSafeInteger(requestedChargeMilli) || requestedChargeMilli < 0) {
    throw new TypeError('requestedChargeMilli must be a non-negative safe integer');
  }
  return db.$transaction(async (tx) => {
    const row = await selectWalletForUpdate(tx, reservation.userId);
    if (!row) throw new Error('User not found');
    const wallet = await refreshLockedWallet(tx, row, currentAiCreditsPeriod());
    const saved = await tx.aiCreditReservationRecord.findUnique({ where: { id: reservation.id } });
    if (!saved || saved.userId !== reservation.userId) {
      throw new Error('AI credit reservation not found');
    }
    if (saved.status !== 'RESERVED') {
      // Retry/replay: no refund or charge, including competing refund vs settle.
      return {
        applied: false, chargedMilli: 0, refundedMilli: 0, expiredIncludedMilli: 0,
        totalAfterMilli: getTotalAiCreditsMilli(wallet)
      };
    }
    const chargedMilli = Math.min(requestedChargeMilli, saved.totalMilli);
    const spent = chargedMilli === 0
      ? { includedMilli: 0, bonusMilli: 0, purchasedMilli: 0 }
      : calculateDebitBreakdown({
          aiIncludedCreditsMilli: saved.includedMilli,
          aiBonusCreditsMilli: saved.bonusMilli,
          aiPurchasedCreditsMilli: saved.purchasedMilli
        }, chargedMilli)!;
    const remainingIncluded = saved.includedMilli - spent.includedMilli;
    const remainingBonus = saved.bonusMilli - spent.bonusMilli;
    const remainingPurchased = saved.purchasedMilli - spent.purchasedMilli;

    // Monthly included credits expire when their period ends. Do not refund
    // expired allowance into the next month, but preserve bonus/purchased.
    const expiredIncludedMilli = saved.period === wallet.aiCreditsPeriod ? 0 : remainingIncluded;
    const creditedIncludedMilli = remainingIncluded - expiredIncludedMilli;
    const refundedMilli = creditedIncludedMilli + remainingBonus + remainingPurchased;
    const next = {
      aiIncludedCreditsMilli: wallet.aiIncludedCreditsMilli + creditedIncludedMilli,
      aiBonusCreditsMilli: wallet.aiBonusCreditsMilli + remainingBonus,
      aiPurchasedCreditsMilli: wallet.aiPurchasedCreditsMilli + remainingPurchased
    };
    await updateWallet(tx, reservation.userId, next, wallet.aiCreditsPeriod);
    await tx.aiCreditReservationRecord.update({
      where: { id: saved.id },
      data: { status, chargedMilli, refundedMilli, expiredIncludedMilli, settledAt: new Date() }
    });

    // A confirmed charge and its export/statistics row commit together.
    // Retry of an already finalized reservation returns before this write.
    if (status === 'SETTLED' && tracking && chargedMilli > 0) {
      await recordAiCreditCharge({ ...tracking, userId: reservation.userId, creditsSpentMilli: chargedMilli }, tx.aiUsageEvent, true);
    }

    // Count only finalized usage, excluding reservations still in flight.
    // The user lock serializes threshold checks and the unique event key
    // prevents replays from generating duplicate system notifications.
    const plan = getSubscriptionPlanByKey(wallet.subscriptionPlan);
    if (status === 'SETTLED' && spent.includedMilli > 0 &&
        saved.period === wallet.aiCreditsPeriod && plan &&
        wallet.subscriptionExpiresAt && wallet.subscriptionExpiresAt.getTime() > Date.now()) {
      const pending = await tx.aiCreditReservationRecord.aggregate({
        where: { userId: reservation.userId, period: wallet.aiCreditsPeriod, status: 'RESERVED' },
        _sum: { includedMilli: true }
      });
      const allowance = wallet.subscriptionAllowanceMilli || plan.creditsAmount * AI_CREDIT_MILLI_PER_CREDIT;
      const used = Math.max(0, allowance - next.aiIncludedCreditsMilli - (pending._sum.includedMilli ?? 0));
      const percent = Math.min(100, Math.floor(used * 100 / allowance));
      const notifications = Array.from({ length: Math.floor(percent / 10) }, (_, i) => (i + 1) * 10)
        .map(threshold => ({
          userId: reservation.userId,
          eventKey: `subscription-limit:${reservation.userId}:${wallet.subscriptionExpiresAt!.toISOString()}:${threshold}`,
          content: threshold === 100
            ? 'Месячный лимит ИИ по подписке исчерпан. При наличии дополнительного баланса вы можете продолжить работу.'
            : `Использовано ${threshold}% месячного лимита ИИ по подписке.`
        }));
      if (notifications.length) await tx.systemNotification.createMany({ data: notifications, skipDuplicates: true });
      const windows = await getSubscriptionWindowLimits(tx, { ...wallet, ...next });
      if (windows && (windows.weekly.usedMilli >= windows.weekly.capMilli || next.aiIncludedCreditsMilli + (pending._sum.includedMilli ?? 0) <= 0)) {
        await tx.systemNotification.createMany({ data: [{
          userId: reservation.userId,
          eventKey: `subscription-limit:${reservation.userId}:weekly:${windows.weekly.resetsAt}`,
          content: 'Недельный лимит ИИ исчерпан. ИИ продолжит работать в экономичном режиме в пределах доступного баланса. Пополните баланс или дождитесь обновления лимита.'
        }], skipDuplicates: true });
      }
    }

    console.info('[AI wallet] reservation finalized', {
      userId: reservation.userId, reservationId: saved.id, status,
      chargedMilli, refundedMilli, expiredIncludedMilli,
      totalAfterMilli: getTotalAiCreditsMilli(next)
    });
    return { applied: true, chargedMilli, refundedMilli, expiredIncludedMilli, totalAfterMilli: getTotalAiCreditsMilli(next) };
  });
}

export async function refundAiCreditReservation(reservation: AiCreditReservation, db: WalletDatabase = prisma) {
  return finalizeAiCreditReservation(reservation, 0, 'REFUNDED', db);
}

export async function settleAiCreditReservation(reservation: AiCreditReservation, actualCreditsMilli: number, db: WalletDatabase = prisma, tracking?: ChargeTracking) {
  return finalizeAiCreditReservation(reservation, actualCreditsMilli, 'SETTLED', db, tracking);
}

async function grantCreditsMilli(userId: string, amountMilli: number, bucket: 'bonus' | 'purchased', db: WalletDatabase = prisma) {
  if (!Number.isSafeInteger(amountMilli) || amountMilli <= 0) throw new TypeError('amountMilli must be a positive safe integer');
  return db.$transaction(async (tx) => {
    const row = await selectWalletForUpdate(tx, userId);
    if (!row) throw new Error('User not found');
    const wallet = await refreshLockedWallet(tx, row, currentAiCreditsPeriod());
    const next = {
      aiIncludedCreditsMilli: wallet.aiIncludedCreditsMilli,
      aiBonusCreditsMilli: wallet.aiBonusCreditsMilli + (bucket === 'bonus' ? amountMilli : 0),
      aiPurchasedCreditsMilli: wallet.aiPurchasedCreditsMilli + (bucket === 'purchased' ? amountMilli : 0)
    };
    return updateWallet(tx, userId, next, wallet.aiCreditsPeriod);
  });
}

export async function grantBonusCreditsMilliInTransaction(userId: string, amountMilli: number, tx: WalletTransaction) {
  if (!Number.isSafeInteger(amountMilli) || amountMilli <= 0) throw new TypeError('amountMilli must be a positive safe integer');
  const row = await selectWalletForUpdate(tx, userId);
  if (!row) throw new Error('User not found');
  const wallet = await refreshLockedWallet(tx, row, currentAiCreditsPeriod());
  const next = {
    aiIncludedCreditsMilli: wallet.aiIncludedCreditsMilli,
    aiBonusCreditsMilli: wallet.aiBonusCreditsMilli + amountMilli,
    aiPurchasedCreditsMilli: wallet.aiPurchasedCreditsMilli
  };
  return updateWallet(tx, userId, next, wallet.aiCreditsPeriod);
}

export async function grantPurchasedCreditsMilliInTransaction(userId: string, amountMilli: number, tx: WalletTransaction) {
  if (!Number.isSafeInteger(amountMilli) || amountMilli <= 0) throw new TypeError('amountMilli must be a positive safe integer');
  const row = await selectWalletForUpdate(tx, userId);
  if (!row) throw new Error('User not found');
  const wallet = await refreshLockedWallet(tx, row, currentAiCreditsPeriod());
  return updateWallet(tx, userId, {
    aiIncludedCreditsMilli: wallet.aiIncludedCreditsMilli,
    aiBonusCreditsMilli: wallet.aiBonusCreditsMilli,
    aiPurchasedCreditsMilli: wallet.aiPurchasedCreditsMilli + amountMilli
  }, wallet.aiCreditsPeriod);
}

export const grantBonusCreditsMilli = (userId: string, amountMilli: number, db: WalletDatabase = prisma) => grantCreditsMilli(userId, amountMilli, 'bonus', db);
export const grantPurchasedCreditsMilli = (userId: string, amountMilli: number, db: WalletDatabase = prisma) => grantCreditsMilli(userId, amountMilli, 'purchased', db);
