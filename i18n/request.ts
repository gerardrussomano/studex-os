import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "./config";

/**
 * No locale in the URL (internal app): the UI language comes from the
 * NEXT_LOCALE cookie, which is set from the user's profile on sign-in and
 * when they change it in Ajustes.
 */
export default getRequestConfig(async () => {
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(fromCookie) ? fromCookie : defaultLocale;
  return {
    locale,
    timeZone: "Europe/Amsterdam",
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
