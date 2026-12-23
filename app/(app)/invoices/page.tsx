import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { StatNumber } from "@/components/brand/stat-number";
import { InvoiceTable } from "@/components/invoices/invoice-table";
import { BrandFilter } from "@/components/layout/brand-filter";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Pagination, ParamChips, ParamSearch } from "@/components/ui/param-controls";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { listTradeNames } from "@/lib/company";
import { formatMoney, todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { openBalances } from "@/lib/invoices/balances";
import { INVOICE_FILTERS, issuedPeriods, listInvoices } from "@/lib/invoices/service";
import { periodLabel } from "@/lib/tax-calendar/titles";
import { pageParam, type Params, readParams } from "@/lib/ui/options";
import { InvoiceTabs } from "./invoice-tabs";

export const generateMetadata = pageTitle("nav.invoices");

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, brand, names, balances, periods] = await Promise.all([
    i18n(),
    getBrandFilter(),
    listTradeNames(),
    openBalances(),
    issuedPeriods(),
  ]);
  const { rows, pages, total } = await listInvoices({
    q: p.q,
    status: p.status,
    brand,
    page: pageParam(p.page),
  });
  const today = todayInAmsterdam();
  const mine = balances.filter(
    (b) =>
      b.invoice.kind === "invoice" &&
      (brand === "all" || names.find((n) => n.id === b.invoice.tradeNameId)?.brand === brand),
  );
  const sum = (list: typeof mine) => list.reduce((n, b) => n + b.openCents, 0);
  const late = mine.filter((b) => b.invoice.dueDate && b.invoice.dueDate < today);
  const filtered = Boolean(p.q || p.status);
  return (
    <>
      <PageHeader
        title={t("nav.invoices")}
        actions={
          <>
            <Button asChild size="sm">
              <Link href="/invoices/new">{t("invoices.new")}</Link>
            </Button>
          </>
        }
      />
      <InvoiceTabs current="/invoices" />
      {mine.length ? (
        <div className="mb-8 grid gap-6 sm:grid-cols-2">
          <StatNumber value={formatMoney(sum(mine))} label={t("invoices.toCollect")} />
          <StatNumber value={formatMoney(sum(late))} label={t("invoices.lateAmount")} />
        </div>
      ) : null}
      <div className="mb-6 grid gap-4">
        <ParamSearch value={p.q ?? ""} label={t("invoices.search")} />
        <ParamChips
          name="status"
          label={t("invoices.status")}
          value={p.status ?? ""}
          options={[
            { value: "", label: t("common.all") },
            ...INVOICE_FILTERS.map((s) => ({ value: s, label: t(`invoices.filters.${s}`) })),
          ]}
        />
        <BrandFilter value={brand} />
      </div>
      {total ? (
        <>
          <InvoiceTable rows={rows} />
          <Pagination page={pageParam(p.page)} pages={pages} />
        </>
      ) : filtered ? (
        <EmptyState title={t("common.noResults")} body={t("common.noResultsBody")} />
      ) : (
        <EmptyState title={t("invoices.empty")} body={t("invoices.emptyBody")} />
      )}
      {periods.length ? (
        // A plain form: the browser downloads the ZIP by itself.
        <form
          action="/api/export/invoices"
          className="mt-10 flex flex-wrap items-end gap-3 border-t border-line pt-6"
        >
          <label className="grid gap-2 text-[0.95rem] font-medium text-navy-ink">
            {t("invoices.exportPdfs")}
            <Select name="period" className="w-auto">
              {periods.map((key) => (
                <option key={key} value={key}>
                  {periodLabel(t, key)}
                </option>
              ))}
            </Select>
          </label>
          <Button type="submit" variant="ghost">
            {t("invoices.downloadZip")}
          </Button>
        </form>
      ) : null}
    </>
  );
}
