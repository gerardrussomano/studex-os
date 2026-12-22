import { lineTotals, type VatCode } from "./index";

/**
 * The boxes ("rubrieken") of the Dutch btw-aangifte. Pure. The app fills the
 * ones its data covers; the others stay empty for the accountant.
 */
export const VAT_BOXES = [
  "1a",
  "1b",
  "1c",
  "1d",
  "1e",
  "2a",
  "3a",
  "3b",
  "3c",
  "4a",
  "4b",
] as const;
export type VatBox = (typeof VAT_BOXES)[number];
export const FILLED_BOXES = ["1a", "1b", "1e", "3b", "4b"] as const;

export interface SaleRow {
  vatCode: VatCode;
  baseCents: number;
  vatCents: number;
}
export interface PurchaseRow {
  vatCode: VatCode;
  inclCents: number;
  vatCents: number;
  /** Under the KOR no input VAT is deducted. */
  kor?: boolean;
}

/** The VAT you owe yourself on a purchase with EU reverse charge. */
export const reverseVat = (inclCents: number, rateBp: number) =>
  lineTotals(1, inclCents, rateBp).vatCents;

const SALE_BOX: Partial<Record<VatCode, VatBox>> = {
  standard_21: "1a",
  reduced_9: "1b",
  zero: "1e",
  reverse_charge_eu: "3b",
};

export function buildVatReturn({
  sales,
  expenses,
  reverseRateBp,
}: {
  sales: readonly SaleRow[];
  expenses: readonly PurchaseRow[];
  /** Rate applied to purchases with EU reverse charge. */
  reverseRateBp: number;
}) {
  const boxes: Record<VatBox, { base: number; vat: number | null }> = Object.fromEntries(
    VAT_BOXES.map((b) => [b, { base: 0, vat: ["1a", "1b", "4b"].includes(b) ? 0 : null }]),
  ) as never;
  let exemptBase = 0;
  for (const s of sales) {
    const box = SALE_BOX[s.vatCode];
    if (!box) {
      exemptBase += s.baseCents;
      continue;
    }
    boxes[box].base += s.baseCents;
    if (boxes[box].vat !== null) boxes[box].vat += s.vatCents;
  }
  let input = 0;
  for (const e of expenses) {
    if (e.vatCode === "reverse_charge_eu") {
      const vat = reverseVat(e.inclCents, reverseRateBp);
      boxes["4b"].base += e.inclCents;
      boxes["4b"].vat! += vat;
      if (!e.kor) input += vat;
    } else if (!e.kor) input += e.vatCents;
  }
  const due = boxes["1a"].vat! + boxes["1b"].vat! + boxes["4b"].vat!;
  return { boxes, due, input, balance: due - input, exemptBase };
}
export type VatReturn = ReturnType<typeof buildVatReturn>;
