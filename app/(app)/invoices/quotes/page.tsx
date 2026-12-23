import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { QuoteBadge } from "@/components/invoices/badges";
import { rowLink } from "@/components/invoices/invoice-table";
import { BrandFilter } from "@/components/layout/brand-filter";
import { Button } from "@/components/ui/button";
import { Pagination, ParamChips, ParamSearch } from "@/components/ui/param-controls";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { formatDateShort, formatMoney } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { listQuotes, QUOTE_STATUSES } from "@/lib/quotes/service";
import { pageParam, type Params, readParams } from "@/lib/ui/options";
import { InvoiceTabs } from "../invoice-tabs";

export const generateMetadata = pageTitle("invoices.tabs.quotes");

export default async function QuotesPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, brand] = await Promise.all([i18n(), getBrandFilter()]);
  const { rows, pages, total } = await listQuotes({
    q: p.q,
    status: p.status,
    brand,
    page: pageParam(p.page),
  });
  return (
    <>
      <PageHeader
        title={t("nav.invoices")}
        actions={
          <Button asChild size="sm">
            <Link href="/invoices/quotes/new">{t("invoices.newQuote")}</Link>
          </Button>
        }
      />
      <InvoiceTabs current="/invoices/quotes" />
      <div className="mb-6 grid gap-4">
        <ParamSearch value={p.q ?? ""} label={t("invoices.searchQuotes")} />
        <ParamChips
          name="status"
          label={t("invoices.status")}
          value={p.status ?? ""}
          options={[
            { value: "", label: t("common.all") },
            ...QUOTE_STATUSES.map((s) => ({ value: s, label: t(`invoices.quoteStatus.${s}`) })),
          ]}
        />
        <BrandFilter value={brand} />
      </div>
      {total ? (
        <>
          <Table>
            <THead>
              <Tr>
                <Th>{t("invoices.quote")}</Th>
                <Th className="hidden sm:table-cell">{t("invoices.validUntil")}</Th>
                <Th className="hidden sm:table-cell">{t("invoices.status")}</Th>
                <Th numeric>{t("invoices.totals.total")}</Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td>
                    <Link href={`/invoices/quotes/${r.id}`} className={rowLink}>
                      {r.number ?? t("invoices.draft")}
                    </Link>
                    <span className="block text-sm">
                      {r.customer} · {r.tradeName}
                    </span>
                    <span className="mt-1 block sm:hidden">
                      <QuoteBadge status={r.status} />
                    </span>
                  </Td>
                  <Td className="num hidden sm:table-cell">
                    {r.validUntil ? formatDateShort(r.validUntil, locale) : "—"}
                  </Td>
                  <Td className="hidden sm:table-cell">
                    <QuoteBadge status={r.status} />
                  </Td>
                  <Td numeric>{formatMoney(r.totalInclCents)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={pageParam(p.page)} pages={pages} />
        </>
      ) : p.q || p.status ? (
        <EmptyState title={t("common.noResults")} body={t("common.noResultsBody")} />
      ) : (
        <EmptyState title={t("invoices.noQuotes")} body={t("invoices.noQuotesBody")} />
      )}
    </>
  );
}
