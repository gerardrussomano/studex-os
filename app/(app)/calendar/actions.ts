"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { regenerateFeed, revokeFeed, setFeedLayers } from "@/lib/calendar/feeds";
import { LAYERS } from "@/lib/calendar/layers";
import {
  completeReminder,
  deleteReminder,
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
  entityType: z.enum(["contact", "organisation", "project"]).nullish(),
  entityId: optUuid,
});
const HREF = {
  contact: "/contacts/",
  organisation: "/contacts/organisations/",
  project: "/projects/",
};
export const saveReminderAction = action(reminderSchema, async (v, user) => {
  await saveReminder(
    { ...v, href: v.entityType && v.entityId ? `${HREF[v.entityType]}${v.entityId}` : null },
    user.id,
  );
  return { message: "calendar.reminderSaved" };
});
export const snoozeReminderAction = action(
  z.object({ id: reqUuid, days: reqInt(1, 60) }),
  async (v) => {
    await snoozeReminder(v.id, v.days);
    return { message: "calendar.snoozed" };
  },
);
export const completeReminderAction = action(idInput, async ({ id }, user) => {
  await completeReminder(id, user.id);
});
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
