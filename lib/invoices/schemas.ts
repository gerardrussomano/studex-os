import { z } from "zod";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { isCustomerRef } from "@/lib/time/schemas";
import {
  optDate,
  optText,
  optUuid,
  reqDate,
  reqInt,
  reqMoney,
  reqNumber,
  reqText,
  reqUuid,
} from "@/lib/validation/fields";
import { VAT_CODES } from "@/lib/vat";
import { PAYMENT_TRIGGERS } from "@/lib/agreements/schedule";
import { AUTO_SEND, RECURRENCES } from "./recurrence";

export const lineSchema = z
  .object({
    id: optUuid,
    serviceId: optUuid,
    description: reqText(1000),
    // Stored with three decimals: rounded here so that totals use what is stored.
    quantity: reqNumber(100_000).transform((n) => Math.round(n * 1000) / 1000),
    unitPriceCents: reqMoney,
    vatCode: z.enum(VAT_CODES),
  })
  .refine((l) => Math.abs(l.quantity * l.unitPriceCents) <= 1_000_000_000, {
    path: ["unitPriceCents"],
    message: "validation.money",
  });
export type LineValues = z.output<typeof lineSchema>;

const customer = z
  .string({ error: "common.required" })
  .min(1, "common.required")
  .refine(isCustomerRef, "common.required");
const lines = z.array(lineSchema).min(1, "invoices.errors.lines").max(60);
const document = {
  id: optUuid,
  tradeNameId: reqUuid,
  customer,
  projectId: optUuid,
  language: z.enum(DOC_LOCALES),
  notes: optText(2000),
  lines,
  /** The prices as typed are what the customer pays in the end. */
  pricesIncludeVat: z.boolean().optional(),
};
const datesInOrder = {
  path: ["serviceDateTo"],
  message: "invoices.errors.dates",
};
export const invoiceSchema = z
  .object({
    ...document,
    instalmentLabel: optText(120),
    serviceDateFrom: optDate,
    serviceDateTo: optDate,
    paymentTermsDays: reqInt(0, 120),
  })
  .refine(
    (v) => !v.serviceDateTo || (v.serviceDateFrom && v.serviceDateTo >= v.serviceDateFrom),
    datesInOrder,
  );
export type InvoiceValues = z.output<typeof invoiceSchema>;

const payment = z
  .object({
    label: reqText(120),
    amountCents: reqMoney.refine((n) => n > 0, "validation.money"),
    trigger: z.enum(PAYMENT_TRIGGERS),
    dueDate: optDate,
    milestone: optText(200),
  })
  .superRefine((p, ctx) => {
    const need = p.trigger === "date" ? "dueDate" : p.trigger === "other" ? "milestone" : null;
    if (need && !p[need])
      ctx.addIssue({ code: "custom", path: [need], message: "common.required" });
  })
  .transform((p) => ({
    ...p,
    dueDate: p.trigger === "date" ? p.dueDate : null,
    milestone: p.trigger === "other" ? p.milestone : null,
  }));

export const quoteSchema = z.object({
  ...document,
  validUntil: reqDate,
  introText: optText(2000),
  // Only for quotes that are signed as a contract. Left out: what the catalogue says,
  // half at the start and half with the application, and the parent who pays.
  includesText: optText(5000).optional(),
  excludesText: optText(5000).optional(),
  guardianContactId: optUuid.optional(),
  payments: z.array(payment).max(24).optional(),
});
export type QuoteValues = z.output<typeof quoteSchema>;

export const recurringSchema = z
  .object({
    id: optUuid,
    name: reqText(120),
    tradeNameId: reqUuid,
    customer,
    projectId: optUuid,
    language: z.enum(DOC_LOCALES),
    interval: z.enum(RECURRENCES),
    nextRunDate: reqDate,
    endDate: optDate,
    autoSend: z.enum(AUTO_SEND),
    lines,
  })
  .refine((v) => !v.endDate || v.endDate >= v.nextRunDate, {
    path: ["endDate"],
    message: "invoices.errors.dates",
  });
export type RecurringValues = z.output<typeof recurringSchema>;

export const emailSchema = z.object({
  id: reqUuid,
  to: z.string().trim().toLowerCase().email("validation.email").max(254),
  subject: reqText(200),
  body: reqText(5000),
});
