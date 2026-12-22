import { LinkTabs } from "@/components/ui/link-tabs";
import { i18n } from "@/lib/i18n/server";

export async function CrmTabs({
  current,
}: {
  current: "/contacts" | "/contacts/organisations" | "/contacts/pipeline";
}) {
  const { t } = await i18n();
  return (
    <LinkTabs
      label={t("nav.contacts")}
      current={current}
      items={[
        { href: "/contacts", label: t("crm.tabs.people") },
        { href: "/contacts/organisations", label: t("crm.tabs.organisations") },
        { href: "/contacts/pipeline", label: t("crm.tabs.pipeline") },
      ]}
    />
  );
}
