import type { VatCode } from "@/lib/vat";

/** What a document must have before it gets a number (PROMPT 5.8). Pure. */
export type Problem =
  | "company"
  | "customerName"
  | "customerAddress"
  | "customerVat"
  | "serviceDate"
  | "lines"
  | "total"
  | "creditTotal"
  | "creditOverrun"
  | "korText"
  | "reverseText"
  | "exemptText";

export interface CustomerFields {
  name: string;
  addressLine1: string | null;
  postalCode: string | null;
  city: string | null;
  vatNumber: string | null;
}

const EU = "AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|PL|PT|RO|SE|SI|SK|XI";
const EU_VAT = new RegExp(`^(${EU})[A-Z0-9+*]{2,12}$`);
/** Looks like the VAT number of a business in another EU country. Doesn't check it with VIES. */
export const isEuVatNumber = (v: string | null | undefined) =>
  EU_VAT.test((v ?? "").toUpperCase().replace(/[\s.-]/g, ""));

const blank = (v: string | null | undefined) => !v?.trim();

export function documentProblems(d: {
  kind: "invoice" | "credit_note" | "quote";
  companyMissing: readonly string[];
  customer: CustomerFields;
  serviceDateFrom: string | null;
  lines: { vatCode: VatCode }[];
  totalInclCents: number;
  kor: boolean;
  /** Legal texts in the document's language. */
  texts: { kor?: string; reverse?: string; exempt?: string };
}): Problem[] {
  const out: Problem[] = [];
  const uses = (code: VatCode) => d.lines.some((l) => l.vatCode === code);
  if (d.companyMissing.length) out.push("company");
  if (blank(d.customer.name)) out.push("customerName");
  // A quote may go out before we know the address; an invoice may not.
  if (
    d.kind !== "quote" &&
    [d.customer.addressLine1, d.customer.postalCode, d.customer.city].some(blank)
  )
    out.push("customerAddress");
  if (uses("reverse_charge_eu") && !isEuVatNumber(d.customer.vatNumber) && d.kind !== "quote")
    out.push("customerVat");
  if (d.kind === "invoice" && !d.serviceDateFrom) out.push("serviceDate");
  if (!d.lines.length) out.push("lines");
  else if (d.kind === "credit_note" ? d.totalInclCents >= 0 : d.totalInclCents < 0)
    out.push(d.kind === "credit_note" ? "creditTotal" : "total");
  else if (d.kind === "invoice" && d.totalInclCents === 0) out.push("total");
  const charged = d.lines.some((l) => l.vatCode !== "reverse_charge_eu");
  if (d.kor && charged && blank(d.texts.kor)) out.push("korText");
  if (uses("reverse_charge_eu") && blank(d.texts.reverse)) out.push("reverseText");
  if (!d.kor && uses("exempt") && blank(d.texts.exempt)) out.push("exemptText");
  return out;
}

interface Base {
  vatCode: string;
  rateBp: number;
  baseCents: number;
}
/** Whether the credit notes together take off more than the invoice has, for any VAT rate. */
export function creditOverrun(invoice: Base[], notes: Base[][]): boolean {
  const left = new Map<string, number>();
  const key = (b: Base) => `${b.vatCode}|${b.rateBp}`;
  for (const b of invoice) left.set(key(b), (left.get(key(b)) ?? 0) + b.baseCents);
  for (const b of notes.flat()) left.set(key(b), (left.get(key(b)) ?? 0) + b.baseCents);
  return [...left.values()].some((n) => n < 0);
}

/**
 * VAT is rounded per line, so credit notes for parts of a line can come a cent
 * short of (or over) what the invoice charged. The note that brings a rate's
 * base to zero takes exactly the VAT that is left. Returns the lines corrected.
 */
export function settleVat<T extends Base & { vatCents: number }, L extends CreditLine>(
  invoice: T[],
  others: T[][],
  lines: L[],
): L[] {
  const out = lines.map((l) => ({ ...l }));
  const sum = (rows: (Base & { vatCents: number })[], b: Base) =>
    rows
      .filter((r) => r.vatCode === b.vatCode && r.rateBp === b.rateBp)
      .reduce((n, r) => ({ base: n.base + r.baseCents, vat: n.vat + r.vatCents }), {
        base: 0,
        vat: 0,
      });
  for (const b of invoice) {
    const before = sum([...invoice, ...others.flat()], b);
    const own = out.filter((l) => l.vatCode === b.vatCode && l.vatRateBp === b.rateBp);
    const base = own.reduce((n, l) => n + l.lineExclCents, 0);
    if (!own.length || before.base + base !== 0) continue;
    const vat = own.reduce((n, l) => n + l.lineVatCents, 0);
    own.at(-1)!.lineVatCents -= before.vat + vat;
  }
  return out;
}
interface CreditLine {
  vatCode: string;
  vatRateBp: number;
  lineExclCents: number;
  lineVatCents: number;
}
