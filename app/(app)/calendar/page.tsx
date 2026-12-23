import { headers } from "next/headers";
import { ArrowLink } from "@/components/brand/arrow-link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { Agenda, AgendaRow } from "@/components/calendar/agenda";
import { LayerMark } from "@/components/calendar/layer-mark";
import { MonthGrid } from "@/components/calendar/month-grid";
import { PeriodNav } from "@/components/calendar/period-nav";
import { ReminderDialog } from "@/components/calendar/reminder-form";
import { ReminderList } from "@/components/calendar/reminder-list";
import { BrandFilter } from "@/components/layout/brand-filter";
import { ParamChips } from "@/components/ui/param-controls";
import { getTeam, requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { LAYERS, parseLayers } from "@/lib/calendar/layers";
import { calendarItems, overdueDeadlines } from "@/lib/calendar/service";
import {
  addDays,
  addMonths,
  isIsoDate,
  isoWeekNumber,
  monthGrid,
  startOfMonth,
  startOfWeek,
} from "@/lib/dates";
import { formatDateLong, todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { remindersForToday } from "@/lib/reminders/service";
import { type Params, readParams } from "@/lib/ui/options";

export const generateMetadata = pageTitle("nav.calendar");
const VIEWS = ["month", "week", "agenda", "deadlines"] as const;

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, brand, team, hdrs] = await Promise.all([
    i18n(),
    getBrandFilter(),
    getTeam(),
    headers(),
  ]);
  // Agenda is the default on phones, month on larger screens.
  const phone = /Mobi|Android|iPhone/i.test(hdrs.get("user-agent") ?? "");
  const view = VIEWS.find((v) => v === p.view) ?? (phone ? "agenda" : "month");
  const layers = parseLayers(p.layers);
  const who = p.who === "mine" || p.who === "other" ? p.who : "both";
  const today = todayInAmsterdam();
  const date = p.date && isIsoDate(p.date) ? p.date : today;
  const month = startOfMonth(date);
  const week = startOfWeek(date);
  const grid = monthGrid(month);
  const range = {
    month: [grid[0], grid.at(-1)!],
    week: [week, addDays(week, 6)],
    agenda: [date, addDays(date, 30)],
    deadlines: [today, addDays(today, 420)],
  }[view];
  const whose =
    who === "mine" ? { userId: user.id } : who === "other" ? { notUserId: user.id } : {};
  const dated = layers.filter((l) => l === "student" || l === "finance" || l === "tax");
  const [items, due, late] = await Promise.all([
    calendarItems(t, {
      from: range[0],
      to: range[1],
      layers: view === "deadlines" ? dated : layers,
      brand,
      ...whose,
    }),
    remindersForToday(t, user.id),
    view === "deadlines" ? overdueDeadlines(t, today, { layers: dated, brand, ...whose }) : [],
  ]);
  const url = (changes: Record<string, string>) => {
    const q = new URLSearchParams(
      Object.entries(p).filter((e): e is [string, string] => Boolean(e[1])),
    );
    q.set("view", view);
    for (const [k, v] of Object.entries(changes)) q.set(k, v);
    return `/calendar?${q}`;
  };
  const other = team.find((u) => u.id !== user.id)?.name?.split(" ")[0];
  const step = (n: number) =>
    view === "month"
      ? addMonths(month, n)
      : view === "week"
        ? addDays(week, 7 * n)
        : addDays(date, 31 * n);
  const title =
    view === "month"
      ? t("periods.month", {
          month: t(`months.${Number(month.slice(5, 7))}`),
          year: month.slice(0, 4),
        })
      : view === "week"
        ? t("calendar.weekOf", { week: isoWeekNumber(week), date: formatDateLong(week, locale) })
        : t("calendar.from", { date: formatDateLong(date, locale) });
  return (
    <>
      <PageHeader
        title={t("nav.calendar")}
        actions={<ReminderDialog date={date} variant="primary" />}
      />
      <div className="mb-6 grid gap-4">
        <ParamChips
          name="view"
          label={t("common.view")}
          value={view}
          options={VIEWS.map((v) => ({ value: v, label: t(`calendar.views.${v}`) }))}
        />
        <ParamChips
          name="layers"
          multiple
          label={t("calendar.layersLabel")}
          value={layers.join(",")}
          options={LAYERS.map((l) => ({ value: l, label: t(`calendar.layers.${l}`) }))}
        />
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          {other ? (
            <ParamChips
              name="who"
              label={t("calendar.who")}
              value={who}
              options={[
                { value: "both", label: t("common.both") },
                { value: "mine", label: t("calendar.mine") },
                { value: "other", label: other },
              ]}
            />
          ) : null}
          <BrandFilter value={brand} />
        </div>
      </div>
      {due.length ? (
        <section className="mb-8" aria-labelledby="due-today">
          <h2 id="due-today" className="mb-3 type-subtitle text-navy-ink">
            {t("calendar.todayReminders")}
          </h2>
          <ReminderList items={due} />
        </section>
      ) : null}
      {view !== "deadlines" ? (
        <div className="mb-5">
          <PeriodNav
            title={title}
            prev={url({ date: step(-1) })}
            next={url({ date: step(1) })}
            today={url({ date: today })}
            labels={{
              prev: t("common.previous"),
              next: t("common.next"),
              today: t("common.today"),
            }}
          />
        </div>
      ) : null}
      {view === "month" || view === "week" ? (
        <>
          <MonthGrid
            date={date}
            items={items}
            mode={view}
            dayHref={(d) => url({ view: "agenda", date: d })}
          />
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-text">
            {LAYERS.map((l) => (
              <li key={l} className="flex items-center gap-2">
                <LayerMark layer={l} /> {t(`calendar.layers.${l}`)}
              </li>
            ))}
          </ul>
        </>
      ) : !items.length && !late.length ? (
        <EmptyState title={t("calendar.emptyTitle")} body={t("calendar.emptyBody")} />
      ) : view === "agenda" ? (
        <Agenda items={items} />
      ) : (
        <div className="grid gap-10">
          {late.length ? (
            <section aria-labelledby="late">
              <h2 id="late" className="mb-2 type-subtitle text-navy-ink">
                {t("calendar.overdueTitle")}
              </h2>
              <ul className="border-t border-line">
                {late.map((i) => (
                  <AgendaRow key={i.id} item={i} showDate />
                ))}
              </ul>
            </section>
          ) : null}
          {(["tax", "student", "finance"] as const).map((l) => {
            const mine = items.filter((i) => i.layer === l && !i.done);
            return mine.length ? (
              <section key={l} aria-labelledby={`layer-${l}`}>
                <h2 id={`layer-${l}`} className="mb-2 type-subtitle text-navy-ink">
                  {t(`calendar.layers.${l}`)}
                </h2>
                <ul className="border-t border-line">
                  {mine.map((i) => (
                    <AgendaRow key={i.id} item={i} showDate />
                  ))}
                </ul>
              </section>
            ) : null;
          })}
        </div>
      )}
      <p className="mt-8 border-t border-line pt-5">
        <ArrowLink href="/settings/profile#feed">{t("calendar.subscribe")}</ArrowLink>
      </p>
    </>
  );
}
