export const BANK_FORMATS = ["ing", "rabobank", "abn_amro", "bunq", "revolut", "generic"] as const;
export type BankFormat = (typeof BANK_FORMATS)[number];
/** Header names of the generic importer: one signed amount, an
 * amount with a debit/credit column, or separate debit and credit. */
export const MAPPING_FIELDS = [
  "date",
  "amount",
  "direction",
  "debit",
  "credit",
  "name",
  "iban",
  "description",
  "reference",
] as const;
export type GenericMapping = Partial<Record<(typeof MAPPING_FIELDS)[number], string>>;
