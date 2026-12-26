"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { EntityForm, type FieldChange, type FieldDef } from "@/components/forms/entity-form";
import { toast } from "@/components/ui/toaster";
import {
  saveInvoiceAction,
  saveQuoteAction,
  saveRecurringAction,
} from "@/app/(app)/invoices/actions";
import { PAYMENT_TRIGGERS } from "@/lib/agreements/schedule";
import { formatMoney, formatNumber } from "@/lib/format";
import { DOC_LOCALES } from "@/lib/crm/constants";
import type { DocumentFormData } from "@/lib/invoices/form";
import { priceLines } from "@/lib/invoices/lines";
import { AUTO_SEND, RECURRENCES } from "@/lib/invoices/recurrence";
import { moneyInput, parseDecimal, parseMoney } from "@/lib/money";
import { divRound, VAT_CODES, type VatCode } from "@/lib/vat";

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
  const credit = kind === "credit_note";
  const [incl, setIncl] = useState(Boolean(defaults.pricesIncludeVat));
  const [chosenFor, setWho] = useState({
    tradeNameId: String(defaults.tradeNameId ?? ""),
    customer: String(defaults.customer ?? ""),
  });
  /** Signed as a contract: a trade name that has them, and a private person. */
  const contract =
    kind === "quote" &&
    Boolean(data.tradeNames.find((n) => n.value === chosenFor.tradeNameId)?.contracts) &&
    (data.customers.find((c) => c.value === chosenFor.customer)?.private ?? true);
  type Form = Parameters<FieldChange>[2];
  /** What the catalogue says is included; a text somebody changed stays as it is. */
  const catalogue = (key: "includes" | "excludes", lines: FormLine[], lang: string) =>
    [...new Set(lines.map((l) => l.serviceId).filter(Boolean))]
      .map((sid) => {
        const s = data.services.find((x) => x.value === sid);
        return s?.[key]?.[lang as "es"] ?? s?.[key]?.es ?? "";
      })
      .filter(Boolean)
      .join("\n");
  const start = (key: "includes" | "excludes") =>
    catalogue(key, (defaults.lines ?? []) as FormLine[], String(defaults.language ?? "es"));
  const filled = useRef<Record<"includes" | "excludes", string> | null>(null);
  const fillTexts = (form: Form) => {
    if (kind !== "quote") return;
    filled.current ??= { includes: start("includes"), excludes: start("excludes") };
    for (const key of ["includes", "excludes"] as const) {
      const text = catalogue(
        key,
        (form.get("lines") ?? []) as FormLine[],
        String(form.get("language")),
      );
      const now = String(form.get(`${key}Text`) ?? "");
      if (!now || now === filled.current[key]) {
        form.set(`${key}Text`, text);
        filled.current[key] = text;
      }
    }
  };
  const setPrices = (form: Form, on: boolean) => {
    form.set("pricesIncludeVat", on);
    setIncl(on);
  };
  const nameOf = (v: string) => data.customers.find((c) => c.value === v)?.label ?? "";
  const serviceText = (sid: string, lang: string) => {
    const s = data.services.find((x) => x.value === sid);
    return s ? (s.name[lang as "es"] ?? s.name.es ?? "") : "";
  };
  const translate = (form: Form, lang: string) => {
    for (const [i, l] of ((form.get("lines") ?? []) as FormLine[]).entries()) {
      const own = data.services.find((s) => s.value === l.serviceId);
      // Only a text that is still the catalogue's own; a changed one stays as typed.
      if (own && Object.values(own.name).includes(l.description ?? ""))
        form.set(`lines.${i}.description`, serviceText(own.value, lang));
    }
  };
  const onFieldChange: FieldChange = (name, value, form) => {
    if (name === "language") {
      translate(form, String(value));
      fillTexts(form);
    }
    if (name === "pricesIncludeVat") setIncl(Boolean(form.get(name)));
    if (name === "tradeNameId") {
      setWho((w) => ({ ...w, tradeNameId: String(value) }));
      const lines = (form.get("lines") ?? []) as FormLine[];
      if (kind === "quote" && !id && lines.every((l) => !l.unitPriceCents))
        setPrices(form, Boolean(data.tradeNames.find((n) => n.value === value)?.contracts));
    }
    if (name === "tradeNameId" && kind === "invoice") {
      const terms = data.tradeNames.find((n) => n.value === value)?.terms;
      if (terms !== undefined) form.set("paymentTermsDays", String(terms));
    }
    if (name === "customer") {
      setWho((w) => ({ ...w, customer: String(value) }));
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
        fillTexts(form);
      }
    }
    const row = /^lines\.(\d+)\.serviceId$/.exec(name)?.[1];
    const service = row ? data.services.find((s) => s.value === value) : undefined;
    if (service) {
      form.set(
        `lines.${row}.description`,
        serviceText(service.value, String(form.get("language"))),
      );
      const others = ((form.get("lines") ?? []) as FormLine[]).some(
        (l, i) => String(i) !== row && l.unitPriceCents,
      );
      // A final price stays one, unless the other lines are without VAT.
      const on = Boolean(form.get("pricesIncludeVat")) || (service.priceIncludesVat && !others);
      if (kind !== "recurring" && !credit) setPrices(form, on);
      const useIncl = kind !== "recurring" && !credit && on;
      const factor = 10_000 + (data.rates[service.vatCode] ?? 0);
      const price =
        service.priceIncludesVat === useIncl
          ? service.priceCents
          : useIncl
            ? divRound(service.priceCents * factor, 10_000)
            : divRound(service.priceCents * 10_000, factor);
      form.set(`lines.${row}.unitPriceCents`, moneyInput(price));
      form.set(`lines.${row}.vatCode`, service.vatCode);
      fillTexts(form);
    }
  };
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
      { name: "unitPriceCents", label: f(incl ? "priceIncl" : "price"), type: "money" },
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
  const prices: FieldDef = {
    name: "pricesIncludeVat",
    label: f("pricesIncludeVat"),
    help: t("invoices.pricesIncludeVatHelp"),
    type: "checkbox",
    wide: true,
  };
  const people = data.customers.filter(
    (c) => c.value.startsWith("contact:") && c.value !== chosenFor.customer,
  );
  const contractFields: FieldDef[] = [
    {
      name: "includesText",
      label: f("includes"),
      help: t("agreements.form.listHelp"),
      type: "textarea",
      wide: true,
    },
    {
      name: "excludesText",
      label: f("excludes"),
      help: t("agreements.form.listHelp"),
      type: "textarea",
      optional: true,
      wide: true,
    },
    {
      name: "guardianContactId",
      label: f("guardian"),
      help: t("agreements.form.guardianHelp"),
      type: "select",
      optional: true,
      emptyOption: t("agreements.form.payer"),
      options: people.map((c) => ({ ...c, value: c.value.slice("contact:".length) })),
      wide: true,
    },
    {
      name: "payments",
      label: f("payments"),
      help: t("agreements.form.paymentsHelp"),
      type: "rows",
      addLabel: t("agreements.form.addPayment"),
      newRow: { label: "", amountCents: "", trigger: "start", dueDate: "", milestone: "" },
      fields: [
        { name: "label", label: f("paymentLabel") },
        { name: "amountCents", label: f("paymentAmount"), type: "money" },
        {
          name: "trigger",
          label: f("paymentWhen"),
          type: "select",
          options: PAYMENT_TRIGGERS.map((x) => ({
            value: x,
            label: t(`agreements.triggers.${x}`),
          })),
        },
        {
          name: "dueDate",
          label: f("paymentDate"),
          type: "date",
          showIf: { name: "trigger", in: ["date"] },
        },
        {
          name: "milestone",
          label: f("paymentMilestone"),
          showIf: { name: "trigger", in: ["other"] },
        },
      ],
    },
  ];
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
        {
          fields: kind === "recurring" ? [lines] : credit ? [lines, notes] : [prices, lines, notes],
        },
        ...(contract
          ? [
              {
                title: t("agreements.form.title"),
                description: t("agreements.form.help"),
                fields: contractFields,
              },
            ]
          : []),
      ]}
      onFieldChange={onFieldChange}
      summary={(v) => (
        <Totals
          lines={(v.lines ?? []) as FormLine[]}
          data={data}
          incl={incl}
          payments={contract ? ((v.payments ?? []) as { amountCents?: string }[]) : []}
        />
      )}
      submitLabel={t(id ? "common.save" : `invoices.create.${kind}`)}
    />
  );
}

/** The sums as they will be on the document. A half-typed line doesn't count yet. */
function Totals({
  lines,
  data,
  incl,
  payments,
}: {
  lines: FormLine[];
  data: DocumentFormData;
  incl: boolean;
  payments: { amountCents?: string }[];
}) {
  const t = useTranslations("invoices.totals");
  const typed = lines.flatMap((l) => {
    const quantity = parseDecimal(l?.quantity ?? "");
    const unitPriceCents = parseMoney(l?.unitPriceCents ?? "");
    return quantity === null || unitPriceCents === null || !l.vatCode
      ? []
      : [
          {
            quantity: Math.round(quantity * 1000) / 1000,
            unitPriceCents,
            unitPriceInclCents: incl ? unitPriceCents : null,
            vatCode: l.vatCode,
          },
        ];
  });
  const { totals } = priceLines(typed, (vatCode) => ({
    vatCode,
    vatRateBp: data.rates[vatCode] ?? 0,
  }));
  const planned = payments.reduce((n, p) => n + (parseMoney(p?.amountCents ?? "") ?? 0), 0);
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
        {payments.length ? (
          <div className={row}>
            <dt>{t("payments")}</dt>
            <dd
              className={
                planned === totals.totalInclCents ? "num text-navy-ink" : "num text-status-error"
              }
            >
              {formatMoney(planned, { decimals: "always" })}
            </dd>
          </div>
        ) : null}
      </dl>
      {data.kor ? <p className="mt-2 type-caption text-text">{t("kor")}</p> : null}
    </div>
  );
}
