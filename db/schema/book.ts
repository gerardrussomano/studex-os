import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAt, deletedAt, id, paymentMethod, updatedAt, vatCode } from "./_shared";
import { users } from "./auth";
import { type LocalizedText, tradeNames } from "./company";
import { files } from "./files";
import { projects } from "./projects";

export const expenseCategories = pgTable("expense_categories", {
  id: id(),
  code: text("code").notNull().unique(),
  name: jsonb("name").$type<LocalizedText>().notNull(),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const bankFormat = pgEnum("bank_format", [
  "ing",
  "rabobank",
  "abn_amro",
  "bunq",
  "revolut",
  "generic",
]);

export const bankAccounts = pgTable("bank_accounts", {
  id: id(),
  name: text("name").notNull(),
  iban: text("iban").notNull().unique(),
  bank: bankFormat("bank").notNull(),
  /** Column mapping for the generic importer. */
  genericMapping: jsonb("generic_mapping"),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const bankImportBatches = pgTable("bank_import_batches", {
  id: id(),
  bankAccountId: uuid("bank_account_id")
    .notNull()
    .references(() => bankAccounts.id),
  format: bankFormat("format").notNull(),
  fileId: uuid("file_id").references(() => files.id),
  rowCount: integer("row_count").notNull().default(0),
  duplicateCount: integer("duplicate_count").notNull().default(0),
  importedBy: uuid("imported_by").references(() => users.id),
  importedAt: timestamp("imported_at", { withTimezone: true }).notNull().defaultNow(),
});

export const bankTransactions = pgTable(
  "bank_transactions",
  {
    id: id(),
    bankAccountId: uuid("bank_account_id")
      .notNull()
      .references(() => bankAccounts.id),
    batchId: uuid("batch_id").references(() => bankImportBatches.id),
    bookingDate: date("booking_date").notNull(),
    /** Signed: positive = money in. */
    amountCents: integer("amount_cents").notNull(),
    counterpartyName: text("counterparty_name"),
    counterpartyIban: text("counterparty_iban"),
    description: text("description"),
    reference: text("reference"),
    /** Hash of the normalised row: re-importing the same file never duplicates. */
    dedupeHash: text("dedupe_hash").notNull(),
    matchStatus: text("match_status", { enum: ["unmatched", "suggested", "matched", "ignored"] })
      .notNull()
      .default("unmatched"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("bank_transactions_dedupe").on(t.bankAccountId, t.dedupeHash),
    index("bank_transactions_date_idx").on(t.bookingDate),
  ],
);

/** Receipts / costs (5.6). Never hard-deleted: archived_at instead. */
export const expenses = pgTable(
  "expenses",
  {
    id: id(),
    supplier: text("supplier").notNull(),
    date: date("date").notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => expenseCategories.id),
    tradeNameId: uuid("trade_name_id").references(() => tradeNames.id),
    description: text("description"),
    amountInclCents: integer("amount_incl_cents").notNull(),
    vatCode: vatCode("vat_code").notNull(),
    vatAmountCents: integer("vat_amount_cents").notNull().default(0),
    paidBy: text("paid_by", { enum: ["company", "user"] })
      .notNull()
      .default("company"),
    paidByUserId: uuid("paid_by_user_id").references(() => users.id),
    reimbursedAt: timestamp("reimbursed_at", { withTimezone: true }),
    paymentMethod: paymentMethod("payment_method"),
    projectId: uuid("project_id").references(() => projects.id),
    bankTransactionId: uuid("bank_transaction_id").references(() => bankTransactions.id),
    notes: text("notes"),
    /** Raw OCR suggestion (Claude vision) kept for reference; the user confirms before saving. */
    ocrSuggestion: jsonb("ocr_suggestion"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => [
    index("expenses_date_idx").on(t.date),
    check("expenses_paid_by_user", sql`${t.paidBy} = 'company' OR ${t.paidByUserId} IS NOT NULL`),
  ],
);

export const expenseFiles = pgTable(
  "expense_files",
  {
    expenseId: uuid("expense_id")
      .notNull()
      .references(() => expenses.id),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id),
  },
  (t) => [primaryKey({ columns: [t.expenseId, t.fileId] })],
);

/** Manual income entries (income otherwise comes from paid invoices). */
export const manualIncome = pgTable("manual_income", {
  id: id(),
  date: date("date").notNull(),
  description: text("description").notNull(),
  tradeNameId: uuid("trade_name_id").references(() => tradeNames.id),
  amountExclCents: integer("amount_excl_cents").notNull(),
  vatCode: vatCode("vat_code").notNull(),
  vatAmountCents: integer("vat_amount_cents").notNull().default(0),
  bankTransactionId: uuid("bank_transaction_id").references(() => bankTransactions.id),
  notes: text("notes"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});

export const mileageEntries = pgTable("mileage_entries", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  date: date("date").notNull(),
  fromLocation: text("from_location").notNull(),
  toLocation: text("to_location").notNull(),
  km: numeric("km", { precision: 8, scale: 1 }).notNull(),
  purpose: text("purpose").notNull(),
  projectId: uuid("project_id").references(() => projects.id),
  /** Rate snapshot (cents per km) at the time of the trip. */
  rateCentsPerKm: integer("rate_cents_per_km").notNull(),
  amountCents: integer("amount_cents").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});
