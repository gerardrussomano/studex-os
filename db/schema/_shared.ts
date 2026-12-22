import { pgEnum, timestamp, uuid } from "drizzle-orm/pg-core";

export const id = () => uuid("id").primaryKey().defaultRandom();
export const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
export const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/** Soft delete marker. Rows with deleted_at set are hidden everywhere but kept. */
export const deletedAt = () => timestamp("deleted_at", { withTimezone: true });

export const uiLocale = pgEnum("ui_locale", ["es", "ca", "en"]);
/** Language of documents and customer emails. */
export const docLocale = pgEnum("doc_locale", ["es", "ca", "en", "nl"]);
export const legalForm = pgEnum("legal_form", ["eenmanszaak", "vof"]);
export const brandKey = pgEnum("brand_key", ["studex", "faro"]);
/**
 * VAT treatment of a line. `standard_21`, `reduced_9`, `zero` carry a rate;
 * `exempt` and `reverse_charge_eu` need a note on the invoice.
 */
export const vatCode = pgEnum("vat_code", [
  "standard_21",
  "reduced_9",
  "zero",
  "exempt",
  "reverse_charge_eu",
]);
export const paymentMethod = pgEnum("payment_method", [
  "bank_transfer",
  "card",
  "cash",
  "ideal",
  "sepa_direct_debit",
  "paypal",
  "bizum",
  "other",
]);
