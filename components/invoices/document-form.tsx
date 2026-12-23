"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef } from "react";
import { EntityForm, type FieldChange, type FieldDef } from "@/components/forms/entity-form";
import { toast } from "@/components/ui/toaster";
import {
  saveInvoiceAction,
  saveQuoteAction,
  saveRecurringAction,
} from "@/app/(app)/invoices/actions";
import { formatMoney, formatNumber } from "@/lib/format";
import { DOC_LOCALES } from "@/lib/crm/constants";
import type { DocumentFormData } from "@/lib/invoices/form";
import { priceLines } from "@/lib/invoices/lines";
import { AUTO_SEND, RECURRENCES } from "@/lib/invoices/recurrence";
import { moneyInput, parseDecimal, parseMoney } from "@/lib/money";
import { VAT_CODES, type VatCode } from "@/lib/vat";

const ACTIONS = {
  invoice: saveInvoiceAction,
  credit_note: saveInvoiceAction,
  quote: saveQuoteAction,
  recurring: saveRecurringAction,
};
interface FormLine {
  serviceId?: string;
  description?: string;
  quantity?: string;
  unitPriceCents?: string;
  vatCode?: VatCode;
}

/** One form for invoices, credit notes, quotes and recurring agreements. */
export function DocumentForm({
  kind,
  id,
  defaults,
  data,
  hidden,
}: {
  kind: keyof typeof ACTIONS;
  id?: string;
  defaults: Record<string, unknown>;
  data: DocumentFormData;
  hidden?: Record<string, unknown>;
}) {
  const t = useTranslations();
  const locale = useLocale() as "es" | "ca" | "en";
  /** Someone whose payer we already switched to: choosing them again means "no, them". */
  const switched = useRef<string | null>(null);
  const f = (k: string) => t(`invoices.fields.${k}`);
  const nameOf = (v: string) => data.customers.find((c) => c.value === v)?.label ?? "";
  const serviceText = (sid: string, lang: string) => {
    const s = data.services.find((x) => x.value === sid);
    return s ? (s.name[lang as "es"] ?? s.name.es ?? "") : "";
  };
  const translate = (form: Parameters<FieldChange>[2], lang: string) => {
    for (const [i, l] of ((form.get("lines") ?? []) as FormLine[]).entries()) {
      const own = data.services.find((s) => s.value === l.serviceId);
      // Only a text that is still the catalogue's own; a changed one stays as typed.
      if (own && Object.values(own.name).includes(l.description ?? ""))
        form.set(`lines.${i}.description`, serviceText(own.value, lang));
    }
  };
  const onFieldChange: FieldChange = (name, value, form) => {
    if (name === "language") translate(form, String(value));
    if (name === "tradeNameId" && kind === "invoice") {
      const terms = data.tradeNames.find((n) => n.value === value)?.terms;
      if (terms !== undefined) form.set("paymentTermsDays", String(terms));
    }
    if (name === "customer") {
      let chosen = data.customers.find((c) => c.value === value);
      if (chosen?.payer && kind !== "quote" && switched.current !== chosen.value) {
        switched.current = chosen.value;
        form.set("customer", chosen.payer);
        toast.success(
          t("invoices.payerChosen", { payer: nameOf(chosen.payer), name: chosen.label }),
        );
        chosen = data.customers.find((c) => c.value === chosen?.payer);
      }
      if (chosen) {
        form.set("language", chosen.language);
        translate(form, chosen.language);
      }
    }
    const row = /^lines\.(\d+)\.serviceId$/.exec(name)?.[1];
    const service = row ? data.services.find((s) => s.value === value) : undefined;
    if (service) {
      form.set(
        `lines.${row}.description`,
        serviceText(service.value, String(form.get("language"))),
      );
      form.set(`lines.${row}.unitPriceCents`, moneyInput(service.priceCents));
      form.set(`lines.${row}.vatCode`, service.vatCode);
    }
  };
  const credit = kind === "credit_note";
  const newRow = {
    id: "",
    serviceId: "",
    description: "",
    quantity: credit ? "-1" : "1",
    unitPriceCents: "",
    vatCode: "standard_21",
  };
  const tradeOf = (sid: string) => data.tradeNames.find((n) => n.value === sid)?.label;
  const lines: FieldDef = {
    name: "lines",
    label: f("lines"),
    help: credit ? t("invoices.creditLinesHelp") : undefined,
    type: "rows",
    addLabel: t("invoices.addLine"),
    newRow,
    fields: [
      {
        name: "serviceId",
        label: f("service"),
        type: "select",
        emptyOption: t("invoices.freeLine"),
        options: data.services.map((s) => ({
          value: s.value,
          label: `${tradeOf(s.tradeNameId)} · ${s.name[locale] ?? s.name.es ?? ""}`,
        })),
      },
      { name: "quantity", label: f("quantity"), type: "decimal" },
      { name: "unitPriceCents", label: f("price"), type: "money" },
      {
        name: "vatCode",
        label: f("vat"),
        type: "select",
        options: VAT_CODES.map((c) => ({ value: c, label: t(`vatCodes.${c}`) })),
      },
      { name: "description", label: f("description"), type: "textarea", wide: true },
    ],
  };
  const notes: FieldDef = {
    name: "notes",
    label: f("notes"),
    help: t("invoices.notesHelp"),
    type: "textarea",
    optional: true,
    wide: true,
  };
  const who: FieldDef[] = [
    {
      name: "customer",
      label: f("customer"),
      type: "select",
      emptyOption: t("common.choose"),
      options: data.customers,
    },
    { name: "tradeNameId", label: f("tradeName"), type: "select", options: data.tradeNames },
    {
      name: "language",
      label: f("language"),
      type: "select",
      options: DOC_LOCALES.map((l) => ({ value: l, label: t(`languages.${l}`) })),
    },
    {
      name: "projectId",
      label: f("project"),
      type: "select",
      optional: true,
      emptyOption: t("invoices.noProject"),
      options: data.projects,
    },
  ];
  const specific: Record<keyof typeof ACTIONS, FieldDef[]> = {
    credit_note: [],
    invoice: [
      ...who,
      { name: "serviceDateFrom", label: f("serviceFrom"), type: "date", help: f("serviceHelp") },
      { name: "serviceDateTo", label: f("serviceTo"), type: "date", optional: true },
      {
        name: "paymentTermsDays",
        label: f("terms"),
        type: "decimal",
        suffix: t("invoices.days"),
      },
      { name: "instalmentLabel", label: f("subtitle"), optional: true, help: f("subtitleHelp") },
    ],
    quote: [
      ...who,
      { name: "validUntil", label: f("validUntil"), type: "date" },
      { name: "introText", label: f("intro"), type: "textarea", optional: true, wide: true },
    ],
    recurring: [
      { name: "name", label: f("name"), help: f("nameHelp"), wide: true },
      ...who,
      {
        name: "interval",
        label: f("interval"),
        type: "select",
        options: RECURRENCES.map((r) => ({ value: r, label: t(`invoices.intervals.${r}`) })),
      },
      { name: "nextRunDate", label: f("nextRun"), type: "date" },
      { name: "endDate", label: f("endDate"), type: "date", optional: true },
      {
        name: "autoSend",
        label: f("autoSend"),
        type: "select",
        options: AUTO_SEND.map((a) => ({ value: a, label: t(`invoices.autoSend.${a}`) })),
      },
    ],
  };
  return (
    <EntityForm
      action={ACTIONS[kind]}
      hidden={{ ...hidden, id }}
      defaults={{ lines: [newRow], ...defaults }}
      sections={[
        ...(specific[kind].length ? [{ fields: specific[kind] }] : []),
        { fields: kind === "recurring" ? [lines] : [lines, notes] },
      ]}
      onFieldChange={onFieldChange}
      summary={(v) => <Totals lines={(v.lines ?? []) as FormLine[]} data={data} />}
      submitLabel={t(id ? "common.save" : `invoices.create.${kind}`)}
    />
  );
}

/** The sums as they will be on the document. A half-typed line doesn't count yet. */
function Totals({ lines, data }: { lines: FormLine[]; data: DocumentFormData }) {
  const t = useTranslations("invoices.totals");
  const typed = lines.flatMap((l) => {
    const quantity = parseDecimal(l?.quantity ?? "");
    const unitPriceCents = parseMoney(l?.unitPriceCents ?? "");
    return quantity === null || unitPriceCents === null || !l.vatCode
      ? []
      : [{ quantity: Math.round(quantity * 1000) / 1000, unitPriceCents, vatCode: l.vatCode }];
  });
  const { totals } = priceLines(typed, (vatCode) => ({
    vatCode,
    vatRateBp: data.rates[vatCode] ?? 0,
  }));
  const row = "flex items-baseline justify-between gap-6 border-b border-line py-2.5";
  return (
    <div className="ml-auto w-full max-w-sm" aria-live="polite">
      <dl className="border-t border-line-strong">
        <div className={row}>
          <dt>{t("subtotal")}</dt>
          <dd className="num text-navy-ink">
            {formatMoney(totals.subtotalExclCents, { decimals: "always" })}
          </dd>
        </div>
        {totals.vatBreakdown
          .filter((b) => b.rateBp > 0)
          .map((b) => (
            <div key={`${b.vatCode}${b.rateBp}`} className={row}>
              <dt>{t("vat", { rate: formatNumber(b.rateBp / 100, b.rateBp % 100 ? 2 : 0) })}</dt>
              <dd className="num text-navy-ink">
                {formatMoney(b.vatCents, { decimals: "always" })}
              </dd>
            </div>
          ))}
        <div className={row}>
          <dt className="font-semibold text-navy-ink">{t("total")}</dt>
          <dd className="num text-lg font-semibold text-navy-ink">
            {formatMoney(totals.totalInclCents, { decimals: "always" })}
          </dd>
        </div>
      </dl>
      {data.kor ? <p className="mt-2 type-caption text-text">{t("kor")}</p> : null}
    </div>
  );
}
