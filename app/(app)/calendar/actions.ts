"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { regenerateFeed, revokeFeed, setFeedLayers } from "@/lib/calendar/feeds";
import { LAYERS } from "@/lib/calendar/layers";
import { projectOfApplication } from "@/lib/projects/service";
import {
  completeReminder,
  deleteReminder,
  reopenReminder,
  saveReminder,
  setTaxEventDone,
  snoozeReminder,
} from "@/lib/reminders/service";
import {
  idInput,
  optText,
  optUuid,
  reqDate,
  reqInt,
  reqText,
  reqTime,
  reqUuid,
} from "@/lib/validation/fields";

const reminderSchema = z.object({
  id: optUuid,
  title: reqText(300),
  notes: optText(2000),
  date: reqDate,
  time: reqTime,
  /** "" = both. */
  userId: optUuid,
  entityType: z.enum(["contact", "organisation", "project", "task", "application"]).nullish(),
  entityId: optUuid,
});
const HREF = {
  contact: "/contacts/",
  organisation: "/contacts/organisations/",
  project: "/projects/",
  task: "/tasks/",
};
async function hrefOf(type: z.output<typeof reminderSchema>["entityType"], id: string | null) {
  if (!type || !id) return null;
  if (type !== "application") return `${HREF[type]}${id}`;
  const projectId = await projectOfApplication(id);
  return projectId ? `/projects/${projectId}?tab=applications` : null;
}
export const saveReminderAction = action(reminderSchema, async (v, user) => {
  await saveReminder({ ...v, href: await hrefOf(v.entityType, v.entityId) }, user.id);
  return { message: "calendar.reminderSaved" };
});
export const snoozeReminderAction = action(
  z.object({ id: reqUuid, days: reqInt(1, 60) }),
  async (v) => {
    await snoozeReminder(v.id, v.days);
    return { message: "calendar.snoozed" };
  },
);
export const completeReminderAction = action(
  z.object({ id: reqUuid, done: z.boolean() }),
  async ({ id, done }, user) => {
    await (done ? completeReminder(id, user.id) : reopenReminder(id));
  },
);
export const deleteReminderAction = action(idInput, async ({ id }) => {
  await deleteReminder(id);
  return { message: "common.deleted" };
});
export const taxEventDoneAction = action(
  z.object({ id: reqUuid, done: z.boolean() }),
  async (v, user) => {
    await setTaxEventDone(v.id, v.done, user.id);
  },
);

const layers = z.preprocess(
  (v) => (Array.isArray(v) ? v : v ? [v] : []),
  z.array(z.enum(LAYERS)).min(1, "calendar.errors.oneLayer"),
);
/** The address is returned once; only its hash is stored. */
export const regenerateFeedAction = action(z.object({ layers }), async (v, user) => ({
  data: { url: await regenerateFeed(user.id, v.layers) },
}));
export const setFeedLayersAction = action(z.object({ layers }), async (v, user) => {
  await setFeedLayers(user.id, v.layers);
});
export const revokeFeedAction = action(z.object({}), async (_v, user) => {
  await revokeFeed(user.id);
  return { message: "calendar.feedRevoked" };
});
