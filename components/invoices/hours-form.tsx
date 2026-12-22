"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { hoursInvoiceAction } from "@/app/(app)/invoices/actions";
import { ActionButton } from "@/components/forms/action-button";
import { useHydrated } from "@/components/forms/use-hydrated";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox, Select } from "@/components/ui/input";
import { formatMoney } from "@/lib/format";
import { formatDuration } from "@/lib/time/calc";

export interface HoursGroup {
  customer: string;
  name: string;
  /** Trade name of their project; null for hours without one. */
  tradeName: string | null;
  entries: { id: string; date: string; text: string; minutes: number; valueCents: number }[];
}

/** The unbilled hours of one customer: choose which go on the invoice. */
export function HoursForm({
  group,
  tradeNames,
}: {
  group: HoursGroup;
  tradeNames: { value: string; label: string }[];
}) {
  const t = useTranslations("invoices");
  const hydrated = useHydrated();
  const [off, setOff] = useState<string[]>([]);
  const [tradeNameId, setTradeName] = useState(tradeNames[0]?.value ?? "");
  const on = group.entries.filter((e) => !off.includes(e.id));
  const minutes = on.reduce((n, e) => n + e.minutes, 0);
  const cents = on.reduce((n, e) => n + e.valueCents, 0);
  return (
    <Card>
      <CardTitle>{group.name}</CardTitle>
      {group.tradeName ? <p className="text-[0.95rem]">{group.tradeName}</p> : null}
      <ul className="mt-4 border-t border-line" inert={!hydrated}>
        {group.entries.map((e) => (
          <li key={e.id} className="border-b border-line">
            <label className="flex items-start gap-3 py-3">
              <Checkbox
                className="mt-1"
                checked={!off.includes(e.id)}
                onChange={() =>
                  setOff((x) => (x.includes(e.id) ? x.filter((y) => y !== e.id) : [...x, e.id]))
                }
              />
              <span className="min-w-0 flex-1">
                <span className="block text-navy-ink">{e.text}</span>
                <span className="num block text-sm">{e.date}</span>
              </span>
              <span className="num text-right">
                {formatDuration(e.minutes)}
                <span className="block text-sm">{formatMoney(e.valueCents)}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <p className="num text-navy-ink" aria-live="polite">
          {t("hoursChosen", { hours: formatDuration(minutes), amount: formatMoney(cents) })}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {group.tradeName ? null : (
            <Select
              aria-label={t("fields.tradeName")}
              className="w-auto"
              value={tradeNameId}
              onChange={(e) => setTradeName(e.target.value)}
            >
              {tradeNames.map((n) => (
                <option key={n.value} value={n.value}>
                  {n.label}
                </option>
              ))}
            </Select>
          )}
          <ActionButton
            action={hoursInvoiceAction}
            input={{
              customer: group.customer,
              entryIds: on.map((e) => e.id),
              tradeNameId: group.tradeName ? null : tradeNameId,
            }}
            disabled={!hydrated || !on.length}
          >
            {t("makeInvoice")}
          </ActionButton>
        </div>
      </div>
    </Card>
  );
}
