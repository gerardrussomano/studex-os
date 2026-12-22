import { EmptyState } from "@/components/brand/empty-state";
import { StatNumber } from "@/components/brand/stat-number";
import { EntryDialog } from "@/components/time/entry-dialog";
import { EntryTable } from "@/components/time/entry-table";
import { StartTimerButton } from "@/components/time/timer";
import { requireUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { formatDuration } from "@/lib/time/calc";
import { report } from "@/lib/time/service";
import type { ProjectData } from "./tabs";

export async function HoursTab({ data: { project } }: { data: ProjectData }) {
  const user = await requireUser();
  const [{ t }, r] = await Promise.all([i18n(), report({ projectId: project.id }, "user")]);
  const pending = r.entries.filter((e) => e.billable && !e.invoiceLineId);
  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap justify-end gap-3">
        <StartTimerButton
          input={{ projectId: project.id, activity: "client_work" }}
          label={project.name}
        />
        <EntryDialog defaults={{ userId: user.id, projectId: project.id }} variant="primary" />
      </div>
      {r.entries.length ? (
        <>
          <div className="grid gap-6 sm:grid-cols-3">
            <StatNumber value={formatDuration(r.total.minutes)} label={t("time.fields.hours")} />
            <StatNumber
              value={formatDuration(pending.reduce((n, e) => n + e.durationMinutes, 0))}
              label={t("time.unbilled")}
            />
            <StatNumber
              value={formatMoney(pending.reduce((n, e) => n + e.valueCents, 0))}
              label={t("time.unbilledValue")}
            />
          </div>
          <EntryTable entries={r.entries} showProject={false} />
        </>
      ) : (
        <EmptyState title={t("time.emptyTitle")} body={t("time.emptyProject")} />
      )}
    </div>
  );
}
