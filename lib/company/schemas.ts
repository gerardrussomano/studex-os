import { z } from "zod";
import {
  isValidBic,
  isValidIban,
  isValidKvk,
  isValidNlVatNumber,
  normaliseIban,
  normaliseVatNumber,
} from "@/lib/validation/nl";
import { PREFIX_RE } from "@/lib/invoices/prefix";

/**
 * Shared by the client form (react-hook-form) and the server action.
 * Error messages are i18n keys, translated in the form.
 */
const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();

export const companySchema = z
  .object({
    legalName: z.string().trim().min(1, "common.required").max(200),
    legalForm: z.enum(["eenmanszaak", "vof"]),
    soleProprietorUserId: z
      .string()
      .uuid()
      .nullable()
      .or(z.literal("").transform(() => null)),
    kvkNumber: optionalText(20)
      .transform((v) => (v ? v.replace(/\s/g, "") : v))
      .refine((v) => v === null || isValidKvk(v), "validation.kvk"),
    vatNumber: optionalText(20)
      .transform((v) => (v ? normaliseVatNumber(v) : v))
      .refine((v) => v === null || isValidNlVatNumber(v), "validation.vat"),
    vatNumberPending: z.boolean().default(false),
    addressLine1: optionalText(),
    addressLine2: optionalText(),
    postalCode: optionalText(20),
    city: optionalText(100),
    country: z.string().trim().length(2).toUpperCase(),
    iban: optionalText(40)
      .transform((v) => (v ? normaliseIban(v) : v))
      .refine((v) => v === null || isValidIban(v), "validation.iban"),
    bic: optionalText(11)
      .transform((v) => (v ? v.replace(/\s/g, "").toUpperCase() : v))
      .refine((v) => v === null || isValidBic(v), "validation.bic"),
    email: optionalText().refine(
      (v) => v === null || z.string().email().safeParse(v).success,
      "validation.email",
    ),
    phone: optionalText(40),
    website: optionalText().refine(
      (v) => v === null || /^https?:\/\/\S+\.\S+/.test(v),
      "validation.url",
    ),
    startDate: optionalText(10).refine(
      (v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v),
      "validation.date",
    ),
  })
  .superRefine((v, ctx) => {
    if (v.legalForm === "eenmanszaak" && !v.soleProprietorUserId) {
      ctx.addIssue({
        code: "custom",
        path: ["soleProprietorUserId"],
        message: "validation.soleProprietorRequired",
      });
    }
  });
export type CompanyInput = z.input<typeof companySchema>;
export type CompanyValues = z.output<typeof companySchema>;

const localized = z.object({
  es: z.string().max(1000).default(""),
  ca: z.string().max(1000).default(""),
  en: z.string().max(1000).default(""),
  nl: z.string().max(1000).default(""),
});

const prefix = z
  .string()
  .trim()
  .toUpperCase()
  .refine((v) => PREFIX_RE.test(v), "validation.prefix");

export const tradeNameSchema = z
  .object({
    name: z.string().trim().min(1, "common.required").max(120),
    brand: z.enum(["studex", "faro"]),
    invoicePrefix: prefix,
    creditNotePrefix: prefix,
    quotePrefix: prefix,
    nextInvoiceNumber: z.coerce.number().int().min(1, "validation.terms").max(999999),
    senderName: optionalText(120),
    senderEmail: optionalText().refine(
      (v) => v === null || z.string().email().safeParse(v).success,
      "validation.email",
    ),
    replyToEmail: optionalText().refine(
      (v) => v === null || z.string().email().safeParse(v).success,
      "validation.email",
    ),
    defaultLanguage: z.enum(["es", "ca", "en", "nl"]),
    paymentTermsDays: z.coerce
      .number()
      .int()
      .min(0, "validation.terms")
      .max(120, "validation.terms"),
    website: optionalText().refine(
      (v) => v === null || /^https?:\/\/\S+\.\S+/.test(v),
      "validation.url",
    ),
    footer: localized,
    active: z.boolean(),
  })
  .superRefine((v, ctx) => {
    const seen = new Map<string, string>();
    for (const k of ["invoicePrefix", "creditNotePrefix", "quotePrefix"] as const) {
      if (seen.has(v[k]))
        ctx.addIssue({ code: "custom", path: [k], message: "validation.prefixUnique" });
      seen.set(v[k], k);
    }
  });
export type TradeNameInput = z.input<typeof tradeNameSchema>;
export type TradeNameValues = z.output<typeof tradeNameSchema>;

export const profileSchema = z.object({
  name: z.string().trim().min(1, "common.required").max(120),
  initials: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-ZÀ-Ý]{1,3}$/, "common.invalidField"),
  locale: z.enum(["es", "ca", "en"]),
  keyboardShortcuts: z.boolean(),
});
export type ProfileInput = z.input<typeof profileSchema>;

export type ActionResult =
  { ok: true } | { ok: false; fieldErrors?: Record<string, string>; formError?: string };

export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
