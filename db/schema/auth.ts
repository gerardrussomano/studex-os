import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, uiLocale, updatedAt } from "./_shared";

/**
 * The two co-founders. Rows are created on first sign-in, but only for the
 * addresses listed in ALLOWED_EMAILS. There are no roles: both are owners.
 */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name"),
  email: text("email").notNull().unique(),
  emailVerified: timestamp("email_verified", { withTimezone: true, mode: "date" }),
  image: text("image"),
  locale: uiLocale("locale").notNull().default("es"),
  /** Short label used in "mine / other / both" filters and on avatars. */
  initials: text("initials"),
  /** Single-key shortcuts (N = quick add). Can be switched off (WCAG 2.1.4). */
  keyboardShortcuts: boolean("keyboard_shortcuts").notNull().default(true),
  /** Yearly hours target (urencriterium). Null = use the company setting. */
  hoursTargetOverride: integer("hours_target_override"),
  /** Per-user notification switches, e.g. { "task.delegated": { email: true, inApp: true } } */
  notificationPrefs:
    jsonb("notification_prefs").$type<Record<string, { email: boolean; inApp: boolean }>>(),
  /** Partner in the vof (files their own income-tax return). */
  isPartner: boolean("is_partner").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const accounts = pgTable(
  "accounts",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (t) => [primaryKey({ columns: [t.provider, t.providerAccountId] })],
);

export const sessions = pgTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: timestamp("expires", { withTimezone: true, mode: "date" }).notNull(),
});

export const verificationTokens = pgTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: timestamp("expires", { withTimezone: true, mode: "date" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);
