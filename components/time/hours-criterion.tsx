import { Meter } from "@/components/ui/meter";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { getTeam } from "@/lib/auth/session";
import { getCompany } from "@/lib/company";
import { isoDate } from "@/lib/dates";
import { formatNumber, todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { getSetting } from "@/lib/settings";
import { hoursProjection } from "@/lib/time/calc";
import { minutesLogged } from "@/lib/time/service";

/** Year-to-date hours against the target, for each person. An estimate, and labelled as one. */
export async function HoursCriterion({ year }: { year: number }) {
  const [{ t }, team, company, target, rows] = await Promise.all([
    i18n(),
    getTeam(),
    getCompany(),
    getSetting("hours.targetPerYear"),
    db.select({ id: users.id, target: users.hoursTargetOverride }).from(users),
  ]);
  const today = todayInAmsterdam();
  const first = isoDate(year, 1, 1);
  const upTo = [today, isoDate(year, 12, 31)].sort()[0];
  const start = company?.startDate && company.startDate > first ? company.startDate : first;
  const people = await Promise.all(
    team.map(async (u) => {
      const [minutes, paceMinutes] = await Promise.all([
        minutesLogged(u.id, first, upTo),
        minutesLogged(u.id, start, upTo),
      ]);
      const goal = rows.find((r) => r.id === u.id)?.target ?? target;
      return {
        ...u,
        minutes,
        goal,
        ...hoursProjection({
          minutes,
          paceMinutes,
          target: goal,
          year,
          today,
          startDate: company?.startDate,
        }),
      };
    }),
  );
  const h = (minutes: number) => formatNumber(Math.round(minutes / 60));
  return (
    <div className="grid gap-6">
      {people.map((p) => {
        const progress = t("time.criterionCard.progress", {
          done: h(p.minutes),
          target: formatNumber(p.goal),
        });
        return (
          <div key={p.id}>
            <p className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="font-medium text-navy-ink">{p.name ?? p.email}</span>
              <span className="num text-[0.95rem] text-text">{progress}</span>
            </p>
            <Meter
              value={p.minutes / 60}
              max={p.goal}
              label={t("time.criterionCard.meter", { name: p.name ?? p.email })}
              text={progress}
            />
            <p className="mt-2 text-sm text-text">
              {p.projectedMinutes === null
                ? t("time.criterionCard.noProjection")
                : t("time.criterionCard.projection", { hours: h(p.projectedMinutes) })}{" "}
              {p.weeklyNeededMinutes && p.remainingMinutes
                ? t("time.criterionCard.needed", { hours: h(p.weeklyNeededMinutes) })
                : null}
            </p>
          </div>
        );
      })}
      <p className="type-caption text-muted">{t("time.criterionCard.estimate")}</p>
    </div>
  );
}
