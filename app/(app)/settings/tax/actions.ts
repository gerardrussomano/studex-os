"use server";

import { z } from "zod";
import { action, type FormResult } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { syncReminders } from "@/lib/reminders/service";
import {
  assessmentSchema,
  generalFormSchema,
  overrideSchema,
  ruleBaseSchema,
  ruleFormSchemas,
  vatFormSchema,
} from "@/lib/settings/tax-forms";
import {
  deleteAssessment,
  deleteOverride,
  saveAssessment,
  saveGeneralSettings,
  saveOverride,
  saveTaxRule,
  saveVatSettings,
} from "@/lib/settings/tax-service";
import { idInput } from "@/lib/validation/fields";

// Every change here can move deadlines, so the calendar and reminders follow at once.
export const saveVatAction = action(vatFormSchema, async (v, user) => {
  await saveVatSettings(v, user.id);
  await syncReminders();
});
export const saveGeneralAction = action(generalFormSchema, async (v, user) => {
  await saveGeneralSettings(v, user.id);
  await syncReminders();
});
export async function saveRuleAction(input: unknown): Promise<FormResult> {
  const code = z.object({ code: z.string() }).safeParse(input).data?.code ?? "";
  if (!Object.hasOwn(ruleFormSchemas, code)) return { ok: false, formError: "common.notFound" };
  const form = ruleFormSchemas[code as keyof typeof ruleFormSchemas] as z.ZodType;
  return action(ruleBaseSchema, async (base, user) => {
    const parsed = form.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new UserError(issue.message, issue.path.join("."));
    }
    await saveTaxRule(
      code,
      { enabled: base.enabled, reminderOffsets: base.reminderOffsets, params: parsed.data },
      user.id,
    );
    await syncReminders();
  })(input);
}
export const saveOverrideAction = action(overrideSchema, async (v, user) => {
  await saveOverride(v, user.id);
  await syncReminders();
});
export const deleteOverrideAction = action(idInput, async ({ id }, user) => {
  await deleteOverride(id, user.id);
  await syncReminders();
  return { message: "common.deleted" };
});
export const saveAssessmentAction = action(assessmentSchema, async (v, user) => {
  await saveAssessment(v, user.id);
  await syncReminders();
});
export const deleteAssessmentAction = action(idInput, async ({ id }, user) => {
  await deleteAssessment(id, user.id);
  await syncReminders();
  return { message: "common.deleted" };
});
