import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { HoursForm, type HoursGroup } from "@/components/invoices/hours-form";
import { BrandFilter } from "@/components/layout/brand-filter";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { listTradeNames } from "@/lib/company";
import { formatDateShort } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { unbilledHours } from "@/lib/time/service";
import { InvoiceTabs } from "../invoice-tabs";

export const generateMetadata = pageTitle("invoices.tabs.hours");

export default async function HoursToInvoicePage() {
  await requireUser();
  const [{ t, locale }, brand, names] = await Promise.all([
    i18n(),
    getBrandFilter(),
    listTradeNames(),
  ]);
  // One invoice is for one customer and one trade name.
  const groups = new Map<string, HoursGroup>();
  for (const e of await unbilledHours({ brand })) {
    if (!e.customerRef) continue;
    const key = `${e.customerRef}|${e.tradeName ?? ""}`;
    const g = groups.get(key) ?? {
      customer: e.customerRef,
      name: e.customer ?? "",
      tradeName: e.tradeName,
      entries: [],
    };
    g.entries.push({
      id: e.id,
      date: `${formatDateShort(e.date, locale)} · ${e.userName}`,
      text: [e.projectName, e.notes ?? e.taskTitle ?? t(`time.activities.${e.activity}`)]
        .filter(Boolean)
        .join(" · "),
      projectId: e.projectId,
      durationMinutes: e.durationMinutes,
      rateCents: e.rateCents,
      valueCents: e.valueCents,
    });
    groups.set(key, g);
  }
  return (
    <>
      <PageHeader title={t("nav.invoices")} lead={t("invoices.hoursLead")} />
      <InvoiceTabs current="/invoices/hours" />
      <div className="mb-6">
        <BrandFilter value={brand} />
      </div>
      {groups.size ? (
        <div className="grid gap-6">
          {[...groups].map(([key, g]) => (
            <HoursForm
              key={key}
              group={g}
              tradeNames={names.map((n) => ({ value: n.id, label: n.name }))}
            />
          ))}
        </div>
      ) : (
        <EmptyState title={t("invoices.noHours")} body={t("invoices.noHoursBody")} />
      )}
    </>
  );
}
