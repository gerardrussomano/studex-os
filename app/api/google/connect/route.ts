import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { authMethods, env } from "@/lib/env";
import { connectUrl } from "@/lib/google/connection";
import { STATE_COOKIE } from "@/lib/google/state";

/** Settings > Google Calendar > Connect: off to Google, with a one-time value to come back with. */
export async function GET() {
  await requireUser();
  if (!authMethods(env()).google) redirect("/settings/calendar");
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set(STATE_COOKIE.name, state, STATE_COOKIE.options());
  redirect(connectUrl(state));
}
