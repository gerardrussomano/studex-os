import Link from "next/link";
import { notFound } from "next/navigation";
import { X } from "lucide-react";
import { PageHeader } from "@/components/brand/page-header";
import { ReminderDialog } from "@/components/calendar/reminder-form";
import { FileList } from "@/components/files/file-list";
import { UploadButton } from "@/components/files/upload-button";
import { ActionButton } from "@/components/forms/action-button";
import { ActionCheckbox } from "@/components/forms/action-checkbox";
import { ActionSelect } from "@/components/forms/action-select";
import { EntityForm } from "@/components/forms/entity-form";
import { StartTimerButton } from "@/components/time/timer";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { Notice, StatusBadge } from "@/components/ui/status";
import { getPeople, getTeam, requireUser } from "@/lib/auth/session";
import { projectHolds } from "@/lib/agreements/withdrawal";
import { listEntityFiles } from "@/lib/files/service";
import { formatDateLong, formatDateShort, formatTime, todayInAmsterdam } from "@/lib/format";
import { i18n, titleOf } from "@/lib/i18n/server";
import { sanitizeRichText } from "@/lib/rich-text";
import { TASK_STATUSES } from "@/lib/tasks/constants";
import { recurrenceOf } from "@/lib/tasks/recurrence";
import { getTask } from "@/lib/tasks/service";
import { enumOptions, nameOf, teamOptions } from "@/lib/ui/options";
import { cn, isUuid } from "@/lib/utils";
import {
  addChecklistItemAction,
  addCommentAction,
  deleteCommentAction,
  deleteTaskAction,
  reassignTaskAction,
  removeChecklistItemAction,
  setChecklistItemAction,
  setTaskStatusAction,
} from "../actions";

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  await requireUser();
  const { id } = await params;
  return titleOf(isUuid(id) ? (await getTask(id))?.title : null);
}

export default async function TaskPage({ params }: Props) {
  const user = await requireUser();
  const { id } = await params;
  const task = isUuid(id) ? await getTask(id) : null;
  if (!task) notFound();
  const [{ t, locale }, team, people, files] = await Promise.all([
    i18n(),
    getTeam(),
    getPeople(),
    listEntityFiles("task", id),
  ]);
  const hold =
    task.projectId && task.status !== "done"
      ? (await projectHolds([task.projectId])).get(task.projectId)
      : undefined;
  const overdue =
    task.status !== "done" && task.dueDate !== null && task.dueDate < todayInAmsterdam();
  const recurrence = recurrenceOf(task.recurrenceRule);
  const r = task.related;
  const link = (href: string, text: string) => (
    <Link href={href} className="underline underline-offset-4">
      {text}
    </Link>
  );
  return (
    <>
      <PageHeader
        eyebrow={t("nav.tasks")}
        title={task.title}
        actions={
          <>
            <StartTimerButton
              input={{
                taskId: id,
                activity: task.projectId ? "client_work" : "admin",
              }}
              label={task.title}
            />
            <ReminderDialog entity={{ type: "task", id }} />
            <ActionButton
              action={deleteTaskAction}
              input={{ id }}
              variant="danger"
              confirm={t("tasks.deleteConfirm")}
            >
              {t("common.delete")}
            </ActionButton>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/tasks/${id}/edit`}>{t("common.edit")}</Link>
            </Button>
          </>
        }
      />
      {hold ? (
        <Notice
          tone="warning"
          className="mb-6"
          title={t("agreements.hold", { date: formatDateLong(hold, locale) })}
        >
          {t("agreements.holdBody")}
        </Notice>
      ) : null}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="grid content-start gap-6">
          <Card>
            {task.description ? (
              <div
                className="rich-text"
                dangerouslySetInnerHTML={{ __html: sanitizeRichText(task.description) ?? "" }}
              />
            ) : (
              <p className="text-muted">{t("tasks.noDescription")}</p>
            )}
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("tasks.checklist")}</CardTitle>
            </CardHeader>
            {task.checklist.length ? (
              <ul className="mb-4 border-t border-line">
                {task.checklist.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 border-b border-line py-2.5">
                    <ActionCheckbox
                      action={setChecklistItemAction}
                      checked={c.done}
                      on={{ id: c.id, done: true }}
                      off={{ id: c.id, done: false }}
                      label={c.text}
                    />
                    <span
                      className={cn("flex-1", c.done ? "text-text line-through" : "text-navy-ink")}
                    >
                      {c.text}
                    </span>
                    <ActionButton
                      action={removeChecklistItemAction}
                      input={{ id: c.id }}
                      variant="quiet"
                      size="icon"
                      aria-label={`${t("common.delete")}: ${c.text}`}
                    >
                      <X className="size-4" />
                    </ActionButton>
                  </li>
                ))}
              </ul>
            ) : null}
            <EntityForm
              action={addChecklistItemAction}
              hidden={{ taskId: id }}
              variant="plain"
              resetOnSuccess
              defaults={{ text: "" }}
              submitVariant="ghost"
              submitLabel={t("tasks.addChecklist")}
              sections={[
                { fields: [{ name: "text", label: t("tasks.checklistItem"), wide: true }] },
              ]}
            />
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("tasks.comments")}</CardTitle>
            </CardHeader>
            {task.comments.length ? (
              <ul className="mb-5 border-t border-line">
                {task.comments.map((c) => (
                  <li key={c.id} className="border-b border-line py-4">
                    <p className="num text-sm text-muted">
                      {nameOf(people, c.authorId)} · {formatDateShort(c.createdAt, locale)},{" "}
                      {formatTime(c.createdAt)}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-navy-ink">{c.body}</p>
                    {c.authorId === user.id ? (
                      <ActionButton
                        action={deleteCommentAction}
                        input={{ id: c.id }}
                        variant="quiet"
                        className="mt-1 -ml-4 py-1 text-sm"
                      >
                        {t("common.delete")}
                      </ActionButton>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <EntityForm
              action={addCommentAction}
              hidden={{ taskId: id }}
              variant="plain"
              resetOnSuccess
              defaults={{ body: "" }}
              submitLabel={t("tasks.comment")}
              sections={[
                { fields: [{ name: "body", label: t("tasks.newComment"), type: "textarea" }] },
              ]}
            />
          </Card>
        </div>
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("tasks.details")}</CardTitle>
              {overdue ? <StatusBadge tone="overdue" label={t("tasks.overdue")} /> : null}
            </CardHeader>
            <Details
              items={[
                [
                  t("tasks.fields.status"),
                  <ActionSelect
                    key="s"
                    action={setTaskStatusAction}
                    input={{ id }}
                    field="status"
                    value={task.status}
                    options={enumOptions(t, "tasks.statuses", TASK_STATUSES)}
                    label={t("tasks.fields.status")}
                  />,
                ],
                [
                  t("tasks.fields.assignee"),
                  <ActionSelect
                    key="a"
                    action={reassignTaskAction}
                    input={{ id }}
                    field="assigneeId"
                    value={task.assigneeId}
                    options={teamOptions(team)}
                    label={t("tasks.fields.assignee")}
                  />,
                ],
                [
                  t("tasks.fields.dueDate"),
                  task.dueDate
                    ? `${formatDateLong(task.dueDate, locale)}${task.dueTime ? `, ${task.dueTime}` : ""}`
                    : null,
                ],
                [
                  t("tasks.fields.recurrence"),
                  recurrence ? t(`tasks.recurrences.${recurrence}`) : null,
                ],
                [t("tasks.fields.priority"), t(`tasks.priorities.${task.priority}`)],
                [
                  t("tasks.fields.project"),
                  task.projectId && r?.projectName
                    ? link(`/projects/${task.projectId}`, r.projectName)
                    : null,
                ],
                [
                  t("tasks.fields.contact"),
                  task.contactId
                    ? link(
                        `/contacts/${task.contactId}`,
                        [r?.firstName, r?.lastName].filter(Boolean).join(" "),
                      )
                    : null,
                ],
                [
                  t("tasks.fields.organisation"),
                  task.organisationId && r?.organisationName
                    ? link(`/contacts/organisations/${task.organisationId}`, r.organisationName)
                    : null,
                ],
                [t("tasks.fields.labels"), task.labels.join(", ")],
                [t("tasks.fields.creator"), nameOf(people, task.creatorId)],
              ]}
            />
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("tasks.attachments")}</CardTitle>
              <UploadButton multiple meta={{ purpose: "attach", entityType: "task", entityId: id }}>
                {t("files.upload")}
              </UploadButton>
            </CardHeader>
            <FileList items={files} />
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("tasks.history")}</CardTitle>
            </CardHeader>
            <ul className="border-t border-line">
              {task.assignments.map((a) => (
                <li key={a.id} className="border-b border-line py-3 text-[0.95rem] text-text">
                  <span className="num text-sm text-muted">
                    {formatDateShort(a.changedAt, locale)}
                  </span>{" "}
                  {a.fromUserId
                    ? t("tasks.reassigned", {
                        by: nameOf(people, a.changedBy),
                        from: nameOf(team, a.fromUserId),
                        to: nameOf(team, a.toUserId),
                      })
                    : t("tasks.assigned", {
                        by: nameOf(people, a.changedBy),
                        to: nameOf(team, a.toUserId),
                      })}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
