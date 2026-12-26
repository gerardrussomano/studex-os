import { isUuid } from "@/lib/utils";

export const DOCUMENT_KEYS = ["quote_sent", "invoice_sent", "credit_note_sent"] as const;
/** Sent by the app itself: the link to sign, the signed copy, the receipt of a withdrawal. */
export const CONTRACT_KEYS = ["contract_sign", "contract_signed", "withdrawal_receipt"] as const;
export const OVERDUE_KEYS = ["overdue_first", "overdue_second", "overdue_final"] as const;
/** Written by a person from the Send page. */
export const GENERAL_KEYS = [
  "call_followup",
  "missing_documents",
  "welcome",
  "deadline_reminder",
] as const;
export const CALL_KEYS = ["call_booked", "call_moved", "call_cancelled"] as const;
export const TEMPLATE_KEYS = [
  ...DOCUMENT_KEYS,
  ...CONTRACT_KEYS,
  ...OVERDUE_KEYS,
  ...CALL_KEYS,
  ...GENERAL_KEYS,
] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

/** A template the founders added: "own:" and its id. */
export type OwnKey = `own:${string}`;
export type AnyKey = TemplateKey | OwnKey;
export const ownKey = (id: string): OwnKey => `own:${id}`;
export const isOwnKey = (k: string): k is OwnKey => k.startsWith("own:") && isUuid(k.slice(4));
export const isAnyKey = (k: string): k is AnyKey =>
  (TEMPLATE_KEYS as readonly string[]).includes(k) || isOwnKey(k);

const common = ["name", "number", "tradeName", "total"] as const;
const call = ["name", "tradeName", "date", "time", "minutes", "person"] as const;
export const OWN_VALUES = ["name", "tradeName"] as const;
/** What the app fills in between braces, per text. */
export const TEMPLATE_VALUES: Record<TemplateKey, readonly string[]> = {
  quote_sent: [...common, "validUntil"],
  invoice_sent: [...common, "dueDate"],
  credit_note_sent: common,
  contract_sign: [...common, "validUntil"],
  contract_signed: [...common, "withdrawUntil"],
  withdrawal_receipt: ["name", "number", "tradeName", "received"],
  overdue_first: [...common, "open", "dueDate"],
  overdue_second: [...common, "open", "dueDate"],
  overdue_final: [...common, "open", "dueDate"],
  call_booked: call,
  call_moved: call,
  call_cancelled: call,
  call_followup: OWN_VALUES,
  missing_documents: OWN_VALUES,
  welcome: OWN_VALUES,
  deadline_reminder: OWN_VALUES,
};
/** Gaps of our own texts that the person writing fills in; nothing goes out while one is open. */
export const HAND_FILLED: Partial<Record<TemplateKey, readonly string[]>> = {
  call_followup: ["summary", "step"],
  missing_documents: ["documents", "deadline"],
  welcome: ["step"],
  deadline_reminder: ["step", "deadline"],
};
export const valuesOf = (k: AnyKey) => (isOwnKey(k) ? OWN_VALUES : TEMPLATE_VALUES[k]);
