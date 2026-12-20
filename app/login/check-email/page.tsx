import { getTranslations } from "next-intl/server";
import { ArrowLink } from "@/components/brand/arrow-link";

export default async function CheckEmailPage() {
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="type-title text-navy-ink">{t("checkTitle")}</h1>
      <p className="mt-3 text-text">{t("checkBody")}</p>
      <p className="mt-8">
        <ArrowLink href="/login">{t("backToLogin")}</ArrowLink>
      </p>
    </>
  );
}
