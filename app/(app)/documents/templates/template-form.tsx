import { EntityForm } from "@/components/forms/entity-form";
import { Card, CardTitle } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import type { contractTemplates } from "@/db/schema";
import { listTradeNames } from "@/lib/company";
import { CONTRACT_FIELDS } from "@/lib/contracts/text";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { i18n } from "@/lib/i18n/server";
import { enumOptions } from "@/lib/ui/options";
import { saveContractTemplateAction } from "../actions";

export async function TemplateForm({
  template: x,
}: {
  template?: typeof contractTemplates.$inferSelect;
}) {
  const [{ t }, names] = await Promise.all([i18n(), listTradeNames()]);
  const f = (k: string) => t(`contracts.fields.${k}`);
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <EntityForm
        action={saveContractTemplateAction}
        hidden={{ id: x?.id ?? "" }}
        defaults={{
          name: x?.name ?? "",
          language: x?.language ?? "es",
          tradeNameId: x?.tradeNameId ?? "",
          body: x?.body ?? "",
          active: x?.active ?? true,
        }}
        sections={[
          {
            fields: [
              { name: "name", label: f("name"), wide: true },
              {
                name: "language",
                label: f("language"),
                type: "select",
                options: enumOptions(t, "languages", DOC_LOCALES),
              },
              {
                name: "tradeNameId",
                label: f("tradeName"),
                type: "select",
                emptyOption: t("contracts.anyBrand"),
                options: names.map((n) => ({ value: n.id, label: n.name })),
              },
              {
                name: "body",
                label: f("body"),
                type: "textarea",
                tall: true,
                help: t("contracts.bodyHelp"),
              },
              { name: "active", label: f("active"), type: "checkbox", wide: true },
            ],
          },
        ]}
      />
      <Card>
        <CardTitle className="mb-2">{t("contracts.mergeFields")}</CardTitle>
        <p className="mb-4 text-[0.95rem]">{t("contracts.mergeHelp")}</p>
        <Details
          items={CONTRACT_FIELDS.map((k) => [
            t(`contracts.merge.${k.replace(".", "_")}`),
            <code key={k} className="text-[0.88rem] break-all">{`{{${k}}}`}</code>,
          ])}
        />
      </Card>
    </div>
  );
}
