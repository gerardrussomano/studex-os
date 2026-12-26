import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { StatNumber } from "@/components/brand/stat-number";
import { ActionButton } from "@/components/forms/action-button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { amsterdamParts } from "@/lib/dates";
import { formatDateLong, todayInAmsterdam } from "@/lib/format";
import { listGuideRequests } from "@/lib/guides/service";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { type Params, readParams } from "@/lib/ui/options";
import { SITE_EVENTS, type SiteEvent, weekDetail, weeklyTotals } from "@/lib/website/counts";
import { deleteGuideRequestAction } from "./actions";

export const generateMetadata = pageTitle("nav.website");

/** What happens on the public website, per week, and who asked for the free guides. */
export default async function WebsitePage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const today = todayInAmsterdam();
  const [{ t, locale }, weeks, requests] = await Promise.all([
    i18n(),
    weeklyTotals(today),
    listGuideRequests(),
  ]);
  const chosen = weeks.find((w) => w.week === p.week) ?? weeks[0];
  const counted = weeks.some((w) => SITE_EVENTS.some((e) => w.totals[e]));
  const detail = await weekDetail(chosen.week);
  const label = (week: string) =>
    week === weeks[0].week
      ? t("website.thisWeek")
      : t("website.weekOf", { date: formatDateLong(week, locale) });
  const heads = SITE_EVENTS.map((e) => (
    <Th key={e} numeric>
      {t(`website.events.${e}`)}
    </Th>
  ));
  const numbers = (r: Record<SiteEvent, number>) =>
    SITE_EVENTS.map((e) => (
      <Td key={e} numeric>
        {r[e].toLocaleString(locale)}
      </Td>
    ));
  const splits = [
    { title: t("website.pages"), rows: detail.pages, name: (v: string) => v },
    {
      title: t("website.sources"),
      rows: detail.sources,
      name: (v: string) => v || t("website.direct"),
    },
    { title: t("website.campaigns"), rows: detail.campaigns, name: (v: string) => v },
    {
      title: t("website.langs"),
      rows: detail.langs,
      name: (v: string) => t(`languages.${v as "es" | "ca" | "en"}`),
    },
    {
      title: t("website.devices"),
      rows: detail.devices,
      name: (v: string) => t(`website.device.${v as "mobile" | "tablet" | "desktop"}`),
    },
  ];
  return (
    <>
      <PageHeader title={t("nav.website")} />
      <p className="mb-8 max-w-[44em]">{t("website.intro")}</p>
      {counted ? (
        <>
          <h2 className="type-h3 mb-5 text-navy-ink">{label(chosen.week)}</h2>
          <div className="mb-10 grid grid-cols-2 gap-6 lg:grid-cols-4">
            {SITE_EVENTS.map((e) => (
              <StatNumber
                key={e}
                value={chosen.totals[e].toLocaleString(locale)}
                label={t(`website.events.${e}`)}
              />
            ))}
          </div>
          <Table>
            <THead>
              <Tr>
                <Th>{t("website.week")}</Th>
                {heads}
              </Tr>
            </THead>
            <TBody>
              {weeks.map((w) => (
                <Tr key={w.week}>
                  <Td>
                    <Link
                      href={`/website?week=${w.week}`}
                      scroll={false}
                      aria-current={w === chosen ? "true" : undefined}
                      className="font-medium text-navy-ink underline-offset-4 hover:underline aria-[current]:underline"
                    >
                      {label(w.week)}
                    </Link>
                  </Td>
                  {numbers(w.totals)}
                </Tr>
              ))}
            </TBody>
          </Table>
          {splits.map((s) => (
            <section key={s.title} className="mt-10">
              {s.rows.length ? (
                <Table>
                  <THead>
                    <Tr>
                      <Th>{s.title}</Th>
                      {heads}
                    </Tr>
                  </THead>
                  <TBody>
                    {s.rows.map((r) => (
                      <Tr key={r.name}>
                        <Td className="break-words text-navy-ink">{s.name(r.name)}</Td>
                        {numbers(r)}
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              ) : (
                <>
                  <h3 className="type-eyebrow text-text">{s.title}</h3>
                  <p className="mt-2">{t("website.nothing")}</p>
                </>
              )}
            </section>
          ))}
        </>
      ) : (
        <EmptyState title={t("website.empty")} body={t("website.emptyBody")} />
      )}
      <section className="mt-14">
        <h2 className="type-h3 text-navy-ink">{t("website.requests")}</h2>
        <p className="mt-2 mb-5 max-w-[44em]">{t("website.requestsIntro")}</p>
        {requests.length ? (
          <Table>
            <THead>
              <Tr>
                <Th>{t("website.person")}</Th>
                <Th>{t("website.study")}</Th>
                <Th>{t("website.consent")}</Th>
                <Th>{t("website.date")}</Th>
                <Th />
              </Tr>
            </THead>
            <TBody>
              {requests.map((r) => (
                <Tr key={r.id}>
                  <Td>
                    <p className="font-medium text-navy-ink">{r.name}</p>
                    <p>{r.email}</p>
                  </Td>
                  <Td>{r.study ?? "–"}</Td>
                  <Td>
                    <p>{r.servicesConsent ? t("website.yes") : t("website.no")}</p>
                    {r.consentText ? <p className="text-sm">«{r.consentText}»</p> : null}
                  </Td>
                  <Td className="whitespace-nowrap">
                    {formatDateLong(amsterdamParts(r.createdAt).date, locale)}
                  </Td>
                  <Td>
                    <ActionButton
                      action={deleteGuideRequestAction}
                      input={{ id: r.id }}
                      variant="danger"
                      confirmTitle={t("website.removeTitle")}
                      confirm={t("website.removeBody")}
                    >
                      {t("website.remove")}
                    </ActionButton>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <p className="font-medium text-navy-ink">{t("website.noRequests")}</p>
        )}
      </section>
    </>
  );
}
