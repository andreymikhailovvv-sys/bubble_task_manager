/** Keep due, unfinished habits visible first without mutating the source list. */
export function prioritizeHabits<T>(habits: readonly T[], scheduled: (habit: T) => boolean, done: (habit: T) => boolean): T[] {
  const rank = (habit: T) => scheduled(habit) ? (done(habit) ? 1 : 0) : 2;
  return [...habits].sort((a,b) => rank(a)-rank(b));
}
