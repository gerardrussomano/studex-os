"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { ASSISTANT_KINDS } from "@/lib/assistants/constants";
import { addAssistant, createKey, removeAssistant, setCanWrite } from "@/lib/assistants/service";
import { db } from "@/lib/db";
import { bool, idInput, reqText, reqUuid } from "@/lib/validation/fields";

export const addAssistantAction = action(
  z.object({ kind: z.enum(ASSISTANT_KINDS), name: reqText(40), canWrite: bool }),
  async (v, user) => {
    await db.transaction((tx) => addAssistant(tx, v, user.id));
  },
);
export const setCanWriteAction = action(
  z.object({ id: reqUuid, canWrite: z.boolean() }),
  async (v, user) => {
    await setCanWrite(v.id, v.canWrite, user.id);
  },
);
export const createKeyAction = action(idInput, async ({ id }, user) => ({
  data: { key: await createKey(id, user.id) },
}));
export const removeAssistantAction = action(idInput, async ({ id }, user) => {
  await removeAssistant(id, user.id);
  return { message: "assistants.removed" };
});
