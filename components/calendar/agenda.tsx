import Link from "next/link";
import { ActionCheckbox } from "@/components/forms/action-checkbox";
import { completeReminderAction, taxEventDoneAction } from "@/app/(app)/calendar/actions";
import { formatDateLong, todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import type { CalendarItem } from "@/lib/calendar/service";
import { cn } from "@/lib/utils";
import { LayerMark } from "./layer-mark";
import { ReminderEdit } from "./reminder-edit";

/** One dated row. Official tax dates carry their footnote. */
export async function AgendaRow({ item: i, showDate }: { item: CalendarItem; showDate?: boolean }) {
  const { t, locale } = await i18n();
  const overdue = !i.done && i.date < todayInAmsterdam();
  const title = cn("font-medium text-navy-ink", i.done && "text-text line-through");
  return (
    <li className="flex items-start gap-3 border-b border-line py-3">
      <LayerMark layer={i.layer} className="mt-[7px]" />
      <div className="min-w-0 flex-1">
        <p>
          {i.time ? <span className="num text-text">{i.time} </span> : null}
          {i.href ? (
            <Link href={i.href} className={cn(title, "underline-offset-4 hover:underline")}>
              {i.title}
            </Link>
          ) : (
            <span className={title}>{i.title}</span>
          )}
        </p>
        <p className="text-sm text-text">
          {[
            showDate ? formatDateLong(i.date, locale) : null,
            t(`calendar.layers.${i.layer}`),
            i.detail,
            overdue ? t("tasks.overdue") : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {i.effectiveDate && i.effectiveDate !== i.date && !i.done ? (
          <p className="text-sm text-text">
            {t("calendar.workingDay", { date: formatDateLong(i.effectiveDate, locale) })}
          </p>
        ) : null}
        {i.official ? (
          <p className="mt-0.5 text-[0.82rem] text-muted">{t("calendar.officialFootnote")}</p>
        ) : null}
      </div>
      {i.taxEventId ? (
        <ActionCheckbox
          action={taxEventDoneAction}
          checked={i.done}
          on={{ id: i.taxEventId, done: true }}
          off={{ id: i.taxEventId, done: false }}
          label={t("tasks.markDone", { title: i.title })}
        />
      ) : i.reminderId ? (
        <span className="flex items-center">
          {i.editable && !i.done ? (
            <ReminderEdit
              reminder={{
                id: i.reminderId,
                title: i.title,
                notes: i.notes ?? null,
                date: i.date,
                time: i.time ?? "09:00",
                userId: i.userId ?? null,
              }}
            />
          ) : null}
          <ActionCheckbox
            action={completeReminderAction}
            checked={i.done}
            on={{ id: i.reminderId, done: true }}
            off={{ id: i.reminderId, done: false }}
            label={t("tasks.markDone", { title: i.title })}
          />
        </span>
      ) : null}
    </li>
  );
}

export async function Agenda({ items }: { items: CalendarItem[] }) {
  const { t, locale } = await i18n();
  const today = todayInAmsterdam();
  const days = [...new Set(items.map((i) => i.date))];
  return (
    <div className="grid gap-6">
      {days.map((d) => (
        <section key={d} aria-label={formatDateLong(d, locale)}>
          <h3
            className={cn(
              "mb-1 text-[1.02rem] font-semibold first-letter:uppercase",
              d === today ? "text-sky-ink" : "text-navy-ink",
            )}
          >
            {d === today ? `${t("common.today")}, ` : ""}
            {formatDateLong(d, locale)}
          </h3>
          <ul className="border-t border-line">
            {items
              .filter((i) => i.date === d)
              .map((i) => (
                <AgendaRow key={i.id} item={i} />
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
