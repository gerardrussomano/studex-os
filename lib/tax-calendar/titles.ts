import type { AnyTranslator } from "@/lib/i18n/translator";
import { formatMoney } from "@/lib/format";
import type { TaxEventMeta } from "./generate";

/** "T1 2027", "marzo de 2027", "2027" in the reader's language. */
export function periodLabel(t: AnyTranslator, key: string): string {
  const base = key.split(":")[0];
  let m = /^(\d{4})-Q(\d)$/.exec(base);
  if (m) return t("periods.quarter", { q: m[2], year: m[1] });
  m = /^(\d{4})-(\d{2})$/.exec(base);
  if (m) return t("periods.month", { month: t(`months.${Number(m[2])}`), year: m[1] });
  return base;
}

export function taxEventTitle(
  t: AnyTranslator,
  e: { ruleCode: string; periodKey: string; meta: unknown },
  personName?: string | null,
): string {
  const meta = (e.meta ?? {}) as TaxEventMeta;
  const kind = meta.kind && meta.kind !== "due" ? `_${meta.kind}` : "";
  const key = `taxEvents.${e.ruleCode}${kind}`;
  const title = t(t.has(key) ? key : `taxEvents.${e.ruleCode}`, {
    period: periodLabel(t, e.periodKey),
    amount: meta.amountCents !== undefined ? formatMoney(meta.amountCents) : "",
  });
  return personName ? `${title} · ${personName}` : title;
}
