import { allocate, divRound, type VatCode } from "@/lib/vat";

export const PAYMENT_TRIGGERS = ["start", "application_submitted", "date", "other"] as const;

export interface SchedulePart {
  label: string;
  amountCents: number;
  trigger: (typeof PAYMENT_TRIGGERS)[number];
  dueDate: string | null;
  milestone: string | null;
}
/** Half when we start, half when the application goes out; together exactly the total. */
export function defaultSchedule(totalCents: number, label: (n: number) => string): SchedulePart[] {
  if (totalCents <= 0) return [];
  const first = divRound(totalCents, 2);
  const parts = [
    { amountCents: first, trigger: "start" as const },
    { amountCents: totalCents - first, trigger: "application_submitted" as const },
  ].filter((p) => p.amountCents > 0);
  return parts.map((p, i) => ({ ...p, label: label(i + 1), dueDate: null, milestone: null }));
}

/**
 * What a payment takes from each VAT code of the contract. Works on running
 * totals, so the payments together charge every code exactly once.
 */
export function splitPayment(
  groups: { vatCode: VatCode; inclCents: number }[],
  amounts: number[],
  index: number,
): { vatCode: VatCode; inclCents: number }[] {
  const total = amounts.reduce((n, a) => n + a, 0);
  const before = amounts.slice(0, index).reduce((n, a) => n + a, 0);
  const amount = amounts[index];
  const out = groups.map((g) => ({
    vatCode: g.vatCode,
    inclCents: allocate(before, before + amount, total, g.inclCents),
  }));
  // Rounding: the last code takes the cent that is left.
  const rest = amount - out.reduce((n, g) => n + g.inclCents, 0);
  out[out.length - 1].inclCents += rest;
  return out.filter((g) => g.inclCents !== 0);
}
