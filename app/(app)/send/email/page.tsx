import { PageHeader } from "@/components/brand/page-header";
import { ComposeForm } from "@/components/send/compose-form";
import { PickCustomer } from "@/components/send/pick-customer";
import { Under16Notice } from "@/components/send/under16-notice";
import { ParamChips } from "@/components/ui/param-controls";
import { Notice } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { listOwnTemplates } from "@/lib/email/own-templates";
import { GENERAL_KEYS } from "@/lib/email/template-keys";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { copyTo, sendOptions, sendTarget } from "@/lib/send/customer";
import { messageDraft, messageValues } from "@/lib/send/email";
import { sendDefaults } from "@/lib/send/page";
import { type Params, readParams } from "@/lib/ui/options";

export const generateMetadata = pageTitle("send.email.title");

export default async function EmailPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, customers, own, target] = await Promise.all([
    i18n(),
    sendOptions(),
    listOwnTemplates(),
    p.customer ? sendTarget(p.customer) : null,
  ]);
  const template =
    own.find((o) => o.key === p.template)?.key ?? GENERAL_KEYS.find((k) => k === p.template) ?? "";
  const { names, tradeName, language } = await sendDefaults(p, target);
  const draft = target ? await messageDraft(target, template, language, tradeName) : null;
  return (
    <>
      <PageHeader eyebrow={t("nav.send")} title={t("send.email.title")} />
      <div className="grid max-w-3xl gap-6">
        <PickCustomer value={target?.ref ?? ""} options={customers} />
        {target && draft ? (
          <>
            <div className="grid gap-4">
              <ParamChips
                name="template"
                label={t("send.email.template")}
                value={template}
                options={[
                  { value: "", label: t("send.email.blank") },
                  ...GENERAL_KEYS.map((k) => ({ value: k, label: t(`emailTexts.keys.${k}`) })),
                  ...own.map((o) => ({ value: o.key, label: o.name })),
                ]}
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
                value={tradeName.id}
                options={names.map((n) => ({ value: n.id, label: n.name }))}
              />
            </div>
            <Under16Notice target={target} />
            {draft.language !== language ? (
              <Notice tone="warning">
                {t("send.email.otherLanguage", { shown: t(`languages.${draft.language}`) })}
              </Notice>
            ) : null}
            <ComposeForm
              key={`${target.ref}${template}${language}${tradeName.id}`}
              hidden={{ customer: target.ref, tradeNameId: tradeName.id, language, template }}
              defaults={{
                to: target.proposed.email ?? "",
                subject: draft.subject,
                body: draft.body,
              }}
              look={{
                brand: tradeName.brand,
                tradeName: tradeName.name,
                language,
                values: messageValues(target, tradeName),
              }}
              payer={copyTo(target)}
            />
          </>
        ) : null}
      </div>
    </>
  );
}
