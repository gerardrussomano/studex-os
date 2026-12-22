import Link from "next/link";
import { removeFileAction } from "@/app/(app)/documents/actions";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { ActionButton } from "@/components/forms/action-button";
import { BrandFilter } from "@/components/layout/brand-filter";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Pagination, ParamChips, ParamSearch, ParamSelect } from "@/components/ui/param-controls";
import { PeriodPicker } from "@/components/ui/period-picker";
import { StatusBadge } from "@/components/ui/status";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { getTeam, requireUser } from "@/lib/auth/session";
import {
  expenseTotals,
  inbox,
  listCategories,
  listExpenses,
  owedPerPerson,
} from "@/lib/book/expenses";
import { getBrandFilter } from "@/lib/brand-filter";
import { formatDateShort, formatMoney, todayInAmsterdam } from "@/lib/format";
import { localText } from "@/lib/i18n/local-text";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { resolvePeriod } from "@/lib/period";
import { periodTitle } from "@/lib/period-title";
import { nameOf, pageParam, type Params, readParams } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";
import { reimburseAction } from "./actions";
import { BookTabs } from "./book-tabs";

export const generateMetadata = pageTitle("nav.book");
const PAGE = 50;
const SHOW = ["all", "owed", "noReceipt", "archived"] as const;

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, brand, categories, owed, waiting, team] = await Promise.all([
    i18n(),
    getBrandFilter(),
    listCategories(),
    owedPerPerson(),
    inbox(),
    getTeam(),
  ]);
  const today = todayInAmsterdam();
  const period = resolvePeriod(p, today, "quarter");
  const show = SHOW.find((s) => s === p.show) ?? "all";
  const filters = {
    from: period.from,
    to: period.to,
    brand,
    q: p.q,
    categoryId: isUuid(p.category ?? "") ? p.category : undefined,
    owed: show === "owed",
    noReceipt: show === "noReceipt",
    archived: show === "archived",
  };
  const totals = await expenseTotals(filters);
  const pages = Math.max(1, Math.ceil(totals.count / PAGE));
  const page = Math.min(pageParam(p.page), pages);
  const rows = await listExpenses(filters, { page, size: PAGE });
  const csv = `/api/export/expenses?${new URLSearchParams(
    Object.entries(p).filter((e): e is [string, string] => Boolean(e[1])),
  )}`;
  return (
    <>
      <PageHeader
        title={t("nav.book")}
        actions={
          <>
            {totals.count ? (
              <Button asChild variant="ghost" size="sm">
                <a href={csv}>{t("common.exportCsv")}</a>
              </Button>
            ) : null}
            <Button asChild size="sm">
              <Link href="/book/expenses/new">{t("book.newExpense")}</Link>
            </Button>
          </>
        }
      />
      <BookTabs current="/book" />
      {waiting.length || owed.length ? (
        <div className="mb-8 grid gap-6 lg:grid-cols-2">
          {waiting.length ? (
            <Card>
              <CardTitle>{t("book.inbox", { count: waiting.length })}</CardTitle>
              <ul className="mt-3 border-t border-line">
                {waiting.map((f) => (
                  <li
                    key={f.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2"
                  >
                    <a
                      href={`/api/files/${f.id}`}
                      target="_blank"
                      rel="noopener"
                      className="min-w-0 flex-[1_1_9rem] truncate text-navy-ink underline-offset-4 hover:underline"
                    >
                      {f.originalName}
                    </a>
                    <ActionButton
                      action={removeFileAction}
                      input={{ id: f.id }}
                      variant="quiet"
                      confirm={t("files.removeConfirm", { name: f.originalName })}
                    >
                      {t("files.remove")}
                    </ActionButton>
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/book/expenses/new?file=${f.id}`}>{t("book.register")}</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          {owed.length ? (
            <Card>
              <CardTitle>{t("book.owed")}</CardTitle>
              <ul className="mt-3 border-t border-line">
                {owed.map((o) => (
                  <li
                    key={o.userId}
                    className="flex flex-wrap items-center gap-3 border-b border-line py-2"
                  >
                    <span className="flex-1 text-navy-ink">
                      {nameOf(team, o.userId)}{" "}
                      <span className="num font-semibold">{formatMoney(o.cents)}</span>
                    </span>
                    <ActionButton
                      action={reimburseAction}
                      input={{ ids: o.ids, done: true }}
                      confirm={t("book.reimburseConfirm", {
                        name: nameOf(team, o.userId),
                        amount: formatMoney(o.cents),
                      })}
                    >
                      {t("book.markReimbursed")}
                    </ActionButton>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      ) : null}
      <div className="mb-8 grid gap-4">
        <PeriodPicker period={period} title={periodTitle(t, period, locale)} today={today} />
        <ParamChips
          name="show"
          label={t("book.show.label")}
          value={show}
          options={SHOW.map((s) => ({ value: s, label: t(`book.show.${s}`) }))}
        />
        <div className="flex flex-wrap items-center gap-3">
          <ParamSearch value={p.q ?? ""} label={t("book.search")} />
          <ParamSelect
            name="category"
            label={t("book.fields.category")}
            value={filters.categoryId ?? ""}
            emptyLabel={t("book.allCategories")}
            options={categories.map((c) => ({ value: c.id, label: localText(c.name, locale) }))}
          />
        </div>
        <BrandFilter value={brand} />
      </div>
      {rows.length ? (
        <>
          <p className="mb-2 text-[0.94rem] text-text">
            {t("book.count", {
              count: totals.count,
              total: formatMoney(totals.incl),
              vat: formatMoney(totals.vat),
            })}
          </p>
          <Table>
            <THead>
              <Tr>
                <Th>{t("common.date")}</Th>
                <Th>{t("book.fields.supplier")}</Th>
                <Th className="hidden md:table-cell">{t("book.fields.category")}</Th>
                <Th className="hidden lg:table-cell">{t("book.fields.paidBy")}</Th>
                <Th numeric className="hidden sm:table-cell">
                  {t("book.fields.vat")}
                </Th>
                <Th numeric>{t("book.fields.total")}</Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((e) => {
                const category = localText(e.category, locale);
                return (
                  <Tr key={e.id}>
                    <Td className="num whitespace-nowrap">{formatDateShort(e.date, locale)}</Td>
                    <Td>
                      <Link
                        href={`/book/expenses/${e.id}`}
                        className="font-medium text-navy-ink underline-offset-4 hover:underline"
                      >
                        {e.supplier}
                      </Link>
                      <span className="block text-sm">
                        {[e.description, e.projectName, e.tradeName ?? t("book.shared")]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <span className="block text-sm md:hidden">{category}</span>
                      {e.receipts ? null : (
                        <StatusBadge tone="warning" label={t("book.noReceipt")} />
                      )}
                    </Td>
                    <Td className="hidden md:table-cell">{category}</Td>
                    <Td className="hidden lg:table-cell">
                      {e.paidBy === "company" ? t("book.company") : (e.payer ?? e.payerEmail)}
                      {e.paidBy === "user" ? (
                        <span className="block text-sm">
                          {t(e.reimbursedAt ? "book.reimbursed" : "book.toReimburse")}
                        </span>
                      ) : null}
                    </Td>
                    <Td numeric className="hidden sm:table-cell">
                      {formatMoney(e.vatAmountCents)}
                    </Td>
                    <Td numeric className="font-medium text-navy-ink">
                      {formatMoney(e.amountInclCents)}
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
          <Pagination page={page} pages={pages} />
        </>
      ) : (
        <EmptyState title={t("book.emptyTitle")} body={t("book.emptyBody")} />
      )}
    </>
  );
}
