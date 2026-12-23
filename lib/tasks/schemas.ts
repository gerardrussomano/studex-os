import { z } from "zod";
import {
  optDate,
  optText,
  optTime,
  optUuid,
  reqText,
  reqUuid,
  tagList,
} from "@/lib/validation/fields";
import { TASK_PRIORITIES, TASK_STATUSES } from "./constants";
import { RECURRENCES } from "./recurrence";

export const taskSchema = z
  .object({
    id: optUuid,
    title: reqText(300),
    description: optText(20000),
    projectId: optUuid,
    contactId: optUuid,
    organisationId: optUuid,
    assigneeId: reqUuid,
    dueDate: optDate,
    dueTime: optTime,
    priority: z.enum(TASK_PRIORITIES).default("normal"),
    status: z.enum(TASK_STATUSES).default("todo"),
    recurrence: z.preprocess((v) => (v ? v : null), z.enum(RECURRENCES).nullable()),
    labels: tagList,
  })
  .refine((v) => !v.recurrence || v.dueDate, {
    path: ["dueDate"],
    message: "tasks.errors.recurringNeedsDate",
  })
  .refine((v) => !v.dueTime || v.dueDate, {
    path: ["dueDate"],
    message: "tasks.errors.timeNeedsDate",
  });
export type TaskValues = z.output<typeof taskSchema>;
export const quickTaskSchema = z.object({
  title: reqText(300),
  assigneeId: reqUuid,
  dueDate: optDate,
  projectId: optUuid,
});
