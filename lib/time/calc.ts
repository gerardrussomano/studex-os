import { diffDays, isoDate } from "@/lib/dates";
import { formatNumber } from "@/lib/format";

/** Hour maths. Pure and client-safe; everything is whole minutes. */
export const DAY_MINUTES = 1440;

/** "1:30", "1,5", "45m", "1h 30" → minutes. Null if unclear or over a day. */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, "");
  let minutes: number | null = null;
  let m = /^(\d{1,2}):([0-5]\d)$/.exec(s) ?? /^(\d{1,2})h([0-5]?\d)(?:m|min)?$/.exec(s);
  if (m) minutes = +m[1] * 60 + +m[2];
  else if ((m = /^(\d{1,4})(?:m|min)$/.exec(s))) minutes = +m[1];
  else if ((m = /^(\d{1,2}(?:[.,]\d{1,2})?)h?$/.exec(s)))
    minutes = Math.round(Number(m[1].replace(",", ".")) * 60);
  return minutes !== null && minutes <= DAY_MINUTES ? minutes : null;
}

/** 90 → "1:30". */
export const formatDuration = (minutes: number) =>
  `${formatNumber(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, "0")}`;

/** Hours × rate, rounded per entry. */
export const valueCents = (minutes: number, rateCents: number | null) =>
  Math.round((minutes * (rateCents ?? 0)) / 60);

/** Days needed before a pace says anything useful. */
const MIN_DAYS = 14;

/**
 * Progress towards the yearly hours target. The projection extends the
 * average pace since 1 January (or since the company started, if later) to
 * 31 December. It's an estimate, never a statement about the criterion itself.
 */
export function hoursProjection(o: {
  minutes: number;
  /** Hours. */
  target: number;
  year: number;
  today: string;
  startDate?: string | null;
}) {
  const first = isoDate(o.year, 1, 1);
  const last = isoDate(o.year, 12, 31);
  const from = o.startDate && o.startDate > first ? o.startDate : first;
  const targetMinutes = o.target * 60;
  const remainingMinutes = Math.max(0, targetMinutes - o.minutes);
  let projectedMinutes: number | null = null;
  let weeklyNeededMinutes: number | null = null;
  if (o.today > last) {
    projectedMinutes = o.minutes;
    weeklyNeededMinutes = 0;
  } else if (o.today >= from) {
    const elapsed = diffDays(from, o.today) + 1;
    if (elapsed >= MIN_DAYS)
      projectedMinutes = Math.round((o.minutes / elapsed) * (diffDays(from, last) + 1));
    weeklyNeededMinutes = Math.ceil(remainingMinutes / (Math.max(1, diffDays(o.today, last)) / 7));
  }
  return {
    percent: targetMinutes ? Math.floor((o.minutes / targetMinutes) * 100) : 100,
    targetMinutes,
    remainingMinutes,
    projectedMinutes,
    weeklyNeededMinutes,
  };
}
