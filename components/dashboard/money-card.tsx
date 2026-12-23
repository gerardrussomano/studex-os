import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLink } from "@/components/brand/arrow-link";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import type { moneySummary } from "@/lib/book/reports";
import type { BrandFilter } from "@/lib/brand-filter";
import { formatDateLong, formatMoney } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { periodTitle } from "@/lib/period-title";

export async function MoneyCard({
  money: m,
  brand,
  today,
}: {
  money: Awaited<ReturnType<typeof moneySummary>>;
  brand: BrandFilter;
  today: string;
}) {
  const { t, locale } = await i18n();
  const k = (key: string, v?: Record<string, string | number>) => t(`dashboard.money.${key}`, v);
  const due = m.vat.deadline;
  const row = (label: string, href: string, cents: number, note?: ReactNode) => (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
      <dt>
        <Link href={href} className="text-navy-ink underline-offset-4 hover:underline">
          {label}
        </Link>
        {note ? <span className="block text-sm text-text">{note}</span> : null}
      </dt>
      <dd className="num font-semibold whitespace-nowrap text-navy-ink">{formatMoney(cents)}</dd>
    </div>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("dashboard.sections.money")}</CardTitle>
        <ArrowLink href="/book/reports">{t("common.viewAll")}</ArrowLink>
      </CardHeader>
      <h3 className="mb-3 type-eyebrow text-muted">{k("revenue")}</h3>
      <dl className="mb-6 grid gap-4 sm:grid-cols-3">
        {(["month", "quarter", "year"] as const).map((p) => (
          <div key={p} className="flex items-baseline justify-between gap-3 sm:block">
            <dt className="text-sm text-text">{k(p)}</dt>
            <dd className="num font-serif text-[1.5rem] leading-tight whitespace-nowrap text-navy-ink">
              {formatMoney(m[p])}
            </dd>
          </div>
        ))}
      </dl>
      <dl className="border-t border-line">
        {row(k("open"), "/invoices", m.openCents, k("invoices", { n: m.openCount }))}
        {row(k("late"), "/invoices?status=overdue", m.lateCents, k("invoices", { n: m.lateCount }))}
        {row(k("costs"), "/book", m.costs, brand === "all" ? null : k("ownCosts"))}
        {row(
          k(m.vat.cents < 0 ? "vatBack" : "vat", { period: periodTitle(t, m.vat.period, locale) }),
          "/book/vat",
          Math.abs(m.vat.cents),
          <>
            {due
              ? due.doneAt
                ? k("filed")
                : k(due.dueDate < today ? "wasDue" : "due", {
                    date: formatDateLong(due.dueDate, locale),
                  })
              : k("noDue")}
            {brand === "all" ? null : ` ${k("wholeCompany")}`}
          </>,
        )}
      </dl>
      <p className="mt-4 type-caption text-muted">{k("basis")}</p>
    </Card>
  );
}
