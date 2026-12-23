"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Board } from "@/components/ui/board";
import { Select } from "@/components/ui/input";
import { LEAD_STAGES, type LeadStage } from "@/lib/crm/constants";
import { useMoveLead } from "../stage-control";

interface Lead {
  id: string;
  name: string;
  stage: LeadStage;
  detail: string;
  since: string;
  note: string | null;
}
export function PipelineBoard({ leads }: { leads: Lead[] }) {
  const t = useTranslations();
  const { move, dialog, pending } = useMoveLead();
  return (
    <>
      <Board
        columns={LEAD_STAGES.map((s) => ({ id: s, label: t(`crm.stages.${s}`) }))}
        items={leads}
        columnOf={(l) => l.stage}
        onMove={(id, s) => move(id, s as LeadStage)}
        emptyLabel={t("crm.noLeads")}
        render={(l) => (
          <>
            <Link
              href={`/contacts/${l.id}`}
              className="font-semibold text-navy-ink underline-offset-4 hover:underline"
            >
              {l.name}
            </Link>
            {l.detail ? <p className="mt-0.5 text-sm text-text">{l.detail}</p> : null}
            {l.note ? <p className="mt-0.5 text-sm text-text">{l.note}</p> : null}
            <p className="num mt-1 text-sm text-muted">{t("crm.since", { date: l.since })}</p>
            <Select
              aria-label={`${t("crm.fields.stage")}: ${l.name}`}
              value={l.stage}
              disabled={pending}
              onChange={(e) => move(l.id, e.target.value as LeadStage)}
              className="mt-3 py-1.5 text-sm"
            >
              {LEAD_STAGES.map((s) => (
                <option key={s} value={s}>
                  {t(`crm.stages.${s}`)}
                </option>
              ))}
            </Select>
          </>
        )}
      />
      {dialog}
    </>
  );
}
