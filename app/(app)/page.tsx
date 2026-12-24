import Link from "next/link";
import { ArrowIcon } from "@/components/brand/arrow-icon";
import { ArrowLink } from "@/components/brand/arrow-link";
import { DeadlineCard } from "@/components/brand/deadline-card";
import { EmptyState } from "@/components/brand/empty-state";
import { Eyebrow } from "@/components/brand/eyebrow";
import { PageHeader } from "@/components/brand/page-header";
import { Room } from "@/components/office/art";
import { Office } from "@/components/office/office";
import { ReminderList } from "@/components/calendar/reminder-list";
import { BrandFilter } from "@/components/layout/brand-filter";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { HoursCard } from "@/components/dashboard/hours-card";
import { MoneyCard } from "@/components/dashboard/money-card";
import { Notice } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { nextDeadline } from "@/lib/calendar/service";
import { missingInvoiceFields } from "@/lib/company/completeness";
import { LEAD_STAGES } from "@/lib/crm/constants";
import { pipeline } from "@/lib/crm/service";
import { moneySummary } from "@/lib/book/reports";
import { getCompany, listTradeNames } from "@/lib/company";
import { daysUntil, formatDateLong, formatMoney, todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { getTranslations } from "next-intl/server";
import { officeView } from "@/lib/office/service";
import { remindersForToday } from "@/lib/reminders/service";
import { listTasks } from "@/lib/tasks/service";
import { addDays } from "@/lib/dates";

/** What Claude is asked in the office goes on after the answer: 4 minutes, and one to round off. */
export const maxDuration = 300;

export default async function DashboardPage() {
  const user = await requireUser();
  const [{ t, locale }, rich, company, brand, names] = await Promise.all([
    i18n(),
    getTranslations("dashboard"),
    getCompany(),
    getBrandFilter(),
    listTradeNames(),
  ]);
  const today = todayInAmsterdam();
  const [next, mine, delegated, reminders, leads, money, office] = await Promise.all([
    nextDeadline(t, today, brand),
    listTasks({
      scope: "mine",
      userId: user.id,
      state: "open",
      brand,
      to: addDays(today, 7),
      limit: 8,
    }),
    listTasks({ scope: "delegated", userId: user.id, state: "open", brand, limit: 5 }),
    remindersForToday(t, user.id),
    pipeline(brand),
    moneySummary(today, names.find((n) => n.slug === brand)?.id),
    officeView(user.id),
  ]);
  const missing = missingInvoiceFields(company);
  const firstName = user.name?.split(" ")[0];
  return (
    <>
      <PageHeader
        eyebrow={t("dashboard.eyebrow")}
        title={firstName ? t("dashboard.title", { name: firstName }) : t("dashboard.titleNoName")}
      />
      {missing.length ? (
        <Notice tone="warning" title={t("dashboard.setupTitle")} className="mb-8">
          <p>{t("dashboard.setupBody")}</p>
          <div className="mt-3">
            <Button asChild size="sm">
              <Link href="/settings/company">
                {t("dashboard.setupAction")} <ArrowIcon />
              </Link>
            </Button>
          </div>
        </Notice>
      ) : null}
      {money.kor ? (
        <Notice tone="warning" title={t("dashboard.kor.title")} className="mb-8">
          <p>
            {t("dashboard.kor.body", {
              amount: formatMoney(money.kor.cents),
              limit: formatMoney(money.kor.limitCents),
              percent: Math.floor((money.kor.cents * 100) / money.kor.limitCents),
            })}
          </p>
        </Notice>
      ) : null}
      <Office
        initial={office}
        rooms={{ claude: <Room who="claude" />, muse: <Room who="muse" /> }}
        className="mb-8"
      />
      <div className="mb-8">
        <BrandFilter value={brand} />
      </div>
      <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="grid gap-8">
          <section aria-label={t("dashboard.nextDeadline")}>
            {next ? (
              <DeadlineCard
                label={t("dashboard.nextDeadline")}
                date={formatDateLong(next.date, locale)}
                text={next.title}
                href={next.href ?? "/calendar?view=deadlines"}
                count={
                  next.date < today
                    ? t("tasks.overdue")
                    : rich.rich("daysLeft", {
                        count: daysUntil(next.date),
                        strong: (c) => <strong>{c}</strong>,
                      })
                }
              />
            ) : (
              <>
                <Eyebrow className="mb-3">{t("dashboard.nextDeadline")}</Eyebrow>
                <EmptyState
                  title={t("dashboard.noDeadlineTitle")}
                  body={t("dashboard.noDeadlineBody")}
                />
              </>
            )}
            <p className="mt-4">
              <ArrowLink href="/calendar?view=deadlines">{t("dashboard.allDeadlines")}</ArrowLink>
            </p>
          </section>
          <HoursCard userId={user.id} today={today} />
          <Card>
            <CardHeader>
              <CardTitle>{t("dashboard.sections.pipeline")}</CardTitle>
              <ArrowLink href="/contacts/pipeline">{t("common.viewAll")}</ArrowLink>
            </CardHeader>
            <dl className="border-t border-line">
              {LEAD_STAGES.map((s) => (
                <div key={s} className="flex justify-between gap-4 border-b border-line py-2.5">
                  <dt className="text-text">{t(`crm.stages.${s}`)}</dt>
                  <dd className="num font-semibold text-navy-ink">
                    {leads.filter((l) => l.stage === s).length}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
        <div className="grid gap-8">
          <Card>
            <CardHeader>
              <CardTitle>{t("dashboard.sections.tasks")}</CardTitle>
              <ArrowLink href="/tasks">{t("common.viewAll")}</ArrowLink>
            </CardHeader>
            {mine.length ? (
              <TaskList tasks={mine} />
            ) : (
              <p className="text-text">{t("dashboard.empty.tasks")}</p>
            )}
          </Card>
          <MoneyCard money={money} brand={brand} today={today} />
          {reminders.length ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("calendar.todayReminders")}</CardTitle>
                <ArrowLink href="/calendar">{t("common.viewAll")}</ArrowLink>
              </CardHeader>
              <ReminderList items={reminders} />
            </Card>
          ) : null}
          {delegated.length ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("tasks.scopes.delegated")}</CardTitle>
                <ArrowLink href="/tasks?scope=delegated">{t("common.viewAll")}</ArrowLink>
              </CardHeader>
              <TaskList tasks={delegated} />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}
