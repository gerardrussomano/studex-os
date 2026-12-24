import { boolean, index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { createdAt, docLocale, id, updatedAt } from "./_shared";
import { users } from "./auth";
import { tradeNames } from "./company";
import { contacts, organisations } from "./crm";

/** Email templates the founders add themselves; their texts are in `email_templates` as "own:<id>". */
export const messageTemplates = pgTable("message_templates", {
  id: id(),
  name: text("name").notNull(),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** The one shared Google calendar (a single row, id 1). */
export const googleCalendar = pgTable("google_calendar", {
  id: integer("id").primaryKey().default(1),
  /** The account it belongs to: the only one that can let customers into a call. */
  email: text("email").notNull(),
  /** Encrypted (lib/crypto). Null = disconnected. */
  refreshToken: text("refresh_token"),
  calendarId: text("calendar_id").notNull(),
  /** Whether this account can add Google Meet to an event. */
  meet: boolean("meet").notNull().default(true),
  connectedBy: uuid("connected_by").references(() => users.id),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
  /** Google refused the access since then: connect again. */
  brokenAt: timestamp("broken_at", { withTimezone: true }),
});

/**
 * Calls with a customer. The row is written before Google hears about it and
 * names the event itself, so nothing that is left half done gets lost.
 */
export const calls = pgTable(
  "calls",
  {
    id: id(),
    contactId: uuid("contact_id").references(() => contacts.id, { onDelete: "cascade" }),
    organisationId: uuid("organisation_id").references(() => organisations.id, {
      onDelete: "cascade",
    }),
    tradeNameId: uuid("trade_name_id")
      .notNull()
      .references(() => tradeNames.id),
    /** The founder who takes it. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    language: docLocale("language").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    toEmail: text("to_email"),
    ccEmail: text("cc_email"),
    meetUrl: text("meet_url"),
    /** pending = being booked, the customer hasn't heard yet; erased = only the event is left to remove. */
    status: text("status", { enum: ["pending", "booked", "cancelled", "erased"] })
      .notNull()
      .default("pending"),
    googleCalendarId: text("google_calendar_id").notNull(),
    googleEventId: text("google_event_id").notNull(),
    /** What Google still has to be told; the hourly run does it. */
    googleTodo: text("google_todo", { enum: ["update", "remove"] }),
    /** Somebody is moving or cancelling it right now. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    /** Goes up with each change, so the customer's calendar replaces the older version. */
    sequence: integer("sequence").notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (t) => [
    index("calls_contact_idx").on(t.contactId, t.startsAt),
    index("calls_org_idx").on(t.organisationId, t.startsAt),
    index("calls_starts_idx").on(t.startsAt),
  ],
);
