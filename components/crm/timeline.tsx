import Link from "next/link";
import { ActionButton } from "@/components/forms/action-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { addActivityAction, deleteActivityAction } from "@/app/(app)/contacts/actions";
import { getPeople } from "@/lib/auth/session";
import { timeline } from "@/lib/crm/service";
import { formatDateShort, formatTime } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { enumOptions, nameOf } from "@/lib/ui/options";

/** Activity timeline of a contact, organisation or project, with "Añadir nota". */
export async function Timeline({
  subject,
  readOnly,
}: {
  subject: { contactId?: string; organisationId?: string; projectId?: string };
  readOnly?: boolean;
}) {
  const [{ t, locale }, items, team] = await Promise.all([i18n(), timeline(subject), getPeople()]);
  return (
    <section aria-labelledby="timeline">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id="timeline" className="type-subtitle text-navy-ink">
          {t("timeline.title")}
        </h2>
        {readOnly ? null : (
          <FormDialog
            trigger={t("timeline.add")}
            title={t("timeline.add")}
            action={addActivityAction}
            hidden={subject}
            resetOnSuccess
            defaults={{ type: "note", title: "", body: "", occurredOn: "" }}
            sections={[
              {
                fields: [
                  {
                    name: "type",
                    label: t("timeline.type"),
                    type: "select",
                    options: enumOptions(t, "timeline.types", ["note", "call", "meeting", "email"]),
                  },
                  { name: "occurredOn", label: t("common.date"), type: "date", optional: true },
                  { name: "title", label: t("timeline.summary"), wide: true },
                  { name: "body", label: t("timeline.detail"), type: "textarea", optional: true },
                ],
              },
            ]}
          />
        )}{" "}
      </div>
      {items.length ? (
        <ol className="border-l border-line pl-6">
          {items.map((i) => (
            <li key={i.key} className="relative pb-6">
              <span
                aria-hidden="true"
                className="absolute top-[7px] -left-[28px] size-[7px] rounded-full bg-sky"
              />
              <p className="num text-sm text-text">
                {formatDateShort(i.at, locale)}, {formatTime(i.at)}
                {i.userId ? ` · ${nameOf(team, i.userId)}` : ""}
              </p>
              <p className="mt-0.5 text-text">
                <span className="font-semibold text-navy-ink">{t(`timeline.types.${i.type}`)}</span>
                {": "}
                {i.stages ? (
                  i.stages.from ? (
                    t("timeline.stageChange", {
                      from: t(`crm.stages.${i.stages.from}`),
                      to: t(`crm.stages.${i.stages.to}`),
                    })
                  ) : (
                    t(`crm.stages.${i.stages.to}`)
                  )
                ) : i.href ? (
                  <Link
                    href={i.href}
                    prefetch={false}
                    className="text-navy-ink underline underline-offset-4"
                  >
                    {i.call ? t(`timeline.call.${i.call.status}`, i.call) : i.title}
                  </Link>
                ) : (
                  i.title
                )}
              </p>
              {i.body ? (
                <p className="mt-1 text-[0.95rem] whitespace-pre-line text-text">{i.body}</p>
              ) : null}
              {i.activityId ? (
                <ActionButton
                  action={deleteActivityAction}
                  input={{ id: i.activityId }}
                  variant="quiet"
                  className="mt-1 -ml-4 py-1 text-sm"
                  confirm={t("timeline.deleteConfirm")}
                >
                  {t("common.delete")}
                </ActionButton>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="border-t border-line py-6 text-text">{t("timeline.empty")}</p>
      )}
    </section>
  );
}
