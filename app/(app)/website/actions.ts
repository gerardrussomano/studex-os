"use server";

import { action } from "@/lib/action";
import { deleteGuideRequest } from "@/lib/guides/service";
import { idInput } from "@/lib/validation/fields";

export const deleteGuideRequestAction = action(idInput, async ({ id }) => {
  await deleteGuideRequest(id);
  return { message: "website.removed" };
});
