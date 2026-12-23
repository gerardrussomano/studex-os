import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAt, deletedAt, docLocale, id, updatedAt } from "./_shared";
import { users } from "./auth";
import { tradeNames } from "./company";

export const contactKind = pgEnum("contact_kind", ["student", "parent", "business", "other"]);
export const leadStage = pgEnum("lead_stage", [
  "new",
  "call_booked",
  "call_done",
  "proposal_sent",
  "won",
  "lost",
]);
export const leadSource = pgEnum("lead_source", [
  "instagram",
  "tiktok",
  "referral",
  "website",
  "whatsapp",
  "event",
  "school",
  "other",
]);
export const languageCertType = pgEnum("language_cert_type", [
  "ielts",
  "toefl",
  "cambridge",
  "other",
]);

/** Faro B2B clients (and any company that pays). */
export const organisations = pgTable(
  "organisations",
  {
    id: id(),
    name: text("name").notNull(),
    legalName: text("legal_name"),
    kvkNumber: text("kvk_number"),
    vatNumber: text("vat_number"),
    email: text("email"),
    phone: text("phone"),
    website: text("website"),
    addressLine1: text("address_line1"),
    addressLine2: text("address_line2"),
    postalCode: text("postal_code"),
    city: text("city"),
    country: text("country"),
    preferredLanguage: docLocale("preferred_language").notNull().default("es"),
    tradeNameId: uuid("trade_name_id").references(() => tradeNames.id),
    ownerUserId: uuid("owner_user_id").references(() => users.id),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    anonymisedAt: timestamp("anonymised_at", { withTimezone: true }),
  },
  (t) => [index("organisations_name_idx").on(t.name)],
);

/**
 * People: students, parents (payers), business contacts. A lead is a contact
 * with a lead_stage; "won" turns it into a customer (customer_since set).
 */
export const contacts = pgTable(
  "contacts",
  {
    id: id(),
    kind: contactKind("kind").notNull().default("student"),
    firstName: text("first_name").notNull(),
    lastName: text("last_name"),
    email: text("email"),
    phone: text("phone"),
    phoneIsWhatsapp: boolean("phone_is_whatsapp").notNull().default(true),
    addressLine1: text("address_line1"),
    addressLine2: text("address_line2"),
    postalCode: text("postal_code"),
    city: text("city"),
    country: text("country"),
    dateOfBirth: date("date_of_birth"),
    nationality: text("nationality"),
    school: text("school"),
    educationLevel: text("education_level"),
    targetField: text("target_field"),
    targetStartYear: integer("target_start_year"),
    budgetCents: integer("budget_cents"),
    source: leadSource("source"),
    sourceDetail: text("source_detail"),
    gdprConsentAt: timestamp("gdpr_consent_at", { withTimezone: true }),
    preferredLanguage: docLocale("preferred_language").notNull().default("es"),
    /** Who pays (e.g. a parent). Invoices go to the payer when set. */
    payerContactId: uuid("payer_contact_id").references((): AnyPgColumn => contacts.id),
    payerOrganisationId: uuid("payer_organisation_id").references(() => organisations.id),
    /** Employer / organisation the person belongs to (Faro contact person). */
    organisationId: uuid("organisation_id").references(() => organisations.id),
    tradeNameId: uuid("trade_name_id").references(() => tradeNames.id),
    ownerUserId: uuid("owner_user_id").references(() => users.id),
    leadStage: leadStage("lead_stage"),
    leadStageChangedAt: timestamp("lead_stage_changed_at", { withTimezone: true }),
    lostReason: text("lost_reason"),
    customerSince: timestamp("customer_since", { withTimezone: true }),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    /** Enquiry nearing its retention limit: the day it is erased, once both founders were told. */
    eraseOn: date("erase_on"),
    /** GDPR: personal fields wiped; invoices stay for tax law. */
    anonymisedAt: timestamp("anonymised_at", { withTimezone: true }),
  },
  (t) => [
    index("contacts_name_idx").on(t.lastName, t.firstName),
    index("contacts_email_idx").on(t.email),
    index("contacts_lead_stage_idx").on(t.leadStage),
    check(
      "contacts_one_payer",
      sql`${t.payerContactId} IS NULL OR ${t.payerOrganisationId} IS NULL`,
    ),
    check("contacts_lost_reason", sql`${t.leadStage} <> 'lost' OR ${t.lostReason} IS NOT NULL`),
  ],
);

export const languageCertificates = pgTable("language_certificates", {
  id: id(),
  contactId: uuid("contact_id")
    .notNull()
    .references(() => contacts.id, { onDelete: "cascade" }),
  type: languageCertType("type").notNull(),
  label: text("label"),
  score: text("score"),
  takenOn: date("taken_on"),
  createdAt: createdAt(),
});

export const leadStageHistory = pgTable("lead_stage_history", {
  id: id(),
  contactId: uuid("contact_id")
    .notNull()
    .references(() => contacts.id, { onDelete: "cascade" }),
  fromStage: leadStage("from_stage"),
  toStage: leadStage("to_stage").notNull(),
  reason: text("reason"),
  changedBy: uuid("changed_by").references(() => users.id),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tags = pgTable("tags", {
  id: id(),
  name: text("name").notNull().unique(),
  createdAt: createdAt(),
});

export const contactTags = pgTable(
  "contact_tags",
  {
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.contactId, t.tagId] })],
);

export const organisationTags = pgTable(
  "organisation_tags",
  {
    organisationId: uuid("organisation_id")
      .notNull()
      .references(() => organisations.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.organisationId, t.tagId] })],
);

export const activityType = pgEnum("activity_type", [
  "note",
  "email",
  "call",
  "meeting",
  "task",
  "file",
  "invoice",
  "quote",
  "payment",
  "stage_change",
  "system",
]);

/** Timeline per contact / organisation / project. `ref_*` points at the source row. */
export const activities = pgTable(
  "activities",
  {
    id: id(),
    type: activityType("type").notNull(),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "cascade" }),
    organisationId: uuid("organisation_id").references(() => organisations.id, {
      onDelete: "cascade",
    }),
    projectId: uuid("project_id"),
    title: text("title").notNull(),
    body: text("body"),
    refTable: text("ref_table"),
    refId: uuid("ref_id"),
    meta: jsonb("meta"),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index("activities_contact_idx").on(t.contactId, t.occurredAt),
    index("activities_org_idx").on(t.organisationId, t.occurredAt),
    index("activities_project_idx").on(t.projectId, t.occurredAt),
  ],
);
