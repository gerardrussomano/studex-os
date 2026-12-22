import { z } from "zod";
import {
  bool,
  optMoney,
  optText,
  optUuid,
  reqDate,
  reqMoney,
  reqNumber,
  reqText,
  reqUuid,
} from "@/lib/validation/fields";
import { VAT_CODES } from "@/lib/vat";
import { PAYMENT_METHODS } from "./constants";

const withVat = (code: string) => code === "standard_21" || code === "reduced_9";
const nonZero = (c: number) => c !== 0;

export const expenseSchema = z
  .object({
    id: optUuid,
    supplier: reqText(200),
    date: reqDate,
    categoryId: reqUuid,
    tradeNameId: optUuid,
    description: optText(500),
    /** Negative for a refund from the supplier. */
    amountInclCents: reqMoney.refine(nonZero, "validation.money"),
    vatCode: z.enum(VAT_CODES),
    /** Empty: worked out from the total. */
    vatAmountCents: optMoney,
    /** "company" or a user's id. */
    paidBy: z.union([z.literal("company"), z.string().uuid()]),
    paymentMethod: z.preprocess((v) => v || null, z.enum(PAYMENT_METHODS).nullable()),
    projectId: optUuid,
    notes: optText(2000),
    fileIds: z.array(z.string().uuid()).max(20).default([]),
    bankTransactionId: optUuid,
    ocr: z.unknown().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.vatAmountCents === null || !withVat(v.vatCode)) return;
    const [vat, total] = [v.vatAmountCents, v.amountInclCents];
    if (Math.abs(vat) >= Math.abs(total) || (vat !== 0 && vat < 0 !== total < 0))
      ctx.addIssue({ code: "custom", path: ["vatAmountCents"], message: "book.errors.vatAmount" });
  });
export type ExpenseValues = z.output<typeof expenseSchema>;

export const incomeSchema = z.object({
  id: optUuid,
  date: reqDate,
  description: reqText(300),
  tradeNameId: optUuid,
  /** What was received; the VAT is part of it. */
  amountInclCents: reqMoney.refine(nonZero, "validation.money"),
  vatCode: z.enum(VAT_CODES),
  notes: optText(2000),
  bankTransactionId: optUuid,
});
export type IncomeValues = z.output<typeof incomeSchema>;

export const mileageSchema = z.object({
  id: optUuid,
  userId: reqUuid,
  date: reqDate,
  fromLocation: reqText(200),
  toLocation: reqText(200),
  km: reqNumber(5000).refine((n) => n > 0, "validation.number"),
  roundTrip: bool,
  purpose: reqText(300),
  projectId: optUuid,
});
export type MileageValues = z.output<typeof mileageSchema>;

export const categorySchema = z.object({
  id: optUuid,
  es: reqText(60),
  ca: optText(60),
  en: optText(60),
  active: bool,
});
