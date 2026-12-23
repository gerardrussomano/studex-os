export const TEMPLATE_KEYS = [
  "quote_sent",
  "invoice_sent",
  "credit_note_sent",
  "overdue_first",
  "overdue_second",
  "overdue_final",
] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

const common = ["name", "number", "tradeName", "total"] as const;
/** What can stand between braces in each text. */
export const TEMPLATE_VALUES: Record<TemplateKey, readonly string[]> = {
  quote_sent: [...common, "validUntil"],
  invoice_sent: [...common, "dueDate"],
  credit_note_sent: common,
  overdue_first: [...common, "open", "dueDate"],
  overdue_second: [...common, "open", "dueDate"],
  overdue_final: [...common, "open", "dueDate"],
};
