import {
  check,
  date,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAt, docLocale, id, updatedAt } from "./_shared";
import { users } from "./auth";
import { tradeNames } from "./company";

export const termsStatus = pgEnum("terms_status", ["draft", "active", "archived"]);

/**
 * General conditions per trade name, language and version. Once a customer was
 * sent one (`first_sent_at`), a trigger (migration 0018) only lets its status change.
 */
export const termsVersions = pgTable(
  "terms_versions",
  {
    id: id(),
    tradeNameId: uuid("trade_name_id")
      .notNull()
      .references(() => tradeNames.id),
    language: docLocale("language").notNull(),
    version: integer("version").notNull(),
    versionDate: date("version_date").notNull(),
    status: termsStatus("status").notNull().default("draft"),
    body: text("body").notNull(),
    withdrawalForm: text("withdrawal_form").notNull(),
    firstSentAt: timestamp("first_sent_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("terms_versions_unique").on(t.tradeNameId, t.language, t.version),
    uniqueIndex("terms_one_active")
      .on(t.tradeNameId, t.language)
      .where(sql`${t.status} = 'active'`),
    check("terms_version_positive", sql`${t.version} > 0`),
  ],
);
