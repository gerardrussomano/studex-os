import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAt, deletedAt, docLocale, id, paymentMethod, updatedAt, vatCode } from "./_shared";
import { users } from "./auth";
import { tradeNames } from "./company";
import { contacts, organisations } from "./crm";
import { files } from "./files";
import { projects } from "./projects";
import { services } from "./catalogue";
import { termsVersions } from "./terms";
import { bankTransactions } from "./book";

/** Frozen seller/customer data copied onto the document at issue time. */
export interface PartySnapshot {
  name: string;
  legalName?: string;
  tradeName?: string;
  addressLines: string[];
  country?: string;
  kvkNumber?: string;
  vatNumber?: string;
  iban?: string;
  bic?: string;
  email?: string;
}
export interface ContractPerson {
  name: string;
  email: string;
  phone?: string;
  addressLines: string[];
  country?: string;
  dateOfBirth?: string;
}
/** Everything the contract prints, frozen when it goes out. */
export interface ContractSnapshot {
  seller: PartySnapshot & { legalForm: string; phone?: string };
  student: ContractPerson;
  guardian?: ContractPerson;
  issueDate: string;
  validUntil: string;
  intro?: string;
  notes?: string;
  includes: string;
  excludes: string;
  lines: { description: string; quantity: number; totalInclCents: number }[];
  subtotalExclCents: number;
  totalInclCents: number;
  vatBreakdown: VatBreakdownRow[];
  legalNotes: string[];
  payments: { label: string; amountCents: number; when: string }[];
  terms: { id: string; version: number; date: string; body: string; withdrawalForm: string };
}
export interface VatBreakdownRow {
  vatCode: string;
  rateBp: number;
  baseCents: number;
  vatCents: number;
}

export const quoteStatus = pgEnum("quote_status", [
  "draft",
  "sent",
  "viewed",
  "partially_signed",
  "accepted",
  "rejected",
  "expired",
  "converted",
  "withdrawn",
]);
/** simple: accepted with a name and a box. contract: signed together with the general conditions. */
export const quoteFlow = pgEnum("quote_flow", ["simple", "contract"]);

export const quotes = pgTable(
  "quotes",
  {
    id: id(),
    tradeNameId: uuid("trade_name_id")
      .notNull()
      .references(() => tradeNames.id),
    /** Series year and number, set when the quote is sent (like invoices). */
    seriesYear: integer("series_year"),
    sequenceNumber: integer("sequence_number"),
    number: text("number").unique(),
    status: quoteStatus("status").notNull().default("draft"),
    customerContactId: uuid("customer_contact_id").references(() => contacts.id),
    customerOrganisationId: uuid("customer_organisation_id").references(() => organisations.id),
    projectId: uuid("project_id").references(() => projects.id),
    language: docLocale("language").notNull().default("es"),
    issueDate: date("issue_date"),
    validUntil: date("valid_until"),
    introText: text("intro_text"),
    notes: text("notes"),
    subtotalExclCents: integer("subtotal_excl_cents").notNull().default(0),
    vatTotalCents: integer("vat_total_cents").notNull().default(0),
    totalInclCents: integer("total_incl_cents").notNull().default(0),
    /** The parties and legal notes as they were when it was sent. */
    sellerSnapshot: jsonb("seller_snapshot").$type<PartySnapshot>(),
    customerSnapshot: jsonb("customer_snapshot").$type<PartySnapshot>(),
    legalNotes: jsonb("legal_notes").$type<string[]>().notNull().default([]),
    /** The quote this one is a new version of: it is withdrawn when this one goes out. */
    replacesQuoteId: uuid("replaces_quote_id").references((): AnyPgColumn => quotes.id),
    /** SHA-256 of the public accept-link token (the token itself is only emailed). */
    acceptTokenHash: text("accept_token_hash").unique(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedByName: text("accepted_by_name"),
    acceptedIp: text("accepted_ip"),
    convertedInvoiceId: uuid("converted_invoice_id"),
    flow: quoteFlow("flow").notNull().default("simple"),
    includesText: text("includes_text"),
    excludesText: text("excludes_text"),
    termsVersionId: uuid("terms_version_id").references(() => termsVersions.id),
    /** Exactly what was sent to be signed, conditions included. */
    contractSnapshot: jsonb("contract_snapshot").$type<ContractSnapshot>(),
    /** SHA-256 of the PDF that was sent to be signed, and of the final one with the signatures. */
    documentSha256: text("document_sha256"),
    signedFileId: uuid("signed_file_id").references(() => files.id),
    signedSha256: text("signed_sha256"),
    /** The day of the last signature (Amsterdam) and the last day to withdraw. */
    concludedOn: date("concluded_on"),
    withdrawUntil: date("withdraw_until"),
    /** Asked us to start before those days are over. */
    earlyStart: boolean("early_start"),
    pdfFileId: uuid("pdf_file_id").references(() => files.id),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    unique("quotes_series_unique").on(t.tradeNameId, t.seriesYear, t.sequenceNumber),
    check(
      "quotes_one_customer",
      sql`(${t.customerContactId} IS NULL) <> (${t.customerOrganisationId} IS NULL)`,
    ),
  ],
);

export const quoteLines = pgTable("quote_lines", {
  id: id(),
  quoteId: uuid("quote_id")
    .notNull()
    .references(() => quotes.id, { onDelete: "cascade" }),
  serviceId: uuid("service_id").references(() => services.id),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull().default("1"),
  unitPriceCents: integer("unit_price_cents").notNull(),
  /** Set when the price was agreed VAT included: the VAT is then worked out inwards. */
  unitPriceInclCents: integer("unit_price_incl_cents"),
  vatCode: vatCode("vat_code").notNull(),
  vatRateBp: integer("vat_rate_bp").notNull(),
  lineExclCents: integer("line_excl_cents").notNull(),
  lineVatCents: integer("line_vat_cents").notNull(),
  sortOrder: smallint("sort_order").notNull().default(0),
});

export const invoiceKind = pgEnum("invoice_kind", ["invoice", "credit_note"]);
export const invoiceStatus = pgEnum("invoice_status", [
  "draft",
  "issued",
  "sent",
  "partially_paid",
  "paid",
  "overdue",
  "credited",
]);
/** Invoice-level VAT scheme: standard, or KOR (no VAT charged, exemption line). */
export const vatScheme = pgEnum("vat_scheme", ["standard", "kor"]);

/**
 * Invoices and credit notes. Once status leaves 'draft' the row is locked:
 * a DB trigger (migration 0001) rejects changes to numbers, amounts, parties
 * and lines, and rejects deletes. Corrections go through a credit note.
 */
export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    kind: invoiceKind("kind").notNull().default("invoice"),
    tradeNameId: uuid("trade_name_id")
      .notNull()
      .references(() => tradeNames.id),
    /** Assigned on issue from number_sequences, e.g. STX-2027-0001. */
    seriesPrefix: text("series_prefix"),
    seriesYear: integer("series_year"),
    sequenceNumber: integer("sequence_number"),
    number: text("number").unique(),
    status: invoiceStatus("status").notNull().default("draft"),
    customerContactId: uuid("customer_contact_id").references(() => contacts.id),
    customerOrganisationId: uuid("customer_organisation_id").references(() => organisations.id),
    sellerSnapshot: jsonb("seller_snapshot").$type<PartySnapshot>(),
    customerSnapshot: jsonb("customer_snapshot").$type<PartySnapshot>(),
    projectId: uuid("project_id").references(() => projects.id),
    quoteId: uuid("quote_id").references(() => quotes.id),
    /** Credit notes reference the invoice they correct. */
    creditedInvoiceId: uuid("credited_invoice_id").references((): AnyPgColumn => invoices.id),
    recurringInvoiceId: uuid("recurring_invoice_id"),
    /** Set while the scheduled run still has to issue, send or announce it: when it may be picked up. */
    autoDueAt: timestamp("auto_due_at", { withTimezone: true }),
    instalmentLabel: text("instalment_label"),
    language: docLocale("language").notNull().default("es"),
    issueDate: date("issue_date"),
    serviceDateFrom: date("service_date_from"),
    serviceDateTo: date("service_date_to"),
    paymentTermsDays: integer("payment_terms_days").notNull().default(14),
    dueDate: date("due_date"),
    vatScheme: vatScheme("vat_scheme").notNull().default("standard"),
    /** Legal notes printed on the document (KOR exemption, reverse charge…). */
    legalNotes: jsonb("legal_notes").$type<string[]>().notNull().default([]),
    notes: text("notes"),
    subtotalExclCents: integer("subtotal_excl_cents").notNull().default(0),
    vatTotalCents: integer("vat_total_cents").notNull().default(0),
    totalInclCents: integer("total_incl_cents").notNull().default(0),
    vatBreakdown: jsonb("vat_breakdown").$type<VatBreakdownRow[]>().notNull().default([]),
    amountPaidCents: integer("amount_paid_cents").notNull().default(0),
    pdfFileId: uuid("pdf_file_id").references(() => files.id),
    paymentLinkUrl: text("payment_link_url"),
    paymentProvider: text("payment_provider"),
    paymentProviderRef: text("payment_provider_ref"),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    issuedBy: uuid("issued_by").references(() => users.id),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** No automatic reminders for this one (agreed otherwise with the customer). */
    remindersPaused: boolean("reminders_paused").notNull().default(false),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Only drafts can be soft-deleted. */
    deletedAt: deletedAt(),
  },
  (t) => [
    check(
      "invoices_one_customer",
      sql`(${t.customerContactId} IS NULL) <> (${t.customerOrganisationId} IS NULL)`,
    ),
    check(
      "invoices_number_when_issued",
      sql`${t.status} = 'draft' OR (${t.number} IS NOT NULL AND ${t.issueDate} IS NOT NULL)`,
    ),
    check(
      "invoices_credit_note_ref",
      sql`${t.kind} = 'invoice' OR ${t.creditedInvoiceId} IS NOT NULL`,
    ),
    unique("invoices_series_unique").on(t.tradeNameId, t.kind, t.seriesYear, t.sequenceNumber),
    index("invoices_status_idx").on(t.status, t.dueDate),
  ],
);

export const invoiceLines = pgTable("invoice_lines", {
  id: id(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id),
  serviceId: uuid("service_id").references(() => services.id),
  description: text("description").notNull(),
  quantity: numeric("quantity", { precision: 12, scale: 3 }).notNull().default("1"),
  unitPriceCents: integer("unit_price_cents").notNull(),
  /** Set when the price was agreed VAT included: the VAT is then worked out inwards. */
  unitPriceInclCents: integer("unit_price_incl_cents"),
  vatCode: vatCode("vat_code").notNull(),
  vatRateBp: integer("vat_rate_bp").notNull(),
  lineExclCents: integer("line_excl_cents").notNull(),
  lineVatCents: integer("line_vat_cents").notNull(),
  sortOrder: smallint("sort_order").notNull().default(0),
});

export const payments = pgTable(
  "payments",
  {
    id: id(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id),
    amountCents: integer("amount_cents").notNull(),
    paidAt: timestamp("paid_at", { withTimezone: true }).notNull(),
    method: paymentMethod("method").notNull().default("bank_transfer"),
    provider: text("provider", { enum: ["manual", "bank", "mollie"] })
      .notNull()
      .default("manual"),
    providerPaymentId: text("provider_payment_id").unique(),
    bankTransactionId: uuid("bank_transaction_id").references(() => bankTransactions.id),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("payments_invoice_idx").on(t.invoiceId)],
);

/** Overdue dunning log: one row per invoice and stage (+3, +14, +30). */
export const invoiceReminders = pgTable(
  "invoice_reminders",
  {
    id: id(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id),
    stageDays: integer("stage_days").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    emailLogId: uuid("email_log_id"),
  },
  (t) => [unique("invoice_reminders_unique").on(t.invoiceId, t.stageDays)],
);

export interface RecurringLine {
  serviceId?: string;
  description: string;
  quantity: string;
  unitPriceCents: number;
  vatCode: string;
}

export const recurringInvoices = pgTable("recurring_invoices", {
  id: id(),
  tradeNameId: uuid("trade_name_id")
    .notNull()
    .references(() => tradeNames.id),
  customerContactId: uuid("customer_contact_id").references(() => contacts.id),
  customerOrganisationId: uuid("customer_organisation_id").references(() => organisations.id),
  projectId: uuid("project_id").references(() => projects.id),
  name: text("name").notNull(),
  interval: text("interval", { enum: ["monthly", "quarterly", "yearly"] }).notNull(),
  nextRunDate: date("next_run_date").notNull(),
  /** Day of the month it runs on, kept so that the 31st survives February. */
  anchorDay: smallint("anchor_day").notNull().default(1),
  endDate: date("end_date"),
  language: docLocale("language").notNull().default("es"),
  lines: jsonb("lines").$type<RecurringLine[]>().notNull(),
  autoSend: text("auto_send", { enum: ["draft", "issue", "issue_and_send"] })
    .notNull()
    .default("draft"),
  active: text("active", { enum: ["active", "paused", "ended"] })
    .notNull()
    .default("active"),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Webhook deliveries (Mollie…) for idempotency: the same event is processed once. */
export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: id(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    payload: jsonb("payload"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    error: text("error"),
  },
  (t) => [unique("webhook_events_unique").on(t.provider, t.eventId)],
);
