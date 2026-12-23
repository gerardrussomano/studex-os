import { EmptyState } from "@/components/brand/empty-state";
import { ReminderDialog } from "@/components/calendar/reminder-form";
import { ActionButton } from "@/components/forms/action-button";
import { ActionCheckbox } from "@/components/forms/action-checkbox";
import { ActionSelect } from "@/components/forms/action-select";
import type { FormSection } from "@/components/forms/entity-form";
import { FormDialog } from "@/components/forms/form-dialog";
import { Card, CardHeader } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { formatDateLong, todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { APPLICATION_STATUSES, DEADLINE_KINDS, PORTALS } from "@/lib/projects/constants";
import { listApplications } from "@/lib/projects/service";
import { enumOptions } from "@/lib/ui/options";
import { cn } from "@/lib/utils";
import {
  deleteApplicationAction,
  saveApplicationAction,
  setApplicationStatusAction,
  toggleDeadlineAction,
} from "../actions";
import type { ProjectData } from "./tabs";

export async function ApplicationsTab({ data }: { data: ProjectData }) {
  const projectId = data.project.id;
  const [{ t, locale }, apps] = await Promise.all([i18n(), listApplications(projectId)]);
  const f = (k: string) => t(`projects.applications.${k}`);
  const today = todayInAmsterdam();
  const sections: FormSection[] = [
    {
      fields: [
        { name: "university", label: f("university") },
        { name: "programme", label: f("programme") },
        { name: "country", label: f("country") },
        {
          name: "intake",
          label: f("intake"),
          optional: true,
          placeholder: "2027-09",
          help: f("intakeHelp"),
        },
        {
          name: "portal",
          label: f("portal"),
          type: "select",
          options: enumOptions(t, "projects.portals", PORTALS),
        },
        {
          name: "status",
          label: f("status"),
          type: "select",
          options: enumOptions(t, "projects.applicationStatuses", APPLICATION_STATUSES),
        },
        { name: "numerusFixus", label: f("numerusFixus"), type: "checkbox" },
        {
          name: "selectionDate",
          label: f("selectionDate"),
          type: "date",
          optional: true,
          showIf: { name: "numerusFixus", in: [true] },
        },
        {
          name: "deadlines",
          label: f("deadlines"),
          type: "rows",
          addLabel: f("addDeadline"),
          newRow: { id: "", kind: "application", label: "", dueDate: "", dueTime: "" },
          fields: [
            {
              name: "kind",
              label: f("deadlineKind"),
              type: "select",
              options: enumOptions(t, "projects.deadlineKinds", DEADLINE_KINDS),
            },
            { name: "dueDate", label: t("common.date"), type: "date" },
            { name: "dueTime", label: f("deadlineTime"), type: "time", optional: true },
            { name: "label", label: f("deadlineLabel"), optional: true },
          ],
        },
        { name: "notes", label: f("notes"), type: "textarea", optional: true },
      ],
    },
  ];
  const add = (
    <FormDialog
      trigger={f("add")}
      triggerVariant="primary"
      title={f("add")}
      action={saveApplicationAction}
      hidden={{ projectId, id: "" }}
      defaults={{
        university: "",
        programme: "",
        country: "NL",
        intake: data.contact?.targetStartYear ? `${data.contact.targetStartYear}-09` : "",
        portal: "studielink",
        status: "researching",
        numerusFixus: false,
        deadlines: [{ id: "", kind: "application", label: "", dueDate: "", dueTime: "" }],
      }}
      sections={sections}
    />
  );
  return (
    <div className="grid gap-6">
      <div className="flex justify-end">{add}</div>
      {apps.length ? null : <EmptyState title={f("emptyTitle")} body={f("emptyBody")} />}
      {apps.map((a) => (
        <Card key={a.id}>
          <CardHeader>
            <div className="min-w-0">
              <h2 className="type-subtitle text-navy-ink">{a.university}</h2>
              <p className="text-text">{a.programme}</p>
            </div>
            <ActionSelect
              action={setApplicationStatusAction}
              input={{ id: a.id }}
              field="status"
              value={a.status}
              options={enumOptions(t, "projects.applicationStatuses", APPLICATION_STATUSES)}
              label={`${f("status")}: ${a.university}`}
              className="w-auto"
            />
          </CardHeader>
          {a.deadlines.length ? (
            <ul className="mb-4 border-t border-line">
              {a.deadlines.map((d) => {
                const overdue = !d.doneAt && d.dueDate < today;
                const name = d.label || t(`projects.deadlineKinds.${d.kind}`);
                return (
                  <li key={d.id} className="flex items-center gap-3 border-b border-line py-3">
                    <ActionCheckbox
                      action={toggleDeadlineAction}
                      checked={Boolean(d.doneAt)}
                      on={{ id: d.id, done: true }}
                      off={{ id: d.id, done: false }}
                      label={t("tasks.markDone", { title: name })}
                    />
                    <span
                      className={cn(
                        "flex-1",
                        d.doneAt ? "text-text line-through" : "font-medium text-navy-ink",
                      )}
                    >
                      {name}
                    </span>
                    <span
                      className={cn(
                        "num text-[0.95rem]",
                        overdue ? "font-semibold text-status-overdue" : "text-text",
                      )}
                    >
                      {overdue ? `${t("tasks.overdue")} · ` : ""}
                      {formatDateLong(d.dueDate, locale)}
                      {d.dueTime ? `, ${d.dueTime.slice(0, 5)}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <Details
            items={[
              [f("country"), a.country],
              [f("intake"), a.intake],
              [f("portal"), t(`projects.portals.${a.portal}`)],
              [
                f("numerusFixus"),
                a.numerusFixus
                  ? `${t("common.yes")}${a.selectionDate ? ` · ${f("selectionDate")}: ${formatDateLong(a.selectionDate, locale)}` : ""}`
                  : null,
              ],
              [
                f("notes"),
                a.notes ? (
                  <span key="n" className="whitespace-pre-line">
                    {a.notes}
                  </span>
                ) : null,
              ],
            ]}
          />
          <div className="mt-4 flex flex-wrap justify-end gap-3">
            <ReminderDialog entity={{ type: "application", id: a.id }} />
            <ActionButton
              action={deleteApplicationAction}
              input={{ id: a.id }}
              variant="danger"
              confirm={f("deleteConfirm")}
            >
              {t("common.delete")}
            </ActionButton>
            <FormDialog
              key={`${a.updatedAt?.getTime()}-${a.deadlines.length}`}
              trigger={t("common.edit")}
              title={a.university}
              action={saveApplicationAction}
              hidden={{ projectId, id: a.id }}
              defaults={{
                university: a.university,
                programme: a.programme,
                country: a.country,
                intake: a.intake ?? "",
                portal: a.portal,
                status: a.status,
                numerusFixus: a.numerusFixus,
                selectionDate: a.selectionDate ?? "",
                notes: a.notes ?? "",
                deadlines: a.deadlines.map((d) => ({
                  id: d.id,
                  kind: d.kind,
                  label: d.label ?? "",
                  dueDate: d.dueDate,
                  dueTime: d.dueTime?.slice(0, 5) ?? "",
                })),
              }}
              sections={sections}
            />
          </div>
        </Card>
      ))}
    </div>
  );
}
