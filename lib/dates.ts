/**
 * Calendar-date maths on ISO strings (YYYY-MM-DD). Dates are pinned to UTC
 * midnight only inside each function, so no time zone can shift a day.
 * Client-safe.
 */
const DAY = 86_400_000;
const parse = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day);
};
const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const pad = (n: number) => String(n).padStart(2, "0");

export function isIsoDate(v: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(parse(v)) && fmt(parse(v)) === v;
}
export const isoDate = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
export const addDays = (d: string, n: number) => fmt(parse(d) + n * DAY);
export const diffDays = (from: string, to: string) => Math.round((parse(to) - parse(from)) / DAY);
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Adds months, clamping to the last day (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(d: string, n: number): string {
  const [y, m, day] = d.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return isoDate(ny, nm, Math.min(day, daysInMonth(ny, nm)));
}
export const startOfMonth = (d: string) => `${d.slice(0, 7)}-01`;
export const endOfMonth = (d: string) =>
  isoDate(+d.slice(0, 4), +d.slice(5, 7), daysInMonth(+d.slice(0, 4), +d.slice(5, 7)));

/** 1 = Monday … 7 = Sunday. */
export const isoWeekday = (d: string) => new Date(parse(d)).getUTCDay() || 7;
export const startOfWeek = (d: string) => addDays(d, 1 - isoWeekday(d));

export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
/** Whole Monday–Sunday weeks covering the month of `d`. */
export function monthGrid(d: string): string[] {
  const last = endOfMonth(d);
  return dateRange(startOfWeek(startOfMonth(d)), addDays(last, 7 - isoWeekday(last)));
}

export const quarterOf = (d: string) => Math.ceil(+d.slice(5, 7) / 3);
export const quarterKey = (d: string) => `${d.slice(0, 4)}-Q${quarterOf(d)}`;

/** First and last day of "2027-Q1", "2027-03" or "2027". */
export function periodRange(key: string): { from: string; to: string } | null {
  let m = /^(\d{4})-Q([1-4])$/.exec(key);
  if (m) {
    const from = isoDate(+m[1], (+m[2] - 1) * 3 + 1, 1);
    return { from, to: endOfMonth(addMonths(from, 2)) };
  }
  m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(key);
  if (m) return { from: `${key}-01`, to: endOfMonth(`${key}-01`) };
  if (/^\d{4}$/.test(key)) return { from: `${key}-01-01`, to: `${key}-12-31` };
  return null;
}

/** ISO week number (for the timesheet heading). */
export function isoWeekNumber(d: string): number {
  const thursday = addDays(startOfWeek(d), 3);
  return Math.floor(diffDays(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
}

const wall = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Amsterdam",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
/** Amsterdam wall-clock parts of an instant. */
export function amsterdamParts(at: Date): { date: string; time: string; hour: number } {
  const p = Object.fromEntries(wall.formatToParts(at).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}`,
    hour: Number(p.hour),
  };
}
/** The instant of an Amsterdam wall-clock date and time (DST-aware). */
export function amsterdamToUtc(date: string, time = "00:00"): Date {
  const [h, m] = time.split(":").map(Number);
  const wanted = parse(date) + (h * 60 + m) * 60_000;
  let guess = wanted;
  for (let i = 0; i < 2; i++) {
    const p = amsterdamParts(new Date(guess));
    const [ph, pm] = p.time.split(":").map(Number);
    guess += wanted - (parse(p.date) + (ph * 60 + pm) * 60_000);
  }
  return new Date(guess);
}
