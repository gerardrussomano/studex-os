import { z } from "zod";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { bool, optUuid, reqText, reqUuid } from "@/lib/validation/fields";
import { unknownFields } from "./text";

export const contractTemplateSchema = z.object({
  id: optUuid,
  name: reqText(120),
  tradeNameId: optUuid,
  language: z.enum(DOC_LOCALES),
  body: reqText(60_000).refine((b) => !unknownFields(b).length, "contracts.errors.unknownField"),
  active: bool,
});
export type ContractTemplateValues = z.output<typeof contractTemplateSchema>;

export const contractSchema = z.object({
  projectId: reqUuid,
  templateId: reqUuid,
  title: reqText(150),
  // Whatever is still in {{…}} would be printed as it is.
  text: reqText(60_000).refine((b) => !/\{\{|\}\}/.test(b), "contracts.errors.openField"),
});
export type ContractValues = z.output<typeof contractSchema>;
