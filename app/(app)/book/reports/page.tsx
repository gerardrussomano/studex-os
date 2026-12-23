import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { StatNumber } from "@/components/brand/stat-number";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { PeriodPicker } from "@/components/ui/period-picker";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { profitAndLoss } from "@/lib/book/reports";
import { formatMoney, todayInAmsterdam } from "@/lib/format";
import { localText } from "@/lib/i18n/local-text";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { resolvePeriod } from "@/lib/period";
import { periodTitle } from "@/lib/period-title";
import { type Params, readParams } from "@/lib/ui/options";
import { cn } from "@/lib/utils";
import { BookTabs } from "../book-tabs";

export const generateMetadata = pageTitle("book.tabs.reports");

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const { t, locale } = await i18n();
  const today = todayInAmsterdam();
  const period = resolvePeriod(p, today, "quarter");
  const r = await profitAndLoss(period);
  const query = new URLSearchParams(
    period.key ? { period: period.key } : { from: period.from, to: period.to },
  );
  const empty = !r.total.income && !r.total.costs && !r.categories.length;
  const top = Math.max(1, ...r.categories.map((c) => c.cents));
  const line = (key: string, label: string, cells: number[], total: number, strong = false) => (
    <Tr key={key} className={strong ? "border-line-strong" : undefined}>
      <Td className={strong ? "font-semibold text-navy-ink" : undefined}>{label}</Td>
      {cells.map((c, i) => (
        <Td
          key={i}
          numeric
          className={cn("hidden sm:table-cell", strong && "font-semibold text-navy-ink")}
        >
          {formatMoney(c)}
        </Td>
      ))}
      <Td numeric className={cn("text-navy-ink", strong && "font-semibold")}>
        {formatMoney(total)}
      </Td>
    </Tr>
  );
  const row = (
    k: "invoiced" | "other" | "income" | "mileage" | "costs" | "result",
    strong = false,
  ) =>
    line(
      k,
      t(`book.pnl.${k}`),
      r.columns.map((c) => c[k]),
      r.total[k],
      strong,
    );
  return (
    <>
      <PageHeader
        title={t("nav.book")}
        actions={
          <>
            {empty ? null : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <a href={`/api/export/book?${query}&format=csv`}>{t("common.exportCsv")}</a>
                </Button>
                <Button asChild variant="ghost" size="sm">
                  <a href={`/api/export/book?${query}&format=pdf`}>{t("common.exportPdf")}</a>
                </Button>
              </>
            )}
            <Button asChild size="sm">
              <a href={`/api/export/accountant?${query}`}>{t("book.export.button")}</a>
            </Button>
          </>
        }
      />
      <BookTabs current="/book/reports" />
      <div className="mb-8">
        <PeriodPicker period={period} title={periodTitle(t, period, locale)} today={today} />
      </div>
      {empty ? (
        <EmptyState title={t("book.reportEmpty")} body={t("book.reportEmptyBody")} />
      ) : (
        <div className="grid gap-10">
          <div className="grid gap-6 sm:grid-cols-3">
            <StatNumber value={formatMoney(r.total.income)} label={t("book.pnl.income")} />
            <StatNumber value={formatMoney(r.total.costs)} label={t("book.pnl.costs")} />
            <StatNumber value={formatMoney(r.total.result)} label={t("book.pnl.result")} />
          </div>
          <section aria-labelledby="pnl">
            <h2 id="pnl" className="mb-1 type-subtitle text-navy-ink">
              {t("book.pnl.title")}
            </h2>
            <p className="mb-3 max-w-[44em] text-[0.95rem] text-text">
              {t(r.kor ? "book.pnl.basisKor" : "book.pnl.basis")}
            </p>
            <Table>
              <THead>
                <Tr>
                  <Th>
                    <span className="sr-only">{t("book.fields.description")}</span>
                  </Th>
                  {r.columns.map((c) => (
                    <Th key={c.id ?? "shared"} numeric className="hidden sm:table-cell">
                      {c.name ?? t("book.shared")}
                    </Th>
                  ))}
                  <Th numeric>{t("book.total")}</Th>
                </Tr>
              </THead>
              <TBody>
                {row("invoiced")}
                {row("other")}
                {row("income", true)}
                {r.categories.map((c) => line(c.id, localText(c.name, locale), c.cells, c.cents))}
                {r.total.mileage ? row("mileage") : null}
                {row("costs", true)}
                {row("result", true)}
              </TBody>
            </Table>
            <h3 className="mt-8 mb-2 type-label text-navy-ink sm:hidden">
              {t("book.byTradeName")}
            </h3>
            <ul className="border-t border-line sm:hidden">
              {r.columns.map((c) => (
                <li key={c.id ?? "shared"} className="border-b border-line py-3">
                  <p className="font-medium text-navy-ink">{c.name ?? t("book.shared")}</p>
                  <dl className="mt-1 grid grid-cols-3 gap-2 text-[0.95rem]">
                    {(["income", "costs", "result"] as const).map((k) => (
                      <div key={k}>
                        <dt className="text-sm">{t(`book.pnl.${k}`)}</dt>
                        <dd className="num text-navy-ink">{formatMoney(c[k])}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          </section>
          {r.months.length > 1 ? (
            <section aria-labelledby="months">
              <h2 id="months" className="mb-3 type-subtitle text-navy-ink">
                {t("book.byMonth")}
              </h2>
              <Table>
                <THead>
                  <Tr>
                    <Th>{t("periods.kinds.month")}</Th>
                    <Th numeric>{t("book.pnl.income")}</Th>
                    <Th numeric>{t("book.pnl.costs")}</Th>
                    <Th numeric>{t("book.pnl.result")}</Th>
                  </Tr>
                </THead>
                <TBody>
                  {r.months.map((m) => (
                    <Tr key={m.key}>
                      <Td className="first-letter:uppercase">
                        {t("periods.month", {
                          month: t(`months.${Number(m.key.slice(5))}`),
                          year: m.key.slice(0, 4),
                        })}
                      </Td>
                      <Td numeric>{formatMoney(m.income)}</Td>
                      <Td numeric>{formatMoney(m.costs)}</Td>
                      <Td numeric className="font-medium text-navy-ink">
                        {formatMoney(m.result)}
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </section>
          ) : null}
          {r.categories.length ? (
            <Card>
              <CardTitle className="mb-4">{t("book.byCategory")}</CardTitle>
              <ul className="grid gap-4">
                {r.categories.map((c) => (
                  <li key={c.id}>
                    <p className="flex justify-between gap-4 text-[0.95rem]">
                      <span className="text-navy-ink">{localText(c.name, locale)}</span>
                      <span className="num text-text">{formatMoney(c.cents)}</span>
                    </p>
                    <div aria-hidden="true" className="mt-1.5 h-2">
                      <div
                        className="h-full rounded-r-[4px] bg-navy"
                        style={{ width: `${Math.max(0, (c.cents / top) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      )}
    </>
  );
}
