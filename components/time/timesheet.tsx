"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { setCellAction } from "@/app/(app)/time/actions";
import type { Option } from "@/components/forms/entity-form";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { toast } from "@/components/ui/toaster";
import { formatDuration, parseDuration } from "@/lib/time/calc";

interface Row {
  key: string;
  projectId: string | null;
  contactId: string | null;
  organisationId: string | null;
  activity: string;
  label: string;
  cells: Record<string, { minutes: number; editable: boolean }>;
  total: number;
}

/** The week as a grid. Type "1:30" or "1,5" and leave the cell to save it. */
export function Timesheet({
  userId,
  days,
  rows: saved,
  dayTotals,
  total,
  projects,
  activities,
}: {
  userId: string;
  days: { date: string; label: string; long: string; today: boolean }[];
  rows: Row[];
  dayTotals: Record<string, number>;
  total: number;
  projects: Option[];
  activities: Option[];
}) {
  const t = useTranslations("time");
  const [extra, setExtra] = useState<Row[]>([]);
  const [draft, setDraft] = useState({ projectId: "", activity: activities[0].value });
  const rows = [...saved, ...extra.filter((e) => !saved.some((s) => s.key === e.key))];
  const name = (a: string) => activities.find((x) => x.value === a)?.label ?? a;
  const addRow = () => {
    const key = [draft.projectId || null, null, null, draft.activity].map((x) => x ?? "").join("|");
    if (rows.some((r) => r.key === key)) return;
    setExtra([
      ...extra,
      {
        key,
        projectId: draft.projectId || null,
        contactId: null,
        organisationId: null,
        activity: draft.activity,
        label: projects.find((p) => p.value === draft.projectId)?.label ?? t("noProject"),
        cells: {},
        total: 0,
      },
    ]);
  };
  return (
    <div className="grid gap-5">
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-[0.95rem]">
          <THead>
            <tr>
              <Th className="w-[30%]">{t("sheet.work")}</Th>
              {days.map((d) => (
                <Th key={d.date} numeric className={d.today ? "text-sky-ink" : undefined}>
                  <abbr title={d.long} className="no-underline">
                    {d.label}
                  </abbr>
                </Th>
              ))}
              <Th numeric>{t("sheet.total")}</Th>
            </tr>
          </THead>
          <TBody>
            {rows.map((r) => (
              <Tr key={r.key}>
                <Td className="align-middle">
                  <span className="block font-medium text-navy-ink">{r.label}</span>
                  <span className="text-sm">{name(r.activity)}</span>
                </Td>
                {days.map((d) => (
                  <td key={d.date} className="py-1.5 pr-1.5 align-middle">
                    <Cell
                      key={r.cells[d.date]?.minutes ?? 0}
                      row={r}
                      userId={userId}
                      date={d.date}
                      label={`${r.label}, ${name(r.activity)}, ${d.long}`}
                    />
                  </td>
                ))}
                <Td numeric className="align-middle font-medium text-navy-ink">
                  {formatDuration(r.total)}
                </Td>
              </Tr>
            ))}
          </TBody>
          <tfoot>
            <tr>
              <th scope="row" className="py-3.5 text-left font-semibold text-navy-ink">
                {t("sheet.total")}
              </th>
              {days.map((d) => (
                <td key={d.date} className="num py-3.5 pr-4 text-right text-navy-ink">
                  {dayTotals[d.date] ? formatDuration(dayTotals[d.date]) : "—"}
                </td>
              ))}
              <td className="num py-3.5 text-right font-semibold text-navy-ink">
                {formatDuration(total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Select
          aria-label={t("fields.project")}
          value={draft.projectId}
          onChange={(e) => setDraft({ ...draft, projectId: e.target.value })}
          className="w-auto max-w-64 py-2.5 text-[0.94rem]"
        >
          <option value="">{t("noProject")}</option>
          {projects.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t("fields.activity")}
          value={draft.activity}
          onChange={(e) => setDraft({ ...draft, activity: e.target.value })}
          className="w-auto py-2.5 text-[0.94rem]"
        >
          {activities.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
        <Button variant="ghost" size="sm" onClick={addRow}>
          {t("sheet.addRow")}
        </Button>
        <p className="type-caption text-text">{t("sheet.help")}</p>
      </div>
    </div>
  );
}

function Cell({
  row,
  userId,
  date,
  label,
}: {
  row: Row;
  userId: string;
  date: string;
  label: string;
}) {
  const t = useTranslations();
  const cell = row.cells[date];
  const minutes = cell?.minutes ?? 0;
  const text = minutes ? formatDuration(minutes) : "";
  const [value, setValue] = useState(text);
  const [shown, show] = useOptimistic(value);
  const [pending, begin] = useTransition();
  if (cell && !cell.editable)
    return (
      <Link
        href={`/time/entries?from=${date}&to=${date}&user=${userId}`}
        aria-label={`${label}: ${text}. ${t("time.sheet.seeEntries")}`}
        title={t("time.sheet.seeEntries")}
        className="num block px-2 py-2.5 text-right text-navy-ink underline underline-offset-4"
      >
        {text}
      </Link>
    );
  const save = () => {
    const next = value.trim() ? parseDuration(value) : 0;
    if (next === minutes) return setValue(text);
    if (next === null) {
      toast.error(t("time.errors.duration"));
      return setValue(text);
    }
    begin(async () => {
      show(next ? formatDuration(next) : "");
      try {
        const res = await setCellAction({
          userId,
          date,
          projectId: row.projectId,
          contactId: row.contactId,
          organisationId: row.organisationId,
          activity: row.activity,
          minutes: value,
        });
        if (res.ok) return;
        const key = res.formError ?? Object.values(res.fieldErrors ?? {})[0];
        toast.error(key && t.has(key) ? t(key) : t("common.unexpected"));
      } catch {
        toast.error(t("common.unexpected"));
      }
      setValue(text);
    });
  };
  return (
    <Input
      aria-label={label}
      inputMode="text"
      autoComplete="off"
      value={shown}
      aria-busy={pending}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.target.select()}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setValue(text);
      }}
      className="num min-w-[4.2rem] px-2 py-2.5 text-right"
    />
  );
}
