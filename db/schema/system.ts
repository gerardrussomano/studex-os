import {
  bigserial,
  boolean,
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
import { createdAt, docLocale, id, updatedAt } from "./_shared";
import { users } from "./auth";
import { tradeNames } from "./company";
import { files } from "./files";
import { projects } from "./projects";

export const auditAction = pgEnum("audit_action", [
  "create",
  "update",
  "delete",
  "archive",
  "restore",
  "issue",
  "anonymise",
  "export",
]);

/**
 * Audit log: who, when, before/after for invoices, expenses, payments,
 * customers and settings (and anything else that calls lib/audit).
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: uuid("user_id").references(() => users.id),
    action: auditAction("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    before: jsonb("before"),
    after: jsonb("after"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_log_entity_idx").on(t.entityType, t.entityId, t.at)],
);

/** Idempotent cron jobs: one row per job + run key (e.g. "daily-digest:2027-01-12:<user>"). */
export const cronRuns = pgTable("cron_runs", {
  runKey: text("run_key").primaryKey(),
  job: text("job").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: text("status", { enum: ["running", "ok", "error"] })
    .notNull()
    .default("running"),
  error: text("error"),
});

/** Fixed-window rate limiting for auth and public links. */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

export const emailLog = pgTable(
  "email_log",
  {
    id: id(),
    to: text("to").notNull(),
    cc: text("cc"),
    subject: text("subject").notNull(),
    templateKey: text("template_key"),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    providerMessageId: text("provider_message_id"),
    status: text("status", { enum: ["queued", "sent", "failed"] })
      .notNull()
      .default("queued"),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("email_log_entity_idx").on(t.entityType, t.entityId)],
);

/** Contract templates with merge fields ({{contact.firstName}}…) → PDF. */
export const contractTemplates = pgTable("contract_templates", {
  id: id(),
  tradeNameId: uuid("trade_name_id").references(() => tradeNames.id),
  name: text("name").notNull(),
  language: docLocale("language").notNull().default("es"),
  body: text("body").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** A generated contract stored in a project. The signature_* columns are the e-signing hook. */
export const generatedDocuments = pgTable("generated_documents", {
  id: id(),
  templateId: uuid("template_id").references(() => contractTemplates.id),
  projectId: uuid("project_id").references(() => projects.id),
  fileId: uuid("file_id")
    .notNull()
    .references(() => files.id),
  mergeData: jsonb("merge_data"),
  signatureStatus: text("signature_status", { enum: ["none", "pending", "signed", "declined"] })
    .notNull()
    .default("none"),
  signatureProvider: text("signature_provider"),
  signatureRef: text("signature_ref"),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
});
