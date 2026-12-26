/**
 * All VAT and document-total maths (integer cents, basis points). Rule: round
 * each line, then sum. Halves round away from zero, so a credit note mirrors
 * its invoice to the cent. Pure and client-safe.
 */
export const VAT_CODES = [
  "standard_21",
  "reduced_9",
  "zero",
  "exempt",
  "reverse_charge_eu",
] as const;
export type VatCode = (typeof VAT_CODES)[number];

/** n / d rounded half away from zero, in integers. */
export function divRound(n: number, d: number): number {
  const abs = Math.abs(n);
  const q = Math.floor(abs / d);
  const r = abs - q * d;
  const v = r * 2 >= d ? q + 1 : q;
  return n < 0 && v !== 0 ? -v : v;
}

export interface VatRates {
  standard_21: number;
  reduced_9: number;
}
/** Basis points for a code; codes without VAT give 0. */
export const rateOf = (code: VatCode, rates: VatRates) =>
  code === "standard_21" || code === "reduced_9" ? rates[code] : 0;

/** Quantity has up to three decimals ("1.5"); the unit price excludes VAT. */
export function lineTotals(quantity: string | number, unitPriceCents: number, rateBp: number) {
  const milli = Math.round(Number(quantity) * 1000);
  const exclCents = divRound(milli * unitPriceCents, 1000);
  return { exclCents, vatCents: divRound(exclCents * rateBp, 10_000) };
}

export interface TotalsLine {
  quantity: string | number;
  unitPriceCents: number;
  vatCode: VatCode;
  vatRateBp: number;
}
export const documentTotals = (lines: TotalsLine[]) =>
  sumLines(
    lines.map((l) => {
      const { exclCents, vatCents } = lineTotals(l.quantity, l.unitPriceCents, l.vatRateBp);
      return { ...l, lineExclCents: exclCents, lineVatCents: vatCents };
    }),
  );
/** Totals of lines that already have their amounts. */
export function sumLines(
  lines: { vatCode: VatCode; vatRateBp: number; lineExclCents: number; lineVatCents: number }[],
) {
  const rows = new Map<
    string,
    { vatCode: VatCode; rateBp: number; baseCents: number; vatCents: number }
  >();
  for (const l of lines) {
    const key = `${l.vatCode}|${l.vatRateBp}`;
    const r = rows.get(key) ?? {
      vatCode: l.vatCode,
      rateBp: l.vatRateBp,
      baseCents: 0,
      vatCents: 0,
    };
    r.baseCents += l.lineExclCents;
    r.vatCents += l.lineVatCents;
    rows.set(key, r);
  }
  const vatBreakdown = [...rows.values()].sort(
    (a, b) => VAT_CODES.indexOf(a.vatCode) - VAT_CODES.indexOf(b.vatCode) || b.rateBp - a.rateBp,
  );
  const subtotalExclCents = vatBreakdown.reduce((n, r) => n + r.baseCents, 0);
  const vatTotalCents = vatBreakdown.reduce((n, r) => n + r.vatCents, 0);
  return {
    vatBreakdown,
    subtotalExclCents,
    vatTotalCents,
    totalInclCents: subtotalExclCents + vatTotalCents,
  };
}

export const vatFromInclusive = (inclCents: number, rateBp: number) =>
  divRound(inclCents * rateBp, 10_000 + rateBp);

/**
 * The part of `amount` that belongs to a payment which takes the paid total
 * from `before` to `after`. Works on running totals, so the parts of a fully
 * paid document always add up exactly.
 */
export function allocate(before: number, after: number, total: number, amount: number): number {
  if (total === 0) return 0;
  const share = (paid: number) => {
    const signed = total < 0 ? -1 : 1;
    return divRound(paid * signed * amount, Math.abs(total));
  };
  return share(after) - share(before);
}
