import { z } from "zod";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { customerField, mailFields } from "@/lib/send/schemas";
import { reqDate, reqInt, reqTime, reqUuid } from "@/lib/validation/fields";

const when = { date: reqDate, time: reqTime, minutes: reqInt(5, 240) };
export const bookInput = z.object({
  customer: customerField,
  tradeNameId: reqUuid,
  language: z.enum(DOC_LOCALES),
  /** The founder who takes it. */
  userId: reqUuid,
  ...when,
  ...mailFields,
});
export const moveInput = z.object({ id: reqUuid, ...when, ...mailFields });
export const cancelInput = z.object({ id: reqUuid, ...mailFields });
export type BookValues = z.output<typeof bookInput>;
export type MoveValues = z.output<typeof moveInput>;
export type CancelValues = z.output<typeof cancelInput>;
