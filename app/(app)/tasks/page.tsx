import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { MonthGrid } from "@/components/calendar/month-grid";
import { PeriodNav } from "@/components/calendar/period-nav";
import { BrandFilter } from "@/components/layout/brand-filter";
import { TaskBoard } from "@/components/tasks/task-board";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { LinkTabs } from "@/components/ui/link-tabs";
import { ParamChips, ParamSearch, ParamSelect } from "@/components/ui/param-controls";
import { getTeam, requireUser } from "@/lib/auth/session";
import { projectHolds } from "@/lib/agreements/withdrawal";
import { getBrandFilter } from "@/lib/brand-filter";
import { addDays, addMonths, isIsoDate, monthGrid, startOfMonth } from "@/lib/dates";
import { formatDateShort, todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { allLabels, listTasks, type TaskScope } from "@/lib/tasks/service";
import { type Params, readParams } from "@/lib/ui/options";

export const generateMetadata = pageTitle("nav.tasks");
const SCOPES: TaskScope[] = ["mine", "delegated", "other", "all"];
const VIEWS = ["list", "board", "calendar"] as const;

export default async function TasksPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, brand, labels, team] = await Promise.all([
    i18n(),
    getBrandFilter(),
    allLabels(),
    getTeam(),
  ]);
  const scope = SCOPES.find((s) => s === p.scope) ?? "mine";
  const view = VIEWS.find((v) => v === p.view) ?? "list";
  const state = p.state === "done" && view === "list" ? "done" : "open";
  const today = todayInAmsterdam();
  const month = startOfMonth(p.date && isIsoDate(p.date) ? p.date : today);
  const grid = monthGrid(month);
  const tasks = await listTasks({
    scope,
    userId: user.id,
    q: p.q,
    label: p.label,
    brand,
    // The board shows recently finished work, not the whole history.
    ...(view === "list"
      ? { state }
      : view === "board"
        ? { state: "recent" as const, doneSince: addDays(today, -14) }
        : { state: "all" as const }),
    ...(view === "calendar" ? { from: grid[0], to: grid.at(-1) } : {}),
  });
  const holds = await projectHolds(
    tasks.flatMap((x) => (view === "board" && x.projectId ? [x.projectId] : [])),
    today,
  );
  const holdText = (x: (typeof tasks)[number]) => {
    const until = x.status === "done" || !x.projectId ? undefined : holds.get(x.projectId);
    return until ? t("agreements.hold", { date: formatDateShort(until, locale) }) : null;
  };
  const url = (changes: Record<string, string>) => {
    const q = new URLSearchParams(
      Object.entries(p).filter((e): e is [string, string] => Boolean(e[1])),
    );
    for (const [k, v] of Object.entries(changes)) q.set(k, v);
    return `/tasks?${q}`;
  };
  const other = team.find((u) => u.id !== user.id)?.name?.split(" ")[0];
  return (
    <>
      <PageHeader
        title={t("nav.tasks")}
        actions={
          <Button asChild size="sm">
            <Link href="/tasks/new">{t("tasks.new")}</Link>
          </Button>
        }
      />
      <LinkTabs
        label={t("tasks.scope")}
        current={scope}
        items={SCOPES.filter((s) => s !== "other" || other).map((s) => ({
          href: s,
          label: s === "other" ? t("tasks.scopes.other", { name: other! }) : t(`tasks.scopes.${s}`),
        }))}
        hrefPrefix="/tasks?scope="
      />
      <div className="mb-6 grid gap-4">
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <ParamChips
            name="view"
            label={t("common.view")}
            value={view}
            options={VIEWS.map((v) => ({ value: v, label: t(`tasks.views.${v}`) }))}
          />
          <BrandFilter value={brand} />
        </div>
        <div className="flex flex-wrap gap-3">
          <ParamSearch value={p.q ?? ""} label={t("tasks.search")} />
          {labels.length ? (
            <ParamSelect
              name="label"
              label={t("tasks.fields.labels")}
              value={p.label ?? ""}
              emptyLabel={t("tasks.allLabels")}
              options={labels.map((l) => ({ value: l.name, label: l.name }))}
            />
          ) : null}
          {view === "list" ? (
            <ParamSelect
              name="state"
              label={t("tasks.fields.status")}
              value={state === "done" ? "done" : ""}
              emptyLabel={t("tasks.open")}
              options={[{ value: "done", label: t("tasks.done") }]}
            />
          ) : null}
        </div>
      </div>
      {view === "calendar" ? (
        <div className="grid gap-5">
          <PeriodNav
            title={t("periods.month", {
              month: t(`months.${Number(month.slice(5, 7))}`),
              year: month.slice(0, 4),
            })}
            prev={url({ date: addMonths(month, -1) })}
            next={url({ date: addMonths(month, 1) })}
            today={url({ date: today })}
            labels={{
              prev: t("common.previous"),
              next: t("common.next"),
              today: t("common.today"),
            }}
          />
          <MonthGrid
            date={month}
            dayHref={(d) => `/calendar?view=agenda&date=${d}`}
            items={tasks.map((x) => ({
              id: x.id,
              layer: "tasks" as const,
              date: x.dueDate!,
              time: x.dueTime,
              title: x.title,
              href: `/tasks/${x.id}`,
              done: x.status === "done",
            }))}
          />
        </div>
      ) : view === "board" ? (
        <TaskBoard
          tasks={tasks.map((x) => ({
            id: x.id,
            title: x.title,
            status: x.status,
            meta: [holdText(x), x.projectName ?? x.customer, x.assigneeInitials]
              .filter(Boolean)
              .join(" · "),
            due: x.dueDate
              ? x.status !== "done" && x.dueDate < today
                ? t("tasks.overdueSince", { date: formatDateShort(x.dueDate, locale) })
                : formatDateShort(x.dueDate, locale)
              : "",
          }))}
        />
      ) : tasks.length ? (
        <TaskList tasks={tasks} />
      ) : (
        <EmptyState
          title={
            p.q || p.label
              ? t("common.noResults")
              : t(`tasks.empty.${state === "done" ? "done" : scope}.title`)
          }
          body={
            p.q || p.label
              ? t("common.noResultsBody")
              : t(`tasks.empty.${state === "done" ? "done" : scope}.body`)
          }
        />
      )}
    </>
  );
}
