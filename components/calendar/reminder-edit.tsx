import { X } from "lucide-react";
import type { ComponentProps } from "react";
import { deleteReminderAction } from "@/app/(app)/calendar/actions";
import { ActionButton } from "@/components/forms/action-button";
import { i18n } from "@/lib/i18n/server";
import { ReminderDialog } from "./reminder-form";

/** "Editar" and delete, for reminders written by hand. */
export async function ReminderEdit({
  reminder,
}: {
  reminder: NonNullable<ComponentProps<typeof ReminderDialog>["reminder"]>;
}) {
  const { t } = await i18n();
  return (
    <>
      <ReminderDialog reminder={reminder} variant="quiet" />
      <ActionButton
        action={deleteReminderAction}
        input={{ id: reminder.id }}
        variant="quiet"
        size="icon"
        aria-label={`${t("calendar.deleteReminder")}: ${reminder.title}`}
        confirm={t("calendar.deleteReminderConfirm", { title: reminder.title })}
      >
        <X className="size-4" />
      </ActionButton>
    </>
  );
}
