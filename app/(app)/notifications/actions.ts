"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { markRead } from "@/lib/notifications/service";

export const markReadAction = action(
  z.object({ id: z.string().uuid().optional() }),
  async ({ id }, user) => {
    await markRead(user.id, id);
    return { message: "notifications.marked" };
  },
);
