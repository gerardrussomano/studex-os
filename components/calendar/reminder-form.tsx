import { saveReminderAction } from "@/app/(app)/calendar/actions";
import { FormDialog } from "@/components/forms/form-dialog";
import { getTeam } from "@/lib/auth/session";
import { todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { teamOptions } from "@/lib/ui/options";

/** "Añadir aviso": standalone or attached to a record. */
export async function ReminderDialog({
  entity,
  date,
  variant = "ghost",
}: {
  entity?: { type: "contact" | "organisation" | "project"; id: string };
  date?: string;
  variant?: "ghost" | "primary";
}) {
  const [{ t }, team] = await Promise.all([i18n(), getTeam()]);
  return (
    <FormDialog
      trigger={t("calendar.addReminder")}
      triggerVariant={variant}
      title={t("calendar.addReminder")}
      action={saveReminderAction}
      hidden={{ id: "", ...(entity ? { entityType: entity.type, entityId: entity.id } : {}) }}
      resetOnSuccess
      defaults={{
        title: "",
        notes: "",
        date: date ?? todayInAmsterdam(),
        time: "09:00",
        userId: "",
      }}
      sections={[
        {
          fields: [
            { name: "title", label: t("calendar.reminderTitle"), wide: true },
            { name: "date", label: t("common.date"), type: "date" },
            { name: "time", label: t("common.time"), type: "time" },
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
