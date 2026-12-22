import "server-only";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { isAllowedEmail } from "@/lib/auth/allow-list";
import { amsterdamParts, isoWeekday } from "@/lib/dates";
import { sendDailyDigest, sendWeeklyDigest } from "@/lib/email/digest";
import { env } from "@/lib/env";
import { sendDueReminders, syncReminders } from "@/lib/reminders/service";
import { getSetting } from "@/lib/settings";
import { runOnce } from "./run";

/**
 * The morning run. Vercel Cron works in UTC, so it is scheduled at both 06:00
 * and 07:00 UTC; whichever is the first at or after 08:00 in Amsterdam does the
 * work and the other finds everything done. Each step stands alone: one that
 * fails doesn't stop the rest and is retried by the next run.
 */
export async function runDaily(now = new Date()) {
  const { date: today, hour } = amsterdamParts(now);
  const schedule = await getSetting("digest.schedule");
  if (hour < schedule.dailyHour) return { today, status: "too_early" as const };
  const results: Record<string, string> = {};
  const step = async (job: string, key: string, fn: () => Promise<unknown>) => {
    results[`${job}:${key}`] = await runOnce(job, key, fn);
  };
  await step("sync-calendar", today, () => syncReminders(today));
  await step("send-reminders", today, () => sendDueReminders(now));
  const team = (await db.select().from(users)).filter((u) =>
    isAllowedEmail(u.email, env().ALLOWED_EMAILS),
  );
  for (const u of team) {
    await step("daily-digest", `${today}:${u.id}`, () => sendDailyDigest(u.id, today));
    if (isoWeekday(today) === schedule.weeklyWeekday)
      await step("weekly-digest", `${today}:${u.id}`, () => sendWeeklyDigest(u.id, today));
  }
  return { today, status: "done" as const, results };
}
