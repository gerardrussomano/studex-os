"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { UserError } from "@/lib/errors";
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
/** The timer on the screen, so a device that is behind can't touch another one. */
const shown = z.object({ startedAt: z.number().int().optional() });
export const startTimerAction = action(timerSchema, async (v, user) => {
  await startTimer(v, user.id);
});
export const stopTimerAction = action(shown, async (v, user) => {
  if (!(await stopTimer(user.id, v.startedAt))) throw new UserError("time.errors.notRunning");
});
export const setTimerStartAction = action(
  z.object({ date: reqDate, time: reqTime }),
  async (v, user) => {
    await setTimerStart(v.date, v.time, user.id);
  },
);
export const discardTimerAction = action(shown, async (v, user) => {
  await discardTimer(user.id, v.startedAt);
  return { message: "time.discarded" };
});
