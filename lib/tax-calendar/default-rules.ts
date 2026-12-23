/**
 * Default tax-calendar rules (PROMPT 5.5), stored in the `tax_rules` table
 * by the seed and editable in Ajustes → Impuestos. The generator (Phase 2)
 * reads these rows, never hard-coded dates. Values not given by the PROMPT
 * are null and must be entered from the Belastingdienst letters.
 */
export interface DefaultTaxRule {
  code: string;
  enabled: boolean;
  isOfficial: boolean;
  params: Record<string, unknown>;
  reminderOffsets: number[];
}

export const DEFAULT_TAX_RULES: DefaultTaxRule[] = [
  {
    code: "vat_return",
    enabled: true,
    isOfficial: true,
    // Return + payment due by the last day of the month after the period
    // (quarterly/monthly); yearly: 31 March of the next year.
    params: {
      periodic: { monthsAfterPeriodEnd: 1, day: "last" },
      yearly: { month: 3, day: 31 },
      requiredWithoutTurnover: true,
    },
    reminderOffsets: [21, 7, 2],
  },
  {
    code: "income_tax",
    enabled: true,
    isOfficial: true,
    // Opens 1 March, normally due 1 May of the following year (exact date per
    // year in tax_year_overrides). One event per partner in a vof.
    params: { opens: { month: 3, day: 1 }, due: { month: 5, day: 1 } },
    reminderOffsets: [21, 7, 2],
  },
  {
    code: "income_tax_extension",
    enabled: true,
    isOfficial: true,
    // Uitstel must be requested before the income-tax due date, normally to 1 September.
    params: { requestBeforeRule: "income_tax", extendedTo: { month: 9, day: 1 } },
    reminderOffsets: [21, 7, 2],
  },
  {
    code: "icp",
    enabled: false,
    isOfficial: true,
    params: { sameDatesAs: "vat_return" },
    reminderOffsets: [21, 7, 2],
  },
  {
    code: "kor",
    enabled: false,
    isOfficial: true,
    // Application / withdrawal timing: enter the lead time confirmed with the accountant.
    params: { applicationLeadDays: null, withdrawalLeadDays: null },
    reminderOffsets: [21, 7, 2],
  },
  {
    code: "provisional_assessment",
    enabled: false,
    isOfficial: true,
    // Amounts and dates come from provisional_assessment_instalments (entered from the letter).
    params: {},
    reminderOffsets: [21, 7, 2],
  },
  {
    code: "internal_reconcile",
    enabled: true,
    isOfficial: false,
    params: { dayOfMonth: 5 },
    reminderOffsets: [0],
  },
  {
    code: "internal_vat_prep",
    enabled: true,
    isOfficial: false,
    params: { daysBeforeVatDeadline: 10 },
    reminderOffsets: [0],
  },
  {
    code: "internal_year_end",
    enabled: true,
    isOfficial: false,
    params: { month: 12, day: 31 },
    reminderOffsets: [7, 0],
  },
];
