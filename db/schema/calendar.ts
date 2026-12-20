import {
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, updatedAt } from "./_shared";
import { users } from "./auth";

export const calendarLayer = pgEnum("calendar_layer", [
  "tasks",
  "reminders",
  "student",
  "finance",
  "tax",
]);
export const reminderStatus = pgEnum("reminder_status", [
  "pending",
  "sent",
  "snoozed",
  "done",
  "cancelled",
]);

/**
 * Reminders: manual or generated (tax, student, finance). user_id null = both.
 * `entity_*` links the reminder to anything (task, contact, invoice, tax event…).
 */
export const reminders = pgTable(
  "reminders",
  {
    id: id(),
    title: text("title").notNull(),
    notes: text("notes"),
    remindAt: timestamp("remind_at", { withTimezone: true }).notNull(),
    userId: uuid("user_id").references(() => users.id),
    layer: calendarLayer("layer").notNull().default("reminders"),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    href: text("href"),
    /** Idempotency key for generated reminders, e.g. "tax:vat_return:2027-Q1:21". */
    sourceKey: text("source_key").unique(),
    status: reminderStatus("status").notNull().default("pending"),
    snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneBy: uuid("done_by").references(() => users.id),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("reminders_due_idx").on(t.status, t.remindAt)],
);

/**
 * Tax & official deadlines, generated from tax_rules + settings by
 * lib/tax-calendar. Persisted so reminders, links and "done" survive.
 */
export const taxEvents = pgTable(
  "tax_events",
  {
    id: id(),
    ruleCode: text("rule_code").notNull(),
    /** e.g. "2027-Q1", "2027-03", "2027". */
    periodKey: text("period_key").notNull(),
    /** Per partner for income tax in a vof; null = company-wide. */
    userId: uuid("user_id").references(() => users.id),
    title: text("title").notNull(),
    /** Real legal date (shown). */
    dueDate: date("due_date").notNull(),
    /** Previous working day if due_date is a weekend/holiday (reminders use this). */
    effectiveDate: date("effective_date").notNull(),
    isOfficial: text("is_official", { enum: ["official", "internal"] }).notNull(),
    href: text("href"),
    meta: jsonb("meta"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneBy: uuid("done_by").references(() => users.id),
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("tax_events_unique").on(t.ruleCode, t.periodKey, t.userId).nullsNotDistinct(),
    index("tax_events_due_idx").on(t.dueDate),
  ],
);

/** Secret iCal feed per user. Only a SHA-256 of the token is stored. */
export const calendarFeeds = pgTable("calendar_feeds", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  layers: jsonb("layers").$type<string[]>().notNull(),
  createdAt: createdAt(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  lastAccessedAt: timestamp("last_accessed_at", { withTimezone: true }),
});
