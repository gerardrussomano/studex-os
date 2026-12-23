import { EntityForm } from "@/components/forms/entity-form";
import { getTeam } from "@/lib/auth/session";
import { listTradeNames } from "@/lib/company";
import { customerOptions } from "@/lib/crm/service";
import { todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { PROJECT_STATUSES } from "@/lib/projects/constants";
import { type getProject, listTemplates } from "@/lib/projects/service";
import { serviceOptions } from "@/lib/services/options";
import { enumOptions, teamOptions } from "@/lib/ui/options";
import { saveProjectAction } from "./actions";

export async function ProjectForm({
  project,
  userId,
  customer,
}: {
  project?: NonNullable<Awaited<ReturnType<typeof getProject>>>["project"];
  userId: string;
  customer?: string;
}) {
  const [{ t }, team, tradeNames, customers, services, templates] = await Promise.all([
    i18n(),
    getTeam(),
    listTradeNames(),
    customerOptions(),
    serviceOptions(),
    listTemplates(),
  ]);
  const f = (k: string) => t(`projects.fields.${k}`);
  const p = project;
  const presetName = customer
    ? (
        customers.contacts.find((c) => `contact:${c.value}` === customer) ??
        customers.organisations.find((c) => `organisation:${c.value}` === customer)
      )?.label
    : undefined;
  return (
    <EntityForm
      action={saveProjectAction}
      hidden={{ id: p?.id ?? "" }}
      submitLabel={p ? undefined : t("projects.create")}
      defaults={
        p
          ? {
              name: p.name,
              customer: p.customerContactId
                ? `contact:${p.customerContactId}`
                : `organisation:${p.customerOrganisationId}`,
              tradeNameId: p.tradeNameId,
              serviceId: p.serviceId ?? "",
              templateId: p.templateId ?? "",
              status: p.status,
              startDate: p.startDate ?? "",
              endDate: p.endDate ?? "",
              ownerUserId: p.ownerUserId,
              pricingType: p.pricingType,
              fixedPriceCents: moneyInput(p.fixedPriceCents),
              hourlyRateCents: moneyInput(p.hourlyRateCents),
            }
          : {
              name: presetName ?? "",
              customer: customer ?? "",
              tradeNameId:
                tradeNames.find(
                  (x) => x.brand === (customer?.startsWith("organisation") ? "faro" : "studex"),
                )?.id ?? "",
              serviceId: "",
              templateId: "",
              status: "active",
              startDate: todayInAmsterdam(),
              ownerUserId: userId,
              pricingType: "fixed",
            }
      }
      sections={[
        {
          fields: [
            { name: "name", label: f("name"), wide: true },
            {
              name: "customer",
              label: f("customer"),
              type: "select",
              emptyOption: t("common.choose"),
              options: [
                ...customers.contacts.map((c) => ({ value: `contact:${c.value}`, label: c.label })),
                ...customers.organisations.map((c) => ({
                  value: `organisation:${c.value}`,
                  label: c.label,
                })),
              ],
            },
            {
              name: "tradeNameId",
              label: t("brandFilter.label"),
              type: "select",
              options: tradeNames.map((x) => ({ value: x.id, label: x.name })),
            },
            {
              name: "serviceId",
              label: f("service"),
              type: "select",
              optional: true,
              emptyOption: t("common.none"),
              options: services,
            },
            {
              name: "templateId",
              label: f("template"),
              type: "select",
              optional: true,
              emptyOption: t("projects.templateFromService"),
              options: templates
                .filter((x) => x.template.active || x.template.id === p?.templateId)
                .map((x) => ({ value: x.template.id, label: x.template.name })),
              help: t("projects.templateHelp"),
            },
            {
              name: "status",
              label: f("status"),
              type: "select",
              options: enumOptions(t, "projects.statuses", PROJECT_STATUSES),
            },
            {
              name: "ownerUserId",
              label: t("common.owner"),
              type: "select",
              options: teamOptions(team),
            },
            { name: "startDate", label: f("startDate"), type: "date", optional: true },
            { name: "endDate", label: f("endDate"), type: "date", optional: true },
            {
              name: "pricingType",
              label: f("pricingType"),
              type: "select",
              options: enumOptions(t, "projects.pricing", ["fixed", "hourly"]),
            },
            {
              name: "fixedPriceCents",
              label: f("fixedPrice"),
              type: "money",
              optional: true,
              showIf: { name: "pricingType", in: ["fixed"] },
              help: t("common.exclVat"),
            },
            {
              name: "hourlyRateCents",
              label: f("hourlyRate"),
              type: "money",
              optional: true,
              help: t("common.exclVat"),
            },
          ],
        },
      ]}
    />
  );
}
