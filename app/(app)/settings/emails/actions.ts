"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { saveTemplateText, TEMPLATE_KEYS } from "@/lib/email/templates";
import { optUuid, reqText } from "@/lib/validation/fields";

const which = {
  key: z.enum(TEMPLATE_KEYS),
  language: z.enum(DOC_LOCALES),
  tradeNameId: optUuid,
};
export const saveTemplateAction = action(
  z.object({ ...which, subject: reqText(200), body: reqText(5000) }),
  async (v, user) => {
    await saveTemplateText(v, user.id);
  },
);
export const resetTemplateAction = action(z.object(which), async (v, user) => {
  await saveTemplateText({ ...v, reset: true }, user.id);
});
