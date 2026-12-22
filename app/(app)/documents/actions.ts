"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { contractSchema, contractTemplateSchema } from "@/lib/contracts/schemas";
import { createContract, saveContractTemplate } from "@/lib/contracts/service";
import { fileSchema, folderSchema } from "@/lib/documents/schemas";
import { deleteFolder, parsePlace, saveFolder, updateFile } from "@/lib/documents/service";
import { removeFile } from "@/lib/files/service";
import { idInput } from "@/lib/validation/fields";

export const removeFileAction = action(idInput, async ({ id }) => {
  await removeFile(id);
  return { message: "files.removed" };
});
/** The same from the file's own page, which is gone afterwards. */
export const removeAndLeaveAction = action(
  z.object({ id: z.string().uuid(), back: z.string().regex(/^\/documents(\?[\w=&:%-]*)?$/) }),
  async ({ id, back }) => {
    await removeFile(id);
    return { redirectTo: back, message: "files.removed" };
  },
);
export const updateFileAction = action(fileSchema, async (v) => {
  await updateFile(v);
});
export const saveFolderAction = action(folderSchema, async ({ place, ...v }, user) => {
  await saveFolder({ ...v, place: parsePlace(place)! }, user.id);
});
export const deleteFolderAction = action(
  z.object({ id: z.string().uuid(), back: z.string().regex(/^\/documents\?[\w=&:%-]*$/) }),
  async ({ id, back }) => {
    await deleteFolder(id);
    return { redirectTo: back, message: "common.deleted" };
  },
);

export const saveContractTemplateAction = action(contractTemplateSchema, async (v, user) => {
  await saveContractTemplate(v, user.id);
  return { redirectTo: "/documents/templates" };
});
export const createContractAction = action(contractSchema, async (v, user) => ({
  redirectTo: `/documents/files/${await createContract(v, user.id)}`,
  message: "contracts.created",
}));
