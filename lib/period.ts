import { addDays, isIsoDate, periodRange, quarterKey } from "@/lib/dates";

/** Reporting periods kept in the URL: "2027-03", "2027-Q1", "2027", or from/to. Pure, client-safe. */
export type PeriodKind = "month" | "quarter" | "year";
export interface Period {
  kind: PeriodKind | "custom";
  key: string | null;
  from: string;
  to: string;
  prev: string | null;
  next: string | null;
}

export const periodOf = (kind: PeriodKind, date: string) =>
  kind === "month" ? date.slice(0, 7) : kind === "quarter" ? quarterKey(date) : date.slice(0, 4);

const kindOf = (key: string): PeriodKind =>
  key.length === 4 ? "year" : key.includes("Q") ? "quarter" : "month";

export function resolvePeriod(
  p: { period?: string; from?: string; to?: string },
  today: string,
  fallback: PeriodKind,
): Period {
  if (p.from && p.to && isIsoDate(p.from) && isIsoDate(p.to) && p.from <= p.to)
    return { kind: "custom", key: null, from: p.from, to: p.to, prev: null, next: null };
  const asked = p.period && /^\d{4}(-(0[1-9]|1[0-2]|Q[1-4]))?$/.test(p.period) ? p.period : null;
  const key = asked ?? periodOf(fallback, today);
  const kind = kindOf(key);
  const { from, to } = periodRange(key)!;
  return {
    kind,
    key,
    from,
    to,
    prev: periodOf(kind, addDays(from, -1)),
    next: periodOf(kind, addDays(to, 1)),
  };
}

/** The period a VAT return covers, by how often we file. */
export const FILING_PERIOD = { monthly: "month", quarterly: "quarter", yearly: "year" } as const;
