const minute = 60_000;
const halfHour = 30 * minute;
const day = 24 * 60 * minute;

/** The model classifies the user's timing intent. The server alone chooses an
 * inferred task deadline using the actual analysis time and existing slots. */
export function androidNoticeTaskDeadline(
  mode: unknown, date: unknown, now: number, occupied: readonly number[]
): string | null {
  const validDate = typeof date === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(date)
    ? Date.parse(date) : NaN;
  const free = (time: number) => occupied.every(other => Math.abs(other - time) >= halfHour);
  const iso = (time: number) => new Date(time).toISOString();
  if (mode === 'at') return validDate > now ? iso(validDate) : null;
  if (mode === 'soon') {
    // Start roughly half an hour from NOW, not from a possibly old notification.
    const first = Math.ceil((now + halfHour) / (5 * minute)) * 5 * minute;
    for (let time = first; time <= now + 6 * 60 * minute; time += halfHour) {
      if (free(time)) return iso(time);
    }
    return null;
  }
  if (mode === 'before' && validDate > now) {
    // Usually leave 30 minutes. For an imminent cutoff, retain a smaller
    // positive buffer instead of moving a task into the past.
    const preferred = validDate - halfHour;
    const first = preferred > now ? preferred : now + Math.floor((validDate - now) / 2);
    if (first <= now || first >= validDate) return null;
    const lower = Math.max(now, first - 7 * day);
    for (let time = first; time > lower; time -= halfHour) {
      if (free(time)) return iso(time);
    }
    // A hard cutoff is real even if the user's schedule is full. Don't invent
    // a later deadline or a conflicting supposedly-free time.
    return null;
  }
  return null; // No explicit timing intent, invalid date, or expired cutoff.
}
