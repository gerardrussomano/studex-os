import { documentTotals, lineTotals, rateOf, type VatCode, type VatRates } from "@/lib/vat";

/** Pricing of invoice and quote lines. Pure and client-safe: the form shows the same totals. */
export interface PriceableLine {
  quantity: number;
  unitPriceCents: number;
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
    const { exclCents, vatCents } = lineTotals(l.quantity, l.unitPriceCents, vat.vatRateBp);
    return { ...l, ...vat, lineExclCents: exclCents, lineVatCents: vatCents };
  });
  return { lines: priced, totals: documentTotals(priced) };
}
