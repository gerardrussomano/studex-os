import Link from "next/link";
import { PageHeader } from "@/components/brand/page-header";
import { SendMenu } from "@/components/send/send-actions";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { upcomingCalls } from "@/lib/calls/service";
import { formatDateShort, formatTime } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { recentEmails } from "@/lib/send/email";

export const generateMetadata = pageTitle("nav.send");

const TONE = { sent: "ok", queued: "neutral", failed: "error" } as const;

export default async function SendPage() {
  await requireUser();
  const [{ t, locale }, emails, upcoming] = await Promise.all([
    i18n(),
    recentEmails(),
    upcomingCalls(),
  ]);
  return (
    <>
      <PageHeader title={t("nav.send")} lead={t("send.lead")} />
      <div className="grid gap-8">
        <SendMenu />
        {upcoming.length ? (
          <Card>
            <CardTitle className="mb-4">{t("calls.upcoming")}</CardTitle>
            <ul className="border-t border-line">
              {upcoming.map((c) => (
                <li
                  key={c.id}
                  className="grid gap-x-6 gap-y-1 border-b border-line py-3 sm:grid-cols-[9rem_1fr_auto]"
                >
                  <span className="num text-[0.95rem] text-text">
                    {formatDateShort(c.startsAt, locale)}, {formatTime(c.startsAt)}
                  </span>
                  <span className="min-w-0">
                    <Link
                      href={`/send/calls/${c.id}`}
                      className="break-words text-navy-ink underline underline-offset-4"
                    >
                      {c.customer}
                    </Link>
                    <span className="block text-[0.95rem] text-muted">
                      {t("calls.minutes", { n: c.minutes })}, {c.person}
                    </span>
                  </span>
                  <a
                    href={c.meetUrl!}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[0.95rem] text-navy-ink underline underline-offset-4"
                  >
                    {t("calls.join")}
                  </a>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <Card>
          <CardHeader>
            <CardTitle>{t("send.recent")}</CardTitle>
            <Link
              href="/settings/emails"
              className="text-[0.95rem] text-navy-ink underline underline-offset-4"
            >
              {t("send.editTemplates")}
            </Link>
          </CardHeader>
          {emails.length ? (
            <ul className="border-t border-line">
              {emails.map((e) => (
                <li
                  key={e.id}
                  className="grid gap-x-6 gap-y-1 border-b border-line py-3 sm:grid-cols-[9rem_1fr_auto]"
                >
                  <span className="num text-[0.95rem] text-text">
                    {formatDateShort(e.at, locale)}, {formatTime(e.at)}
                  </span>
                  <span className="min-w-0">
                    {e.href ? (
                      <Link
                        href={e.href}
                        className="break-words text-navy-ink underline underline-offset-4"
                      >
                        {e.subject}
                      </Link>
                    ) : (
                      <span className="break-words text-navy-ink">{e.subject}</span>
                    )}
                    <span className="block text-[0.95rem] break-words text-muted">{e.to}</span>
                  </span>
                  <StatusBadge tone={TONE[e.status]} label={t(`send.status.${e.status}`)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="border-t border-line pt-4 text-text">{t("send.noEmails")}</p>
          )}
        </Card>
      </div>
    </>
  );
}
