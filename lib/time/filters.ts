import { isUuid } from "@/lib/utils";
import { resolvePeriod } from "@/lib/period";
import { ACTIVITIES, REPORT_GROUPS } from "./constants";

type Params = Record<string, string | undefined>;
/** Reads the hours filters from the URL: the pages and the export share them. */
export function timeFilters(p: Params, today: string) {
  const period = resolvePeriod(p, today, "month");
  const active: Params = {
    userId: p.user && isUuid(p.user) ? p.user : undefined,
    projectId: p.project && isUuid(p.project) ? p.project : undefined,
    customer: /^(contact|organisation):[0-9a-f-]{36}$/.test(p.customer ?? "")
      ? p.customer
      : undefined,
    activity: ACTIVITIES.find((a) => a === p.activity),
  };
  return {
    period,
    group: REPORT_GROUPS.find((g) => g === p.group) ?? "project",
    filters: {
      from: period.from,
      to: period.to,
      userId: active.userId,
      projectId: active.projectId,
      customer: active.customer,
      activity: ACTIVITIES.find((a) => a === p.activity),
    },
  };
}
