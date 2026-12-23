import "server-only";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { UiLocale } from "@/lib/format";
import type { AnyTranslator } from "./translator";

/** Root translator (full keys, dynamic keys allowed) plus the locale, for pages. */
export async function i18n(): Promise<{ t: AnyTranslator; locale: UiLocale }> {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  return { t: t as unknown as AnyTranslator, locale: locale as UiLocale };
}
/** `export const generateMetadata = pageTitle("nav.contacts")` */
export const pageTitle = (key: string) => async () => ({ title: (await i18n()).t(key) });

/** Tab title of one record; without a record, the default title stays. */
export const titleOf = (name: string | null | undefined): Metadata => (name ? { title: name } : {});
