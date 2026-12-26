import {
  divRound,
  lineTotals,
  rateOf,
  sumLines,
  type VatCode,
  vatFromInclusive,
  type VatRates,
} from "@/lib/vat";

/** Pricing of invoice and quote lines. Pure and client-safe: the form shows the same totals. */
export interface PriceableLine {
  quantity: number;
  unitPriceCents: number;
  /** What one costs in the end. When set, it leads and the price without VAT follows from it. */
  unitPriceInclCents?: number | null;
  vatCode: VatCode;
}
export type VatRule = (code: VatCode) => { vatCode: VatCode; vatRateBp: number };

/**
 * The VAT a line gets. Under the KOR nothing is charged on Dutch sales, which
 * are then exempt; a reverse charge to another EU country stays what it is.
 */
export const vatFor =
  (rates: VatRates, kor: boolean): VatRule =>
  (code) =>
    kor && code !== "reverse_charge_eu"
      ? { vatCode: "exempt", vatRateBp: 0 }
      : { vatCode: code, vatRateBp: rateOf(code, rates) };

export function priceLines<T extends PriceableLine>(lines: T[], rule: VatRule) {
  const priced = lines.map((l) => {
    const vat = rule(l.vatCode);
    if (l.unitPriceInclCents != null) {
      const milli = Math.round(l.quantity * 1000);
      const inclCents = divRound(milli * l.unitPriceInclCents, 1000);
      const lineVatCents = vatFromInclusive(inclCents, vat.vatRateBp);
      const unitVat = vatFromInclusive(l.unitPriceInclCents, vat.vatRateBp);
      return {
        ...l,
        ...vat,
        unitPriceCents: l.unitPriceInclCents - unitVat,
        lineExclCents: inclCents - lineVatCents,
        lineVatCents,
      };
    }
    const { exclCents, vatCents } = lineTotals(l.quantity, l.unitPriceCents, vat.vatRateBp);
    return { ...l, ...vat, lineExclCents: exclCents, lineVatCents: vatCents };
  });
  return { lines: priced, totals: sumLines(priced) };
}
