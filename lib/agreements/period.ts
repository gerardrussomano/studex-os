import { addDays, isoWeekday } from "@/lib/dates";
import { dutchHolidays } from "@/lib/tax-calendar/holidays";

/** Days to change one's mind (art. 6:230o BW). */
export const WITHDRAWAL_DAYS = 14;

/**
 * The last day to withdraw from a contract made on `concluded`: 14 days, counted
 * from the day after. One that ends on a Saturday, Sunday or official holiday
 * runs until the next working day (Algemene termijnenwet, art. 1 and 3). The
 * holidays are the legal ones, not the list that can be edited in Settings.
 */
export function withdrawUntil(concluded: string): string {
  let d = addDays(concluded, WITHDRAWAL_DAYS);
  const free = (x: string) =>
    isoWeekday(x) > 5 || dutchHolidays(Number(x.slice(0, 4))).some((h) => h.date === x);
  while (free(d)) d = addDays(d, 1);
  return d;
}

/** Whole years on a day. Born on 29 February: a year older on 1 March. */
export function ageOn(born: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(born.slice(0, 4));
  return today.slice(5) < born.slice(5) ? years - 1 : years;
}

/** Until when we may not start, or null when we may. */
export const holdUntil = (
  q: { status: string; earlyStart: boolean | null; withdrawUntil: string | null },
  today: string,
): string | null =>
  q.status === "accepted" && !q.earlyStart && q.withdrawUntil && today <= q.withdrawUntil
    ? addDays(q.withdrawUntil, 1)
    : null;
