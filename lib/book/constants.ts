export const PAYMENT_METHODS = [
  "bank_transfer",
  "card",
  "cash",
  "ideal",
  "sepa_direct_debit",
  "paypal",
  "bizum",
  "other",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
