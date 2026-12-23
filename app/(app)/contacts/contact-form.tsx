import { EntityForm } from "@/components/forms/entity-form";
import { getTeam } from "@/lib/auth/session";
import { listTradeNames } from "@/lib/company";
import { CERT_TYPES, CONTACT_KINDS, DOC_LOCALES, LEAD_SOURCES } from "@/lib/crm/constants";
import { customerOptions, type getContact } from "@/lib/crm/service";
import { amsterdamParts } from "@/lib/dates";
import { i18n } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { enumOptions, teamOptions } from "@/lib/ui/options";
import { saveContactAction } from "./actions";

export async function ContactForm({
  contact,
  userId,
  presets,
}: {
  contact?: NonNullable<Awaited<ReturnType<typeof getContact>>>;
  userId: string;
  presets?: Record<string, unknown>;
}) {
  const [{ t }, customers, team, tradeNames] = await Promise.all([
    i18n(),
    customerOptions(),
    getTeam(),
    listTradeNames(),
  ]);
  const f = (k: string) => t(`crm.fields.${k}`);
  const student = { name: "kind", in: ["student"] };
  const c = contact;
  const defaults = {
    kind: "student",
    phoneIsWhatsapp: true,
    preferredLanguage: "es",
    isLead: !contact,
    ownerUserId: userId,
    tradeNameId: tradeNames[0]?.id ?? "",
    certificates: [],
    ...presets,
    ...(c
      ? {
          ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v ?? ""])),
          budgetCents: moneyInput(c.budgetCents),
          targetStartYear: c.targetStartYear ? String(c.targetStartYear) : "",
          gdprConsentAt: c.gdprConsentAt ? amsterdamParts(c.gdprConsentAt).date : "",
          isLead: Boolean(c.leadStage),
          tags: c.tags.join(", "),
          certificates: c.certificates.map((x) => ({
            type: x.type,
            label: x.label ?? "",
            score: x.score ?? "",
            takenOn: x.takenOn ?? "",
          })),
        }
      : {}),
  };
  // Only form fields go to the browser, not whole related records.
  for (const k of [
    "payerContact",
    "payerOrganisation",
    "organisation",
    "paysFor",
    "createdAt",
    "updatedAt",
    "createdBy",
    "leadStageChangedAt",
    "customerSince",
    "deletedAt",
    "eraseOn",
    "anonymisedAt",
    "leadStage",
    "lostReason",
  ])
    delete (defaults as Record<string, unknown>)[k];
  return (
    <EntityForm
      action={saveContactAction}
      hidden={{ id: contact?.id ?? "" }}
      defaults={defaults}
      submitLabel={contact ? undefined : t("crm.createContact")}
      sections={[
        {
          title: t("crm.sections.basics"),
          fields: [
            {
              name: "kind",
              label: f("kind"),
              type: "select",
              options: enumOptions(t, "crm.kinds", CONTACT_KINDS),
            },
            {
              name: "tradeNameId",
              label: t("brandFilter.label"),
              type: "select",
              emptyOption: t("common.both"),
              options: tradeNames.map((x) => ({ value: x.id, label: x.name })),
            },
            { name: "firstName", label: f("firstName") },
            { name: "lastName", label: f("lastName"), optional: true },
            { name: "email", label: f("email"), type: "email", optional: true },
            { name: "phone", label: f("phone"), type: "tel", optional: true },
            { name: "phoneIsWhatsapp", label: f("phoneIsWhatsapp"), type: "checkbox" },
            {
              name: "preferredLanguage",
              label: f("preferredLanguage"),
              type: "select",
              options: enumOptions(t, "languages", DOC_LOCALES),
            },
          ],
        },
        {
          title: t("crm.sections.student"),
          description: t("crm.sections.studentHint"),
          fields: [
            { name: "dateOfBirth", label: f("dateOfBirth"), type: "date", optional: true },
            { name: "nationality", label: f("nationality"), optional: true },
            { name: "school", label: f("school"), optional: true, showIf: student },
            {
              name: "educationLevel",
              label: f("educationLevel"),
              optional: true,
              showIf: student,
              placeholder: t("crm.educationExample"),
            },
            { name: "targetField", label: f("targetField"), optional: true, showIf: student },
            {
              name: "targetStartYear",
              label: f("targetStartYear"),
              type: "decimal",
              optional: true,
              showIf: student,
            },
            {
              name: "budgetCents",
              label: f("budget"),
              type: "money",
              optional: true,
              showIf: student,
            },
            {
              name: "certificates",
              label: f("certificates"),
              type: "rows",
              showIf: student,
              addLabel: t("crm.addCertificate"),
              newRow: { type: "ielts", label: "", score: "", takenOn: "" },
              fields: [
                {
                  name: "type",
                  label: f("certType"),
                  type: "select",
                  options: enumOptions(t, "crm.certTypes", CERT_TYPES),
                },
                { name: "score", label: f("certScore"), optional: true },
                { name: "takenOn", label: f("certDate"), type: "date", optional: true },
              ],
            },
          ],
        },
        {
          title: t("crm.sections.payer"),
          description: t("crm.sections.payerHint"),
          fields: [
            {
              name: "payerContactId",
              label: f("payerContact"),
              type: "select",
              optional: true,
              emptyOption: t("crm.paysThemselves"),
              options: customers.contacts.filter((x) => x.value !== contact?.id),
            },
            {
              name: "payerOrganisationId",
              label: f("payerOrganisation"),
              type: "select",
              optional: true,
              emptyOption: t("common.none"),
              options: customers.organisations,
            },
            {
              name: "organisationId",
              label: f("organisation"),
              type: "select",
              optional: true,
              emptyOption: t("common.none"),
              options: customers.organisations,
              showIf: { name: "kind", in: ["business", "other"] },
            },
          ],
        },
        {
          title: t("crm.sections.address"),
          description: t("crm.sections.addressHint"),
          fields: [
            { name: "addressLine1", label: f("addressLine1"), optional: true },
            { name: "addressLine2", label: f("addressLine2"), optional: true },
            { name: "postalCode", label: f("postalCode"), optional: true },
            { name: "city", label: f("city"), optional: true },
            { name: "country", label: f("country"), optional: true },
          ],
        },
        {
          title: t("crm.sections.follow"),
          fields: [
            { name: "isLead", label: f("isLead"), type: "checkbox", help: t("crm.isLeadHelp") },
            {
              name: "ownerUserId",
              label: t("common.owner"),
              type: "select",
              emptyOption: t("common.none"),
              options: teamOptions(team),
            },
            {
              name: "source",
              label: f("source"),
              type: "select",
              optional: true,
              emptyOption: t("common.unknown"),
              options: enumOptions(t, "crm.sources", LEAD_SOURCES),
            },
            { name: "sourceDetail", label: f("sourceDetail"), optional: true },
            {
              name: "gdprConsentAt",
              label: f("gdprConsent"),
              type: "date",
              optional: true,
              help: t("crm.gdprHelp"),
            },
            { name: "tags", label: f("tags"), optional: true, help: t("common.commaSeparated") },
            { name: "notes", label: f("notes"), type: "textarea", optional: true },
          ],
        },
      ]}
    />
  );
}
