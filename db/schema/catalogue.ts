import { boolean, integer, jsonb, pgEnum, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, deletedAt, id, updatedAt, vatCode } from "./_shared";
import { type LocalizedText, tradeNames } from "./company";

export const serviceUnit = pgEnum("service_unit", ["fixed", "hour", "month"]);
export const serviceKind = pgEnum("service_kind", ["plan", "addon", "service"]);

/** Services catalogue (5.9). The free first call is a 0 € service (is_free_call). */
export const services = pgTable("services", {
  id: id(),
  tradeNameId: uuid("trade_name_id")
    .notNull()
    .references(() => tradeNames.id),
  kind: serviceKind("kind").notNull().default("service"),
  code: text("code").unique(),
  name: jsonb("name").$type<LocalizedText>().notNull(),
  description: jsonb("description").$type<LocalizedText>().notNull().default({}),
  priceCents: integer("price_cents").notNull().default(0),
  /** The price is what a private person pays in the end, VAT included. */
  priceIncludesVat: boolean("price_includes_vat").notNull().default(false),
  /** What it covers and what it doesn't, one item per line. */
  includes: jsonb("includes").$type<LocalizedText>().notNull().default({}),
  excludes: jsonb("excludes").$type<LocalizedText>().notNull().default({}),
  vatCode: vatCode("vat_code").notNull().default("standard_21"),
  unit: serviceUnit("unit").notNull().default("fixed"),
  isFreeCall: boolean("is_free_call").notNull().default(false),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
});
