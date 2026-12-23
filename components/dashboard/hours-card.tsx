import { ArrowLink } from "@/components/brand/arrow-link";
import { HoursCriterion } from "@/components/time/hours-criterion";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { startOfWeek } from "@/lib/dates";
import { i18n } from "@/lib/i18n/server";
import { formatDuration } from "@/lib/time/calc";
import { minutesLogged } from "@/lib/time/service";

export async function HoursCard({ userId, today }: { userId: string; today: string }) {
  const [{ t }, minutes] = await Promise.all([
    i18n(),
    minutesLogged(userId, startOfWeek(today), today),
  ]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("dashboard.sections.hours")}</CardTitle>
        <ArrowLink href="/time">{t("common.viewAll")}</ArrowLink>
      </CardHeader>
      <p className="mb-6 flex items-baseline justify-between gap-4 border-y border-line py-3">
        <span>{t("dashboard.hoursWeek")}</span>
        <span className="num font-semibold text-navy-ink">{formatDuration(minutes)}</span>
      </p>
      <HoursCriterion year={Number(today.slice(0, 4))} />
    </Card>
  );
}
