import Link from "next/link";
import { TermsText } from "@/components/agreements/terms-text";
import { ActionButton } from "@/components/forms/action-button";
import { EntityForm } from "@/components/forms/entity-form";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ParamChips } from "@/components/ui/param-controls";
import { Notice, StatusBadge } from "@/components/ui/status";
import { TERMS_FIELDS, unknownGaps } from "@/lib/agreements/text";
import { requireUser } from "@/lib/auth/session";
import { listTradeNames } from "@/lib/company";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { formatDateLong, todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { getTerms, listTerms } from "@/lib/terms/service";
import { type Params, readParams } from "@/lib/ui/options";
import { cn, isUuid } from "@/lib/utils";
import {
  activateTermsAction,
  archiveTermsAction,
  deleteTermsAction,
  saveTermsAction,
} from "./actions";

export const generateMetadata = pageTitle("settings.nav.terms");
const TONE = { draft: "neutral", active: "ok", archived: "info" } as const;

export default async function TermsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, names] = await Promise.all([i18n(), listTradeNames()]);
  const asked = isUuid(p.version ?? "") ? await getTerms(p.version!) : null;
  const name = names.find((n) => n.slug === p.brand) ?? asked?.tradeName ?? names[0];
  if (!name) return null;
  const language = DOC_LOCALES.find((l) => l === p.lang) ?? asked?.terms.language ?? "es";
  const all = await listTerms(name.id, language);
  const current =
    p.version === "new" ? null : (all.find((v) => v.id === p.version) ?? all[0] ?? null);
  const active = all.find((v) => v.status === "active");
  const draft = !current || current.status === "draft";
  const gaps = current ? unknownGaps(current.body, current.withdrawalForm) : [];
  const url = (version: string) =>
    `/settings/terms?brand=${name.slug}&lang=${language}&version=${version}`;
  const start = current ?? active;
  return (
    <div className="grid gap-6">
      <div className="max-w-[44em]">
        <h2 className="type-subtitle text-navy-ink">{t("terms.title")}</h2>
        <p className="mt-2">{t("terms.intro")}</p>
      </div>
      <div className="grid gap-4">
        <ParamChips
          name="brand"
          label={t("invoices.fields.tradeName")}
          value={name.slug}
          options={names.map((n) => ({ value: n.slug, label: n.name }))}
        />
        <ParamChips
          name="lang"
          label={t("terms.language")}
          value={language}
          options={DOC_LOCALES.map((l) => ({ value: l, label: t(`languages.${l}`) }))}
        />
      </div>
      {!active ? (
        <Notice tone="warning">
          {t(name.contractSigning ? "terms.noneActive" : "terms.noneNeeded", {
            name: name.name,
            language: t(`languages.${language}`),
          })}
        </Notice>
      ) : null}
      {all.length ? (
        <Card>
          <CardTitle className="mb-4">{t("terms.versions")}</CardTitle>
          <ul className="border-t border-line">
            {all.map((v) => (
              <li
                key={v.id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b border-line py-3"
              >
                <Link
                  href={url(v.id)}
                  aria-current={v.id === current?.id ? "true" : undefined}
                  className={cn(
                    "underline-offset-4 hover:underline",
                    v.id === current?.id && "font-semibold text-navy-ink",
                  )}
                >
                  {t("terms.versionOf", {
                    version: v.version,
                    date: formatDateLong(v.versionDate, locale),
                  })}
                </Link>
                <span className="flex items-center gap-4 text-sm">
                  {v.firstSentAt ? t("terms.sent") : null}
                  <StatusBadge tone={TONE[v.status]} label={t(`terms.status.${v.status}`)} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {gaps.length && draft ? (
        <Notice tone="warning" title={t("terms.gapsTitle")}>
          {gaps.join(", ")}
        </Notice>
      ) : null}
      {current && !draft ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("terms.version", { version: current.version })}</CardTitle>
            <div className="flex flex-wrap gap-2">
              {current.status === "archived" ? (
                <ActionButton
                  action={activateTermsAction}
                  input={{ id: current.id }}
                  confirm={t("terms.activateConfirm")}
                >
                  {t("terms.activate")}
                </ActionButton>
              ) : (
                <ActionButton
                  action={archiveTermsAction}
                  input={{ id: current.id }}
                  variant="quiet"
                  confirm={t("terms.archiveConfirm")}
                >
                  {t("terms.archive")}
                </ActionButton>
              )}
              <ActionButton
                action={saveTermsAction}
                input={{
                  id: current.id,
                  tradeNameId: name.id,
                  language,
                  versionDate: todayInAmsterdam(),
                  body: current.body,
                  withdrawalForm: current.withdrawalForm,
                }}
              >
                {t("terms.newVersion")}
              </ActionButton>
            </div>
          </CardHeader>
          <TermsText text={current.body} />
          <h3 className="mt-10 mb-4 type-subtitle text-navy-ink">{t("terms.form")}</h3>
          <TermsText text={current.withdrawalForm} />
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>
              {current ? t("terms.version", { version: current.version }) : t("terms.first")}
            </CardTitle>
            {current ? (
              <div className="flex flex-wrap gap-2">
                <ActionButton
                  action={deleteTermsAction}
                  input={{ id: current.id }}
                  variant="quiet"
                  confirm={t("terms.deleteConfirm")}
                >
                  {t("common.delete")}
                </ActionButton>
                <ActionButton
                  action={activateTermsAction}
                  input={{ id: current.id }}
                  confirm={t("terms.activateConfirm")}
                >
                  {t("terms.activate")}
                </ActionButton>
              </div>
            ) : null}
          </CardHeader>
          <p className="mb-5 max-w-[44em] text-[0.95rem]">
            {t("terms.help")}{" "}
            <span className="font-medium break-words text-navy-ink">
              {TERMS_FIELDS.map((f) => `{{${f}}}`).join(" ")}
            </span>
          </p>
          <EntityForm
            key={current?.id ?? `${name.id}${language}`}
            variant="plain"
            action={saveTermsAction}
            hidden={{ id: current?.id, tradeNameId: name.id, language }}
            defaults={{
              versionDate: start?.versionDate ?? todayInAmsterdam(),
              body: start?.body ?? "",
              withdrawalForm: start?.withdrawalForm ?? "",
            }}
            sections={[
              {
                fields: [
                  { name: "versionDate", label: t("terms.date"), type: "date" },
                  { name: "body", label: t("terms.body"), type: "textarea", tall: true },
                  { name: "withdrawalForm", label: t("terms.form"), type: "textarea", roomy: true },
                ],
              },
            ]}
          />
        </Card>
      )}
    </div>
  );
}
