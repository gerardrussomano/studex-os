import { z } from "zod";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { type AnyKey, isAnyKey } from "@/lib/email/template-keys";
import { isCustomerRef } from "@/lib/time/schemas";
import { bool, optEmail, reqText, reqUuid } from "@/lib/validation/fields";

/** The address, the text and who gets a copy: the same in every email from the Send page. */
export const mailFields = {
  to: optEmail.refine((v) => v !== null, "common.required").transform((v) => v!),
  subject: reqText(200),
  body: reqText(5000),
  copyPayer: bool,
};
export const customerField = z
  .string({ error: "common.required" })
  .refine(isCustomerRef, "common.required");

export const messageInput = z.object({
  customer: customerField,
  tradeNameId: reqUuid,
  language: z.enum(DOC_LOCALES),
  /** Empty: written from scratch. */
  template: z
    .custom<AnyKey | "">(
      (k) => k === "" || (typeof k === "string" && isAnyKey(k)),
      "common.invalidField",
    )
    .default(""),
  ...mailFields,
});
export type MessageValues = z.output<typeof messageInput>;
