import "server-only";
import { timingSafeEqual } from "node:crypto";
import { and, eq, lt, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { cronRuns } from "@/db/schema";

/**
 * Runs a job at most once per key. A failed run, or one that died midway
 * (still "running" after 10 minutes), can be tried again by a later call.
 */
export async function runOnce(
  job: string,
  runKey: string,
  fn: () => Promise<unknown>,
): Promise<"ok" | "skipped" | "error"> {
  const key = `${job}:${runKey}`;
  let [claimed] = await db
    .insert(cronRuns)
    .values({ runKey: key, job })
    .onConflictDoNothing()
    .returning();
  if (!claimed)
    [claimed] = await db
      .update(cronRuns)
      .set({ status: "running", startedAt: new Date(), finishedAt: null, error: null })
      .where(
        and(
          eq(cronRuns.runKey, key),
          or(
            eq(cronRuns.status, "error"),
            and(
              eq(cronRuns.status, "running"),
              lt(cronRuns.startedAt, new Date(Date.now() - 600_000)),
            ),
          ),
        ),
      )
      .returning();
  if (!claimed) return "skipped";
  try {
    await fn();
    await db
      .update(cronRuns)
      .set({ status: "ok", finishedAt: new Date() })
      .where(eq(cronRuns.runKey, key));
    return "ok";
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`cron ${key} failed: ${message}`);
    await db
      .update(cronRuns)
      .set({ status: "error", finishedAt: new Date(), error: message.slice(0, 1000) })
      .where(eq(cronRuns.runKey, key));
    return "error";
  }
}

export function validCronAuth(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
