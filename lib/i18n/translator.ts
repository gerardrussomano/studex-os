import { createTranslator } from "next-intl";
import es from "@/messages/es.json";
import ca from "@/messages/ca.json";
import en from "@/messages/en.json";
import type { UiLocale } from "@/lib/format";

const MESSAGES = { es, ca, en } as const;

/** A translator outside a request (emails, notifications, iCal, cron). */
export type AnyTranslator = {
  (key: string, values?: Record<string, string | number | Date>): string;
  has(key: string): boolean;
};
export function translatorFor(locale: UiLocale): AnyTranslator {
  return createTranslator({
    locale,
    messages: MESSAGES[locale] as unknown as typeof es,
    timeZone: "Europe/Amsterdam",
  }) as unknown as AnyTranslator;
}
