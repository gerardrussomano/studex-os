import { EntityForm } from "@/components/forms/entity-form";
import { getTeam } from "@/lib/auth/session";
import { customerOptions } from "@/lib/crm/service";
import { i18n } from "@/lib/i18n/server";
import { projectOptions } from "@/lib/projects/service";
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/tasks/constants";
import { RECURRENCES, recurrenceOf } from "@/lib/tasks/recurrence";
import type { getTask } from "@/lib/tasks/service";
import { enumOptions, teamOptions } from "@/lib/ui/options";
import { saveTaskAction } from "./actions";

export async function TaskForm({
  task,
  userId,
  presets,
}: {
  task?: NonNullable<Awaited<ReturnType<typeof getTask>>>;
  userId: string;
  presets?: Record<string, string>;
}) {
  const [{ t }, team, projects, customers] = await Promise.all([
    i18n(),
    getTeam(),
    projectOptions(),
    customerOptions(),
  ]);
  const f = (k: string) => t(`tasks.fields.${k}`);
  return (
    <EntityForm
      action={saveTaskAction}
      hidden={{ id: task?.id ?? "" }}
      submitLabel={task ? undefined : t("tasks.create")}
      defaults={
        task
          ? {
              title: task.title,
              description: task.description ?? "",
              assigneeId: task.assigneeId,
              dueDate: task.dueDate ?? "",
              dueTime: task.dueTime ?? "",
              priority: task.priority,
              status: task.status,
              recurrence: recurrenceOf(task.recurrenceRule) ?? "",
              projectId: task.projectId ?? "",
              contactId: task.contactId ?? "",
              organisationId: task.organisationId ?? "",
              labels: task.labels.join(", "),
            }
          : {
              assigneeId: userId,
              priority: "normal",
              status: "todo",
              recurrence: "",
              description: "",
              projectId: "",
              contactId: "",
              organisationId: "",
              ...presets,
            }
      }
      sections={[
        {
          fields: [
            { name: "title", label: f("title"), wide: true },
            { name: "description", label: f("description"), type: "richtext", optional: true },
            {
              name: "assigneeId",
              label: f("assignee"),
              type: "select",
              options: teamOptions(team),
              help: t("tasks.delegateHelp"),
            },
            {
              name: "priority",
              label: f("priority"),
              type: "select",
              options: enumOptions(t, "tasks.priorities", TASK_PRIORITIES),
            },
            { name: "dueDate", label: f("dueDate"), type: "date", optional: true },
            { name: "dueTime", label: f("dueTime"), type: "time", optional: true },
            {
              name: "status",
              label: f("status"),
              type: "select",
              options: enumOptions(t, "tasks.statuses", TASK_STATUSES),
            },
            {
              name: "recurrence",
              label: f("recurrence"),
              type: "select",
              emptyOption: t("tasks.noRepeat"),
              options: enumOptions(t, "tasks.recurrences", RECURRENCES),
            },
            {
              name: "projectId",
              label: f("project"),
              type: "select",
              optional: true,
              emptyOption: t("common.none"),
              options: projects,
            },
            {
              name: "contactId",
              label: f("contact"),
              type: "select",
              optional: true,
              emptyOption: t("common.none"),
              options: customers.contacts,
            },
            {
              name: "organisationId",
              label: f("organisation"),
              type: "select",
              optional: true,
              emptyOption: t("common.none"),
              options: customers.organisations,
            },
            {
              name: "labels",
              label: f("labels"),
              optional: true,
              help: t("common.commaSeparated"),
            },
          ],
        },
      ]}
    />
  );
}
