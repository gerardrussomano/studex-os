import Link from "next/link";
import { ActionCheckbox } from "@/components/forms/action-checkbox";
import { setTaskStatusAction } from "@/app/(app)/tasks/actions";
import { projectHolds } from "@/lib/agreements/withdrawal";
import { formatDateShort, todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import type { TaskRow } from "@/lib/tasks/service";
import { cn } from "@/lib/utils";

/** Task rows with a done checkbox. Overdue is said in words, not only colour. */
export async function TaskList({
  tasks,
  showProject = true,
}: {
  tasks: TaskRow[];
  showProject?: boolean;
}) {
  const { t, locale } = await i18n();
  const today = todayInAmsterdam();
  const holds = await projectHolds(
    tasks.flatMap((x) => (x.projectId && x.status !== "done" ? [x.projectId] : [])),
    today,
  );
  return (
    <ul className="border-t border-line">
      {tasks.map((x) => {
        const done = x.status === "done";
        const overdue = !done && x.dueDate !== null && x.dueDate < today;
        const hold = done || !x.projectId ? undefined : holds.get(x.projectId);
        const meta = [
          showProject ? (x.projectName ?? x.customer) : null,
          x.priority === "urgent" || x.priority === "high"
            ? t(`tasks.priorities.${x.priority}`)
            : null,
          x.status === "in_progress" || x.status === "waiting"
            ? t(`tasks.statuses.${x.status}`)
            : null,
          x.checklistTotal
            ? t("tasks.checklistCount", { done: x.checklistDone, total: x.checklistTotal })
            : null,
        ].filter(Boolean);
        return (
          <li key={x.id} className="flex items-start gap-3.5 border-b border-line py-3.5">
            <ActionCheckbox
              action={setTaskStatusAction}
              checked={done}
              on={{ id: x.id, status: "done" }}
              off={{ id: x.id, status: "todo" }}
              label={t("tasks.markDone", { title: x.title })}
              className="mt-0.5"
            />
            <div className="min-w-0 flex-1">
              <Link
                href={`/tasks/${x.id}`}
                className={cn(
                  "font-medium text-navy-ink underline-offset-4 hover:underline",
                  done && "text-text line-through",
                )}
              >
                {x.title}
              </Link>
              {hold ? (
                <p className="text-sm font-semibold text-status-warning">
                  {t("agreements.hold", { date: formatDateShort(hold, locale) })}
                </p>
              ) : null}
              {meta.length ? <p className="text-sm text-text">{meta.join(" · ")}</p> : null}
            </div>
            <div className="shrink-0 text-right text-sm">
              {x.dueDate ? (
                <p
                  className={cn("num", overdue ? "font-semibold text-status-overdue" : "text-text")}
                >
                  {overdue ? `${t("tasks.overdue")} · ` : ""}
                  {x.dueDate === today ? t("common.today") : formatDateShort(x.dueDate, locale)}
                  {x.dueTime ? `, ${x.dueTime}` : ""}
                </p>
              ) : null}
              <p className="text-text">
                <span aria-hidden="true">{x.assigneeInitials}</span>
                <span className="sr-only">{x.assigneeName}</span>
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
