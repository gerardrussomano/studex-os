import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { Timeline } from "@/components/crm/timeline";
import { EntityForm } from "@/components/forms/entity-form";
import { TaskList } from "@/components/tasks/task-list";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { getTeam, requireUser } from "@/lib/auth/session";
import { fullName } from "@/lib/crm/service";
import { formatDateLong, formatMoney } from "@/lib/format";
import { localText } from "@/lib/i18n/local-text";
import { i18n } from "@/lib/i18n/server";
import type { getProject } from "@/lib/projects/service";
import { listTasks } from "@/lib/tasks/service";
import { nameOf } from "@/lib/ui/options";
import { saveNotesAction } from "../actions";

export type ProjectData = NonNullable<Awaited<ReturnType<typeof getProject>>>;

export async function SummaryTab({ data }: { data: ProjectData }) {
  const { project: p, contact, organisation, service, template } = data;
  const user = await requireUser();
  const [{ t, locale }, team, tasks] = await Promise.all([
    i18n(),
    getTeam(),
    listTasks({ scope: "all", userId: user.id, projectId: p.id, state: "open", limit: 5 }),
  ]);
  const f = (k: string) => t(`projects.fields.${k}`);
  const customer = contact
    ? { href: `/contacts/${contact.id}`, name: fullName(contact) }
    : { href: `/contacts/organisations/${organisation!.id}`, name: organisation!.name };
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
      <div className="grid content-start gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t("projects.tabs.summary")}</CardTitle>
          </CardHeader>
          <Details
            items={[
              [
                f("customer"),
                <Link key="c" href={customer.href} className="underline underline-offset-4">
                  {customer.name}
                </Link>,
              ],
              [f("service"), localText(service?.name, locale)],
              [f("template"), template?.name],
              [f("startDate"), p.startDate ? formatDateLong(p.startDate, locale) : null],
              [f("endDate"), p.endDate ? formatDateLong(p.endDate, locale) : null],
              [t("common.owner"), nameOf(team, p.ownerUserId)],
              [f("pricingType"), t(`projects.pricing.${p.pricingType}`)],
              [
                f("fixedPrice"),
                p.pricingType === "fixed" && p.fixedPriceCents !== null
                  ? formatMoney(p.fixedPriceCents)
                  : null,
              ],
              [f("hourlyRate"), p.hourlyRateCents !== null ? formatMoney(p.hourlyRateCents) : null],
            ]}
          />
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("projects.nextTasks")}</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/tasks/new?project=${p.id}`}>{t("tasks.new")}</Link>
            </Button>
          </CardHeader>
          {tasks.length ? (
            <TaskList tasks={tasks} showProject={false} />
          ) : (
            <p className="text-muted">{t("projects.noTasks")}</p>
          )}
        </Card>
      </div>
      <Timeline subject={{ projectId: p.id }} />
    </div>
  );
}

export async function TasksTab({ data }: { data: ProjectData }) {
  const user = await requireUser();
  const [{ t }, open, done] = await Promise.all([
    i18n(),
    listTasks({ scope: "all", userId: user.id, projectId: data.project.id, state: "open" }),
    listTasks({
      scope: "all",
      userId: user.id,
      projectId: data.project.id,
      state: "done",
      limit: 50,
    }),
  ]);
  return (
    <div className="grid gap-8">
      <div className="flex justify-end">
        <Button asChild size="sm">
          <Link href={`/tasks/new?project=${data.project.id}`}>{t("tasks.new")}</Link>
        </Button>
      </div>
      {open.length ? (
        <TaskList tasks={open} showProject={false} />
      ) : (
        <EmptyState title={t("tasks.empty.all.title")} body={t("tasks.empty.all.body")} />
      )}
      {done.length ? (
        <section>
          <h2 className="mb-3 type-subtitle text-navy-ink">{t("tasks.done")}</h2>
          <TaskList tasks={done} showProject={false} />
        </section>
      ) : null}
    </div>
  );
}

export async function NotesTab({ data }: { data: ProjectData }) {
  const { t } = await i18n();
  return (
    <EntityForm
      action={saveNotesAction}
      hidden={{ id: data.project.id }}
      defaults={{ notes: data.project.notes ?? "" }}
      sections={[
        {
          fields: [
            { name: "notes", label: t("projects.tabs.notes"), type: "textarea", optional: true },
          ],
        },
      ]}
    />
  );
}
