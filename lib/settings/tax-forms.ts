import { z } from "zod";
import {
  bool,
  intList,
  optDate,
  optInt,
  optMoneyPositive,
  optText,
  optUuid,
  reqDate,
  reqInt,
  reqMoneyPositive,
  reqNumber,
} from "@/lib/validation/fields";

/** Form schemas of Ajustes → Impuestos. Texts are stored per language. */
const text = optText(500);
const localized = (p: string) => ({
  [`${p}_es`]: text,
  [`${p}_ca`]: text,
  [`${p}_en`]: text,
  [`${p}_nl`]: text,
});

export const vatFormSchema = z
  .object({
    filingFrequency: z.enum(["monthly", "quarterly", "yearly"]),
    standard: reqNumber(100),
    reduced: reqNumber(100),
    korEnabled: bool,
    korSince: optDate,
    korUntil: optDate,
    korThresholdCents: optMoneyPositive,
    korWarnAt: reqInt(1, 100),
    ...localized("kor"),
    ...localized("reverse"),
    ...localized("exempt"),
  } as {
    filingFrequency: z.ZodEnum<{ monthly: "monthly"; quarterly: "quarterly"; yearly: "yearly" }>;
    standard: ReturnType<typeof reqNumber>;
    reduced: ReturnType<typeof reqNumber>;
    korEnabled: typeof bool;
    korSince: typeof optDate;
    korUntil: typeof optDate;
    korThresholdCents: typeof optMoneyPositive;
    korWarnAt: ReturnType<typeof reqInt>;
  } & Record<`${"kor" | "reverse" | "exempt"}_${"es" | "ca" | "en" | "nl"}`, typeof text>)
  .refine((v) => !v.korSince || !v.korUntil || v.korUntil >= v.korSince, {
    path: ["korUntil"],
    message: "validation.date",
  });

export const generalFormSchema = z.object({
  retentionYears: reqInt(1, 30),
  hoursTarget: reqInt(0, 5000),
  mileageCents: optMoneyPositive,
  paymentTermsDays: reqInt(0, 120),
  overdueDays: intList(365),
  officialOffsets: intList(365),
  studentOffsets: intList(365),
  shift: bool,
  // Within the scheduled runs, with at least one more to retry (see lib/cron/daily).
  dailyHour: reqInt(7, 18),
  weeklyWeekday: reqInt(1, 7),
});

const n = (min: number, max: number) => reqInt(min, max);
/** What the user edits per rule → the rule's params. */
export const ruleFormSchemas = {
  vat_return: z
    .object({
      monthsAfter: n(0, 12),
      day: n(1, 31),
      yearlyMonth: n(1, 12),
      yearlyDay: n(1, 31),
      whenKor: bool,
    })
    .transform((v) => ({
      periodic: {
        monthsAfterPeriodEnd: v.monthsAfter,
        day: v.day === 31 ? ("last" as const) : v.day,
      },
      yearly: { month: v.yearlyMonth, day: v.yearlyDay },
      requiredWithoutTurnover: true,
      whenKor: v.whenKor,
    })),
  income_tax: z
    .object({ opensMonth: n(1, 12), opensDay: n(1, 31), dueMonth: n(1, 12), dueDay: n(1, 31) })
    .transform((v) => ({
      opens: { month: v.opensMonth, day: v.opensDay },
      due: { month: v.dueMonth, day: v.dueDay },
    })),
  income_tax_extension: z.object({ toMonth: n(1, 12), toDay: n(1, 31) }).transform((v) => ({
    requestBeforeRule: "income_tax",
    extendedTo: { month: v.toMonth, day: v.toDay },
  })),
  icp: z.object({}).transform(() => ({ sameDatesAs: "vat_return" })),
  kor: z.object({ applicationLeadDays: optInt(0, 365), withdrawalLeadDays: optInt(0, 365) }),
  provisional_assessment: z.object({}),
  internal_reconcile: z.object({ dayOfMonth: n(1, 31) }),
  internal_vat_prep: z.object({ daysBeforeVatDeadline: n(0, 60) }),
  internal_year_end: z.object({ month: n(1, 12), day: n(1, 31) }),
} as const;
export const ruleBaseSchema = z.object({ enabled: bool, reminderOffsets: intList(365) });

/** The reverse: stored params → form values. */
export function ruleFormValues(code: string, params: unknown): Record<string, string> {
  const p = params as Record<string, never> & {
    periodic?: { monthsAfterPeriodEnd: number; day: number | "last" };
    yearly?: { month: number; day: number };
    opens?: { month: number; day: number };
    due?: { month: number; day: number };
    extendedTo?: { month: number; day: number };
  };
  const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  switch (code) {
    case "vat_return":
      return {
        monthsAfter: s(p.periodic?.monthsAfterPeriodEnd),
        day: p.periodic?.day === "last" ? "31" : s(p.periodic?.day),
        yearlyMonth: s(p.yearly?.month),
        yearlyDay: s(p.yearly?.day),
        whenKor: p.whenKor ?? true,
      };
    case "income_tax":
      return {
        opensMonth: s(p.opens?.month),
        opensDay: s(p.opens?.day),
        dueMonth: s(p.due?.month),
        dueDay: s(p.due?.day),
      };
    case "income_tax_extension":
      return { toMonth: s(p.extendedTo?.month), toDay: s(p.extendedTo?.day) };
    case "kor":
      return {
        applicationLeadDays: s(p.applicationLeadDays),
        withdrawalLeadDays: s(p.withdrawalLeadDays),
      };
    case "internal_reconcile":
      return { dayOfMonth: s(p.dayOfMonth) };
    case "internal_vat_prep":
      return { daysBeforeVatDeadline: s(p.daysBeforeVatDeadline) };
    case "internal_year_end":
      return { month: s(p.month), day: s(p.day) };
    default:
      return {};
  }
}

export const overrideSchema = z.object({
  year: reqInt(2020, 2100),
  userId: optUuid,
  dueDate: reqDate,
  note: optText(300),
});
export const assessmentSchema = z.object({
  id: optUuid,
  year: reqInt(2020, 2100),
  taxType: z.enum(["income_tax", "zvw", "other"]),
  userId: optUuid,
  reference: optText(100),
  note: optText(500),
  instalments: z
    .array(z.object({ id: optUuid, dueDate: reqDate, amountCents: reqMoneyPositive }))
    .min(1, "common.required")
    .max(24),
});
