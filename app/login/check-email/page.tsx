import { getTranslations } from "next-intl/server";
import Link from "next/link";

export default async function CheckEmailPage() {
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="type-title text-navy-ink">{t("checkTitle")}</h1>
      <p className="mt-3 text-text">{t("checkBody")}</p>
      <p className="mt-8">
        {/* Backward action: a plain link, the brand arrow is only for forward actions. */}
        <Link href="/login" className="font-semibold text-navy-ink underline underline-offset-4">
          {t("backToLogin")}
        </Link>
      </p>
    </>
  );
}
