import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { rowLink } from "@/components/invoices/invoice-table";
import { BrandFilter } from "@/components/layout/brand-filter";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { formatDateShort, formatMoney } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { listRecurring } from "@/lib/invoices/recurring";
import { InvoiceTabs } from "../invoice-tabs";

export const generateMetadata = pageTitle("invoices.tabs.recurring");

export default async function RecurringPage() {
  await requireUser();
  const [{ t, locale }, brand] = await Promise.all([i18n(), getBrandFilter()]);
  const rows = await listRecurring(brand);
  return (
    <>
      <PageHeader
        title={t("nav.invoices")}
        lead={t("invoices.recurringLead")}
        actions={
          <Button asChild size="sm">
            <Link href="/invoices/recurring/new">{t("invoices.newRecurring")}</Link>
          </Button>
        }
      />
      <InvoiceTabs current="/invoices/recurring" />
      <div className="mb-6">
        <BrandFilter value={brand} />
      </div>
      {rows.length ? (
        <Table>
          <THead>
            <Tr>
              <Th>{t("invoices.fields.name")}</Th>
              <Th className="hidden sm:table-cell">{t("invoices.fields.interval")}</Th>
              <Th>{t("invoices.fields.nextRun")}</Th>
              <Th numeric>{t("invoices.exclVat")}</Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map((r) => (
              <Tr key={r.id}>
                <Td>
                  <Link href={`/invoices/recurring/${r.id}`} className={rowLink}>
                    {r.name}
                  </Link>
                  <span className="block text-sm">
                    {r.customer} · {r.tradeName}
                  </span>
                </Td>
                <Td className="hidden sm:table-cell">{t(`invoices.intervals.${r.interval}`)}</Td>
                <Td className="num whitespace-nowrap">
                  {r.active === "active" ? (
                    formatDateShort(r.nextRunDate, locale)
                  ) : (
                    <StatusBadge tone="neutral" label={t(`invoices.recurringState.${r.active}`)} />
                  )}
                </Td>
                <Td numeric>
                  {formatMoney(
                    r.lines.reduce(
                      (n, l) => n + Math.round(Number(l.quantity) * l.unitPriceCents),
                      0,
                    ),
                  )}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      ) : (
        <EmptyState title={t("invoices.noRecurring")} body={t("invoices.noRecurringBody")} />
      )}
    </>
  );
}
