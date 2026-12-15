import { Prisma, HabitRecurrenceType, HabitDurationMode } from '@prisma/client';
import { prisma } from '../db/prisma.js';

const DEFAULT_HABIT_COLOR = '#22c55e';
const DEFAULT_HABIT_ICON = '✨';
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const ALLOWED_RECURRENCE_TYPES = new Set<string>(['DAILY', 'INTERVAL', 'WEEKDAYS']);
const ALLOWED_DURATION_MODES = new Set<string>(['FOREVER', 'UNTIL_DATE', 'REPEAT_COUNT']);

type HabitInput = {
  name?: string;
  icon?: string | null;
  color?: string | null;
  targetCount?: number | string;
  recurrenceType?: HabitRecurrenceType | string;
  intervalDays?: number | string | null;
  weekdays?: number[] | null;
  reminderTime?: string | null;
  reminderTimes?: string[] | null;
  durationMode?: HabitDurationMode | string;
  endDate?: string | Date | null;
  totalRepeatTarget?: number | string | null;
  isArchived?: boolean;
};

type CompleteHabitInput = {
  dateKey?: string;
  amount?: number | string;
  completedAt?: string | Date;
};

type UncompleteHabitInput = {
  dateKey?: string;
  amount?: number | string;
};

const normalizeName = (value: unknown, fallback = 'Новая привычка') => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text || fallback;
};

const normalizeIcon = (value: unknown) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text ? text.slice(0, 8) : DEFAULT_HABIT_ICON;
};

const normalizeColor = (value: unknown) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return /^#[0-9a-f]{6}$/i.test(text) ? text : DEFAULT_HABIT_COLOR;
};

const normalizeTargetCount = (value: unknown) => {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.min(99, Math.max(1, Math.round(numeric)));
};

const normalizeIntervalDays = (value: unknown) => {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return 2;
  return Math.min(365, Math.max(1, Math.round(numeric)));
};

const normalizeWeekdays = (value: unknown): number[] => {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map((item) => Number(item)).filter((item) => Number.isInteger(item) && item >= 0 && item <= 6))).sort((a, b) => a - b);
};

const normalizeReminderTime = (value: unknown) => {
  if (value === null) return null;
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return null;
  return TIME_PATTERN.test(text) ? text : null;
};

const normalizeReminderTimes = (value: unknown, fallback?: unknown) => {
  const source = Array.isArray(value) ? value : (Array.isArray(fallback) ? fallback : []);
  return Array.from(new Set(source
    .map((item) => normalizeReminderTime(item))
    .filter((item): item is string => Boolean(item))))
    .sort((a, b) => a.localeCompare(b));
};

const normalizeRecurrenceType = (value: unknown): HabitRecurrenceType => {
  const text = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return ALLOWED_RECURRENCE_TYPES.has(text) ? text as HabitRecurrenceType : 'DAILY';
};

const normalizeDurationMode = (value: unknown): HabitDurationMode => {
  const text = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return ALLOWED_DURATION_MODES.has(text) ? text as HabitDurationMode : 'FOREVER';
};

const normalizeEndDate = (value: unknown) => {
  if (value === null) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) return null;
  const date = new Date(text.includes('T') ? text : `${text}T23:59:59.999Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const normalizeTotalRepeatTarget = (value: unknown) => {
  if (value === null) return null;
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return null;
  return Math.min(9999, Math.max(1, Math.round(numeric)));
};

const toDateKeyFromDate = (date: Date) => date.toISOString().slice(0, 10);

const normalizeDateKey = (value: unknown) => {
  const text = typeof value === 'string' ? value.trim() : '';
  if (DATE_KEY_PATTERN.test(text)) return text;
  return new Date().toISOString().slice(0, 10);
};

const toCompletionAmount = (value: unknown) => {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return 1;
  return Math.min(99, Math.max(1, Math.round(numeric)));
};

const toCompletedAt = (value: unknown) => {
  if (value === undefined || value === null || value === '') return new Date();
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? new Date() : date;
};

const ensureHabitDurationCompletion = async (habit: Awaited<ReturnType<typeof prisma.habit.findFirstOrThrow>>) => {
  if (habit.isAutoCompleted || habit.isArchived || habit.finishedAt) return habit;

  if (habit.durationMode === 'UNTIL_DATE' && habit.endDate && habit.endDate.getTime() <= Date.now()) {
    const endDate=habit.endDate;
    // Claim the duration transition before writing its automatic completion.
    // Concurrent list/notice requests must not create duplicate history rows.
    return prisma.$transaction(async tx=>{
      const changed=await tx.habit.updateMany({where:{id:habit.id,userId:habit.userId,isAutoCompleted:false,isArchived:false,finishedAt:null,durationMode:'UNTIL_DATE',endDate:endDate},data:{isAutoCompleted:true,autoCompletedAt:new Date()}});
      if(!changed.count)return tx.habit.findUniqueOrThrow({where:{id:habit.id}});
      const existingAutoCompletion = await tx.habitCompletion.findFirst({
        where: { habitId: habit.id, userId: habit.userId, source: 'AUTO_DURATION' }
      });
      if (!existingAutoCompletion) {
        await tx.habitCompletion.create({
          data: {
            habit: { connect: { id: habit.id } },
            user: { connect: { id: habit.userId } },
            amount: habit.targetCount,
            dateKey: toDateKeyFromDate(endDate),
            completedAt: endDate,
            targetAtCompletion: habit.targetCount,
            source: 'AUTO_DURATION',
            recurrenceSnapshot: {
              recurrenceType: habit.recurrenceType,
              intervalDays: habit.intervalDays,
              weekdays: habit.weekdays,
              reminderTime: habit.reminderTime,
              reminderTimes: normalizeReminderTimes(habit.reminderTimes, habit.reminderTime ? [habit.reminderTime] : []),
              durationMode: habit.durationMode,
              endDate: endDate.toISOString(),
              totalRepeatTarget: habit.totalRepeatTarget
            }
          }
        });
      }
      return tx.habit.findUniqueOrThrow({where:{id:habit.id}});
    });
  }

  if (habit.durationMode === 'REPEAT_COUNT' && habit.totalRepeatTarget) {
    const total = await prisma.habitCompletion.aggregate({
      where: { habitId: habit.id, userId: habit.userId },
      _sum: { amount: true }
    });
    if ((total._sum.amount ?? 0) >= habit.totalRepeatTarget) {
      await prisma.habit.updateMany({where:{id:habit.id,userId:habit.userId,isArchived:false,isAutoCompleted:false,finishedAt:null,durationMode:'REPEAT_COUNT',totalRepeatTarget:habit.totalRepeatTarget},data:{isAutoCompleted:true,autoCompletedAt:new Date()}});
      return prisma.habit.findUniqueOrThrow({where:{id:habit.id}});
    }
  }

  return habit;
};

const serializeHabit = async (rawHabit: Awaited<ReturnType<typeof prisma.habit.findFirstOrThrow>>) => {
  const habit = await ensureHabitDurationCompletion(rawHabit);
  const [completionStats, completionTotal, autoCompletionDates] = await Promise.all([
    prisma.habitCompletion.groupBy({
      by: ['dateKey'],
      where: { habitId: habit.id, userId: habit.userId },
      _sum: { amount: true },
      _count: { _all: true },
      _max: { completedAt: true },
      orderBy: { dateKey: 'desc' },
      take: 120
    }),
    prisma.habitCompletion.aggregate({
      where: { habitId: habit.id, userId: habit.userId },
      _sum: { amount: true }
    }),
    prisma.habitCompletion.findMany({
      where: { habitId: habit.id, userId: habit.userId, source: 'AUTO_DURATION' },
      select: { dateKey: true }
    })
  ]);
  const completedTotal = completionTotal._sum.amount ?? 0;
  const durationRemaining = habit.durationMode === 'REPEAT_COUNT' && habit.totalRepeatTarget
    ? Math.max(0, habit.totalRepeatTarget - completedTotal)
    : null;
  const autoCompletionDateKeys = new Set(autoCompletionDates.map((item) => item.dateKey));

  return {
    ...habit,
    weekdays: Array.isArray(habit.weekdays) ? habit.weekdays : [],
    reminderTimes: normalizeReminderTimes(habit.reminderTimes, habit.reminderTime ? [habit.reminderTime] : []),
    completedTotal,
    durationRemaining,
    stats: completionStats.map((item) => ({
      dateKey: item.dateKey,
      amount: item._sum.amount ?? 0,
      events: item._count._all,
      completedAt: item._max.completedAt?.toISOString() ?? null,
      autoCompleted: autoCompletionDateKeys.has(item.dateKey)
    }))
  };
};

export type HabitCompletionNotice={id:string;habitId:string;title:string;completedAt:string;automatic:boolean};
export function habitCompletionNotice(habit:{id:string;name:string;isAutoCompleted:boolean;autoCompletedAt:Date|null;finishedAt:Date|null},since:Date):HabitCompletionNotice|null{
  const automatic=habit.isAutoCompleted&&!!habit.autoCompletedAt;
  const completedAt=automatic?habit.autoCompletedAt:habit.finishedAt;
  if(!completedAt||completedAt<since)return null;
  const iso=completedAt.toISOString();
  return {id:habit.id+':'+iso,habitId:habit.id,title:habit.name,completedAt:iso,automatic};
}
export const habitService = {
  // Reuse the existing central-notice poll. Only due date-limited habits and
  // recently completed rows are read; no full statistics serialization.
  recentCompletionNotices:async(userId:string,now=new Date())=>{
    const since=new Date(now.getTime()-86400000);
    const habits=await prisma.habit.findMany({where:{userId,OR:[{isArchived:false,isAutoCompleted:false,finishedAt:null,durationMode:'UNTIL_DATE',endDate:{lte:now}},{finishedAt:{gte:since}},{isAutoCompleted:true,autoCompletedAt:{gte:since}}]},orderBy:{updatedAt:'asc'}});
    const notices:HabitCompletionNotice[]=[];
    for(const habit of habits){
      const current=habit.durationMode==='UNTIL_DATE'&&!habit.isArchived&&!habit.isAutoCompleted&&!habit.finishedAt&&habit.endDate&&habit.endDate<=now?await ensureHabitDurationCompletion(habit):habit;
      const notice=habitCompletionNotice(current,since);
      if(notice)notices.push(notice);
    }
    return notices.sort((a,b)=>a.completedAt.localeCompare(b.completedAt));
  },
  // The summary API only carries 120 dates. Fetch complete history on demand
  // when a particular habit's tracker is opened, without bloating the list.
  history: async (id: string, userId: string) => {
    await prisma.habit.findFirstOrThrow({ where: { id, userId } });
    const [stats, automatic] = await Promise.all([
      prisma.habitCompletion.groupBy({
        by: ['dateKey'],
        where: { habitId: id, userId },
        _sum: { amount: true },
        _count: { _all: true },
        _max: { completedAt: true },
        orderBy: { dateKey: 'desc' }
      }),
      prisma.habitCompletion.findMany({
        where: { habitId: id, userId, source: 'AUTO_DURATION' },
        select: { dateKey: true }
      })
    ]);
    const automaticDates = new Set(automatic.map((item) => item.dateKey));
    return stats.map((item) => ({
      dateKey: item.dateKey,
      amount: item._sum.amount ?? 0,
      events: item._count._all,
      completedAt: item._max.completedAt?.toISOString() ?? null,
      autoCompleted: automaticDates.has(item.dateKey)
    }));
  },
  list: async (userId: string, includeCompleted = false) => {
    const habits = await prisma.habit.findMany({
      where: { userId, ...(includeCompleted ? {} : { isArchived: false }) },
      orderBy: [{ createdAt: 'asc' }]
    });
    // Serialization also checks duration limits and persists automatic
    // completion. Only habits that remain active should be returned to clients.
    const serializedHabits = await Promise.all(habits.map((habit) => serializeHabit(habit)));
    return includeCompleted ? serializedHabits : serializedHabits.filter((habit) => !habit.isAutoCompleted);
  },

  create: async (userId: string, input: HabitInput) => {
    const recurrenceType = normalizeRecurrenceType(input.recurrenceType);
    const durationMode = normalizeDurationMode(input.durationMode);
    const habit = await prisma.habit.create({
      data: {
        user: { connect: { id: userId } },
        name: normalizeName(input.name),
        icon: normalizeIcon(input.icon),
        color: normalizeColor(input.color),
        targetCount: normalizeTargetCount(input.targetCount ?? 1),
        recurrenceType,
        intervalDays: recurrenceType === 'INTERVAL' ? normalizeIntervalDays(input.intervalDays ?? 2) : null,
        weekdays: recurrenceType === 'WEEKDAYS' ? normalizeWeekdays(input.weekdays) : [],
        reminderTime: normalizeReminderTimes(input.reminderTimes, input.reminderTime ? [input.reminderTime] : [])[0] ?? null,
        reminderTimes: normalizeReminderTimes(input.reminderTimes, input.reminderTime ? [input.reminderTime] : []),
        durationMode,
        endDate: durationMode === 'UNTIL_DATE' ? normalizeEndDate(input.endDate) : null,
        totalRepeatTarget: durationMode === 'REPEAT_COUNT' ? normalizeTotalRepeatTarget(input.totalRepeatTarget) : null
      }
    });
    return serializeHabit(habit);
  },

  update: async (id: string, userId: string, input: HabitInput) => {
    const current = await prisma.habit.findFirstOrThrow({ where: { id, userId } });
    const recurrenceType = input.recurrenceType !== undefined ? normalizeRecurrenceType(input.recurrenceType) : current.recurrenceType;
    const patch: Prisma.HabitUpdateInput = {};

    if (input.name !== undefined) patch.name = normalizeName(input.name, current.name);
    if (input.icon !== undefined) patch.icon = normalizeIcon(input.icon);
    if (input.color !== undefined) patch.color = normalizeColor(input.color);
    if (input.targetCount !== undefined) patch.targetCount = normalizeTargetCount(input.targetCount);
    if (input.recurrenceType !== undefined) patch.recurrenceType = recurrenceType;
    if (input.intervalDays !== undefined || input.recurrenceType !== undefined) {
      patch.intervalDays = recurrenceType === 'INTERVAL' ? normalizeIntervalDays(input.intervalDays ?? current.intervalDays ?? 2) : null;
    }
    if (input.weekdays !== undefined || input.recurrenceType !== undefined) {
      patch.weekdays = recurrenceType === 'WEEKDAYS' ? normalizeWeekdays(input.weekdays ?? current.weekdays) : [];
    }
    if (input.reminderTimes !== undefined || input.reminderTime !== undefined) {
      const reminderTimes = normalizeReminderTimes(input.reminderTimes, input.reminderTime ? [input.reminderTime] : []);
      patch.reminderTimes = reminderTimes;
      patch.reminderTime = reminderTimes[0] ?? null;
      patch.reminderSnoozedUntil = null;
      patch.lastReminderNotifiedKey = null;
    }
    if (input.durationMode !== undefined || input.endDate !== undefined || input.totalRepeatTarget !== undefined) {
      const durationMode = input.durationMode !== undefined ? normalizeDurationMode(input.durationMode) : current.durationMode;
      patch.durationMode = durationMode;
      patch.endDate = durationMode === 'UNTIL_DATE' ? normalizeEndDate(input.endDate ?? current.endDate) : null;
      patch.totalRepeatTarget = durationMode === 'REPEAT_COUNT' ? normalizeTotalRepeatTarget(input.totalRepeatTarget ?? current.totalRepeatTarget) : null;
      patch.isAutoCompleted = false;
      patch.autoCompletedAt = null;
    }
    if (input.isArchived !== undefined) patch.isArchived = Boolean(input.isArchived);

    const habit = await prisma.habit.update({ where: { id }, data: patch });
    return serializeHabit(habit);
  },

  complete: async (id: string, userId: string, input: CompleteHabitInput, notificationCompletionId?: string) => {
    const habit = await prisma.habit.findFirstOrThrow({ where: { id, userId, isArchived: false, isAutoCompleted: false } });
    const dateKey = normalizeDateKey(input.dateKey);
    const completed = await prisma.habitCompletion.aggregate({
      where: { habitId: id, userId, dateKey },
      _sum: { amount: true }
    });
    const completedAmount = completed._sum.amount ?? 0;
    const remainingAmount = Math.max(0, habit.targetCount - completedAmount);
    if (remainingAmount <= 0) return serializeHabit(habit);

    await prisma.habitCompletion.create({
      data: {
        ...(notificationCompletionId ? { id: notificationCompletionId } : {}),
        habit: { connect: { id } },
        user: { connect: { id: userId } },
        amount: Math.min(toCompletionAmount(input.amount ?? 1), remainingAmount),
        dateKey,
        completedAt: toCompletedAt(input.completedAt),
        targetAtCompletion: habit.targetCount,
        recurrenceSnapshot: {
          recurrenceType: habit.recurrenceType,
          intervalDays: habit.intervalDays,
          weekdays: habit.weekdays,
          reminderTime: habit.reminderTime,
          reminderTimes: normalizeReminderTimes(habit.reminderTimes, habit.reminderTime ? [habit.reminderTime] : []),
          durationMode: habit.durationMode,
          endDate: habit.endDate?.toISOString() ?? null,
          totalRepeatTarget: habit.totalRepeatTarget
        }
      }
    });
    return serializeHabit(habit);
  },

  uncomplete: async (id: string, userId: string, input: UncompleteHabitInput) => {
    const habit = await prisma.habit.findFirstOrThrow({ where: { id, userId, isArchived: false } });
    const dateKey = normalizeDateKey(input.dateKey);
    let remainingAmount = toCompletionAmount(input.amount ?? 1);

    await prisma.$transaction(async (tx) => {
      const completions = await tx.habitCompletion.findMany({
        where: { habitId: id, userId, dateKey },
        orderBy: [{ completedAt: 'desc' }, { createdAt: 'desc' }]
      });

      for (const completion of completions) {
        if (remainingAmount <= 0) break;
        const amountToRemove = Math.min(completion.amount, remainingAmount);
        if (amountToRemove >= completion.amount) {
          await tx.habitCompletion.delete({ where: { id: completion.id } });
        } else {
          await tx.habitCompletion.update({
            where: { id: completion.id },
            data: { amount: completion.amount - amountToRemove }
          });
        }
        remainingAmount -= amountToRemove;
      }
    });

    if (habit.durationMode === 'REPEAT_COUNT' && habit.isAutoCompleted) {
      const refreshedHabit = await prisma.habit.update({ where: { id: habit.id }, data: { isAutoCompleted: false, autoCompletedAt: null } });
      return serializeHabit(refreshedHabit);
    }

    return serializeHabit(habit);
  },

  finish: async (id: string, userId: string) => {
    const finishedAt = new Date();
    const result = await prisma.habit.updateMany({
      where: { id, userId, isArchived: false },
      data: {
        isArchived: true,
        finishedAt,
        reminderSnoozedUntil: null,
        lastReminderNotifiedKey: null
      }
    });
    if (result.count === 0) throw new Error('Habit not found');
    return { ok: true as const, finishedAt: finishedAt.toISOString() };
  },

  remove: async (id: string, userId: string) => {
    const deleted = await prisma.habit.deleteMany({ where: { id, userId } });
    if (deleted.count === 0) throw new Error('Habit not found');
  }
};
