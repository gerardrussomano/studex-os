"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { cellSchema, entrySchema, timerSchema } from "@/lib/time/schemas";
import {
  deleteEntry,
  discardTimer,
  saveEntry,
  setCell,
  setTimerStart,
  startTimer,
  stopTimer,
} from "@/lib/time/service";
import { idInput, reqDate, reqTime } from "@/lib/validation/fields";

export const saveEntryAction = action(entrySchema, async (v, user) => {
  await saveEntry(v, user.id);
  return { message: "time.saved" };
});
export const editEntryAction = action(entrySchema, async (v, user) => {
  await saveEntry(v, user.id);
  return { redirectTo: `/time/entries?period=${v.date.slice(0, 7)}`, message: "time.saved" };
});
export const deleteEntryAction = action(idInput, async ({ id }, user) => {
  await deleteEntry(id, user.id);
  return { redirectTo: "/time/entries", message: "common.deleted" };
});
export const setCellAction = action(cellSchema, async (v, user) => {
  await setCell(v, user.id);
});
export const startTimerAction = action(timerSchema, async (v, user) => {
  await startTimer(v, user.id);
});
export const stopTimerAction = action(z.object({}), async (_v, user) => {
  await stopTimer(user.id);
});
export const setTimerStartAction = action(
  z.object({ date: reqDate, time: reqTime }),
  async (v, user) => {
    await setTimerStart(v.date, v.time, user.id);
  },
);
export const discardTimerAction = action(z.object({}), async (_v, user) => {
  await discardTimer(user.id);
  return { message: "time.discarded" };
});
