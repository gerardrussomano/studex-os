import { LinkTabs } from "@/components/ui/link-tabs";
import { i18n } from "@/lib/i18n/server";

export async function DocumentTabs({
  current,
}: {
  current: "/documents" | "/documents/templates";
}) {
  const { t } = await i18n();
  return (
    <LinkTabs
      label={t("nav.documents")}
      current={current}
      items={[
        { href: "/documents", label: t("documents.tabs.files") },
        { href: "/documents/templates", label: t("documents.tabs.templates") },
      ]}
    />
  );
}
