import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/session";
import { PageHeader } from "@/components/brand/page-header";
import { EmptyState } from "@/components/brand/empty-state";
import type { NavItem } from "@/lib/nav";
import { NAV } from "@/lib/nav";

/** Placeholder for modules built in later phases. Still auth-protected. */
export async function ModulePlaceholder({ module }: { module: NavItem["key"] }) {
  await requireUser();
  const t = await getTranslations();
  const item = NAV.find((n) => n.key === module)!;
  const name = t(`nav.${module}`);
  return (
    <>
      <PageHeader eyebrow={t("placeholder.eyebrow")} title={name} />
      <EmptyState
        title={t("common.comingInPhase", { phase: item.phase })}
        body={t("placeholder.body", { phase: item.phase })}
      />
    </>
  );
}
