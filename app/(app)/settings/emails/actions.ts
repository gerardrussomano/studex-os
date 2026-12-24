"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { createOwnTemplate, deleteOwnTemplate, renameOwnTemplate } from "@/lib/email/own-templates";
import { type AnyKey, isAnyKey } from "@/lib/email/template-keys";
import { saveTemplateText } from "@/lib/email/templates";
import { idInput, optUuid, reqText } from "@/lib/validation/fields";

const which = {
  key: z.custom<AnyKey>((k) => typeof k === "string" && isAnyKey(k), "common.invalidField"),
  language: z.enum(DOC_LOCALES),
  tradeNameId: optUuid,
};
const text = { subject: reqText(200), body: reqText(5000) };
export const saveTemplateAction = action(z.object({ ...which, ...text }), async (v, user) => {
  await saveTemplateText(v, user.id);
});
export const resetTemplateAction = action(z.object(which), async (v, user) => {
  await saveTemplateText({ ...v, reset: true }, user.id);
});

const name = reqText(80);
export const createOwnTemplateAction = action(
  z.object({ name, language: which.language, ...text }),
  async (v, user) => {
    const key = await createOwnTemplate(v, user.id);
    return {
      redirectTo: `/settings/emails?text=${key}&lang=${v.language}`,
      message: "emailTexts.created",
    };
  },
);
export const renameOwnTemplateAction = action(idInput.extend({ name }), async (v, user) => {
  await renameOwnTemplate(v.id, v.name, user.id);
});
export const deleteOwnTemplateAction = action(idInput, async (v, user) => {
  await deleteOwnTemplate(v.id, user.id);
  return { redirectTo: "/settings/emails", message: "common.deleted" };
});
