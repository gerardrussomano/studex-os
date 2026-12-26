import { ActionButton } from "@/components/forms/action-button";
import { EntityForm, type FieldDef } from "@/components/forms/entity-form";
import { FormDialog } from "@/components/forms/form-dialog";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ParamChips } from "@/components/ui/param-controls";
import { Notice } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { listTradeNames } from "@/lib/company";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { listOwnTemplates } from "@/lib/email/own-templates";
import {
  CALL_KEYS,
  CONTRACT_KEYS,
  DOCUMENT_KEYS,
  GENERAL_KEYS,
  HAND_FILLED,
  isOwnKey,
  OVERDUE_KEYS,
  OWN_VALUES,
  TEMPLATE_KEYS,
  type TemplateKey,
  valuesOf,
} from "@/lib/email/template-keys";
import { readTemplate } from "@/lib/email/templates";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { type Params, readParams } from "@/lib/ui/options";
import {
  createOwnTemplateAction,
  deleteOwnTemplateAction,
  renameOwnTemplateAction,
  resetTemplateAction,
  saveTemplateAction,
} from "./actions";

export const generateMetadata = pageTitle("settings.nav.emails");

const GROUPS = {
  documents: [...DOCUMENT_KEYS, ...CONTRACT_KEYS, ...OVERDUE_KEYS],
  calls: CALL_KEYS,
  general: GENERAL_KEYS,
} satisfies Record<string, readonly TemplateKey[]>;
const gaps = (names: readonly string[]) => names.map((v) => `{${v}}`).join(" ");

export default async function EmailsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, names, own] = await Promise.all([i18n(), listTradeNames(), listOwnTemplates()]);
  const mine = own.find((o) => o.key === p.text);
  const key = mine?.key ?? TEMPLATE_KEYS.find((k) => k === p.text) ?? "quote_sent";
  const language = DOC_LOCALES.find((l) => l === p.lang) ?? "es";
  const tradeNameId = names.find((n) => n.id === p.brand)?.id ?? null;
  const tpl = await readTemplate(key, language, tradeNameId);
  const title = isOwnKey(key) ? (mine?.name ?? "") : t(`emailTexts.keys.${key}`);
  const byHand = isOwnKey(key) ? undefined : HAND_FILLED[key];
  const languages = DOC_LOCALES.map((l) => ({ value: l, label: t(`languages.${l}`) }));
  const textFields: FieldDef[] = [
    { name: "subject", label: t("invoices.fields.subject"), wide: true },
    { name: "body", label: t("invoices.fields.body"), type: "textarea", wide: true },
  ];
  const nameField: FieldDef = { name: "name", label: t("emailTexts.name"), wide: true };
  return (
    <div className="grid gap-6">
      <div className="grid gap-4">
        {(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g) => (
          <ParamChips
            key={g}
            name="text"
            label={t(`emailTexts.groups.${g}`)}
            value={key}
            options={GROUPS[g].map((k) => ({ value: k, label: t(`emailTexts.keys.${k}`) }))}
          />
        ))}
        {own.length ? (
          <ParamChips
            name="text"
            label={t("emailTexts.groups.own")}
            value={key}
            options={own.map((o) => ({ value: o.key, label: o.name }))}
          />
        ) : null}
        <div>
          <FormDialog
            trigger={t("emailTexts.new")}
            title={t("emailTexts.new")}
            description={t("emailTexts.newHelp", { gaps: gaps(OWN_VALUES) })}
            action={createOwnTemplateAction}
            submitLabel={t("emailTexts.create")}
            defaults={{ name: "", language: "es", subject: "", body: "" }}
            sections={[
              {
                fields: [
                  { ...nameField, help: t("emailTexts.nameHelp") },
                  {
                    name: "language",
                    label: t("emailTexts.language"),
                    type: "select",
                    options: languages,
                    wide: true,
                  },
                  ...textFields,
                ],
              },
            ]}
          />
        </div>
      </div>
      <div className="grid gap-4 border-t border-line pt-6">
        <ParamChips
          name="lang"
          label={t("emailTexts.language")}
          value={language}
          options={languages}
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
        <CardHeader className="mb-2">
          <CardTitle>{title}</CardTitle>
          {mine ? (
            <div className="flex flex-wrap gap-2">
              <FormDialog
                trigger={t("emailTexts.rename")}
                triggerVariant="quiet"
                title={t("emailTexts.rename")}
                action={renameOwnTemplateAction}
                hidden={{ id: mine.id }}
                defaults={{ name: mine.name }}
                sections={[{ fields: [nameField] }]}
              />
              <ActionButton
                action={deleteOwnTemplateAction}
                input={{ id: mine.id }}
                variant="quiet"
                confirm={t("emailTexts.deleteConfirm", { name: mine.name })}
              >
                {t("emailTexts.delete")}
              </ActionButton>
            </div>
          ) : null}
        </CardHeader>
        <div className="mb-5 grid max-w-[44em] gap-2 text-[0.95rem]">
          <p>
            {t("emailTexts.help")}{" "}
            <span className="font-medium text-navy-ink">{gaps(valuesOf(key))}</span>
          </p>
          {byHand ? (
            <p>
              {t("emailTexts.byHand")}{" "}
              <span className="font-medium text-navy-ink">{gaps(byHand)}</span>
            </p>
          ) : null}
          {mine ? <p>{t("emailTexts.ownGaps")}</p> : null}
        </div>
        {tpl.language !== language ? (
          <Notice tone="info" className="mb-5">
            {t("emailTexts.otherLanguage", { shown: t(`languages.${tpl.language}`) })}
          </Notice>
        ) : null}
        <EntityForm
          key={`${key}${language}${tradeNameId}${tpl.subject}${tpl.body}`}
          variant="plain"
          action={saveTemplateAction}
          hidden={{ key, language, tradeNameId }}
          defaults={{ subject: tpl.subject, body: tpl.body }}
          sections={[{ fields: textFields }]}
        />
        {tpl.custom ? (
          <div className="mt-4 border-t border-line pt-4">
            <ActionButton
              action={resetTemplateAction}
              input={{ key, language, tradeNameId }}
              variant="quiet"
              confirm={t("emailTexts.resetConfirm")}
            >
              {mine ? t("emailTexts.deleteText") : t("emailTexts.reset")}
            </ActionButton>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
