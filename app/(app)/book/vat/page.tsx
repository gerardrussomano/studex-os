import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { taxEventDoneAction } from "@/app/(app)/calendar/actions";
import { DeadlineCard } from "@/components/brand/deadline-card";
import { PageHeader } from "@/components/brand/page-header";
import { ActionButton } from "@/components/forms/action-button";
import { Button } from "@/components/ui/button";
import { PeriodPicker } from "@/components/ui/period-picker";
import { Notice } from "@/components/ui/status";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { vatDeadline, vatReport } from "@/lib/book/reports";
import {
  daysUntil,
  formatDateLong,
  formatDateShort,
  formatMoney,
  todayInAmsterdam,
} from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { resolvePeriod } from "@/lib/period";
import { periodTitle } from "@/lib/period-title";
import { getSetting } from "@/lib/settings";
import type { Params } from "@/lib/ui/options";
import { FILLED_BOXES, VAT_BOXES } from "@/lib/vat/return";
import { BookTabs } from "../book-tabs";

export const generateMetadata = pageTitle("book.tabs.vat");
const KIND = { monthly: "month", quarterly: "quarter", yearly: "year" } as const;

export default async function VatPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await searchParams;
  const { t, locale } = await i18n();
  const rich = await getTranslations("dashboard");
  const today = todayInAmsterdam();
  const period = resolvePeriod(
    { period: p.period },
    today,
    KIND[await getSetting("vat.filingFrequency")],
  );
  const [{ report: r, kor, euCustomers }, deadline] = await Promise.all([
    vatReport(period),
    vatDeadline(period.key!),
  ]);
  const query = `period=${period.key}`;
  const amount = (label: string, code: string, cents: number, strong = false) => (
    <Tr className={strong ? "border-line-strong" : undefined}>
      <Td className="num text-navy-ink">{code}</Td>
      <Td className={strong ? "font-semibold text-navy-ink" : undefined}>{label}</Td>
      <Td />
      <Td numeric className={strong ? "font-semibold text-navy-ink" : undefined}>
        {formatMoney(cents)}
      </Td>
    </Tr>
  );
  return (
    <>
      <PageHeader
        title={t("nav.book")}
        actions={
          <Button asChild variant="ghost" size="sm">
            <a href={`/api/export/book?report=vat&${query}&format=pdf`}>{t("common.exportPdf")}</a>
          </Button>
        }
      />
      <BookTabs current="/book/vat" />
      <div className="mb-8">
        <PeriodPicker
          period={period}
          title={periodTitle(t, period, locale)}
          today={today}
          custom={false}
        />
      </div>
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid gap-8">
          {kor ? <Notice tone="info">{t("book.vat.kor")}</Notice> : null}
          <Table>
            <THead>
              <Tr>
                <Th>{t("book.vat.box")}</Th>
                <Th>{t("book.fields.description")}</Th>
                <Th numeric>{t("book.vat.base")}</Th>
                <Th numeric>{t("book.vat.vat")}</Th>
              </Tr>
            </THead>
            <TBody>
              {VAT_BOXES.map((b) => {
                const filled = (FILLED_BOXES as readonly string[]).includes(b);
                return (
                  <Tr key={b}>
                    <Td className="num text-navy-ink">{b}</Td>
                    <Td>{t(`book.vat.boxes.${b}`)}</Td>
                    <Td numeric>{filled ? formatMoney(r.boxes[b].base) : "–"}</Td>
                    <Td numeric>{r.boxes[b].vat === null ? "–" : formatMoney(r.boxes[b].vat)}</Td>
                  </Tr>
                );
              })}
              {amount(t("book.vat.due"), "5a", r.due)}
              {amount(t("book.vat.input"), "5b", r.input)}
              {amount(
                t(r.balance < 0 ? "book.vat.refund" : "book.vat.balance"),
                "",
                Math.abs(r.balance),
                true,
              )}
            </TBody>
          </Table>
          {r.exemptBase ? (
            <Notice tone="warning">
              {t("book.vat.exempt", { amount: formatMoney(r.exemptBase) })}
            </Notice>
          ) : null}
          {euCustomers.length ? (
            <section aria-labelledby="icp">
              <h2 id="icp" className="mb-1 type-subtitle text-navy-ink">
                {t("book.vat.icp")}
              </h2>
              <p className="mb-3 text-[0.95rem] text-text">{t("book.vat.icpHelp")}</p>
              <Table>
                <THead>
                  <Tr>
                    <Th>{t("book.fields.customer")}</Th>
                    <Th>{t("book.fields.vatNumber")}</Th>
                    <Th numeric>{t("book.vat.base")}</Th>
                  </Tr>
                </THead>
                <TBody>
                  {euCustomers.map((c) => (
                    <Tr key={c.vatNumber || c.name}>
                      <Td>{c.name}</Td>
                      <Td className="num">{c.vatNumber || t("book.vat.noVatNumber")}</Td>
                      <Td numeric>{formatMoney(c.baseCents)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </section>
          ) : null}
          <div className="max-w-[44em] text-[0.95rem] text-text">
            <p>{t("book.vat.basis")}</p>
            <p className="mt-2">{t("book.vat.adviser")}</p>
          </div>
        </div>
        <aside className="grid gap-4">
          {deadline ? (
            <>
              <DeadlineCard
                label={t("book.vat.deadline")}
                date={formatDateLong(deadline.dueDate, locale)}
                text={t("book.vat.deadlineText")}
                count={
                  deadline.doneAt
                    ? t("book.vat.filed", { date: formatDateShort(deadline.doneAt, locale) })
                    : deadline.dueDate < today
                      ? t("tasks.overdue")
                      : rich.rich("daysLeft", {
                          count: daysUntil(deadline.dueDate),
                          strong: (c) => <strong>{c}</strong>,
                        })
                }
              />
              <ActionButton
                action={taxEventDoneAction}
                input={{ id: deadline.id, done: !deadline.doneAt }}
              >
                {t(deadline.doneAt ? "book.vat.unfile" : "book.vat.file")}
              </ActionButton>
            </>
          ) : (
            <p className="text-[0.95rem] text-text">
              {t("book.vat.noDeadline")}{" "}
              <Link href="/settings/tax" className="text-navy-ink underline underline-offset-4">
                {t("book.vat.seeTax")}
              </Link>
            </p>
          )}
        </aside>
      </div>
    </>
  );
}
