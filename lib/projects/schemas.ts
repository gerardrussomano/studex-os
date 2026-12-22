import { z } from "zod";
import {
  bool,
  optDate,
  optMoneyPositive,
  optNumber,
  optText,
  optTime,
  optUuid,
  reqDate,
  reqInt,
  reqText,
  reqUuid,
} from "@/lib/validation/fields";
import {
  APPLICATION_STATUSES,
  ASSIGN_TO,
  DEADLINE_KINDS,
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  PORTALS,
  PROJECT_STATUSES,
  TEMPLATE_ANCHORS,
} from "./constants";

/** Customers in selects are "contact:<id>" or "organisation:<id>". */
export const customerRef = z
  .string({ error: "common.required" })
  .regex(/^(contact|organisation):[0-9a-f-]{36}$/, "common.required")
  .transform((v) => {
    const [kind, id] = v.split(":");
    return kind === "contact"
      ? { customerContactId: id, customerOrganisationId: null }
      : { customerContactId: null, customerOrganisationId: id };
  });

export const projectSchema = z
  .object({
    id: optUuid,
    name: reqText(),
    customer: customerRef,
    tradeNameId: reqUuid,
    serviceId: optUuid,
    templateId: optUuid,
    status: z.enum(PROJECT_STATUSES),
    startDate: optDate,
    endDate: optDate,
    ownerUserId: reqUuid,
    pricingType: z.enum(["fixed", "hourly"]),
    fixedPriceCents: optMoneyPositive,
    hourlyRateCents: optMoneyPositive,
  })
  .refine((v) => !v.startDate || !v.endDate || v.startDate <= v.endDate, {
    path: ["endDate"],
    message: "validation.endBeforeStart",
  });
export type ProjectValues = z.output<typeof projectSchema>;

export const applicationSchema = z.object({
  id: optUuid,
  projectId: reqUuid,
  university: reqText(),
  programme: reqText(),
  country: reqText(60),
  intake: optText(20),
  numerusFixus: bool,
  selectionDate: optDate,
  portal: z.enum(PORTALS),
  status: z.enum(APPLICATION_STATUSES),
  notes: optText(5000),
  deadlines: z
    .array(
      z.object({
        id: optUuid,
        label: optText(120),
        kind: z.enum(DEADLINE_KINDS),
        dueDate: reqDate,
        dueTime: optTime,
      }),
    )
    .max(20)
    .default([]),
});
export type ApplicationValues = z.output<typeof applicationSchema>;

export const documentItemSchema = z.object({
  id: optUuid,
  contactId: reqUuid,
  projectId: optUuid,
  type: z.enum(DOCUMENT_TYPES),
  label: optText(120),
  status: z.enum(DOCUMENT_STATUSES),
  expiresOn: optDate,
  notes: optText(2000),
});

export const templateSchema = z.object({
  id: optUuid,
  name: reqText(),
  tradeNameId: reqUuid,
  serviceId: optUuid,
  description: optText(2000),
  active: bool,
  items: z
    .array(
      z.object({
        id: optUuid,
        type: z.enum(["task", "reminder"]),
        title: reqText(),
        anchor: z.enum(TEMPLATE_ANCHORS),
        offsetDays: reqInt(-1000, 1000),
        assignTo: z.enum(ASSIGN_TO),
        priority: z.enum(["low", "normal", "high", "urgent"]),
        description: optText(2000),
      }),
    )
    .max(100)
    .default([]),
});
export type TemplateValues = z.output<typeof templateSchema>;

export const instalmentsSchema = z.object({
  projectId: reqUuid,
  instalments: z
    .array(
      z
        .object({
          id: optUuid,
          label: reqText(120),
          percent: optNumber(100),
          amountCents: optMoneyPositive,
          trigger: z.enum(["start", "admission", "date", "manual"]),
          dueDate: optDate,
        })
        .refine((v) => (v.percent === null) !== (v.amountCents === null), {
          path: ["percent"],
          message: "projects.errors.percentOrAmount",
        })
        .refine((v) => v.trigger !== "date" || v.dueDate, {
          path: ["dueDate"],
          message: "common.required",
        }),
    )
    .max(24)
    .default([]),
});
