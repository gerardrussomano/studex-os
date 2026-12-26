import { type DocLanguage, docTranslator } from "@/lib/i18n/documents";
import ca from "@/messages/documents/ca.json";
import en from "@/messages/documents/en.json";
import es from "@/messages/documents/es.json";
import nl from "@/messages/documents/nl.json";

type Own = Exclude<keyof typeof es.withdraw, "errors">;
export type WithdrawTexts = Record<Own, string> & { errors: Record<string, string> };
const TEXTS = { es, ca, en, nl };
/** The texts of the withdrawal form, for the browser to fill in. */
export function withdrawTexts(lang: DocLanguage): WithdrawTexts {
  const t = docTranslator(lang);
  const w = TEXTS[lang].withdraw;
  return {
    ...w,
    errors: { ...w.errors, busy: t("errors.busy"), unexpected: t("errors.unexpected") },
  };
}
