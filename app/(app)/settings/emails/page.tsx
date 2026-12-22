import { ActionButton } from "@/components/forms/action-button";
import { EntityForm } from "@/components/forms/entity-form";
import { Card, CardTitle } from "@/components/ui/card";
import { ParamChips } from "@/components/ui/param-controls";
import { requireUser } from "@/lib/auth/session";
import { listTradeNames } from "@/lib/company";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { readTemplate, TEMPLATE_KEYS, TEMPLATE_VALUES } from "@/lib/email/templates";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { type Params, readParams } from "@/lib/ui/options";
import { resetTemplateAction, saveTemplateAction } from "./actions";

export const generateMetadata = pageTitle("settings.nav.emails");

export default async function EmailsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, names] = await Promise.all([i18n(), listTradeNames()]);
  const key = TEMPLATE_KEYS.find((k) => k === p.text) ?? "quote_sent";
  const language = DOC_LOCALES.find((l) => l === p.lang) ?? "es";
  const tradeNameId = names.find((n) => n.id === p.brand)?.id ?? null;
  const tpl = await readTemplate(key, language, tradeNameId);
  return (
    <div className="grid gap-6">
      <div className="grid gap-4">
        <ParamChips
          name="text"
          label={t("emailTexts.which")}
          value={key}
          options={TEMPLATE_KEYS.map((k) => ({ value: k, label: t(`emailTexts.keys.${k}`) }))}
        />
        <ParamChips
          name="lang"
          label={t("emailTexts.language")}
          value={language}
          options={DOC_LOCALES.map((l) => ({ value: l, label: t(`languages.${l}`) }))}
        />
        <ParamChips
          name="brand"
          label={t("emailTexts.brand")}
          value={tradeNameId ?? ""}
          options={[
            { value: "", label: t("emailTexts.anyBrand") },
            ...names.map((n) => ({ value: n.id, label: n.name })),
          ]}
        />
      </div>
      <Card>
        <CardTitle className="mb-2">{t(`emailTexts.keys.${key}`)}</CardTitle>
        <p className="mb-5 max-w-[44em] text-[0.95rem]">
          {t("emailTexts.help")}{" "}
          <span className="font-medium text-navy-ink">
            {TEMPLATE_VALUES[key].map((v) => `{${v}}`).join(" ")}
          </span>
        </p>
        <EntityForm
          key={`${key}${language}${tradeNameId}${tpl.subject}${tpl.body}`}
          variant="plain"
          action={saveTemplateAction}
          hidden={{ key, language, tradeNameId }}
          defaults={{ subject: tpl.subject, body: tpl.body }}
          sections={[
            {
              fields: [
                { name: "subject", label: t("invoices.fields.subject"), wide: true },
                { name: "body", label: t("invoices.fields.body"), type: "textarea", wide: true },
              ],
            },
          ]}
        />
        {tpl.custom ? (
          <div className="mt-4 border-t border-line pt-4">
            <ActionButton
              action={resetTemplateAction}
              input={{ key, language, tradeNameId }}
              variant="quiet"
              confirm={t("emailTexts.resetConfirm")}
            >
              {t("emailTexts.reset")}
            </ActionButton>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
