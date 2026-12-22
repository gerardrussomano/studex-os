import Link from "next/link";
import { addDays, dateRange, isoWeekNumber, monthGrid, startOfWeek } from "@/lib/dates";
import { formatDateLong, todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import type { CalendarItem } from "@/lib/calendar/service";
import { cn } from "@/lib/utils";
import { LayerMark } from "./layer-mark";

/** Month (or one-week) grid, Monday first, with ISO week numbers. */
export async function MonthGrid({
  date,
  items,
  mode = "month",
  dayHref,
}: {
  date: string;
  items: CalendarItem[];
  mode?: "month" | "week";
  dayHref: (d: string) => string;
}) {
  const { t, locale } = await i18n();
  const today = todayInAmsterdam();
  const month = date.slice(0, 7);
  const days =
    mode === "month"
      ? monthGrid(date)
      : dateRange(startOfWeek(date), addDays(startOfWeek(date), 6));
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const max = mode === "month" ? 3 : 50;
  return (
    <div className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[760px] table-fixed border-collapse">
        <thead>
          <tr>
            <th scope="col" className="w-9">
              <span className="sr-only">{t("calendar.week")}</span>
            </th>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => (
              <th
                key={d}
                scope="col"
                className="border-b border-line-strong px-2 pb-2 text-left type-eyebrow text-text"
              >
                {t(`weekdays.${d}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w[0]}>
              <th
                scope="row"
                className="num pt-2.5 pr-2 text-right align-top text-[0.75rem] font-normal text-muted"
              >
                {isoWeekNumber(w[0])}
              </th>
              {w.map((d) => {
                const here = items.filter((i) => i.date === d);
                const outside = mode === "month" && !d.startsWith(month);
                return (
                  <td
                    key={d}
                    className={cn(
                      "h-28 border-b border-l border-line p-1.5 align-top first:border-l-0",
                      mode === "week" && "h-80",
                      outside && "bg-paper-2",
                    )}
                  >
                    <Link
                      href={dayHref(d)}
                      aria-label={formatDateLong(d, locale)}
                      aria-current={d === today ? "date" : undefined}
                      className={cn(
                        "num inline-grid size-7 place-items-center rounded-full text-[0.85rem] no-underline",
                        d === today
                          ? "bg-navy font-semibold text-white"
                          : outside
                            ? "text-muted"
                            : "text-navy-ink",
                      )}
                    >
                      {Number(d.slice(8))}
                    </Link>
                    <ul className="mt-1 grid gap-1">
                      {here.slice(0, max).map((i) => (
                        <li
                          key={i.id}
                          className="flex min-w-0 items-start gap-1.5 text-[0.8rem] leading-[1.35]"
                        >
                          <LayerMark layer={i.layer} className="mt-[5px]" />
                          <span className="sr-only">{t(`calendar.layers.${i.layer}`)}: </span>
                          {i.href ? (
                            <Link
                              href={i.href}
                              title={i.title}
                              className={cn(
                                "min-w-0 text-navy-ink no-underline hover:underline",
                                mode === "month" ? "truncate" : "break-words",
                                i.done && "text-text line-through",
                              )}
                            >
                              {i.time ? <span className="num">{i.time} </span> : null}
                              {i.title}
                            </Link>
                          ) : (
                            <span
                              title={i.title}
                              className={cn(
                                "min-w-0 text-navy-ink",
                                mode === "month" ? "truncate" : "break-words",
                                i.done && "text-text line-through",
                              )}
                            >
                              {i.time ? <span className="num">{i.time} </span> : null}
                              {i.title}
                            </span>
                          )}
                        </li>
                      ))}
                      {here.length > max ? (
                        <li>
                          <Link
                            href={dayHref(d)}
                            className="text-[0.8rem] font-medium text-sky-ink"
                          >
                            {t("calendar.moreItems", { count: here.length - max })}
                          </Link>
                        </li>
                      ) : null}
                    </ul>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
