import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAt, deletedAt, id, updatedAt } from "./_shared";
import { users } from "./auth";
import { contacts, organisations } from "./crm";
import { projects } from "./projects";
import { tasks } from "./tasks";

export const timeActivity = pgEnum("time_activity", [
  "client_work",
  "sales",
  "marketing",
  "admin",
  "training",
  "travel",
]);

export const timeEntries = pgTable(
  "time_entries",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    date: date("date").notNull(),
    startAt: timestamp("start_at", { withTimezone: true }),
    endAt: timestamp("end_at", { withTimezone: true }),
    durationMinutes: integer("duration_minutes").notNull(),
    projectId: uuid("project_id").references(() => projects.id),
    contactId: uuid("contact_id").references(() => contacts.id),
    organisationId: uuid("organisation_id").references(() => organisations.id),
    taskId: uuid("task_id").references(() => tasks.id),
    activity: timeActivity("activity").notNull().default("client_work"),
    billable: boolean("billable").notNull().default(false),
    rateCents: integer("rate_cents"),
    notes: text("notes"),
    /** Set when the hours were invoiced ("Facturar horas pendientes"). */
    invoiceLineId: uuid("invoice_line_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index("time_entries_user_date_idx").on(t.userId, t.date),
    index("time_entries_project_idx").on(t.projectId),
    check("time_entries_duration_positive", sql`${t.durationMinutes} > 0`),
  ],
);

/** One running timer per user, stored server-side so it persists across devices. */
export const runningTimers = pgTable("running_timers", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  projectId: uuid("project_id").references(() => projects.id),
  taskId: uuid("task_id").references(() => tasks.id),
  activity: timeActivity("activity").notNull().default("client_work"),
  billable: boolean("billable").notNull().default(false),
  notes: text("notes"),
});
