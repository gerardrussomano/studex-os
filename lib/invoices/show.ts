import { formatMoney, formatNumber } from "@/lib/format";
import type { DocTranslator } from "@/lib/i18n/documents";

/** How amounts read on documents, the same in the PDF and on the page. */
export const docMoney = (cents: number) => formatMoney(cents, { decimals: "always" });
export const docQuantity = (n: number) =>
  formatNumber(n, Number.isInteger(n) ? 0 : (String(n).split(".")[1]?.length ?? 0));
export const rateText = (bp: number) => formatNumber(bp / 100, bp % 100 ? 1 : 0);
export const lineVatText = (l: { vatCode: string; vatRateBp: number }, t: DocTranslator) =>
  l.vatCode === "exempt"
    ? t("exemptShort")
    : l.vatCode === "reverse_charge_eu"
      ? t("reverseShort")
      : `${rateText(l.vatRateBp)} %`;
