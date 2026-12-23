import Link from "next/link";
import { PageHeader } from "@/components/brand/page-header";
import { Button } from "@/components/ui/button";
import { i18n } from "@/lib/i18n/server";

export default async function NotFound() {
  const { t } = await i18n();
  return (
    <>
      <PageHeader title={t("notFoundPage.title")} lead={t("notFoundPage.body")} />
      <Button asChild>
        <Link href="/">{t("notFoundPage.home")}</Link>
      </Button>
    </>
  );
}
