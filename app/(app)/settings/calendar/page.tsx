import { ActionButton } from "@/components/forms/action-button";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { Notice, StatusBadge } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { waitingForGoogle } from "@/lib/calls/service";
import { authMethods, env } from "@/lib/env";
import { formatDateLong } from "@/lib/format";
import { connection } from "@/lib/google/connection";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { type Params, readParams } from "@/lib/ui/options";
import { disconnectAction } from "./actions";

export const generateMetadata = pageTitle("settings.nav.calendar");

const ERRORS = ["state", "denied", "scope", "google"] as const;

export default async function GoogleCalendarPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, c, waiting] = await Promise.all([i18n(), connection(), waitingForGoogle()]);
  const ready = authMethods(env()).google;
  const error = ERRORS.find((e) => e === p.error);
  return (
    <div className="grid gap-6">
      {error ? <Notice tone="error">{t(`googleCalendar.errors.${error}`)}</Notice> : null}
      {p.connected && c && !c.broken ? (
        <Notice tone="ok">{t("googleCalendar.connected")}</Notice>
      ) : null}
      <Card>
        <CardTitle className="mb-2">{t("googleCalendar.title")}</CardTitle>
        <p className="mb-5 max-w-[44em] text-text">{t("googleCalendar.intro")}</p>
        {c ? (
          <>
            {c.broken ? (
              <Notice tone="error" className="mb-5">
                {t("googleCalendar.broken")}
              </Notice>
            ) : null}
            {c.meet ? null : (
              <Notice tone="warning" className="mb-5">
                {t("googleCalendar.noMeet")}
              </Notice>
            )}
            <Details
              items={[
                [
                  t("googleCalendar.state"),
                  <StatusBadge
                    key="s"
                    tone={c.broken ? "error" : "ok"}
                    label={t(c.broken ? "googleCalendar.isBroken" : "googleCalendar.isOn")}
                  />,
                ],
                [t("googleCalendar.account"), c.email],
                [t("googleCalendar.since"), formatDateLong(c.connectedAt, locale)],
              ]}
            />
          </>
        ) : null}
        {waiting && (!c || c.broken) ? (
          <Notice tone="warning" className="mb-5">
            {t("googleCalendar.waiting", { count: waiting })}
          </Notice>
        ) : null}
        {ready ? null : <Notice tone="warning">{t("googleCalendar.notReady")}</Notice>}
        {ready && (!c || c.broken) ? (
          <p className="mb-4 max-w-[44em] text-text">{t("googleCalendar.whichAccount")}</p>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-3">
          {ready && (!c || c.broken) ? (
            <Button asChild size="sm">
              {/* Leaves the app, so it isn't a <Link>: that would fetch it in advance. */}
              <a href="/api/google/connect">
                {t(c ? "googleCalendar.reconnect" : "googleCalendar.connect")}
              </a>
            </Button>
          ) : null}
          {c ? (
            <ActionButton
              action={disconnectAction}
              input={{}}
              confirm={t("googleCalendar.disconnectConfirm")}
            >
              {t("googleCalendar.disconnect")}
            </ActionButton>
          ) : null}
        </div>
      </Card>
      {c ? (
        <Card>
          <CardTitle className="mb-2">{t("googleCalendar.shareTitle")}</CardTitle>
          <p className="max-w-[44em] text-text">
            {t("googleCalendar.shareIntro", { email: c.email })}
          </p>
          <ol className="mt-3 grid max-w-[44em] list-decimal gap-1.5 pl-5 text-text">
            {(["one", "two", "three"] as const).map((n) => (
              <li key={n}>{t(`googleCalendar.shareSteps.${n}`)}</li>
            ))}
          </ol>
          <h3 className="mt-6 type-label text-navy-ink">{t("googleCalendar.admitTitle")}</h3>
          <p className="mt-1 max-w-[44em] text-text">
            {t("googleCalendar.admit", { email: c.email })}
          </p>
        </Card>
      ) : null}
    </div>
  );
}
