import { saveReminderAction } from "@/app/(app)/calendar/actions";
import { FormDialog } from "@/components/forms/form-dialog";
import { getTeam } from "@/lib/auth/session";
import { todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { teamOptions } from "@/lib/ui/options";

/** "Añadir aviso": standalone or attached to a record; with `reminder`, edits it. */
export async function ReminderDialog({
  entity,
  date,
  variant = "ghost",
  reminder,
}: {
  entity?: { type: "contact" | "organisation" | "project" | "task" | "application"; id: string };
  reminder?: {
    id: string;
    title: string;
    notes: string | null;
    date: string;
    time: string;
    userId: string | null;
  };
  date?: string;
  variant?: "ghost" | "primary" | "quiet";
}) {
  const [{ t }, team] = await Promise.all([i18n(), getTeam()]);
  return (
    <FormDialog
      key={reminder ? JSON.stringify(reminder) : "new"}
      trigger={reminder ? t("common.edit") : t("calendar.addReminder")}
      triggerVariant={variant}
      title={t(reminder ? "calendar.editReminder" : "calendar.addReminder")}
      action={saveReminderAction}
      hidden={{
        id: reminder?.id ?? "",
        ...(entity ? { entityType: entity.type, entityId: entity.id } : {}),
      }}
      resetOnSuccess={!reminder}
      defaults={{
        title: reminder?.title ?? "",
        notes: reminder?.notes ?? "",
        date: reminder?.date ?? date ?? todayInAmsterdam(),
        time: reminder?.time ?? "09:00",
        userId: reminder?.userId ?? "",
      }}
      sections={[
        {
          fields: [
            { name: "title", label: t("calendar.reminderTitle"), wide: true },
            { name: "date", label: t("common.date"), type: "date" },
            {
              name: "time",
              label: t("common.time"),
              type: "time",
              help: t("calendar.reminderTimeHelp"),
            },
            {
              name: "userId",
              label: t("calendar.for"),
              type: "select",
              emptyOption: t("calendar.forBoth"),
              options: teamOptions(team),
            },
            { name: "notes", label: t("crm.fields.notes"), type: "textarea", optional: true },
          ],
        },
      ]}
    />
  );
}
