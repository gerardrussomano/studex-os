import "server-only";
import { users } from "@/db/schema";
import { isAllowedEmail } from "@/lib/auth/allow-list";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { notify } from "./service";

/** Something a customer or the schedule did: both co-founders hear about it. */
export async function notifyTeam(n: Omit<Parameters<typeof notify>[0], "userId">) {
  const team = (await db.select().from(users)).filter((u) =>
    isAllowedEmail(u.email, env().ALLOWED_EMAILS),
  );
  for (const u of team)
    await notify({ ...n, userId: u.id }).catch((e) =>
      console.error("notification failed", e instanceof Error ? e.message : e),
    );
}
