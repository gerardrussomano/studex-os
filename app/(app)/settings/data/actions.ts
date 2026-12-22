"use server";

import { action } from "@/lib/action";
import { anonymiseContact } from "@/lib/privacy/anonymise";
import { idInput } from "@/lib/validation/fields";

export const anonymiseAction = action(idInput, async ({ id }, user) => {
  await anonymiseContact(id, user.id);
  return { message: "privacy.done" };
});
