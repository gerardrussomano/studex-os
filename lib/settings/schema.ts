import { z } from "zod";

/**
 * Typed settings stored in the `settings` table (key → JSON value).
 * Only defaults stated in PROMPT.md are filled in; legal values the PROMPT
 * does not give (KOR threshold, mileage rate…) start as null and must be
 * entered in Ajustes. "Confirma el tratamiento del IVA con tu asesor."
 */
const localized = z
  .object({ es: z.string(), ca: z.string(), en: z.string(), nl: z.string() })
  .partial();

export const settingsSchemas = {
  /** VAT rates in basis points (2100 = 21 %). */
  "vat.rates": z.object({
    standard_21: z.number().int(),
    reduced_9: z.number().int(),
    zero: z.literal(0),
  }),
  "vat.filingFrequency": z.enum(["monthly", "quarterly", "yearly"]),
  "vat.kor": z.object({
    enabled: z.boolean(),
    /** First and last day it applies; earlier and later periods keep the normal rules. */
    since: z.string().nullable().default(null),
    until: z.string().nullable().default(null),
    /** Turnover threshold in cents — to be confirmed with the accountant. */
    thresholdCents: z.number().int().positive().nullable(),
    /** Dashboard warning when turnover reaches this share of the threshold. */
    warnAtPercent: z.number().int().min(1).max(100),
    exemptionText: localized,
  }),
  "vat.reverseChargeText": localized,
  "vat.exemptText": localized,
  "retention.years": z.number().int().min(1).max(30),
  "hours.targetPerYear": z.number().int().min(0).max(5000),
  /** Mileage allowance in cents per km — to be entered. */
  "mileage.rate": z.object({ centsPerKm: z.number().int().min(0).nullable() }),
  "reminders.officialOffsets": z.array(z.number().int().min(0).max(365)),
  "reminders.studentOffsets": z.array(z.number().int().min(0).max(365)),
  "invoices.paymentTermsDays": z.number().int().min(0).max(120),
  "invoices.overdueReminderDays": z.array(z.number().int().min(1).max(365)),
  "taxCalendar.shiftToPreviousWorkingDay": z.boolean(),
  "digest.schedule": z.object({
    dailyHour: z.number().int().min(0).max(23),
    weeklyWeekday: z.number().int().min(1).max(7),
  }),
} as const;

export type SettingKey = keyof typeof settingsSchemas;
export type SettingValue<K extends SettingKey> = z.infer<(typeof settingsSchemas)[K]>;

export const settingsDefaults: { [K in SettingKey]: SettingValue<K> } = {
  "vat.rates": { standard_21: 2100, reduced_9: 900, zero: 0 },
  "vat.filingFrequency": "quarterly",
  "vat.kor": {
    enabled: false,
    since: null,
    until: null,
    thresholdCents: null,
    warnAtPercent: 80,
    exemptionText: {},
  },
  "vat.reverseChargeText": {},
  "vat.exemptText": {},
  "retention.years": 7,
  "hours.targetPerYear": 1225,
  "mileage.rate": { centsPerKm: null },
  "reminders.officialOffsets": [21, 7, 2],
  "reminders.studentOffsets": [30, 14, 7, 1],
  "invoices.paymentTermsDays": 14,
  "invoices.overdueReminderDays": [3, 14, 30],
  "taxCalendar.shiftToPreviousWorkingDay": true,
  "digest.schedule": { dailyHour: 8, weeklyWeekday: 1 },
};

export function parseSetting<K extends SettingKey>(key: K, value: unknown): SettingValue<K> {
  return settingsSchemas[key].parse(value) as SettingValue<K>;
}
