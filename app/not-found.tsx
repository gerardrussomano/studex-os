import Link from "next/link";
import { Button } from "@/components/ui/button";
import { i18n } from "@/lib/i18n/server";

/** An address that doesn't exist, or a record that is gone. */
export default async function NotFound() {
  const { t } = await i18n();
  return (
    <main className="mx-auto grid min-h-dvh max-w-[40em] content-center gap-4 px-6 py-16">
      <h1 className="type-title text-navy-ink">{t("notFoundPage.title")}</h1>
      <p>{t("notFoundPage.body")}</p>
      <p className="mt-2">
        <Button asChild>
          <Link href="/">{t("notFoundPage.home")}</Link>
        </Button>
      </p>
    </main>
  );
}
