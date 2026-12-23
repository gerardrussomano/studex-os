import { z } from "zod";
import {
  optMoneyPositive,
  optText,
  optTime,
  optUuid,
  reqDate,
  reqUuid,
} from "@/lib/validation/fields";
import { minutesBetweenTimes, parseDuration } from "./calc";
import { isUuid } from "@/lib/utils";
import { ACTIVITIES, BILLABLE } from "./constants";

const optDuration = z.preprocess(
  (v) => (typeof v === "string" && v.trim() ? v : null),
  z
    .string()
    .transform((v, ctx) => {
      const m = parseDuration(v);
      if (m === null) {
        ctx.addIssue({ code: "custom", message: "time.errors.duration" });
        return z.NEVER;
      }
      return m;
    })
    .nullable(),
);
export const isCustomerRef = (v: string) =>
  /^(contact|organisation):/.test(v) && isUuid(v.slice(v.indexOf(":") + 1));
/** "contact:<id>" or "organisation:<id>", as in the customer select; empty is fine. */
const optCustomer = z.preprocess(
  (v) => v || null,
  z.string().refine(isCustomerRef, "common.invalidField").nullable(),
);
export const splitCustomer = (ref: string | null) => {
  const [kind, id] = ref?.split(":") ?? [];
  return {
    contactId: kind === "contact" ? id : null,
    organisationId: kind === "organisation" ? id : null,
  };
};

const billable = z.preprocess(
  (v) => (v === true ? "yes" : v === false ? "no" : v || "auto"),
  z.enum(BILLABLE),
);
const work = {
  projectId: optUuid,
  taskId: optUuid,
  activity: z.enum(ACTIVITIES),
  billable,
  notes: optText(2000),
};
export const entrySchema = z
  .object({
    id: optUuid,
    userId: reqUuid,
    date: reqDate,
    duration: optDuration,
    startTime: optTime,
    endTime: optTime,
    customer: optCustomer,
    rateCents: optMoneyPositive,
    ...work,
  })
  .superRefine((v, ctx) => {
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (v.startTime && v.endTime) {
      if (v.endTime <= v.startTime) fail("endTime", "time.errors.endBeforeStart");
      else if (v.duration && v.duration !== minutesBetweenTimes(v.date, v.startTime, v.endTime))
        fail("duration", "time.errors.disagree");
    } else if (v.startTime) fail("endTime", "common.required");
    else if (v.endTime) fail("startTime", "common.required");
    else if (!v.duration) fail("duration", "time.errors.durationOrTimes");
  });
export type EntryValues = z.output<typeof entrySchema>;

export const timerSchema = z.object(work);
export type TimerValues = z.output<typeof timerSchema>;

export const cellSchema = z.object({
  userId: reqUuid,
  date: reqDate,
  projectId: optUuid,
  contactId: optUuid,
  organisationId: optUuid,
  activity: z.enum(ACTIVITIES),
  /** Empty clears the cell. */
  minutes: optDuration.transform((m) => m ?? 0),
});
export type CellValues = z.output<typeof cellSchema>;
