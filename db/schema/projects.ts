import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAt, deletedAt, id, updatedAt } from "./_shared";
import { users } from "./auth";
import { tradeNames } from "./company";
import { contacts, organisations } from "./crm";
import { services } from "./catalogue";

export const projectStatus = pgEnum("project_status", [
  "active",
  "on_hold",
  "completed",
  "cancelled",
]);
export const pricingType = pgEnum("pricing_type", ["fixed", "hourly"]);

export const projectTemplates = pgTable("project_templates", {
  id: id(),
  tradeNameId: uuid("trade_name_id")
    .notNull()
    .references(() => tradeNames.id),
  /** The plan that auto-applies this template. */
  serviceId: uuid("service_id").references(() => services.id),
  name: text("name").notNull(),
  description: text("description"),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Standard tasks/reminders a template generates, with relative due dates. */
export const projectTemplateItems = pgTable("project_template_items", {
  id: id(),
  templateId: uuid("template_id")
    .notNull()
    .references(() => projectTemplates.id, { onDelete: "cascade" }),
  type: text("type", { enum: ["task", "reminder"] }).notNull(),
  title: text("title").notNull(),
  description: text("description"),
  /** Anchor date the offset is counted from. */
  anchor: text("anchor", { enum: ["project_start", "target_intake", "first_deadline"] })
    .notNull()
    .default("project_start"),
  offsetDays: integer("offset_days").notNull().default(0),
  assignTo: text("assign_to", { enum: ["owner", "other", "both"] })
    .notNull()
    .default("owner"),
  priority: text("priority", { enum: ["low", "normal", "high", "urgent"] })
    .notNull()
    .default("normal"),
  sortOrder: integer("sort_order").notNull().default(0),
});

/** A customer engagement. Customer is a contact OR an organisation. */
export const projects = pgTable(
  "projects",
  {
    id: id(),
    name: text("name").notNull(),
    tradeNameId: uuid("trade_name_id")
      .notNull()
      .references(() => tradeNames.id),
    customerContactId: uuid("customer_contact_id").references(() => contacts.id),
    customerOrganisationId: uuid("customer_organisation_id").references(() => organisations.id),
    serviceId: uuid("service_id").references(() => services.id),
    templateId: uuid("template_id").references(() => projectTemplates.id),
    status: projectStatus("status").notNull().default("active"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => users.id),
    pricingType: pricingType("pricing_type").notNull().default("fixed"),
    fixedPriceCents: integer("fixed_price_cents"),
    hourlyRateCents: integer("hourly_rate_cents"),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    check(
      "projects_one_customer",
      sql`(${t.customerContactId} IS NULL) <> (${t.customerOrganisationId} IS NULL)`,
    ),
    index("projects_status_idx").on(t.status),
  ],
);

/** Instalment plan for invoicing a project (e.g. 50 % at start, 50 % on admission). */
export const projectInstalments = pgTable("project_instalments", {
  id: id(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  /** Basis points of the fixed price (5000 = 50 %), or a fixed amount. */
  percentBp: integer("percent_bp"),
  amountCents: integer("amount_cents"),
  trigger: text("trigger", { enum: ["start", "admission", "date", "manual"] }).notNull(),
  dueDate: date("due_date"),
  invoiceId: uuid("invoice_id"),
  /** What was put on its invoice, so that a later price change only moves the rest. */
  invoicedCents: integer("invoiced_cents"),
  sortOrder: smallint("sort_order").notNull().default(0),
});

export const applicationStatus = pgEnum("application_status", [
  "researching",
  "preparing",
  "submitted",
  "offer",
  "accepted",
  "rejected",
  "waitlist",
]);
export const applicationPortal = pgEnum("application_portal", [
  "studielink",
  "university_portal",
  "other",
]);

/** University applications inside Studex projects (5.3). */
export const applications = pgTable(
  "applications",
  {
    id: id(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    studentContactId: uuid("student_contact_id")
      .notNull()
      .references(() => contacts.id),
    university: text("university").notNull(),
    programme: text("programme").notNull(),
    country: text("country").notNull().default("NL"),
    /** e.g. "2027-09" (September 2027 intake). */
    intake: text("intake"),
    numerusFixus: boolean("numerus_fixus").notNull().default(false),
    selectionDate: date("selection_date"),
    portal: applicationPortal("portal").notNull().default("studielink"),
    status: applicationStatus("status").notNull().default("researching"),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [index("applications_project_idx").on(t.projectId)],
);

export const applicationDeadlines = pgTable(
  "application_deadlines",
  {
    id: id(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    kind: text("kind", {
      enum: ["application", "documents", "selection", "decision", "enrolment", "other"],
    })
      .notNull()
      .default("application"),
    dueDate: date("due_date").notNull(),
    dueTime: text("due_time"),
    doneAt: timestamp("done_at", { withTimezone: true }),
  },
  (t) => [index("application_deadlines_due_idx").on(t.dueDate)],
);

export const documentStatus = pgEnum("document_status", ["missing", "received", "approved"]);
export const documentType = pgEnum("document_type", [
  "passport",
  "id_card",
  "diploma",
  "transcript",
  "motivation_letter",
  "cv",
  "language_certificate",
  "reference_letter",
  "portfolio",
  "other",
]);

/** Document checklist per student (optionally per project). */
export const studentDocuments = pgTable(
  "student_documents",
  {
    id: id(),
    contactId: uuid("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    type: documentType("type").notNull(),
    label: text("label"),
    status: documentStatus("status").notNull().default("missing"),
    expiresOn: date("expires_on"),
    currentFileId: uuid("current_file_id"),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("student_documents_expiry_idx").on(t.expiresOn)],
);
