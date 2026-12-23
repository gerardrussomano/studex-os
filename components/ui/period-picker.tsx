"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { type Period, type PeriodKind, periodOf } from "@/lib/period";
import { Button } from "./button";
import { Chip, FilterRow } from "./chip";
import { Input } from "./input";
import { useParamSetter } from "./param-controls";

const KINDS: PeriodKind[] = ["month", "quarter", "year"];
const arrow =
  "grid size-10 place-items-center rounded-md border border-line-strong text-navy-ink transition-colors hover:border-navy";

/** Month, quarter, year or two dates, kept in ?period= or ?from=&to=. */
export function PeriodPicker({
  period,
  title,
  today,
  custom = true,
}: {
  period: Period;
  title: string;
  today: string;
  /** Whether free dates make sense on this page. */
  custom?: boolean;
}) {
  const t = useTranslations();
  const set = useParamSetter();
  const go = (key: string) => set({ period: key, from: null, to: null });
  // Switching from a year to a month lands on today's month if it's in that year.
  const anchor = today >= period.from && today <= period.to ? today : period.from;
  return (
    <div className="grid gap-4">
      <FilterRow label={t("periods.label")}>
        {KINDS.map((k) => (
          <Chip key={k} pressed={period.kind === k} onClick={() => go(periodOf(k, anchor))}>
            {t(`periods.kinds.${k}`)}
          </Chip>
        ))}
        {custom ? (
          <Chip
            pressed={period.kind === "custom"}
            onClick={() => set({ period: null, from: period.from, to: period.to })}
          >
            {t("periods.kinds.custom")}
          </Chip>
        ) : null}
      </FilterRow>
      <div className="flex flex-wrap items-center gap-3">
        {period.key ? (
          <>
            <button
              type="button"
              aria-label={t("common.previous")}
              className={arrow}
              onClick={() => go(period.prev!)}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={t("common.next")}
              className={arrow}
              onClick={() => go(period.next!)}
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </>
        ) : (
          <form
            key={`${period.from}${period.to}`}
            className="flex flex-wrap items-center gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const [a, b] = [String(f.get("from")), String(f.get("to"))].sort();
              if (a && b) set({ period: null, from: a, to: b });
            }}
          >
            <Input
              type="date"
              name="from"
              defaultValue={period.from}
              aria-label={t("periods.from")}
              className="w-auto py-2.5"
            />
            <Input
              type="date"
              name="to"
              defaultValue={period.to}
              aria-label={t("periods.to")}
              className="w-auto py-2.5"
            />
            <Button type="submit" variant="ghost" size="sm">
              {t("periods.apply")}
            </Button>
          </form>
        )}
        <h2 className="type-subtitle text-navy-ink first-letter:uppercase" aria-live="polite">
          {title}
        </h2>
      </div>
    </div>
  );
}
