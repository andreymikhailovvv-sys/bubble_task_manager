export type RecurrencePeriod = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
export type RecurrenceSlot = { time: string; weekday?: number; monthDay?: number; month?: number };
export type RecurrenceRule = {
  rrule: string; timezone: string; until: string | null; slots?: RecurrenceSlot[];
};

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
export const recurrenceWeekdays = [
  { value: 1, label: 'Пн' }, { value: 2, label: 'Вт' },
  { value: 3, label: 'Ср' }, { value: 4, label: 'Чт' },
  { value: 5, label: 'Пт' }, { value: 6, label: 'Сб' },
  { value: 7, label: 'Вс' }
];
export const defaultRecurrenceSlots = (): RecurrenceSlot[] => [{ time: '09:00', weekday: 1, monthDay: 1, month: 1 }];
export function buildManualRecurrence(period: RecurrencePeriod, slots: RecurrenceSlot[], timezone: string): { schedule: RecurrenceRule; summary: string } {
  if (!slots.length || slots.length > 31) throw new Error('Укажите от 1 до 31 повторения.');
  const checked = slots.map((slot) => {
    if (!timePattern.test(slot.time)) throw new Error('Выберите корректное время для каждого повторения.');
    if (period === 'WEEKLY' && (!Number.isInteger(slot.weekday) || slot.weekday! < 1 || slot.weekday! > 7)) throw new Error('Выберите день недели.');
    if ((period === 'MONTHLY' || period === 'YEARLY') && (!Number.isInteger(slot.monthDay) || slot.monthDay! < 1 || slot.monthDay! > 31)) throw new Error('Выберите день месяца.');
    if (period === 'YEARLY' && (!Number.isInteger(slot.month) || slot.month! < 1 || slot.month! > 12 || slot.monthDay! > new Date(Date.UTC(2024,slot.month!,0)).getUTCDate())) throw new Error('Выберите существующие месяц и число.');
    return {
      time: slot.time,
      ...(period === 'WEEKLY' ? { weekday: slot.weekday } : {}),
      ...((period === 'MONTHLY' || period === 'YEARLY') ? { monthDay: slot.monthDay } : {}),
      ...(period === 'YEARLY' ? { month: slot.month } : {})
    };
  });
  if (new Set(checked.map((item) => JSON.stringify(item))).size !== checked.length) throw new Error('Повторения с одинаковыми днями и временем совпадают. Измените один из них.');
  const schedule = { rrule: 'FREQ=' + period, timezone, until: null, slots: checked };
  const unit = period === 'DAILY' ? 'день' : period === 'WEEKLY' ? 'неделю' : period === 'YEARLY' ? 'год' : 'месяц';
  return { schedule, summary: checked.length + ' раз в ' + unit };
}
/** New financial schedules use the selected operation day, not the device's current day. */
export function defaultEconomicRecurrence(date: string, timezone: string): RecurrenceRule {
  const day = Number(/^\d{4}-\d{2}-(\d{2})$/.exec(date)?.[1]);
  return buildManualRecurrence('MONTHLY', [{ time: '09:00', monthDay: Number.isInteger(day) && day >= 1 && day <= 31 ? day : 1 }], timezone).schedule;
}

export function loadManualRecurrence(value: unknown): { period: RecurrencePeriod; slots: RecurrenceSlot[] } | null {
  if (!value || typeof value !== 'object') return null;
  const rule = value as Partial<RecurrenceRule>;
  if (!Array.isArray(rule.slots) || rule.slots.length === 0) return null;
  const period = /^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(?:;|$)/.exec(rule.rrule ?? '')?.[1] as RecurrencePeriod | undefined;
  if (!period) return null;
  try {
    buildManualRecurrence(period, rule.slots, rule.timezone || 'Europe/Moscow');
    return { period, slots: rule.slots };
  } catch { return null; }
}
