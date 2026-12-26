"use server";

import { action } from "@/lib/action";
import {
  activateTerms,
  archiveTerms,
  deleteTerms,
  saveTerms,
  termsSchema,
} from "@/lib/terms/service";
import { idInput } from "@/lib/validation/fields";

export const saveTermsAction = action(termsSchema, async (v, user) => ({
  redirectTo: `/settings/terms?version=${await saveTerms(v, user.id)}`,
}));
export const activateTermsAction = action(idInput, async ({ id }, user) => {
  await activateTerms(id, user.id);
});
export const archiveTermsAction = action(idInput, async ({ id }, user) => {
  await archiveTerms(id, user.id);
});
export const deleteTermsAction = action(idInput, async ({ id }, user) => {
  await deleteTerms(id, user.id);
  return { redirectTo: "/settings/terms", message: "common.deleted" };
});
