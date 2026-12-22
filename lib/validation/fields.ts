import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { parseDecimal, parseMoney } from "@/lib/money";

/** Zod building blocks for form values (strings and booleans). Errors are i18n keys. */
const blank = (v: unknown) =>
  v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? null : v;

export const reqText = (max = 200) =>
  z
    .string({ error: "common.required" })
    .trim()
    .min(1, "common.required")
    .max(max, "validation.tooLong");
export const optText = (max = 200) =>
  z.preprocess(blank, z.string().trim().max(max, "validation.tooLong").nullable());
export const optEmail = z.preprocess(
  blank,
  z.string().trim().toLowerCase().email("validation.email").max(254).nullable(),
);
export const optUrl = z.preprocess(
  blank,
  z
    .string()
    .trim()
    .max(300)
    .regex(/^https?:\/\/\S+\.\S+/, "validation.url")
    .nullable(),
);
const isoDateStr = z.string().refine(isIsoDate, "validation.date");
export const reqDate = z.preprocess(blank, z.string({ error: "common.required" }).pipe(isoDateStr));
export const optDate = z.preprocess(blank, isoDateStr.nullable());
export const optTime = z.preprocess(
  blank,
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "validation.time")
    .nullable(),
);
export const reqTime = z.preprocess(
  blank,
  z.string({ error: "common.required" }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, "validation.time"),
);
export const reqUuid = z.string({ error: "common.required" }).uuid("common.required");
export const optUuid = z.preprocess(blank, z.string().uuid("common.invalidField").nullable());
export const bool = z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean());
export const tagList = z.preprocess(
  (v) => (typeof v === "string" ? v.split(",") : (v ?? [])),
  z
    .array(z.string())
    .transform((a) =>
      [...new Set(a.map((s) => s.trim().slice(0, 40)).filter(Boolean))].slice(0, 30),
    ),
);

const cents = z.string().transform((v, ctx) => {
  const c = parseMoney(v);
  if (c === null || Math.abs(c) > 2_000_000_000) {
    ctx.addIssue({ code: "custom", message: "validation.money" });
    return z.NEVER;
  }
  return c;
});
const asString = (v: unknown) => (typeof v === "number" ? String(v) : blank(v));
/** Required / optional money typed as text → integer cents (may be negative). */
export const reqMoney = z.preprocess(asString, z.string({ error: "common.required" }).pipe(cents));
export const optMoney = z.preprocess(asString, cents.nullable());
export const reqMoneyPositive = reqMoney.refine((c) => c >= 0, "validation.moneyPositive");
export const optMoneyPositive = optMoney.refine(
  (c) => c === null || c >= 0,
  "validation.moneyPositive",
);

const dec = (max: number) =>
  z.string().transform((v, ctx) => {
    const n = parseDecimal(v);
    if (n === null || Math.abs(n) > max) {
      ctx.addIssue({ code: "custom", message: "validation.number" });
      return z.NEVER;
    }
    return n;
  });
export const reqNumber = (max = 1_000_000) =>
  z.preprocess(asString, z.string({ error: "common.required" }).pipe(dec(max)));
export const optNumber = (max = 1_000_000) => z.preprocess(asString, dec(max).nullable());
export const reqInt = (min: number, max: number) =>
  reqNumber().refine((n) => Number.isInteger(n) && n >= min && n <= max, "validation.number");
export const optInt = (min: number, max: number) =>
  optNumber().refine(
    (n) => n === null || (Number.isInteger(n) && n >= min && n <= max),
    "validation.number",
  );
/** "21, 7, 2" → [21, 7, 2], unique, largest first. */
export const intList = (max = 365) =>
  z.preprocess(
    (v) => (Array.isArray(v) ? v.join(",") : (v ?? "")),
    z.string().transform((v, ctx) => {
      const parts = v.split(/[,;\s·]+/).filter(Boolean);
      const nums = parts.map(Number);
      if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > max)) {
        ctx.addIssue({ code: "custom", message: "validation.number" });
        return z.NEVER;
      }
      return [...new Set(nums)].sort((a, b) => b - a);
    }),
  );
export const idInput = z.object({ id: z.string().uuid() });
