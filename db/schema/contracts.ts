import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAt, id } from "./_shared";
import { users } from "./auth";
import { contacts } from "./crm";
import { files } from "./files";
import { invoices, quotes } from "./invoices";
import { termsVersions } from "./terms";

const PAYMENT_TRIGGERS = ["start", "application_submitted", "date", "other"] as const;

/** Payment calendar of a quote that is signed as a contract. Amounts include VAT. */
export const quotePayments = pgTable(
  "quote_payments",
  {
    id: id(),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    sortOrder: smallint("sort_order").notNull(),
    label: text("label").notNull(),
    amountCents: integer("amount_cents").notNull(),
    trigger: text("trigger", { enum: PAYMENT_TRIGGERS }).notNull(),
    dueDate: date("due_date"),
    /** What has to happen, when the trigger is "other". */
    milestone: text("milestone"),
    /** Its moment came: the draft invoice was made then. */
    reachedAt: timestamp("reached_at", { withTimezone: true }),
    invoiceId: uuid("invoice_id").references(() => invoices.id),
  },
  (t) => [
    unique("quote_payments_order").on(t.quoteId, t.sortOrder),
    check("quote_payments_positive", sql`${t.amountCents} > 0`),
    check("quote_payments_date", sql`(${t.trigger} = 'date') = (${t.dueDate} IS NOT NULL)`),
    check("quote_payments_other", sql`${t.trigger} <> 'other' OR ${t.milestone} IS NOT NULL`),
  ],
);

export const signerRole = pgEnum("signer_role", ["student", "guardian", "studex"]);
/** A box as it was shown, and whether it was ticked. */
export interface SignedStatement {
  key: string;
  text: string;
  accepted: boolean;
}

/** Who signs, and the proof of each signature. There is no column for an IP address on purpose. */
export const quoteSigners = pgTable(
  "quote_signers",
  {
    id: id(),
    quoteId: uuid("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    role: signerRole("role").notNull(),
    contactId: uuid("contact_id").references(() => contacts.id),
    userId: uuid("user_id").references(() => users.id),
    name: text("name").notNull(),
    email: text("email").notNull(),
    firstViewedAt: timestamp("first_viewed_at", { withTimezone: true }),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    method: text("method", { enum: ["online", "paper"] }),
    typedName: text("typed_name"),
    /** The drawing, or the scan of the signed paper. */
    signatureFileId: uuid("signature_file_id").references(() => files.id),
    statements: jsonb("statements").$type<SignedStatement[]>(),
    termsVersionId: uuid("terms_version_id").references(() => termsVersions.id),
    /** SHA-256 of the PDF they had in front of them. */
    documentSha256: text("document_sha256"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("quote_signers_role").on(t.quoteId, t.role),
    index("quote_signers_contact_idx").on(t.contactId),
    check("quote_signers_user", sql`(${t.role} = 'studex') = (${t.userId} IS NOT NULL)`),
    check(
      "quote_signers_proof",
      sql`${t.signedAt} IS NULL OR (${t.method} IS NOT NULL AND ${t.typedName} IS NOT NULL AND ${t.documentSha256} IS NOT NULL AND ${t.termsVersionId} IS NOT NULL)`,
    ),
  ],
);

/** Private links: 256 random bits, of which only the hash is stored. */
export const quoteLinks = pgTable(
  "quote_links",
  {
    id: id(),
    signerId: uuid("signer_id")
      .notNull()
      .references(() => quoteSigners.id, { onDelete: "cascade" }),
    /** sign: until the quote's last day. contract: the signed copy and "withdraw", for the whole period. */
    purpose: text("purpose", { enum: ["sign", "contract"] }).notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("quote_links_signer_idx").on(t.signerId)],
);

/** Withdrawals (herroeping). Without a quote when we couldn't tell which contract it is about. */
export const withdrawals = pgTable(
  "withdrawals",
  {
    id: id(),
    quoteId: uuid("quote_id")
      .unique()
      .references(() => quotes.id),
    name: text("name").notNull(),
    email: text("email").notNull(),
    /** What they typed to say which contract. */
    contractReference: text("contract_reference").notNull(),
    /** The exact sentence they confirmed. */
    statement: text("statement").notNull(),
    source: text("source", { enum: ["link", "public_page", "founder"] }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    /** Null while we don't know the contract. */
    inTime: boolean("in_time"),
    receiptSentAt: timestamp("receipt_sent_at", { withTimezone: true }),
    refundDueOn: date("refund_due_on").notNull(),
    /** Decided by a founder; the app never pays anything back. */
    refundCents: integer("refund_cents"),
    refundDecidedBy: uuid("refund_decided_by").references(() => users.id),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
  },
  (t) => [check("withdrawals_refund", sql`${t.refundCents} >= 0`)],
);
