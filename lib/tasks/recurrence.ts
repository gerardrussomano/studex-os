import { addDays, addMonths, daysInMonth } from "@/lib/dates";

/**
 * The subset of RFC 5545 used for recurring tasks:
 * FREQ=DAILY|WEEKLY|MONTHLY|YEARLY;INTERVAL=n[;BYMONTHDAY=d].
 * BYMONTHDAY keeps the intended day after a short month (31 → 28 → 31).
 */
export const RECURRENCES = [
  "daily",
  "weekly",
  "biweekly",
  "monthly",
  "quarterly",
  "yearly",
] as const;
export type Recurrence = (typeof RECURRENCES)[number];

export function recurrenceRule(r: Recurrence, firstDue: string): string {
  const day = Number(firstDue.slice(8));
  switch (r) {
    case "daily":
      return "FREQ=DAILY;INTERVAL=1";
    case "weekly":
      return "FREQ=WEEKLY;INTERVAL=1";
    case "biweekly":
      return "FREQ=WEEKLY;INTERVAL=2";
    case "monthly":
      return `FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=${day}`;
    case "quarterly":
      return `FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=${day}`;
    case "yearly":
      return `FREQ=YEARLY;INTERVAL=1;BYMONTHDAY=${day}`;
  }
}
function parts(rule: string) {
  const p = Object.fromEntries(rule.split(";").map((x) => x.split("=")));
  return {
    freq: p.FREQ,
    interval: Math.max(1, Number(p.INTERVAL ?? 1)),
    day: Number(p.BYMONTHDAY) || null,
  };
}
export function recurrenceOf(rule: string | null): Recurrence | null {
  if (!rule) return null;
  const { freq, interval } = parts(rule);
  if (freq === "DAILY") return "daily";
  if (freq === "WEEKLY") return interval === 2 ? "biweekly" : "weekly";
  if (freq === "MONTHLY") return interval === 3 ? "quarterly" : "monthly";
  return freq === "YEARLY" ? "yearly" : null;
}
/** Next due date after `due`; never before `notBefore` (missed occurrences are skipped, not piled up). */
export function nextOccurrence(rule: string, due: string, notBefore?: string): string {
  const { freq, interval, day } = parts(rule);
  const step = (d: string): string => {
    if (freq === "DAILY") return addDays(d, interval);
    if (freq === "WEEKLY") return addDays(d, 7 * interval);
    const n = addMonths(d, (freq === "YEARLY" ? 12 : 1) * interval);
    const max = daysInMonth(+n.slice(0, 4), +n.slice(5, 7));
    return day ? `${n.slice(0, 8)}${String(Math.min(day, max)).padStart(2, "0")}` : n;
  };
  let next = step(due);
  while (notBefore && next < notBefore) next = step(next);
  return next;
}
