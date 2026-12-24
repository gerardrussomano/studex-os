import Link from "next/link";
import { PageHeader } from "@/components/brand/page-header";
import { CallForm } from "@/components/send/call-form";
import { PickCustomer } from "@/components/send/pick-customer";
import { Under16Notice } from "@/components/send/under16-notice";
import { ParamChips } from "@/components/ui/param-controls";
import { Notice } from "@/components/ui/status";
import { getTeam, requireUser } from "@/lib/auth/session";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { connection } from "@/lib/google/connection";
import { docTranslator } from "@/lib/i18n/documents";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { copyTo, sendOptions, sendTarget } from "@/lib/send/customer";
import { messageDraft } from "@/lib/send/email";
import { sendDefaults } from "@/lib/send/page";
import { type Params, readParams } from "@/lib/ui/options";

export const generateMetadata = pageTitle("calls.title");

export default async function CallPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, google, team, customers, target] = await Promise.all([
    i18n(),
    connection(),
    getTeam(),
    sendOptions(),
    p.customer ? sendTarget(p.customer) : null,
  ]);
  const problem = !google
    ? "calls.errors.notConnected"
    : google.broken
      ? "calls.errors.reconnect"
      : google.meet
        ? null
        : "googleCalendar.noMeet";
  const { names, tradeName, language } = await sendDefaults(p, target);
  const draft =
    target && !problem ? await messageDraft(target, "call_booked", language, tradeName) : null;
  return (
    <>
      <PageHeader eyebrow={t("nav.send")} title={t("calls.title")} />
      <div className="grid max-w-3xl gap-6">
        {problem ? (
          <Notice tone="warning">
            {t(problem)}{" "}
            <Link href="/settings/calendar" className="underline underline-offset-4">
              {t("calls.openSettings")}
            </Link>
          </Notice>
        ) : (
          <PickCustomer value={target?.ref ?? ""} options={customers} />
        )}
        {target && draft ? (
          <>
            <div className="grid gap-4">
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
            <CallForm
              key={`${target.ref}${language}${tradeName.id}`}
              hidden={{ customer: target.ref, tradeNameId: tradeName.id, language }}
              people={team.map((u) => ({ id: u.id, name: u.name ?? tradeName.name }))}
              defaults={{
                date: "",
                time: "",
                minutes: "30",
                userId: user.id,
                to: target.proposed.email ?? "",
                subject: draft.subject,
                body: draft.body,
              }}
              mail={{
                name: target.proposed.greeting,
                payer: copyTo(target),
                look: {
                  brand: tradeName.brand,
                  tradeName: tradeName.name,
                  language,
                  cta: {
                    label: docTranslator(language)("emails.cta.call"),
                    url: "https://meet.google.com/",
                  },
                },
              }}
            />
          </>
        ) : null}
      </div>
    </>
  );
}
