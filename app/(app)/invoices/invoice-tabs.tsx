import { LinkTabs } from "@/components/ui/link-tabs";
import { i18n } from "@/lib/i18n/server";

const TABS = [
  ["/invoices", "invoices"],
  ["/invoices/quotes", "quotes"],
  ["/invoices/recurring", "recurring"],
  ["/invoices/hours", "hours"],
  ["/invoices/withdrawals", "withdrawals"],
  ["/invoices/services", "services"],
] as const;

export async function InvoiceTabs({ current }: { current: (typeof TABS)[number][0] }) {
  const { t } = await i18n();
  return (
    <LinkTabs
      label={t("nav.invoices")}
      current={current}
      items={TABS.map(([href, key]) => ({ href, label: t(`invoices.tabs.${key}`) }))}
    />
  );
}
