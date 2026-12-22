import { BrandFilter } from "@/components/layout/brand-filter";
import { ParamSelect } from "@/components/ui/param-controls";
import { PeriodPicker } from "@/components/ui/period-picker";
import { getTeam } from "@/lib/auth/session";
import type { BrandFilter as Brand } from "@/lib/brand-filter";
import { customerOptions } from "@/lib/crm/service";
import { todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { periodTitle } from "@/lib/period-title";
import { projectOptions } from "@/lib/projects/service";
import { ACTIVITIES } from "@/lib/time/constants";
import type { timeFilters } from "@/lib/time/filters";
import { enumOptions, teamOptions } from "@/lib/ui/options";

export async function TimeFilters({
  value: { period, filters },
  brand,
}: {
  value: ReturnType<typeof timeFilters>;
  brand: Brand;
}) {
  const [{ t, locale }, team, projects, customers] = await Promise.all([
    i18n(),
    getTeam(),
    projectOptions(),
    customerOptions(),
  ]);
  const f = (k: string) => t(`time.fields.${k}`);
  return (
    <div className="mb-8 grid gap-4">
      <PeriodPicker
        period={period}
        title={periodTitle(t, period, locale)}
        today={todayInAmsterdam()}
      />
      <div className="flex flex-wrap items-center gap-3">
        <ParamSelect
          name="user"
          label={f("person")}
          value={filters.userId ?? ""}
          emptyLabel={t("common.both")}
          options={teamOptions(team)}
        />
        <ParamSelect
          name="project"
          label={f("project")}
          value={filters.projectId ?? ""}
          emptyLabel={t("time.allProjects")}
          options={projects}
        />
        <ParamSelect
          name="customer"
          label={f("customer")}
          value={filters.customer ?? ""}
          emptyLabel={t("time.allCustomers")}
          options={[
            ...customers.contacts.map((c) => ({ value: `contact:${c.value}`, label: c.label })),
            ...customers.organisations.map((o) => ({
              value: `organisation:${o.value}`,
              label: o.label,
            })),
          ]}
        />
        <ParamSelect
          name="activity"
          label={f("activity")}
          value={filters.activity ?? ""}
          emptyLabel={t("time.allActivities")}
          options={enumOptions(t, "time.activities", ACTIVITIES)}
        />
      </div>
      <BrandFilter value={brand} />
    </div>
  );
}
