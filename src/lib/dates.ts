// Calendar helpers in India time.
const IST = 5.5 * 3600_000;
export const DAY_MS = 86400_000;

export const istDay = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
export const istDayStart = (d = new Date()) => new Date(`${istDay(d)}T00:00:00+05:30`);
export const istMonthStart = (d = new Date()) => new Date(`${istDay(d).slice(0, 7)}-01T00:00:00+05:30`);
/** Monday 00:00 IST of the week containing d. */
export function istWeekStart(d = new Date()) {
  const start = istDayStart(d);
  const dow = new Date(start.getTime() + IST).getUTCDay();
  return new Date(start.getTime() - ((dow + 6) % 7) * DAY_MS);
}

/**
 * Last day of a term of `months` starting on `start`: the day before the same date
 * `months` later. When that month is too short to have the date (31 Mar + 11 months),
 * it is the month's last day. findRenewals() applies the same rule in MongoDB.
 */
export function termEnd(start: Date | string, months: number): Date {
  const s = new Date(start);
  const same = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + months, s.getUTCDate()));
  // An overflow lands in the following month: day 0 of that month is the last day wanted.
  if (same.getUTCDate() !== s.getUTCDate()) return new Date(Date.UTC(same.getUTCFullYear(), same.getUTCMonth(), 0));
  same.setUTCDate(same.getUTCDate() - 1);
  return same;
}
