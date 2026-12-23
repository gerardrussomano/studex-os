import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { EntryDialog } from "@/components/time/entry-dialog";
import { EntryTable } from "@/components/time/entry-table";
import { TimeFilters } from "@/components/time/time-filters";
import { Pagination } from "@/components/ui/param-controls";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { formatDuration } from "@/lib/time/calc";
import { timeFilters } from "@/lib/time/filters";
import { listEntries } from "@/lib/time/service";
import { pageParam, type Params, readParams } from "@/lib/ui/options";
import { TimeTabs } from "../time-tabs";

export const generateMetadata = pageTitle("time.tabs.entries");
const PAGE = 50;

export default async function EntriesPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, brand] = await Promise.all([i18n(), getBrandFilter()]);
  const value = timeFilters(p, todayInAmsterdam());
  const entries = await listEntries({ ...value.filters, brand });
  const pages = Math.max(1, Math.ceil(entries.length / PAGE));
  const page = Math.min(pageParam(p.page), pages);
  return (
    <>
      <PageHeader
        title={t("nav.time")}
        actions={<EntryDialog defaults={{ userId: user.id }} variant="primary" />}
      />
      <TimeTabs current="/time/entries" />
      <TimeFilters value={value} brand={brand} />
      {entries.length ? (
        <>
          <p className="mb-2 text-[0.94rem] text-text">
            {t("time.count", {
              count: entries.length,
              hours: formatDuration(entries.reduce((n, e) => n + e.durationMinutes, 0)),
            })}
          </p>
          <EntryTable entries={entries.slice((page - 1) * PAGE, page * PAGE)} />
          <Pagination page={page} pages={pages} />
        </>
      ) : (
        <EmptyState title={t("time.emptyTitle")} body={t("time.emptyBody")} />
      )}
    </>
  );
}
