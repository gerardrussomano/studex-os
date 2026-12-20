/**
 * Formatting rules (PROMPT §1): EUR, Europe/Amsterdam, Spanish number
 * formatting everywhere ("2.694 €", non-breaking space before €), dates
 * written out ("15 de enero de 2027") or short ("15 ene 2027").
 */
export const TIME_ZONE = "Europe/Amsterdam";
export type UiLocale = "es" | "ca" | "en";
export const NBSP = "\u00a0";

const INTL_LOCALE: Record<UiLocale, string> = { es: "es-ES", ca: "ca-ES", en: "en-GB" };

/** Money from integer cents. `decimals: "auto"` drops ",00" on whole euros. */
export function formatMoney(cents: number, opts: { decimals?: "auto" | "always" } = {}): string {
  if (!Number.isInteger(cents)) throw new Error(`formatMoney expects integer cents, got ${cents}`);
  const whole = cents % 100 === 0;
  const digits = opts.decimals === "always" || !whole ? 2 : 0;
  const n = new Intl.NumberFormat("es-ES", {
    useGrouping: "always",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(cents / 100);
  return `${n}${NBSP}€`;
}

/** Plain number with Spanish grouping, e.g. hours "1.225". */
export function formatNumber(n: number, fractionDigits = 0): string {
  return new Intl.NumberFormat("es-ES", {
    useGrouping: "always",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(n);
}

type DateInput = Date | string;
function toDate(d: DateInput): Date {
  if (d instanceof Date) return d;
  // a bare ISO date (YYYY-MM-DD) is a calendar date: pin it to noon UTC so the
  // Amsterdam calendar day never shifts
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00Z`) : new Date(d);
}

function parts(d: DateInput) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "numeric",
    year: "numeric",
  }).formatToParts(toDate(d));
  const get = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { day: get("day"), month: get("month"), year: get("year") };
}

const SHORT_MONTHS: Record<UiLocale, string[]> = {
  es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"],
  ca: ["gen", "febr", "març", "abr", "maig", "juny", "jul", "ag", "set", "oct", "nov", "des"],
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
};

/** "15 ene 2027" — tables and timelines. */
export function formatDateShort(d: DateInput, locale: UiLocale = "es"): string {
  const { day, month, year } = parts(d);
  return `${day} ${SHORT_MONTHS[locale][month - 1]} ${year}`;
}

/** "15 de enero de 2027" / "15 de gener de 2027" / "15 January 2027". */
export function formatDateLong(d: DateInput, locale: UiLocale = "es"): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    timeZone: TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(toDate(d));
}

/** "09:30" in Amsterdam time. */
export function formatTime(d: DateInput): string {
  return new Intl.DateTimeFormat("es-ES", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(toDate(d));
}

/** Today's calendar date in Amsterdam as YYYY-MM-DD. */
export function todayInAmsterdam(now: Date = new Date()): string {
  const { day, month, year } = parts(now);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Whole days from `from` (default today, Amsterdam) to a calendar date. */
export function daysUntil(isoDate: string, now: Date = new Date()): number {
  const [ty, tm, td] = todayInAmsterdam(now).split("-").map(Number);
  const [y, m, d] = isoDate.split("-").map(Number);
  const a = Date.UTC(ty, tm - 1, td);
  const b = Date.UTC(y, m - 1, d);
  return Math.round((b - a) / 86_400_000);
}
