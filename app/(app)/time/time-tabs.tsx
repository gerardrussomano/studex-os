import { LinkTabs } from "@/components/ui/link-tabs";
import { i18n } from "@/lib/i18n/server";

export async function TimeTabs({
  current,
}: {
  current: "/time" | "/time/entries" | "/time/reports";
}) {
  const { t } = await i18n();
  return (
    <LinkTabs
      label={t("nav.time")}
      current={current}
      items={[
        { href: "/time", label: t("time.tabs.week") },
        { href: "/time/entries", label: t("time.tabs.entries") },
        { href: "/time/reports", label: t("time.tabs.reports") },
      ]}
    />
  );
}
