import { z } from "zod";
import {
  bool,
  optDate,
  optEmail,
  optInt,
  optMoneyPositive,
  optText,
  optUrl,
  optUuid,
  reqText,
  tagList,
} from "@/lib/validation/fields";
import { CERT_TYPES, CONTACT_KINDS, DOC_LOCALES, LEAD_SOURCES, LEAD_STAGES } from "./constants";

const blankToNull = (v: unknown) => (v === "" || v === undefined ? null : v);

export const contactSchema = z
  .object({
    id: optUuid,
    kind: z.enum(CONTACT_KINDS),
    firstName: reqText(100),
    lastName: optText(150),
    email: optEmail,
    phone: optText(40),
    phoneIsWhatsapp: bool,
    addressLine1: optText(),
    addressLine2: optText(),
    postalCode: optText(20),
    city: optText(100),
    country: optText(60),
    dateOfBirth: optDate,
    nationality: optText(60),
    school: optText(),
    educationLevel: optText(),
    targetField: optText(),
    targetStartYear: optInt(2020, 2100),
    budgetCents: optMoneyPositive,
    source: z.preprocess(blankToNull, z.enum(LEAD_SOURCES).nullable()),
    sourceDetail: optText(),
    gdprConsentAt: optDate,
    preferredLanguage: z.enum(DOC_LOCALES),
    payerContactId: optUuid,
    payerOrganisationId: optUuid,
    organisationId: optUuid,
    tradeNameId: optUuid,
    ownerUserId: optUuid,
    isLead: bool,
    notes: optText(5000),
    tags: tagList,
    certificates: z
      .array(
        z.object({
          type: z.enum(CERT_TYPES),
          label: optText(80),
          score: optText(40),
          takenOn: optDate,
        }),
      )
      .max(10)
      .default([]),
  })
  .superRefine((v, ctx) => {
    if (v.payerContactId && v.payerOrganisationId)
      ctx.addIssue({
        code: "custom",
        path: ["payerOrganisationId"],
        message: "crm.errors.onePayer",
      });
    if (v.id && v.payerContactId === v.id)
      ctx.addIssue({ code: "custom", path: ["payerContactId"], message: "crm.errors.ownPayer" });
  });
export type ContactValues = z.output<typeof contactSchema>;

export const organisationSchema = z.object({
  id: optUuid,
  name: reqText(),
  legalName: optText(),
  kvkNumber: optText(20),
  vatNumber: optText(20).transform((v) => v?.replace(/[\s.]/g, "").toUpperCase() ?? null),
  email: optEmail,
  phone: optText(40),
  website: optUrl,
  addressLine1: optText(),
  addressLine2: optText(),
  postalCode: optText(20),
  city: optText(100),
  country: optText(60),
  preferredLanguage: z.enum(DOC_LOCALES),
  tradeNameId: optUuid,
  ownerUserId: optUuid,
  notes: optText(5000),
  tags: tagList,
});
export type OrganisationValues = z.output<typeof organisationSchema>;

export const moveLeadSchema = z
  .object({ id: z.string().uuid(), stage: z.enum(LEAD_STAGES), reason: optText(300) })
  .refine((v) => v.stage !== "lost" || v.reason, {
    path: ["reason"],
    message: "crm.errors.lostReason",
  });

export const noteSchema = z.object({
  contactId: optUuid,
  organisationId: optUuid,
  projectId: optUuid,
  type: z.enum(["note", "call", "meeting", "email"]),
  title: reqText(200),
  body: optText(5000),
  occurredOn: optDate,
});
