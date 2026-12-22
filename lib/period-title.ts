import { formatDateLong, type UiLocale } from "@/lib/format";
import type { AnyTranslator } from "@/lib/i18n/translator";
import type { Period } from "@/lib/period";
import { periodLabel } from "@/lib/tax-calendar/titles";

/** "marzo de 2027", "T1 2027", "2027" or the two dates. */
export const periodTitle = (t: AnyTranslator, p: Period, locale: UiLocale) =>
  p.key
    ? periodLabel(t, p.key)
    : t("periods.range", {
        from: formatDateLong(p.from, locale),
        to: formatDateLong(p.to, locale),
      });
