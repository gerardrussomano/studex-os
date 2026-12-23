import { getCurrentUser, getTeam } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { todayInAmsterdam } from "@/lib/format";
import { download, jsonError } from "@/lib/http";
import { translatorFor } from "@/lib/i18n/translator";
import { periodTitle } from "@/lib/period-title";
import { reportCsv, reportPdf } from "@/lib/time/export";
import { timeFilters } from "@/lib/time/filters";
import { report } from "@/lib/time/service";
import { nameOf } from "@/lib/ui/options";

/** The hours report as shown on screen, ?format=csv or pdf. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return jsonError("unauthorized", 401);
  const p = Object.fromEntries(new URL(req.url).searchParams);
  const today = todayInAmsterdam();
  const { period, group, filters } = timeFilters(p, today);
  const [brand, team] = await Promise.all([getBrandFilter(), getTeam()]);
  const t = translatorFor(user.locale);
  const r = await report({ ...filters, brand }, group);
  const brandName = brand === "all" ? null : t(`brandFilter.${brand}`);
  const name = `${t("time.report.file")}${brand === "all" ? "" : `-${brand}`}-${period.key ?? `${period.from}-${period.to}`}`;
  if (p.format !== "pdf")
    return download(reportCsv(t, r), `${name}.csv`, "text/csv; charset=utf-8");
  const pdf = await reportPdf(t, r, {
    group,
    brand: brand === "faro" ? "faro" : "studex",
    locale: user.locale,
    today,
    title: t("time.report.title", { period: periodTitle(t, period, user.locale) }),
    scope: [
      brandName,
      filters.userId ? nameOf(team, filters.userId) : null,
      filters.projectId ? (r.entries[0]?.projectName ?? null) : null,
      filters.customer ? (r.entries[0]?.customer ?? null) : null,
      filters.activity ? t(`time.activities.${filters.activity}`) : null,
    ].filter((x): x is string => Boolean(x)),
  });
  return download(pdf, `${name}.pdf`, "application/pdf");
}
