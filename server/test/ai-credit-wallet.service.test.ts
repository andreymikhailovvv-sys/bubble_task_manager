import { getSubscriptionWindowLimits, subscriptionWindowBounds } from '../src/services/subscription-window-limits.service.js';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  calculateDebitBreakdown,
  modelCreditWindowMode,
  isLunaEcoMode,
  creditsToMilli,
  currentAiCreditsPeriod,
  getAiCreditWallet,
  getTotalAiCreditsMilli,
  grantBonusCreditsMilli,
  grantPurchasedCreditsMilli,
  refundAiCreditReservation,
  reserveAiCreditsMilli,
  reserveAiCreditsMilliUpTo,
  retainActualAiCreditReservation,
  settleAiCreditReservation,
  type AiCreditReservation
} from '../src/services/ai-credit-wallet.service.js';

type State = {
  id: string;
  aiCredits: number;
  aiCreditsPeriod: string;
  subscriptionPlan?: string;
  subscriptionAllowanceMilli?: number;
  subscriptionExpiresAt?: Date | null;
  aiIncludedCreditsMilli: number;
  aiBonusCreditsMilli: number;
  aiPurchasedCreditsMilli: number;
  deviceId?: string | null;
  username?: string | null;
  passwordHash?: string | null;
  googleSub?: string | null;
  email?: string | null;
  telegramChatId?: string | null;
};

type ReservationRow = AiCreditReservation & {
  status: 'RESERVED' | 'SETTLED' | 'REFUNDED';
  chargedMilli: number;
  refundedMilli: number;
  expiredIncludedMilli: number;
  settledAt: Date | null;
  createdAt: Date;
};

class FakeWalletDatabase {
  private queue = Promise.resolve();
  public reservations = new Map<string, ReservationRow>();
  public notifications = new Map<string, string>();
  public chargeEvents: Record<string, unknown>[] = [];
  constructor(public state: State | null) {}

  $transaction<T>(callback: (tx: any) => Promise<T>): Promise<T> {
    const run = this.queue.then(() => callback({
      $queryRaw: async () => this.state ? [{ ...this.state }] : [],
      user: {
        update: async ({ data }: { data: Partial<State> }) => {
          if (!this.state) throw new Error('User not found');
          this.state = { ...this.state, ...data };
          return { ...this.state };
        }
      },
      aiUsageEvent: { create: async ({ data }: { data: Record<string, unknown> }) => { this.chargeEvents.push(data); return data; } },
      systemNotification: {
        createMany: async ({ data }: { data: { eventKey: string; content: string }[] }) => {
          for (const n of data) if (!this.notifications.has(n.eventKey)) this.notifications.set(n.eventKey, n.content);
        }
      },
      aiCreditReservationRecord: {
        findMany: async ({ where }: any) => [...this.reservations.values()].filter(r => r.userId === where.userId && r.period === where.period && r.createdAt >= where.createdAt.gte && where.status.in.includes(r.status)),
        aggregate: async ({ where }: { where: { userId: string; period: string; status: string } }) => ({
          _sum: { includedMilli: [...this.reservations.values()].filter(r => r.userId === where.userId && r.period === where.period && r.status === where.status).reduce((sum,r) => sum + r.includedMilli, 0) }
        }),
        create: async ({ data }: { data: AiCreditReservation }) => {
          if (this.reservations.has(data.id)) throw new Error('duplicate reservation id');
          this.reservations.set(data.id, {
            ...data, status: 'RESERVED', chargedMilli: 0, refundedMilli: 0,
            expiredIncludedMilli: 0, settledAt: null, createdAt: new Date()
          });
        },
        findUnique: async ({ where }: { where: { id: string } }) => {
          const row = this.reservations.get(where.id);
          return row ? { ...row } : null;
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<ReservationRow> }) => {
          const row = this.reservations.get(where.id);
          if (!row) throw new Error('reservation not found');
          this.reservations.set(where.id, { ...row, ...data });
        }
      }
    }));
    this.queue = run.then(() => undefined, () => undefined);
    return run;
  }
}

const wallet = (overrides: Partial<State> = {}) => new FakeWalletDatabase({
  id: 'user-1',
  aiCredits: 100,
  aiCreditsPeriod: currentAiCreditsPeriod(),
  aiIncludedCreditsMilli: 100_000,
  aiBonusCreditsMilli: 0,
  aiPurchasedCreditsMilli: 0,
  ...overrides
});

test('migration сохраняет 36 legacy credits как 36000 bonus milli', async () => {
  const sql = await readFile(new URL('../prisma/migrations/20260930200000_add_ai_credit_wallet/migration.sql', import.meta.url), 'utf8');
  assert.match(sql, /"aiBonusCreditsMilli" = \("aiCredits"::bigint \* 1000\)::integer/);
  assert.match(sql, /"aiIncludedCreditsMilli" = 0/);
  assert.match(sql, /RAISE EXCEPTION 'AI credit wallet migration sanity check failed/);
  assert.equal(36 * 1000, 36_000);
});

test('считает total и расходует included, затем bonus, затем purchased', () => {
  const buckets = { aiIncludedCreditsMilli: 3_000, aiBonusCreditsMilli: 5_000, aiPurchasedCreditsMilli: 9_000 };
  assert.equal(getTotalAiCreditsMilli(buckets), 17_000);
  assert.deepEqual(calculateDebitBreakdown(buckets, 2_000), { includedMilli: 2_000, bonusMilli: 0, purchasedMilli: 0, totalMilli: 2_000 });
  assert.deepEqual(calculateDebitBreakdown(buckets, 7_000), { includedMilli: 3_000, bonusMilli: 4_000, purchasedMilli: 0, totalMilli: 7_000 });
  assert.deepEqual(calculateDebitBreakdown(buckets, 12_000), { includedMilli: 3_000, bonusMilli: 5_000, purchasedMilli: 4_000, totalMilli: 12_000 });
  assert.equal(calculateDebitBreakdown(buckets, 17_001), null);
});

test('reservation не допускает отрицательных buckets и refund возвращает исходный breakdown', async () => {
  const db = wallet({ aiCredits: 17, aiIncludedCreditsMilli: 3_000, aiBonusCreditsMilli: 5_000, aiPurchasedCreditsMilli: 9_000 });
  const before = { ...db.state };
  const reservation = await reserveAiCreditsMilli('user-1', 12_000, db as any);
  assert.deepEqual({ included: reservation.includedMilli, bonus: reservation.bonusMilli, purchased: reservation.purchasedMilli }, { included: 3_000, bonus: 5_000, purchased: 4_000 });
  assert.deepEqual([db.state?.aiIncludedCreditsMilli, db.state?.aiBonusCreditsMilli, db.state?.aiPurchasedCreditsMilli, db.state?.aiCredits], [0, 0, 5_000, 5]);
  await refundAiCreditReservation(reservation, db as any);
  assert.deepEqual(db.state, before);
});

test('недостаточный total отклоняется без изменения wallet', async () => {
  const db = wallet({ aiCredits: 4, aiIncludedCreditsMilli: 4_999 });
  const before = { ...db.state };
  await assert.rejects(reserveAiCreditsMilli('user-1', 5_000, db as any), /Недостаточно AI кредитов/);
  assert.deepEqual(db.state, before);
});

test('monthly refresh заменяет только included и обновляет legacy mirror', async () => {
  const db = wallet({ aiCreditsPeriod: '2000-01', aiCredits: 519, aiIncludedCreditsMilli: 12_000, aiBonusCreditsMilli: 7_000, aiPurchasedCreditsMilli: 500_000 });
  const result = await getAiCreditWallet('user-1', db as any);
  assert.deepEqual([result.aiIncludedCreditsMilli, result.aiBonusCreditsMilli, result.aiPurchasedCreditsMilli], [100_000, 7_000, 500_000]);
  assert.equal(db.state?.aiCredits, 607);
});

test('admin/training bonus и future purchase grants используют правильные buckets', async () => {
  const db = wallet();
  await grantBonusCreditsMilli('user-1', creditsToMilli(10), db as any);
  await grantBonusCreditsMilli('user-1', creditsToMilli(5), db as any);
  await grantPurchasedCreditsMilli('user-1', 20_000, db as any);
  assert.deepEqual([db.state?.aiBonusCreditsMilli, db.state?.aiPurchasedCreditsMilli, db.state?.aiCredits], [15_000, 20_000, 135]);
});

test('параллельные debit сериализуются и не допускают double spend', async () => {
  const db = wallet({ aiCredits: 5, aiIncludedCreditsMilli: 5_000 });
  const results = await Promise.allSettled([
    reserveAiCreditsMilli('user-1', 5_000, db as any),
    reserveAiCreditsMilli('user-1', 5_000, db as any)
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(db.state?.aiIncludedCreditsMilli, 0);
  assert.equal(db.state?.aiCredits, 0);
});

test('старые fixed цены переводятся в milli без динамического billing', () => {
  assert.deepEqual([creditsToMilli(2), creditsToMilli(5), creditsToMilli(8)], [2_000, 5_000, 8_000]);
});

test('range reservation ограничивается балансом и settlement возвращает остаток в исходные buckets', async () => {
  const db = wallet({ aiCredits: 10, aiIncludedCreditsMilli: 1_000, aiBonusCreditsMilli: 9_000 });
  const reservation = await reserveAiCreditsMilliUpTo('user-1', 4_000, 12_000, db as any);
  assert.deepEqual([reservation.includedMilli, reservation.bonusMilli, reservation.totalMilli], [1_000, 9_000, 10_000]);
  const settlement = await settleAiCreditReservation(reservation, 1_500, db as any);
  assert.deepEqual(settlement, { applied: true, chargedMilli: 1_500, refundedMilli: 8_500, expiredIncludedMilli: 0, totalAfterMilli: 8_500 });
  assert.deepEqual([db.state?.aiIncludedCreditsMilli, db.state?.aiBonusCreditsMilli, db.state?.aiPurchasedCreditsMilli], [0, 8_500, 0]);
});

test('range reservation атомарно отклоняет недостаточный minimum', async () => {
  const db = wallet({ aiCredits: 3, aiIncludedCreditsMilli: 3_999 });
  await assert.rejects(reserveAiCreditsMilliUpTo('user-1', 4_000, 8_000, db as any), /Недостаточно AI кредитов/);
  assert.equal(db.state?.aiIncludedCreditsMilli, 3_999);
});

test('guest wallet reports zero, never refreshes monthly included credits, and refuses all reservations', async () => {
  const db = wallet({
    deviceId: 'device-guest',
    username: null,
    passwordHash: null,
    googleSub: null,
    email: null,
    telegramChatId: null,
    aiCreditsPeriod: '2020-01',
    aiCredits: 115,
    aiIncludedCreditsMilli: 100_000,
    aiBonusCreditsMilli: 5_000,
    aiPurchasedCreditsMilli: 10_000
  });
  const before = { ...db.state };
  const view = await getAiCreditWallet('user-1', db as any);
  assert.equal(view.aiCredits, 0);
  assert.equal(view.aiCreditsMilli, 0);
  assert.deepEqual([view.aiIncludedCreditsMilli, view.aiBonusCreditsMilli, view.aiPurchasedCreditsMilli], [0, 0, 0]);
  await assert.rejects(reserveAiCreditsMilli('user-1', 1000, db as any), /Недостаточно AI кредитов/);
  await assert.rejects(reserveAiCreditsMilliUpTo('user-1', 1000, 2000, db as any), /Недостаточно AI кредитов/);
  assert.deepEqual(db.state, before, 'legacy balances must be preserved without spending or monthly refill');
});

test('registered users keep monthly refresh and debit even if deviceId is still set', async () => {
  const db = wallet({ deviceId: 'old-device', username: 'registered', passwordHash: 'hash', aiCreditsPeriod: '2020-01' });
  const balance = await getAiCreditWallet('user-1', db as any);
  assert.equal(balance.aiIncludedCreditsMilli, 100_000);
  const reservation = await reserveAiCreditsMilli('user-1', 2000, db as any);
  assert.equal(reservation.totalMilli, 2000);
  assert.equal(db.state?.aiIncludedCreditsMilli, 98_000);
});

test('free users cannot receive the 100 trial again on next monthly refresh', async () => {
  const db = wallet({
    subscriptionPlan: 'free', aiCreditsPeriod: '2020-01',
    aiCredits: 3, aiIncludedCreditsMilli: 3_000, aiBonusCreditsMilli: 0, aiPurchasedCreditsMilli: 0
  });
  const result = await getAiCreditWallet('user-1', db as any);
  assert.equal(result.aiIncludedCreditsMilli, 0);
  assert.equal(result.aiCredits, 0);
  assert.equal(db.state?.aiCreditsPeriod, currentAiCreditsPeriod());
});

test('paid plan keeps previously configured included credits on next month', async () => {
  const db = wallet({ subscriptionPlan: 'pro', aiCreditsPeriod: '2020-01', aiIncludedCreditsMilli: 0, aiCredits: 0 });
  const result = await getAiCreditWallet('user-1', db as any);
  assert.equal(result.aiIncludedCreditsMilli, 100_000);
});

test('one reservation can be refunded at most once across retries', async () => {
  const db = wallet({ aiIncludedCreditsMilli: 1_000, aiBonusCreditsMilli: 3_000, aiCredits: 4 });
  const before = { ...db.state };
  const reservation = await reserveAiCreditsMilli('user-1', 3_000, db as any);
  assert.equal(db.reservations.get(reservation.id)?.status, 'RESERVED');
  const first = await refundAiCreditReservation(reservation, db as any);
  const replay = await refundAiCreditReservation(reservation, db as any);
  assert.equal(first.applied, true);
  assert.equal(first.refundedMilli, 3_000);
  assert.equal(replay.applied, false);
  assert.equal(replay.refundedMilli, 0);
  assert.deepEqual(db.state, before);
  assert.equal(db.reservations.get(reservation.id)?.status, 'REFUNDED');
});

test('concurrent settle/refund attempts perform one transition only', async () => {
  const db = wallet({ aiIncludedCreditsMilli: 0, aiBonusCreditsMilli: 10_000, aiCredits: 10 });
  const reservation = await reserveAiCreditsMilliUpTo('user-1', 6_000, 8_000, db as any);
  const attempts = await Promise.all([
    settleAiCreditReservation(reservation, 2_000, db as any),
    refundAiCreditReservation(reservation, db as any),
    settleAiCreditReservation(reservation, 2_000, db as any)
  ]);
  assert.equal(attempts.filter(r => r.applied).length, 1);
  assert.equal(attempts.filter(r => !r.applied).length, 2);
  assert.equal(db.state?.aiBonusCreditsMilli, 8_000);
  assert.equal(db.reservations.get(reservation.id)?.status, 'SETTLED');
  const retry = await settleAiCreditReservation(reservation, 1_000, db as any);
  assert.equal(retry.applied, false);
  assert.equal(db.state?.aiBonusCreditsMilli, 8_000);
});

test('refund after fully refunded settlement does not credit the wallet again', async () => {
  const db = wallet({ aiIncludedCreditsMilli: 8_000, aiBonusCreditsMilli: 0, aiCredits: 8 });
  const reservation = await reserveAiCreditsMilli('user-1', 5_000, db as any);
  const settled = await settleAiCreditReservation(reservation, 0, db as any);
  assert.equal(settled.refundedMilli, 5_000);
  assert.equal(settled.applied, true);
  const replay = await refundAiCreditReservation(reservation, db as any);
  assert.equal(replay.applied, false);
  assert.equal(db.state?.aiIncludedCreditsMilli, 8_000);
});

test('unknown or another users reservation does not create credit', async () => {
  const db = wallet({ aiIncludedCreditsMilli: 5_000, aiCredits: 5 });
  const reservation = await reserveAiCreditsMilli('user-1', 2_000, db as any);
  await assert.rejects(refundAiCreditReservation({ ...reservation, id: 'forged' }, db as any), /reservation not found/);
  await assert.rejects(refundAiCreditReservation({ ...reservation, userId: 'another-user' }, db as any), /reservation not found/);
  assert.equal(db.state?.aiIncludedCreditsMilli, 3_000);
});

test('expired monthly included credit never reappears in a later month after refund', async () => {
  const db = wallet({
    aiIncludedCreditsMilli: 4_000, aiBonusCreditsMilli: 3_000,
    aiPurchasedCreditsMilli: 2_000, aiCredits: 9, subscriptionPlan: 'free'
  });
  const reservation = await reserveAiCreditsMilli('user-1', 8_000, db as any);
  // Simulate the reservation having been created in the previous month.
  // The current UTC clock remains real; refreshing the wallet must expire
  // its previous-period included allowance.
  const recorded = db.reservations.get(reservation.id)!;
  db.reservations.set(reservation.id, { ...recorded, period: '2000-01' });
  db.state = {
    ...db.state!, aiCreditsPeriod: '2000-01', aiIncludedCreditsMilli: 0,
    aiBonusCreditsMilli: 0, aiPurchasedCreditsMilli: 1_000, aiCredits: 1
  };
  const refunded = await refundAiCreditReservation(reservation, db as any);
  assert.equal(refunded.expiredIncludedMilli, 4_000);
  assert.equal(refunded.refundedMilli, 4_000);
  assert.equal(db.state?.aiIncludedCreditsMilli, 0);
  assert.equal(db.state?.aiBonusCreditsMilli, 3_000);
  assert.equal(db.state?.aiPurchasedCreditsMilli, 2_000);
});

test('reservation migration has database-level identity, balance constraints and foreign key', async () => {
  const sql = await readFile(new URL('../prisma/migrations/20261013103000_ai_credit_reservation_ledger/migration.sql', import.meta.url), 'utf8');
  assert.match(sql, /PRIMARY KEY \("id"\)/);
  assert.match(sql, /"totalMilli" = "includedMilli" \+ "bonusMilli" \+ "purchasedMilli"/);
  assert.match(sql, /ON DELETE CASCADE/);
});


test('subscription weekly cap includes concurrent reservations and refunds release capacity', async () => {
  const db = wallet({ subscriptionPlan: 'start', subscriptionAllowanceMilli: 3000000, subscriptionExpiresAt: new Date(Date.now() + 86400000), aiCreditsPeriod: 'subscription:test', aiCredits: 3000, aiIncludedCreditsMilli: 3000000 });
  const first = await reserveAiCreditsMilli('user-1', 500000, db as any);
  const second = await reserveAiCreditsMilli('user-1', 250000, db as any);
  await assert.rejects(reserveAiCreditsMilli('user-1', 1, db as any), /Недостаточно/);
  await settleAiCreditReservation(first, 300000, db as any);
  await refundAiCreditReservation(second, db as any);
  const third = await reserveAiCreditsMilli('user-1', 450000, db as any);
  await settleAiCreditReservation(third, 450000, db as any);
  await assert.rejects(reserveAiCreditsMilli('user-1', 1, db as any), /Недостаточно/);
  assert.equal(db.state?.aiIncludedCreditsMilli, 2250000);
});

test('subscription limit never consumes additional balance until eligible included credits are spent', async () => {
  const db = wallet({ subscriptionPlan: 'start', subscriptionAllowanceMilli: 3000000, subscriptionExpiresAt: new Date(Date.now() + 86400000), aiCreditsPeriod: 'subscription:test', aiCredits: 3100, aiIncludedCreditsMilli: 3000000, aiPurchasedCreditsMilli: 100000 });
  const debit = await reserveAiCreditsMilliUpTo('user-1', 1000, 1000000, db as any);
  assert.equal(debit.includedMilli, 750000);
  assert.equal(debit.purchasedMilli, 100000);
  assert.equal(db.state?.aiIncludedCreditsMilli, 2250000);
});

test('weekly UTC boundary and remaining budget constrain each new day', async () => {
  const now = new Date('2026-11-27T12:00:00.000Z');
  assert.equal(subscriptionWindowBounds(now).weekStart.toISOString(), '2026-11-23T00:00:00.000Z');
  const records = Array.from({length:4}, (_, day) => ({
    createdAt: new Date(Date.UTC(2026,10,23+day)), status:'SETTLED', includedMilli:150000, chargedMilli:150000
  }));
  const db = { aiCreditReservationRecord: { findMany: async () => [...records, { createdAt: now, status:'RESERVED', includedMilli:100000, chargedMilli:0 }] } } as any;
  const limit = await getSubscriptionWindowLimits(db, { id:'user', subscriptionPlan:'start', subscriptionAllowanceMilli:3000000, subscriptionExpiresAt:new Date('2026-12-20'), aiCreditsPeriod:'subscription:1', aiIncludedCreditsMilli:2300000 }, now);
  assert.equal(limit?.weekly.capMilli,750000);
  assert.equal(limit?.weekly.remainingMilli,50000);
  assert.equal(limit?.weekly.resetsAt,'2026-11-30T00:00:00.000Z');
});

test('additional credits restore premium eligibility and Eco starts when additional balance is exhausted', async () => {
  const db = wallet({ subscriptionPlan: 'start', subscriptionAllowanceMilli: 3000000, subscriptionExpiresAt: new Date(Date.now() + 86400000), aiCreditsPeriod: 'subscription:test', aiCredits: 3100, aiIncludedCreditsMilli: 3000000, aiPurchasedCreditsMilli: 100000 });
  const first = await reserveAiCreditsMilli('user-1', 750000, db as any, 'premium');
  await settleAiCreditReservation(first, 750000, db as any);
  assert.equal(await isLunaEcoMode('user-1', db as any), false);
  const extra = await reserveAiCreditsMilli('user-1', 100000, db as any, 'premium');
  assert.equal(extra.includedMilli, 0);
  assert.equal(extra.purchasedMilli, 100000);
  await settleAiCreditReservation(extra, 100000, db as any);
  assert.equal(await isLunaEcoMode('user-1', db as any), true);
  await assert.rejects(reserveAiCreditsMilliUpTo('user-1', 1, 1000, db as any, 'premium'), /Недостаточно/);
  const luna = await reserveAiCreditsMilliUpTo('user-1', 1000, 2000, db as any, modelCreditWindowMode('gpt-6-luna'));
  await settleAiCreditReservation(luna, 2000, db as any);
  const nano = await reserveAiCreditsMilli('user-1', 1000, db as any, modelCreditWindowMode('gpt-5-nano'));
  await settleAiCreditReservation(nano, 1000, db as any);
  assert.equal(db.state?.aiIncludedCreditsMilli, 2247000);
  assert.equal(db.state?.aiPurchasedCreditsMilli, 0);
  assert.equal([...db.notifications.keys()].filter(k=>k.includes(':weekly:')).length, 1);
  await grantPurchasedCreditsMilli('user-1', 1000, db as any);
  assert.equal(await isLunaEcoMode('user-1', db as any), false);
  assert.equal(modelCreditWindowMode('gpt-6.1-terra'), 'premium');
  assert.equal(modelCreditWindowMode('gpt-6.1-sol'), 'premium');
  assert.equal(modelCreditWindowMode('unknown'), 'premium');
  await assert.rejects(reserveAiCreditsMilli('user-1', 3000000, db as any, 'basic'), /Недостаточно/);
});

test('weekly window exhaustion still allows Luna on a new day', async () => {
  const now = new Date();
  const {weekStart} = subscriptionWindowBounds(now);
  const db = wallet({ subscriptionPlan:'start', subscriptionAllowanceMilli:3000000, subscriptionExpiresAt:new Date(Date.now()+86400000), aiCreditsPeriod:'subscription:test', aiCredits:2250, aiIncludedCreditsMilli:2250000 });
  db.reservations.set('week-spend',{ id:'week-spend', userId:'user-1', period:'subscription:test', includedMilli:750000, bonusMilli:0, purchasedMilli:0, totalMilli:750000, status:'SETTLED', chargedMilli:750000, refundedMilli:0, expiredIncludedMilli:0, settledAt:weekStart, createdAt:weekStart });
  await assert.rejects(reserveAiCreditsMilli('user-1', 1000, db as any, 'premium'), /Недостаточно/);
  const basic=await reserveAiCreditsMilli('user-1', 1000, db as any, 'basic');
  await settleAiCreditReservation(basic,1000,db as any);
  assert.equal(db.state?.aiIncludedCreditsMilli,2249000);
});


test('Terra regression: a maximum-plan multi-round request reuses the unused 65k-token reserve', async () => {
  const db = wallet({ subscriptionPlan: 'max', subscriptionExpiresAt: new Date(Date.now()+86400000),
    aiCreditsPeriod: 'subscription:test', aiIncludedCreditsMilli: 13000000, aiCredits: 13000 });
  const mode = modelCreditWindowMode('gpt-6.1-terra');
  const priorWeekSpend = await reserveAiCreditsMilli('user-1', 2600000, db as any, mode);
  await settleAiCreditReservation(priorWeekSpend, 2600000, db as any);
  const previous = await reserveAiCreditsMilli('user-1', 59392, db as any, mode);
  await settleAiCreditReservation(previous, 59392, db as any);
  const web = await reserveAiCreditsMilli('user-1', 16667, db as any, 'premium');
  const first = await reserveAiCreditsMilliUpTo('user-1', 33000, 573941, db as any, mode);
  assert.equal(first.totalMilli, 573941);
  await assert.rejects(reserveAiCreditsMilliUpTo('user-1', 33000, 573941, db as any, mode), /Недостаточно/);
  const held = await retainActualAiCreditReservation(first, 28230, db as any);
  assert.equal(held.totalMilli, 28230);
  assert.equal(db.reservations.get(first.id)?.status, 'RESERVED');
  const second = await reserveAiCreditsMilliUpTo('user-1', 33000, 573941, db as any, mode);
  assert.equal(second.totalMilli, 545711);
  const secondHeld = await retainActualAiCreditReservation(second, 40000, db as any);
  await settleAiCreditReservation(held, 28230, db as any);
  await settleAiCreditReservation(secondHeld, 40000, db as any);
  await refundAiCreditReservation(web, db as any);
  assert.equal(db.state?.aiIncludedCreditsMilli, 13000000 - 2600000 - 59392 - 28230 - 40000);
  assert.equal(db.reservations.get(first.id)?.chargedMilli, 28230);
  assert.equal(db.reservations.get(second.id)?.chargedMilli, 40000);
});

test('all model window modes release unused holds, keep actual usage reserved, and refund failed workflows', async () => {
  for (const model of ['gpt-6-luna','gpt-5-nano','gpt-6.1-terra','gpt-6.1-sol','gpt-5.4-mini']) {
    const db = wallet({ subscriptionPlan:'max', subscriptionExpiresAt:new Date(Date.now()+86400000),
      aiCreditsPeriod:'subscription:test', aiIncludedCreditsMilli:650000, aiCredits:650 });
    const mode = modelCreditWindowMode(model);
    const first = await reserveAiCreditsMilliUpTo('user-1', 1000, 650000, db as any, mode);
    const held = await retainActualAiCreditReservation(first, 10000, db as any);
    const second = await reserveAiCreditsMilliUpTo('user-1', 1000, 650000, db as any, mode);
    assert.equal(second.totalMilli, 640000, model);
    const heldSecond = await retainActualAiCreditReservation(second, 20000, db as any);
    await assert.rejects(reserveAiCreditsMilli('user-1', 620001, db as any, mode), /Недостаточно/);
    await Promise.all([refundAiCreditReservation(held, db as any), refundAiCreditReservation(heldSecond, db as any)]);
    assert.equal(db.state?.aiIncludedCreditsMilli, 650000, model);
    assert.equal((await refundAiCreditReservation(first, db as any)).applied, false);
  }
});

test('shrinking keeps bucket priority, handles retries and cannot grow or double-refund a hold', async () => {
  const db = wallet({ aiIncludedCreditsMilli: 3000, aiBonusCreditsMilli: 5000, aiPurchasedCreditsMilli: 9000, aiCredits:17 });
  const original = {...db.state};
  const first = await reserveAiCreditsMilli('user-1',12000,db as any);
  const results = await Promise.all([retainActualAiCreditReservation(first,4000,db as any),retainActualAiCreditReservation(first,4000,db as any)]);
  assert.deepEqual(results[0],results[1]);
  assert.deepEqual([results[0].includedMilli,results[0].bonusMilli,results[0].purchasedMilli],[3000,1000,0]);
  assert.deepEqual([db.state?.aiIncludedCreditsMilli,db.state?.aiBonusCreditsMilli,db.state?.aiPurchasedCreditsMilli],[0,4000,9000]);
  assert.equal((await retainActualAiCreditReservation(first,12000,db as any)).totalMilli,4000);
  await refundAiCreditReservation(first,db as any);
  assert.deepEqual(db.state,original);
  await assert.rejects(retainActualAiCreditReservation(first,4000,db as any),/no longer active/);
});

test('zero-cost round releases the entire reservation idempotently; later settlement charges zero', async () => {
  const db = wallet();
  const first = await reserveAiCreditsMilli('user-1',100000,db as any);
  const held = await retainActualAiCreditReservation(first,0,db as any);
  assert.equal(held.totalMilli,0);
  await retainActualAiCreditReservation(first,0,db as any);
  assert.equal((await settleAiCreditReservation(held,0,db as any)).chargedMilli,0);
  assert.equal(db.state?.aiIncludedCreditsMilli,100000);
});

test('unused old-period included credits expire but bonus and purchased funds are restored', async () => {
  const db = wallet({ subscriptionPlan:'free',aiIncludedCreditsMilli:4000,aiBonusCreditsMilli:3000,aiPurchasedCreditsMilli:2000,aiCredits:9 });
  const first = await reserveAiCreditsMilli('user-1',8000,db as any);
  const saved = db.reservations.get(first.id)!;
  db.reservations.set(first.id,{...saved,period:'2000-01'});
  const held = await retainActualAiCreditReservation(first,2000,db as any);
  assert.equal(held.totalMilli,2000);
  assert.deepEqual([db.state?.aiIncludedCreditsMilli,db.state?.aiBonusCreditsMilli,db.state?.aiPurchasedCreditsMilli],[0,3000,2000]);
  await refundAiCreditReservation(held,db as any);
  assert.equal(db.state?.aiIncludedCreditsMilli,0);
});

test('weekly availability distinguishes settled spend and reservations', async () => {
  const now = new Date('2026-12-01T12:00:00Z');
  const db = { aiCreditReservationRecord: { findMany: async () => [
    { createdAt: now, status:'SETTLED', includedMilli:75000, chargedMilli:30000 },
    { createdAt: now, status:'RESERVED', includedMilli:115500, chargedMilli:0 }
  ] } } as any;
  const limit = await getSubscriptionWindowLimits(db, { id:'user', subscriptionPlan:'start', subscriptionAllowanceMilli:3000000, subscriptionExpiresAt:new Date('2026-12-20'), aiCreditsPeriod:'subscription:1', aiIncludedCreditsMilli:2800000 }, now);
  assert.equal(limit?.weekly.remainingPercent,81);
  assert.equal(limit?.weekly.settledRemainingPercent,96);
  assert.equal(limit?.weekly.usedMilli,30000);
  assert.equal(limit?.weekly.reservedMilli,115500);
  assert.equal(limit?.weekly.ownRemainingMilli,604500);
  assert.equal(limit?.calculatedAt,now.toISOString());
});

test('tracked settlement writes the actual charge once, even on a replay', async () => {
  const db = wallet({ aiIncludedCreditsMilli: 100000 });
  const held = await reserveAiCreditsMilli('user-1', 20000, db as any);
  const tracking = { requestId: 'test-charge', feature: 'web_search', model: 'openai-web-search' };
  const settled = await settleAiCreditReservation(held, 4500, db as any, tracking);
  assert.equal(settled.chargedMilli, 4500);
  assert.equal(db.reservations.get(held.id)?.status, 'SETTLED');
  assert.equal(db.state?.aiIncludedCreditsMilli, 95500);
  assert.equal(db.chargeEvents.length, 1);
  assert.equal(db.chargeEvents[0].estimatedCreditsMilli, 4500);
  assert.equal(db.chargeEvents[0].billingMode, 'CHARGE');
  await settleAiCreditReservation(held, 4500, db as any, tracking);
  assert.equal(db.chargeEvents.length, 1);
});


test('new Start grants use 625 weekly credits; existing 3000-credit terms keep their caps', async () => {
  const now = new Date('2026-11-27T12:00:00Z');
  const db = { aiCreditReservationRecord: { findMany: async () => [] } } as any;
  const base = { id:'user', subscriptionPlan:'start', subscriptionExpiresAt:new Date('2026-12-20'), aiCreditsPeriod:'subscription:1', aiIncludedCreditsMilli:2500000 };
  const current = await getSubscriptionWindowLimits(db, base, now);
  assert.equal(current?.weekly.capMilli,625000);
  const old = await getSubscriptionWindowLimits(db, {...base, subscriptionAllowanceMilli:3000000}, now);
  assert.equal(old?.weekly.capMilli,750000);
});

test('legacy daily reset does not affect weekly settled spend or reservations',async()=>{
 const now=new Date('2026-12-15T12:00:00Z');
 const db={aiCreditReservationRecord:{findMany:async()=>[{createdAt:new Date('2026-12-15T08:00:00Z'),status:'SETTLED',includedMilli:90000,chargedMilli:90000},{createdAt:new Date('2026-12-15T09:00:00Z'),status:'RESERVED',includedMilli:10000,chargedMilli:0},{createdAt:new Date('2026-12-15T11:00:00Z'),status:'SETTLED',includedMilli:20000,chargedMilli:20000}]}} as any;
 const limit=await getSubscriptionWindowLimits(db,{id:'u',subscriptionPlan:'start',subscriptionExpiresAt:new Date('2027-01-01'),aiCreditsPeriod:'subscription:test',subscriptionAllowanceMilli:3000000,aiIncludedCreditsMilli:2500000,subscriptionDailyResetAt:new Date('2026-12-15T10:00:00Z')},now);
 assert.equal(limit?.weekly.usedMilli,110000);
 assert.equal(limit?.weekly.reservedMilli,10000);
 assert.equal(limit?.weekly.remainingMilli,630000);
 assert.equal('daily' in (limit ?? {}),false);
});
