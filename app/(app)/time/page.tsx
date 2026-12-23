import Link from "next/link";
import { PageHeader } from "@/components/brand/page-header";
import { PeriodNav } from "@/components/calendar/period-nav";
import { EntryDialog } from "@/components/time/entry-dialog";
import { HoursCriterion } from "@/components/time/hours-criterion";
import { TimerCard } from "@/components/time/timer-card";
import { Timesheet } from "@/components/time/timesheet";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ParamChips } from "@/components/ui/param-controls";
import { getTeam, requireUser } from "@/lib/auth/session";
import { addDays, amsterdamParts, isIsoDate, isoWeekNumber } from "@/lib/dates";
import { formatDateLong, todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { projectOptions } from "@/lib/projects/service";
import { ACTIVITIES } from "@/lib/time/constants";
import { getTimer, taskOptions, timesheet } from "@/lib/time/service";
import { enumOptions, type Params, readParams } from "@/lib/ui/options";
import { TimeTabs } from "./time-tabs";

export const generateMetadata = pageTitle("nav.time");

export default async function TimePage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, team] = await Promise.all([i18n(), getTeam()]);
  const today = todayInAmsterdam();
  const date = p.date && isIsoDate(p.date) ? p.date : today;
  const who = team.find((u) => u.id === p.who)?.id ?? user.id;
  const [sheet, timer, projects, tasks] = await Promise.all([
    timesheet(who, date),
    getTimer(user.id),
    projectOptions(),
    taskOptions(user.id),
  ]);
  const activities = enumOptions(t, "time.activities", ACTIVITIES);
  const start = timer ? amsterdamParts(timer.startedAt) : null;
  const url = (d: string) => `/time?date=${d}${who === user.id ? "" : `&who=${who}`}`;
  return (
    <>
      <PageHeader
        title={t("nav.time")}
        actions={
          <>
            <Button asChild variant="quiet" size="sm">
              <Link href="/invoices/hours">{t("invoices.tabs.hours")}</Link>
            </Button>
            <EntryDialog defaults={{ userId: who, date }} />
          </>
        }
      />
      <TimeTabs current="/time" />
      <div className="grid gap-8">
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <section aria-label={t("time.timer")}>
            <TimerCard
              projects={projects}
              tasks={tasks}
              activities={activities}
              startedOn={start ? { date: start.date, time: start.time } : null}
            />
          </section>
          <Card>
            <CardHeader>
              <CardTitle>{t("time.criterionCard.title", { year: today.slice(0, 4) })}</CardTitle>
            </CardHeader>
            <HoursCriterion year={Number(today.slice(0, 4))} />
          </Card>
        </div>
        <Card>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <PeriodNav
              title={t("calendar.weekOf", {
                week: isoWeekNumber(sheet.from),
                date: formatDateLong(sheet.from, locale),
              })}
              prev={url(addDays(sheet.from, -7))}
              next={url(addDays(sheet.from, 7))}
              today={url(today)}
              labels={{
                prev: t("common.previous"),
                next: t("common.next"),
                today: t("common.today"),
              }}
            />
            {team.length > 1 ? (
              <ParamChips
                name="who"
                label={t("time.fields.person")}
                value={who}
                options={team.map((u) => ({
                  value: u.id,
                  label: (u.name ?? u.email).split(" ")[0],
                }))}
              />
            ) : null}
          </div>
          <Timesheet
            key={`${who}${sheet.from}`}
            userId={who}
            days={sheet.days.map((d) => ({
              date: d,
              label: `${t(`weekdays.${weekday(d)}`)} ${Number(d.slice(8))}`,
              long: formatDateLong(d, locale),
              today: d === today,
            }))}
            rows={sheet.rows.map((r) => ({
              ...r,
              key: [r.projectId, r.contactId, r.organisationId, r.activity].join("|"),
              label: r.label ?? t("time.noProject"),
            }))}
            dayTotals={sheet.dayTotals}
            total={sheet.total}
            projects={projects}
            activities={activities}
          />
        </Card>
      </div>
    </>
  );
}
const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay() || 7;
