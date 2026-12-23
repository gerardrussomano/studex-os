"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useOptimistic, useTransition } from "react";
import { Board } from "@/components/ui/board";
import { Select } from "@/components/ui/input";
import { toast } from "@/components/ui/toaster";
import { setTaskStatusAction } from "@/app/(app)/tasks/actions";
import { TASK_STATUSES, type TaskStatus } from "@/lib/tasks/constants";

export interface BoardTask {
  id: string;
  title: string;
  status: TaskStatus;
  meta: string;
  due: string;
}
export function TaskBoard({ tasks }: { tasks: BoardTask[] }) {
  const t = useTranslations();
  const [items, move] = useOptimistic(tasks, (cur, m: { id: string; status: TaskStatus }) =>
    cur.map((x) => (x.id === m.id ? { ...x, status: m.status } : x)),
  );
  const [, start] = useTransition();
  const onMove = (id: string, status: string) =>
    start(async () => {
      move({ id, status: status as TaskStatus });
      try {
        const res = await setTaskStatusAction({ id, status });
        if (!res.ok) toast.error(t("common.unexpected"));
      } catch {
        toast.error(t("common.unexpected"));
      }
    });
  return (
    <Board
      columns={TASK_STATUSES.map((s) => ({ id: s, label: t(`tasks.statuses.${s}`) }))}
      items={items}
      columnOf={(x) => x.status}
      onMove={onMove}
      emptyLabel={t("tasks.emptyColumn")}
      render={(x) => (
        <>
          <Link
            href={`/tasks/${x.id}`}
            className="font-medium text-navy-ink underline-offset-4 hover:underline"
          >
            {x.title}
          </Link>
          {x.meta ? <p className="mt-0.5 text-sm text-text">{x.meta}</p> : null}
          {x.due ? <p className="num mt-0.5 text-sm text-muted">{x.due}</p> : null}
          <Select
            aria-label={`${t("tasks.fields.status")}: ${x.title}`}
            value={x.status}
            onChange={(e) => onMove(x.id, e.target.value)}
            className="mt-3 py-1.5 text-sm"
          >
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`tasks.statuses.${s}`)}
              </option>
            ))}
          </Select>
        </>
      )}
    />
  );
}
