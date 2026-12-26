import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { brandKey, createdAt, docLocale, id, legalForm, updatedAt } from "./_shared";
import { users } from "./auth";

/** One row (id = 1): the legal entity behind every trade name. */
export const company = pgTable(
  "company",
  {
    id: smallint("id").primaryKey().default(1),
    legalName: text("legal_name").notNull(),
    legalForm: legalForm("legal_form").notNull().default("eenmanszaak"),
    /** Owner for an eenmanszaak (files the income-tax return). Ignored for a vof. */
    soleProprietorUserId: uuid("sole_proprietor_user_id").references(() => users.id),
    kvkNumber: text("kvk_number"),
    vatNumber: text("vat_number"),
    /** "We don't have a btw-id yet": which founder said so, and when. */
    vatNumberPendingBy: uuid("vat_number_pending_by").references(() => users.id),
    vatNumberPendingAt: timestamp("vat_number_pending_at", { withTimezone: true }),
    addressLine1: text("address_line1"),
    addressLine2: text("address_line2"),
    postalCode: text("postal_code"),
    city: text("city"),
    country: text("country").notNull().default("NL"),
    iban: text("iban"),
    bic: text("bic"),
    email: text("email"),
    phone: text("phone"),
    website: text("website"),
    startDate: date("start_date"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("company_singleton", sql`${t.id} = 1`)],
);

export type LocalizedText = Partial<Record<"es" | "ca" | "en" | "nl", string>>;

/** Handelsnamen: Studex Academic Consulting, Faro. Same KvK, own branding and series. */
export const tradeNames = pgTable("trade_names", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  /** Which brand token set (brand/<key>/tokens.json) its documents use. */
  brand: brandKey("brand").notNull(),
  logoFileId: uuid("logo_file_id"),
  invoicePrefix: text("invoice_prefix").notNull(),
  creditNotePrefix: text("credit_note_prefix").notNull(),
  quotePrefix: text("quote_prefix").notNull(),
  senderName: text("sender_name"),
  senderEmail: text("sender_email"),
  replyToEmail: text("reply_to_email"),
  defaultLanguage: docLocale("default_language").notNull().default("es"),
  paymentTermsDays: integer("payment_terms_days").notNull().default(14),
  website: text("website"),
  /** Quotes for private persons are signed as a contract, with its general conditions. */
  contractSigning: boolean("contract_signing").notNull().default(false),
  /** Invoice/quote footer per language. */
  footer: jsonb("footer").$type<LocalizedText>().notNull().default({}),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sequenceKind = ["invoice", "credit_note", "quote"] as const;

/**
 * Gapless number series per trade name, document kind and year.
 * Numbers are taken inside the issuing transaction with SELECT … FOR UPDATE.
 */
export const numberSequences = pgTable(
  "number_sequences",
  {
    id: id(),
    tradeNameId: uuid("trade_name_id")
      .notNull()
      .references(() => tradeNames.id),
    kind: text("kind", { enum: sequenceKind }).notNull(),
    year: integer("year").notNull(),
    nextNumber: integer("next_number").notNull().default(1),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("number_sequences_unique").on(t.tradeNameId, t.kind, t.year),
    check("number_sequences_positive", sql`${t.nextNumber} >= 1`),
  ],
);

/**
 * Typed key/value settings (tax, VAT, retention, hours target, mileage rate,
 * reminder offsets…). Keys and value shapes are defined in lib/settings/schema.ts
 * and validated with Zod on every write.
 */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
  updatedBy: uuid("updated_by").references(() => users.id),
});

/**
 * Tax-calendar rules (5.5). Every day offset and date lives here, not in code.
 * `params` shape per code is validated in lib/tax-calendar/rules.ts.
 */
export const taxRules = pgTable("tax_rules", {
  code: text("code").primaryKey(),
  enabled: boolean("enabled").notNull(),
  isOfficial: boolean("is_official").notNull().default(true),
  params: jsonb("params").notNull(),
  /** Days before the deadline when reminders fire, e.g. [21, 7, 2]. */
  reminderOffsets: jsonb("reminder_offsets").$type<number[]>().notNull().default([21, 7, 2]),
  updatedAt: updatedAt(),
  updatedBy: uuid("updated_by").references(() => users.id),
});

/** Per-year exact dates from Belastingdienst letters (e.g. income-tax due date). */
export const taxYearOverrides = pgTable(
  "tax_year_overrides",
  {
    id: id(),
    ruleCode: text("rule_code")
      .notNull()
      .references(() => taxRules.code),
    year: integer("year").notNull(),
    userId: uuid("user_id").references(() => users.id),
    dueDate: date("due_date").notNull(),
    note: text("note"),
    updatedAt: updatedAt(),
  },
  (t) => [unique("tax_year_overrides_unique").on(t.ruleCode, t.year, t.userId).nullsNotDistinct()],
);

/** Voorlopige aanslag: amounts and dates entered from the letter. */
export const provisionalAssessments = pgTable("provisional_assessments", {
  id: id(),
  year: integer("year").notNull(),
  taxType: text("tax_type", { enum: ["income_tax", "zvw", "other"] }).notNull(),
  userId: uuid("user_id").references(() => users.id),
  reference: text("reference"),
  totalCents: integer("total_cents"),
  note: text("note"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const provisionalAssessmentInstalments = pgTable(
  "provisional_assessment_instalments",
  {
    id: id(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => provisionalAssessments.id, { onDelete: "cascade" }),
    dueDate: date("due_date").notNull(),
    amountCents: integer("amount_cents").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => [index("pa_instalments_due_idx").on(t.dueDate)],
);

/** Dutch public holidays; generated per year by lib/tax-calendar/holidays.ts, editable. */
export const publicHolidays = pgTable("public_holidays", {
  date: date("date").primaryKey(),
  name: text("name").notNull(),
  country: text("country").notNull().default("NL"),
});

/** Email templates per key, trade name (null = any) and language. */
export const emailTemplates = pgTable(
  "email_templates",
  {
    id: id(),
    key: text("key").notNull(),
    tradeNameId: uuid("trade_name_id").references(() => tradeNames.id),
    language: docLocale("language").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    updatedAt: updatedAt(),
    updatedBy: uuid("updated_by").references(() => users.id),
  },
  (t) => [unique("email_templates_unique").on(t.key, t.tradeNameId, t.language).nullsNotDistinct()],
);
