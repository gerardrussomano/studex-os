"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { TASK_STATUSES } from "@/lib/tasks/constants";
import { quickTaskSchema, taskSchema } from "@/lib/tasks/schemas";
import {
  addChecklistItem,
  addComment,
  deleteComment,
  deleteTask,
  reassignTask,
  removeChecklistItem,
  saveTask,
  setChecklistItem,
  setTaskStatus,
} from "@/lib/tasks/service";
import { idInput, reqText, reqUuid } from "@/lib/validation/fields";

export const saveTaskAction = action(taskSchema, async (v, user) => ({
  redirectTo: `/tasks/${await saveTask(v, user.id)}`,
}));
export const quickTaskAction = action(quickTaskSchema, async (v, user) => {
  await saveTask(taskSchema.parse(v), user.id);
  return { message: "tasks.created" };
});
export const setTaskStatusAction = action(
  z.object({ id: reqUuid, status: z.enum(TASK_STATUSES) }),
  async (v, user) => {
    await setTaskStatus(v.id, v.status, user.id);
  },
);
export const reassignTaskAction = action(
  z.object({ id: reqUuid, assigneeId: reqUuid }),
  async (v, user) => {
    await reassignTask(v.id, v.assigneeId, user.id);
  },
);
export const deleteTaskAction = action(idInput, async ({ id }) => {
  await deleteTask(id);
  return { redirectTo: "/tasks", message: "common.deleted" };
});
export const addCommentAction = action(
  z.object({ taskId: reqUuid, body: reqText(5000) }),
  async (v, user) => {
    await addComment(v.taskId, v.body, user.id);
    return { message: "tasks.commented" };
  },
);
export const deleteCommentAction = action(idInput, async ({ id }, user) => {
  await deleteComment(id, user.id);
  return { message: "common.deleted" };
});
export const addChecklistItemAction = action(
  z.object({ taskId: reqUuid, text: reqText(300) }),
  async (v) => {
    await addChecklistItem(v.taskId, v.text);
  },
);
export const setChecklistItemAction = action(
  z.object({ id: reqUuid, done: z.boolean() }),
  async (v) => {
    await setChecklistItem(v.id, v.done);
  },
);
export const removeChecklistItemAction = action(idInput, async ({ id }) => {
  await removeChecklistItem(id);
});
