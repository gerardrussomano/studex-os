import { saveEntryAction } from "@/app/(app)/time/actions";
import type { FormSection } from "@/components/forms/entity-form";
import { FormDialog } from "@/components/forms/form-dialog";
import { getTeam } from "@/lib/auth/session";
import { customerOptions } from "@/lib/crm/service";
import { amsterdamParts } from "@/lib/dates";
import { todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { projectOptions } from "@/lib/projects/service";
import { formatDuration } from "@/lib/time/calc";
import { ACTIVITIES, BILLABLE } from "@/lib/time/constants";
import { type EntryRow, taskOptions } from "@/lib/time/service";
import { enumOptions, teamOptions } from "@/lib/ui/options";

/** The fields of an hours entry. */
export async function entrySections(entry?: EntryRow): Promise<FormSection[]> {
  const [{ t }, team, projects, tasks, customers] = await Promise.all([
    i18n(),
    getTeam(),
    projectOptions(),
    taskOptions(),
    customerOptions(),
  ]);
  const f = (k: string) => t(`time.fields.${k}`);
  // A finished task isn't on the list any more, but the entry keeps it.
  if (entry?.taskId && !tasks.some((x) => x.value === entry.taskId))
    tasks.unshift({ value: entry.taskId, label: entry.taskTitle ?? "" });
  return [
    {
      fields: [
        { name: "userId", label: f("person"), type: "select", options: teamOptions(team) },
        { name: "date", label: t("common.date"), type: "date" },
        {
          name: "duration",
          label: f("duration"),
          optional: true,
          placeholder: "1:30",
          help: f("durationHelp"),
        },
        {
          name: "activity",
          label: f("activity"),
          type: "select",
          options: enumOptions(t, "time.activities", ACTIVITIES),
        },
        { name: "startTime", label: f("start"), type: "time", optional: true },
        { name: "endTime", label: f("end"), type: "time", optional: true },
        {
          name: "projectId",
          label: f("project"),
          type: "select",
          emptyOption: t("common.none"),
          options: projects,
          help: f("projectHelp"),
        },
        {
          name: "customer",
          label: f("customer"),
          type: "select",
          emptyOption: t("common.none"),
          options: [
            ...customers.contacts.map((c) => ({ value: `contact:${c.value}`, label: c.label })),
            ...customers.organisations.map((o) => ({
              value: `organisation:${o.value}`,
              label: o.label,
            })),
          ],
          showIf: { name: "projectId", in: [""] },
        },
        {
          name: "taskId",
          label: f("task"),
          type: "select",
          emptyOption: t("common.none"),
          options: tasks,
        },
        {
          name: "billable",
          label: f("billable"),
          type: "select",
          options: enumOptions(t, "time.billable", BILLABLE),
        },
        {
          name: "rateCents",
          label: f("rate"),
          type: "money",
          optional: true,
          help: f("rateHelp"),
          showIf: { name: "billable", in: ["auto", "yes"] },
        },
        { name: "notes", label: f("notes"), type: "textarea", optional: true },
      ],
    },
  ];
}
export const entryDefaults = (d: {
  userId: string;
  date?: string;
  projectId?: string;
}): Record<string, unknown> => ({
  userId: d.userId,
  date: d.date ?? todayInAmsterdam(),
  duration: "",
  activity: "client_work",
  startTime: "",
  endTime: "",
  projectId: d.projectId ?? "",
  customer: "",
  taskId: "",
  billable: "auto",
  rateCents: "",
  notes: "",
});

/** The form values of a saved entry. */
export function entryValues(entry: EntryRow): Record<string, unknown> {
  const start = entry.startAt ? amsterdamParts(entry.startAt) : null;
  const end = entry.endAt ? amsterdamParts(entry.endAt) : null;
  // Work past midnight can't be two times of one day: it is edited as a duration.
  const times = start && end && start.date === end.date && start.time < end.time;
  return {
    userId: entry.userId,
    date: entry.date,
    duration: times ? "" : formatDuration(entry.durationMinutes),
    activity: entry.activity,
    startTime: times ? start.time : "",
    endTime: times ? end.time : "",
    projectId: entry.projectId ?? "",
    customer: entry.projectId ? "" : (entry.customerRef ?? ""),
    taskId: entry.taskId ?? "",
    billable: entry.billable ? "yes" : "no",
    rateCents: moneyInput(entry.rateCents),
    notes: entry.notes ?? "",
  };
}

/** "Registrar horas". */
export async function EntryDialog({
  defaults,
  variant = "ghost",
}: {
  defaults: Parameters<typeof entryDefaults>[0];
  variant?: "ghost" | "primary";
}) {
  const [{ t }, sections] = await Promise.all([i18n(), entrySections()]);
  return (
    <FormDialog
      key={JSON.stringify(defaults)}
      trigger={t("time.add")}
      triggerVariant={variant}
      title={t("time.add")}
      action={saveEntryAction}
      hidden={{ id: "" }}
      resetOnSuccess
      defaults={entryDefaults(defaults)}
      sections={sections}
    />
  );
}
