"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { ASSISTANT_KINDS } from "@/lib/assistants/constants";
import { addAssistant, createKey, removeAssistant, setCanWrite } from "@/lib/assistants/service";
import { db } from "@/lib/db";
import { connectTask, disconnectTask } from "@/lib/office/claude-task";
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

/** Only the task's id is kept from the address, so the ERP never calls another one. */
const TASK = /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/(trig_\w{8,64})\/fire$/;
export const connectTaskAction = action(
  z.object({
    address: reqText(300)
      .regex(TASK, "office.connect.badAddress")
      .transform((v) => TASK.exec(v)![1]),
    token: reqText(400).regex(/^sk-ant-oat01-[\w-]{16,}$/, "office.connect.badToken"),
  }),
  async ({ address, token }, user) => {
    await connectTask({ taskId: address, token }, user.id);
    return { message: "office.connect.done" };
  },
);
export const disconnectTaskAction = action(z.object({}), async (_, user) => {
  await disconnectTask(user.id);
  return { message: "office.connect.undone" };
});
