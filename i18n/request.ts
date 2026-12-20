import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { getCurrentUser } from "@/lib/auth/session";
import { defaultLocale, isLocale, LOCALE_COOKIE } from "./config";

/**
 * No locale in the URL (internal app). Signed in, the UI language is the one
 * stored on the user (Ajustes → Perfil), so it follows them to every device.
 * Signed out (login), it comes from the NEXT_LOCALE cookie, which the profile
 * form also sets.
 */
export default getRequestConfig(async () => {
  const user = await getCurrentUser();
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = user?.locale ?? (isLocale(fromCookie) ? fromCookie : defaultLocale);
  return {
    locale,
    timeZone: "Europe/Amsterdam",
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
