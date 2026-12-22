"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { users } from "@/db/schema";
import { action } from "@/lib/action";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { NOTIFICATION_TYPES } from "@/lib/notifications/types";
import { bool, optInt } from "@/lib/validation/fields";

const key = (type: string) => type.replace(".", "_");
const prefsSchema = z.object({
  hoursTargetOverride: optInt(0, 5000),
  ...Object.fromEntries(
    NOTIFICATION_TYPES.flatMap((n) => [
      [`${key(n)}_email`, bool],
      [`${key(n)}_inApp`, bool],
    ]),
  ),
});

export const savePreferencesAction = action(prefsSchema, async (v, user) => {
  const values = v as Record<string, unknown>;
  const notificationPrefs = Object.fromEntries(
    NOTIFICATION_TYPES.map((n) => [
      n,
      { email: Boolean(values[`${key(n)}_email`]), inApp: Boolean(values[`${key(n)}_inApp`]) },
    ]),
  );
  const after = { notificationPrefs, hoursTargetOverride: v.hoursTargetOverride };
  await db.update(users).set(after).where(eq(users.id, user.id));
  await recordAudit({
    userId: user.id,
    action: "update",
    entityType: "user",
    entityId: user.id,
    after,
  });
});
