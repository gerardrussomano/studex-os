import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { StatNumber } from "@/components/brand/stat-number";
import { IncomeDialog } from "@/components/book/income-dialog";
import { ActionButton } from "@/components/forms/action-button";
import { BrandFilter } from "@/components/layout/brand-filter";
import { PeriodPicker } from "@/components/ui/period-picker";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { listIncome } from "@/lib/book/income";
import { invoiceIncome } from "@/lib/book/reports";
import { getBrandFilter } from "@/lib/brand-filter";
import { listTradeNames } from "@/lib/company";
import { formatDateShort, formatMoney, todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { resolvePeriod } from "@/lib/period";
import { periodTitle } from "@/lib/period-title";
import { type Params, readParams } from "@/lib/ui/options";
import { deleteIncomeAction } from "../actions";
import { BookTabs } from "../book-tabs";

export const generateMetadata = pageTitle("book.tabs.income");

export default async function IncomePage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, brand, names] = await Promise.all([
    i18n(),
    getBrandFilter(),
    listTradeNames(),
  ]);
  const today = todayInAmsterdam();
  const period = resolvePeriod(p, today, "quarter");
  const [paid, manual] = await Promise.all([
    invoiceIncome(period),
    listIncome({ ...period, brand }),
  ]);
  const tn = (id: string | null) => names.find((n) => n.id === id);
  const received = paid.filter((x) => brand === "all" || tn(x.tradeNameId)?.brand === brand);
  const rows = [
    ...received.map((x) => ({
      key: x.id,
      date: x.date,
      text: x.number ?? "",
      detail: [x.customer, tn(x.tradeNameId)?.name].filter(Boolean).join(" · "),
      net: x.netCents,
      vat: x.vatCents,
      income: null,
    })),
    ...manual.map((m) => ({
      key: m.id,
      date: m.date,
      text: m.description,
      detail: [t("book.manual"), m.tradeName ?? t("book.shared")].join(" · "),
      net: m.amountExclCents,
      vat: m.vatAmountCents,
      income: m,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const sum = (k: "net" | "vat") => rows.reduce((n, r) => n + r[k], 0);
  const actions = (r: (typeof rows)[number]) =>
    r.income ? (
      <>
        <IncomeDialog income={r.income} variant="quiet" />
        <ActionButton
          action={deleteIncomeAction}
          input={{ id: r.income.id }}
          variant="quiet"
          confirm={t("book.deleteIncomeConfirm", { name: r.text })}
        >
          {t("common.delete")}
        </ActionButton>
      </>
    ) : null;
  return (
    <>
      <PageHeader title={t("nav.book")} actions={<IncomeDialog variant="primary" />} />
      <BookTabs current="/book/income" />
      <div className="mb-8 grid gap-4">
        <PeriodPicker period={period} title={periodTitle(t, period, locale)} today={today} />
        <BrandFilter value={brand} />
      </div>
      {rows.length ? (
        <>
          <div className="mb-6 grid gap-6 sm:grid-cols-2">
            <StatNumber value={formatMoney(sum("net"))} label={t("book.incomeExcl")} />
            <StatNumber value={formatMoney(sum("vat"))} label={t("book.incomeVat")} />
          </div>
          <Table>
            <THead>
              <Tr>
                <Th>{t("common.date")}</Th>
                <Th>{t("book.fields.description")}</Th>
                <Th numeric className="hidden sm:table-cell">
                  {t("book.fields.vat")}
                </Th>
                <Th numeric>{t("book.fields.amountExcl")}</Th>
                <Th className="hidden sm:table-cell">
                  <span className="sr-only">{t("common.edit")}</span>
                </Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.key}>
                  <Td className="num whitespace-nowrap">{formatDateShort(r.date, locale)}</Td>
                  <Td>
                    <span className="font-medium text-navy-ink">{r.text}</span>
                    <span className="block text-sm">{r.detail}</span>
                    <span className="-ml-3 flex sm:hidden">{actions(r)}</span>
                  </Td>
                  <Td numeric className="hidden sm:table-cell">
                    {formatMoney(r.vat)}
                  </Td>
                  <Td numeric>{formatMoney(r.net)}</Td>
                  <Td className="hidden text-right whitespace-nowrap sm:table-cell">
                    {actions(r)}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </>
      ) : (
        <EmptyState title={t("book.incomeEmpty")} body={t("book.incomeEmptyBody")} />
      )}
    </>
  );
}
