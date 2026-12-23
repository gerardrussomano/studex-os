import "server-only";
import { eq } from "drizzle-orm";
import { createTranslator } from "next-intl";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { defaultLocale, type Locale } from "@/i18n/config";
import { sendEmail } from "./send";
import { renderEmailShell } from "./layout";

async function localeFor(email: string): Promise<Locale> {
  const [row] = await db
    .select({ locale: users.locale })
    .from(users)
    .where(eq(users.email, email.toLowerCase()));
  return row?.locale ?? defaultLocale;
}

/** Magic-link sign-in email, in the Studex design system and the user's language. */
export async function sendMagicLinkEmail({ to, url }: { to: string; url: string }) {
  const locale = await localeFor(to);
  const messages = (await import(`../../messages/${locale}.json`)).default;
  const t = createTranslator({ locale, messages, namespace: "email.magicLink" });
  const heading = t("subject");
  const text = `${t("greeting")}\n\n${t("body")}\n\n${url}\n\n${t("footnote")}`;
  const html = renderEmailShell({
    brand: "studex",
    lang: locale,
    eyebrow: "Studex OS",
    heading,
    paragraphs: [t("body")],
    cta: { label: t("cta"), url },
    footnote: t("footnote"),
  });
  const res = await sendEmail({ to, subject: heading, html, text, templateKey: "auth.magic_link" });
  if (!res.ok) throw new Error(`Magic link not sent: ${res.error}`);
}
