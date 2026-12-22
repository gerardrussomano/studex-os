import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { Button } from "@/components/ui/button";
import { i18n } from "@/lib/i18n/server";

export default async function NotFound() {
  const { t } = await i18n();
  return (
    <EmptyState
      title={t("notFoundPage.title")}
      body={t("notFoundPage.body")}
      action={
        <Button asChild>
          <Link href="/">{t("notFoundPage.home")}</Link>
        </Button>
      }
    />
  );
}
