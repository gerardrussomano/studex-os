import { EntityForm } from "@/components/forms/entity-form";
import { listTradeNames } from "@/lib/company";
import { i18n } from "@/lib/i18n/server";
import { ASSIGN_TO, TEMPLATE_ANCHORS } from "@/lib/projects/constants";
import type { getTemplate } from "@/lib/projects/service";
import { serviceOptions } from "@/lib/services/options";
import { TASK_PRIORITIES } from "@/lib/tasks/constants";
import { enumOptions } from "@/lib/ui/options";
import { saveTemplateAction } from "../actions";

export async function TemplateForm({
  template: x,
}: {
  template?: NonNullable<Awaited<ReturnType<typeof getTemplate>>>;
}) {
  const [{ t }, tradeNames, services] = await Promise.all([
    i18n(),
    listTradeNames(),
    serviceOptions(),
  ]);
  const f = (k: string) => t(`projects.templates.${k}`);
  const row = {
    id: "",
    type: "task",
    title: "",
    anchor: "project_start",
    offsetDays: "0",
    assignTo: "owner",
    priority: "normal",
    description: "",
  };
  return (
    <EntityForm
      action={saveTemplateAction}
      hidden={{ id: x?.id ?? "" }}
      defaults={
        x
          ? {
              name: x.name,
              tradeNameId: x.tradeNameId,
              serviceId: x.serviceId ?? "",
              description: x.description ?? "",
              active: x.active,
              items: x.items.map((i) => ({
                id: i.id,
                type: i.type,
                title: i.title,
                anchor: i.anchor,
                offsetDays: String(i.offsetDays),
                assignTo: i.assignTo,
                priority: i.priority,
                description: i.description ?? "",
              })),
            }
          : { tradeNameId: tradeNames[0]?.id ?? "", serviceId: "", active: true, items: [row] }
      }
      sections={[
        {
          fields: [
            { name: "name", label: f("name") },
            {
              name: "tradeNameId",
              label: t("brandFilter.label"),
              type: "select",
              options: tradeNames.map((n) => ({ value: n.id, label: n.name })),
            },
            {
              name: "serviceId",
              label: f("service"),
              type: "select",
              optional: true,
              emptyOption: t("common.none"),
              options: services,
              help: f("serviceHelp"),
            },
            { name: "active", label: f("active"), type: "checkbox" },
            { name: "description", label: f("description"), type: "textarea", optional: true },
          ],
        },
        {
          title: f("items"),
          description: f("itemsHelp"),
          fields: [
            {
              name: "items",
              label: f("items"),
              type: "rows",
              addLabel: f("addItem"),
              newRow: row,
              fields: [
                { name: "title", label: f("itemTitle"), wide: true },
                {
                  name: "type",
                  label: f("itemType"),
                  type: "select",
                  options: enumOptions(t, "projects.templates.types", ["task", "reminder"]),
                },
                { name: "offsetDays", label: f("offset"), type: "decimal", help: f("offsetHelp") },
                {
                  name: "anchor",
                  label: f("anchor"),
                  type: "select",
                  options: enumOptions(t, "projects.templates.anchors", TEMPLATE_ANCHORS),
                },
                {
                  name: "assignTo",
                  label: f("assignTo"),
                  type: "select",
                  options: enumOptions(t, "projects.templates.people", ASSIGN_TO),
                },
                {
                  name: "priority",
                  label: t("tasks.fields.priority"),
                  type: "select",
                  options: enumOptions(t, "tasks.priorities", TASK_PRIORITIES),
                  showIf: { name: "type", in: ["task"] },
                },
              ],
            },
          ],
        },
      ]}
    />
  );
}
