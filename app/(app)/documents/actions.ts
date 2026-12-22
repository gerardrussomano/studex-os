"use server";

import { action } from "@/lib/action";
import { removeFile } from "@/lib/files/service";
import { idInput } from "@/lib/validation/fields";

export const removeFileAction = action(idInput, async ({ id }) => {
  await removeFile(id);
  return { message: "files.removed" };
});
