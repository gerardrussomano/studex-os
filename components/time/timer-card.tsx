"use client";

import { useTranslations } from "next-intl";
import { Play, Square } from "lucide-react";
import { useState } from "react";
import { discardTimerAction, setTimerStartAction } from "@/app/(app)/time/actions";
import { ActionButton } from "@/components/forms/action-button";
import type { Option } from "@/components/forms/entity-form";
import { FormDialog } from "@/components/forms/form-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { BILLABLE } from "@/lib/time/constants";
import { Elapsed, useTimer } from "./timer";

/** Start, or the running timer with its corrections. */
export function TimerCard({
  projects,
  tasks,
  activities,
  startedOn,
}: {
  projects: Option[];
  tasks: Option[];
  activities: Option[];
  /** Start of the saved timer in Amsterdam, for the correction form. */
  startedOn: { date: string; time: string } | null;
}) {
  const t = useTranslations();
  const { timer, pending, start, stop } = useTimer();
  const [v, set] = useState({
    projectId: "",
    taskId: "",
    activity: activities[0].value,
    billable: "auto",
    notes: "",
  });
  if (timer)
    return (
      <Card>
        <p className="type-label text-navy-ink">{timer.label}</p>
        <Elapsed
          since={timer.startedAt}
          className="mt-1 block font-serif text-[2.6rem] leading-tight text-navy-ink"
        />
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button size="sm" disabled={pending} onClick={stop}>
            <Square className="size-4" aria-hidden="true" /> {t("time.stopAndSave")}
          </Button>
          {startedOn ? (
            <FormDialog
              key={`${startedOn.date}${startedOn.time}`}
              trigger={t("time.fixStart")}
              triggerVariant="quiet"
              title={t("time.fixStart")}
              description={t("time.fixStartHelp")}
              action={setTimerStartAction}
              defaults={startedOn}
              sections={[
                {
                  fields: [
                    { name: "date", label: t("common.date"), type: "date" },
                    { name: "time", label: t("common.time"), type: "time" },
                  ],
                },
              ]}
            />
          ) : null}
          <ActionButton
            action={discardTimerAction}
            input={{ startedAt: timer.startedAt }}
            variant="quiet"
            confirm={t("time.discardConfirm")}
          >
            {t("time.discard")}
          </ActionButton>
        </div>
      </Card>
    );
  const project = projects.find((p) => p.value === v.projectId)?.label;
  const task = tasks.find((x) => x.value === v.taskId)?.label;
  const activity = activities.find((a) => a.value === v.activity)!.label;
  return (
    <Card>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(v, v.notes || task || project || activity);
        }}
      >
        <Field label={t("time.fields.notes")} optional className="sm:col-span-2">
          {(p) => (
            <Input
              {...p}
              value={v.notes}
              maxLength={2000}
              onChange={(e) => set({ ...v, notes: e.target.value })}
            />
          )}
        </Field>
        <Field label={t("time.fields.project")} optional>
          {(p) => (
            <Select
              {...p}
              value={v.projectId}
              onChange={(e) => set({ ...v, projectId: e.target.value })}
            >
              <option value="">{t("common.none")}</option>
              {projects.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("time.fields.task")} optional>
          {(p) => (
            <Select {...p} value={v.taskId} onChange={(e) => set({ ...v, taskId: e.target.value })}>
              <option value="">{t("common.none")}</option>
              {tasks.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("time.fields.activity")}>
          {(p) => (
            <Select
              {...p}
              value={v.activity}
              onChange={(e) => set({ ...v, activity: e.target.value })}
            >
              {activities.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("time.fields.billable")}>
          {(p) => (
            <Select
              {...p}
              value={v.billable}
              onChange={(e) => set({ ...v, billable: e.target.value })}
            >
              {BILLABLE.map((b) => (
                <option key={b} value={b}>
                  {t(`time.billable.${b}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={pending}>
            <Play className="size-4" aria-hidden="true" /> {t("time.start")}
          </Button>
        </div>
      </form>
    </Card>
  );
}
