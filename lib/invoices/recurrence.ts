import { addDays, addMonths, daysInMonth } from "@/lib/dates";

export const RECURRENCES = ["monthly", "quarterly", "yearly"] as const;
export type Recurrence = (typeof RECURRENCES)[number];
export const AUTO_SEND = ["draft", "issue", "issue_and_send"] as const;
const MONTHS = { monthly: 1, quarterly: 3, yearly: 12 };

/** The run after `date`, on `anchorDay` or the last day of a shorter month. */
export function nextRun(date: string, every: Recurrence, anchorDay: number): string {
  const month = addMonths(`${date.slice(0, 7)}-01`, MONTHS[every]).slice(0, 7);
  const last = daysInMonth(+month.slice(0, 4), +month.slice(5, 7));
  return `${month}-${String(Math.min(anchorDay, last)).padStart(2, "0")}`;
}
/** The service period an invoice covers: from its run to the day before the next. */
export const runPeriod = (date: string, every: Recurrence, anchorDay: number) => ({
  from: date,
  to: addDays(nextRun(date, every, anchorDay), -1),
});
