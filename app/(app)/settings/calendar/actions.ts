"use server";

import { z } from "zod";
import { action } from "@/lib/action";
import { disconnect } from "@/lib/google/connection";

export const disconnectAction = action(z.object({}), async (_v, user) => {
  await disconnect(user.id);
  return { redirectTo: "/settings/calendar", message: "googleCalendar.disconnected" };
});
