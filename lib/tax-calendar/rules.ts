import { z } from "zod";

/**
 * Shape of `tax_rules.params` per rule code. Used by the generator and by
 * the settings form, so a rule can never be saved in a shape it can't read.
 */
const monthDay = z
  .object({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) })
  .refine((v) => v.day <= new Date(Date.UTC(2028, v.month, 0)).getUTCDate(), "validation.date");

export const vatReturnParams = z.object({
  periodic: z.object({
    monthsAfterPeriodEnd: z.number().int().min(0).max(12),
    day: z.union([z.literal("last"), z.number().int().min(1).max(31)]),
  }),
  yearly: monthDay,
  requiredWithoutTurnover: z.boolean().default(true),
  /** Whether returns are still filed with the KOR active: to confirm with the accountant. */
  whenKor: z.boolean().default(true),
});
export const incomeTaxParams = z.object({ opens: monthDay, due: monthDay });
export const incomeTaxExtensionParams = z.object({
  requestBeforeRule: z.string().default("income_tax"),
  extendedTo: monthDay,
});
export const icpParams = z.object({ sameDatesAs: z.string().default("vat_return") });
const lead = z.number().int().min(0).max(365).nullable().default(null);
export const korParams = z.object({ applicationLeadDays: lead, withdrawalLeadDays: lead });
export const provisionalParams = z.object({});
export const reconcileParams = z.object({ dayOfMonth: z.number().int().min(1).max(31) });
export const vatPrepParams = z.object({
  daysBeforeVatDeadline: z.number().int().min(0).max(60),
});
export const yearEndParams = monthDay;

export const taxRuleParams = {
  vat_return: vatReturnParams,
  income_tax: incomeTaxParams,
  income_tax_extension: incomeTaxExtensionParams,
  icp: icpParams,
  kor: korParams,
  provisional_assessment: provisionalParams,
  internal_reconcile: reconcileParams,
  internal_vat_prep: vatPrepParams,
  internal_year_end: yearEndParams,
} as const;
export type TaxRuleCode = keyof typeof taxRuleParams;
export const isTaxRuleCode = (c: string): c is TaxRuleCode => c in taxRuleParams;
