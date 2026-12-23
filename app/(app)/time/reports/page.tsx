import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { StatNumber } from "@/components/brand/stat-number";
import { TimeFilters } from "@/components/time/time-filters";
import { Button } from "@/components/ui/button";
import { ParamChips } from "@/components/ui/param-controls";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { formatMoney, todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { formatDuration } from "@/lib/time/calc";
import { REPORT_GROUPS } from "@/lib/time/constants";
import { groupLabel } from "@/lib/time/export";
import { timeFilters } from "@/lib/time/filters";
import { report } from "@/lib/time/service";
import { type Params, readParams } from "@/lib/ui/options";
import { TimeTabs } from "../time-tabs";

export const generateMetadata = pageTitle("time.tabs.reports");

export default async function TimeReportsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, brand] = await Promise.all([i18n(), getBrandFilter()]);
  const value = timeFilters(p, todayInAmsterdam());
  const { group } = value;
  const r = await report({ ...value.filters, brand }, group);
  const exportUrl = (format: string) =>
    `/api/export/time?${new URLSearchParams([
      ...Object.entries(p).filter((e): e is [string, string] => Boolean(e[1])),
      ["format", format],
    ])}`;
  return (
    <>
      <PageHeader
        title={t("nav.time")}
        actions={
          r.entries.length ? (
            <>
              <Button asChild variant="ghost" size="sm">
                <a href={exportUrl("csv")}>{t("common.exportCsv")}</a>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <a href={exportUrl("pdf")}>{t("common.exportPdf")}</a>
              </Button>
            </>
          ) : null
        }
      />
      <TimeTabs current="/time/reports" />
      <TimeFilters value={value} brand={brand} />
      {r.entries.length ? (
        <div className="grid gap-8">
          <div className="grid gap-6 sm:grid-cols-3">
            <StatNumber value={formatDuration(r.total.minutes)} label={t("time.fields.hours")} />
            <StatNumber
              value={formatDuration(r.total.billableMinutes)}
              label={t("time.report.billableHours")}
            />
            <StatNumber value={formatMoney(r.total.valueCents)} label={t("time.report.value")} />
          </div>
          <div>
            <div className="mb-3">
              <ParamChips
                name="group"
                label={t("time.report.groupBy")}
                value={group}
                options={REPORT_GROUPS.map((g) => ({ value: g, label: t(`time.groups.${g}`) }))}
              />
            </div>
            <Table>
              <THead>
                <Tr>
                  <Th>{t(`time.groups.${group}`)}</Th>
                  <Th numeric>{t("time.fields.hours")}</Th>
                  <Th numeric className="hidden sm:table-cell">
                    {t("time.report.billableHours")}
                  </Th>
                  <Th numeric>{t("time.fields.value")}</Th>
                </Tr>
              </THead>
              <TBody>
                {r.groups.map((g) => (
                  <Tr key={g.key}>
                    <Td className="font-medium text-navy-ink">{groupLabel(t, group, g)}</Td>
                    <Td numeric>{formatDuration(g.minutes)}</Td>
                    <Td numeric className="hidden sm:table-cell">
                      {formatDuration(g.billableMinutes)}
                    </Td>
                    <Td numeric>{formatMoney(g.valueCents)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </div>
        </div>
      ) : (
        <EmptyState title={t("time.emptyTitle")} body={t("time.emptyBody")} />
      )}
    </>
  );
}
