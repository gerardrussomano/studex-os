import { EntityForm } from "@/components/forms/entity-form";
import { getTeam } from "@/lib/auth/session";
import { listTradeNames } from "@/lib/company";
import { DOC_LOCALES } from "@/lib/crm/constants";
import type { getOrganisation } from "@/lib/crm/service";
import { i18n } from "@/lib/i18n/server";
import { enumOptions, teamOptions } from "@/lib/ui/options";
import { saveOrganisationAction } from "../actions";

const FIELDS = [
  "name",
  "legalName",
  "kvkNumber",
  "vatNumber",
  "email",
  "phone",
  "website",
  "addressLine1",
  "addressLine2",
  "postalCode",
  "city",
  "country",
  "preferredLanguage",
  "tradeNameId",
  "ownerUserId",
  "notes",
] as const;

export async function OrganisationForm({
  organisation: o,
  userId,
}: {
  organisation?: NonNullable<Awaited<ReturnType<typeof getOrganisation>>>;
  userId: string;
}) {
  const [{ t }, team, tradeNames] = await Promise.all([i18n(), getTeam(), listTradeNames()]);
  const f = (k: string) => t(`crm.fields.${k}`);
  const opt = (name: string) => ({ name, label: f(name), optional: true });
  return (
    <EntityForm
      action={saveOrganisationAction}
      hidden={{ id: o?.id ?? "" }}
      defaults={
        o
          ? { ...Object.fromEntries(FIELDS.map((k) => [k, o[k] ?? ""])), tags: o.tags.join(", ") }
          : {
              preferredLanguage: "en",
              ownerUserId: userId,
              tradeNameId: tradeNames.find((x) => x.brand === "faro")?.id ?? "",
            }
      }
      submitLabel={o ? undefined : t("crm.createOrganisation")}
      sections={[
        {
          title: t("crm.sections.basics"),
          fields: [
            { name: "name", label: f("name") },
            opt("legalName"),
            { ...opt("kvkNumber") },
            { ...opt("vatNumber"), help: t("crm.vatHelp") },
            { ...opt("email"), type: "email" },
            { ...opt("phone"), type: "tel" },
            { ...opt("website"), type: "url" },
            {
              name: "preferredLanguage",
              label: f("preferredLanguage"),
              type: "select",
              options: enumOptions(t, "languages", DOC_LOCALES),
            },
          ],
        },
        {
          title: t("crm.sections.address"),
          description: t("crm.sections.addressHint"),
          fields: ["addressLine1", "addressLine2", "postalCode", "city", "country"].map(opt),
        },
        {
          title: t("crm.sections.follow"),
          fields: [
            {
              name: "tradeNameId",
              label: t("brandFilter.label"),
              type: "select",
              emptyOption: t("common.both"),
              options: tradeNames.map((x) => ({ value: x.id, label: x.name })),
            },
            {
              name: "ownerUserId",
              label: t("common.owner"),
              type: "select",
              emptyOption: t("common.none"),
              options: teamOptions(team),
            },
            { ...opt("tags"), help: t("common.commaSeparated") },
            { ...opt("notes"), type: "textarea" },
          ],
        },
      ]}
    />
  );
}
