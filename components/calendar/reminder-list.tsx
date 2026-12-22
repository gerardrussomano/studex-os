import { AlarmClock, Check } from "lucide-react";
import Link from "next/link";
import { completeReminderAction, snoozeReminderAction } from "@/app/(app)/calendar/actions";
import { ActionButton } from "@/components/forms/action-button";
import { formatDateLong, formatDateShort } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import type { ReminderRow } from "@/lib/reminders/service";
import { LayerMark } from "./layer-mark";

/** Open reminders with "Posponer" and "Hecho". */
export async function ReminderList({ items }: { items: ReminderRow[] }) {
  const { t, locale } = await i18n();
  return (
    <ul className="border-t border-line">
      {items.map((r) => (
        <li
          key={r.id}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-3"
        >
          <LayerMark layer={r.layer} />
          <div className="min-w-40 flex-1">
            {r.href ? (
              <Link
                href={r.href}
                className="font-medium text-navy-ink underline-offset-4 hover:underline"
              >
                {r.title}
              </Link>
            ) : (
              <span className="font-medium text-navy-ink">{r.title}</span>
            )}
            <p className="text-sm text-text">
              {r.deadline
                ? t("calendar.dueOn", { date: formatDateLong(r.deadline, locale) })
                : [formatDateShort(r.dueAt, locale), r.notes].filter(Boolean).join(" · ")}
            </p>
          </div>
          <span className="flex">
            {[1, 7].map((days) => (
              <ActionButton
                key={days}
                action={snoozeReminderAction}
                input={{ id: r.id, days }}
                variant="quiet"
                className="px-2.5"
                aria-label={`${t("calendar.snoozeDays", { count: days })}: ${r.title}`}
              >
                <AlarmClock className="size-4" aria-hidden="true" />{" "}
                {t("calendar.snoozeShort", { count: days })}
              </ActionButton>
            ))}
            <ActionButton
              action={completeReminderAction}
              input={{ id: r.id }}
              variant="quiet"
              className="px-2.5"
              aria-label={t("tasks.markDone", { title: r.title })}
            >
              <Check className="size-4" aria-hidden="true" /> {t("calendar.done")}
            </ActionButton>
          </span>
        </li>
      ))}
    </ul>
  );
}
