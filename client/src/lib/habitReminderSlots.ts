export type HabitReminderSlot = { id: number; time: string };

const validTime = (time: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);

export function normalizeHabitReminderTimes(times: string[]): string[] {
  return Array.from(new Set(times.filter(validTime))).sort((a, b) => a.localeCompare(b));
}

export function habitReminderSlotsFromTimes(times: string[]): HabitReminderSlot[] {
  return normalizeHabitReminderTimes(times).map((time, id) => ({ id, time }));
}

export function addHabitReminderSlot(slots: HabitReminderSlot[]): HabitReminderSlot[] {
  const used = new Set(slots.map((slot) => slot.time));
  // Start at 09:00; prefer whole hours, then use an available minute.
  for (let offset = 0; offset < 1440; offset++) {
    const minute = (540 + (offset % 24) * 60 + Math.floor(offset / 24)) % 1440;
    const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
    if (!used.has(time)) {
      return [...slots, { id: Math.max(-1, ...slots.map((slot) => slot.id)) + 1, time }];
    }
  }
  return slots;
}

export function updateHabitReminderSlot(slots: HabitReminderSlot[], id: number, time: string): HabitReminderSlot[] {
  if (!validTime(time)) return slots;
  // Do not sort or deduplicate while the native wheel is moving. Its row
  // must retain its identity even when it briefly passes another slot's time.
  return slots.map((slot) => slot.id === id ? { ...slot, time } : slot);
}

export function removeHabitReminderSlot(slots: HabitReminderSlot[], id: number): HabitReminderSlot[] {
  return slots.filter((slot) => slot.id !== id);
}
