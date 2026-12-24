import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { CancelCallDialog, MoveCallDialog } from "@/components/send/call-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { Notice, StatusBadge } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { getCall } from "@/lib/calls/service";
import { amsterdamParts } from "@/lib/dates";
import { formatDateLong } from "@/lib/format";
import { connection } from "@/lib/google/connection";
import { docTranslator } from "@/lib/i18n/documents";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { copyTo, sendTarget } from "@/lib/send/customer";
import { messageDraft } from "@/lib/send/email";
import { isUuid } from "@/lib/utils";

export const generateMetadata = pageTitle("calls.call");
const link = "text-navy-ink underline underline-offset-4";

export default async function CallDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const call = isUuid(id) ? await getCall(id) : null;
  if (!call) notFound();
  const [{ t, locale }, google, target] = await Promise.all([
    i18n(),
    connection(),
    sendTarget(call.ref),
  ]);
  const now = new Date();
  const on = call.status === "booked" && call.endsAt > now;
  const { date, time } = amsterdamParts(call.startsAt);
  const { tradeName, language } = call;
  // Once it has begun there is nothing to move, and nobody to tell in time.
  const drafts =
    call.status === "booked" && call.startsAt > now && target
      ? await Promise.all(
          (["call_moved", "call_cancelled"] as const).map((k) =>
            messageDraft(target, k, language, tradeName),
          ),
        )
      : null;
  const dialog = (n: 0 | 1) => ({
    id: call.id,
    call: { date, time, minutes: String(call.minutes), person: call.person },
    defaults: {
      to: call.toEmail ?? "",
      copyPayer: call.ccEmail !== null,
      subject: drafts![n].subject,
      body: drafts![n].body,
    },
    mail: {
      name: target!.proposed.greeting,
      payer: copyTo(target!),
      look: {
        brand: tradeName.brand,
        tradeName: tradeName.name,
        language,
        cta: n
          ? undefined
          : { label: docTranslator(language)("emails.cta.call"), url: call.meetUrl ?? "" },
      },
    },
  });
  return (
    <>
      <PageHeader
        eyebrow={t("nav.send")}
        title={t("calls.with", { name: call.customer })}
        actions={
          drafts ? (
            <>
              <CancelCallDialog {...dialog(1)} />
              <MoveCallDialog {...dialog(0)} />
            </>
          ) : null
        }
      />
      <div className="grid max-w-3xl gap-6">
        {call.googleTodo ? <Notice tone="warning">{t("calls.waiting")}</Notice> : null}
        <Card>
          <Details
            items={[
              [
                t("calls.status.label"),
                <StatusBadge
                  key="s"
                  tone={call.status === "booked" ? (on ? "info" : "ok") : "neutral"}
                  label={t(
                    `calls.status.${call.status === "booked" ? (on ? "booked" : "past") : "cancelled"}`,
                  )}
                />,
              ],
              [t("common.date"), formatDateLong(date, locale)],
              [
                t("common.time"),
                <span key="t" className="num">
                  {time} ({t("calls.minutes", { n: call.minutes })})
                </span>,
              ],
              [t("calls.person"), call.person],
              [
                t("send.customer"),
                <Link key="c" href={call.customerHref} className={link}>
                  {call.customer}
                </Link>,
              ],
              [t("calls.sentTo"), [call.toEmail, call.ccEmail].filter(Boolean).join(", ")],
              [
                "Google Meet",
                on && call.meetUrl ? (
                  <a key="m" href={call.meetUrl} target="_blank" rel="noreferrer" className={link}>
                    {call.meetUrl.replace("https://", "")}
                  </a>
                ) : null,
              ],
            ]}
          />
          {on && call.meetUrl ? (
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Button asChild>
                <a href={call.meetUrl} target="_blank" rel="noreferrer">
                  {t("calls.join")}
                </a>
              </Button>
              {google ? (
                <p className="max-w-[30em] text-[0.95rem] text-text">
                  {t("calls.admit", { email: google.email })}
                </p>
              ) : null}
            </div>
          ) : null}
        </Card>
      </div>
    </>
  );
}
