import { LinkTabs } from "@/components/ui/link-tabs";
import { i18n } from "@/lib/i18n/server";

const TABS = [
  ["/book", "expenses"],
  ["/book/income", "income"],
  ["/book/bank", "bank"],
  ["/book/mileage", "mileage"],
  ["/book/reports", "reports"],
  ["/book/vat", "vat"],
] as const;

export async function BookTabs({ current }: { current: (typeof TABS)[number][0] }) {
  const { t } = await i18n();
  return (
    <LinkTabs
      label={t("nav.book")}
      current={current}
      items={TABS.map(([href, key]) => ({ href, label: t(`book.tabs.${key}`) }))}
    />
  );
}
