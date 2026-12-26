import "server-only";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { prepareDuePayments } from "@/lib/agreements/payments";
import { remindRefunds } from "@/lib/agreements/withdrawal";
import { isAllowedEmail } from "@/lib/auth/allow-list";
import { tidyCalls } from "@/lib/calls/service";
import { amsterdamParts, isoWeekday } from "@/lib/dates";
import { sendDailyDigest, sendWeeklyDigest } from "@/lib/email/digest";
import { env } from "@/lib/env";
import { forgetGuideRequests } from "@/lib/guides/service";
import { storeMissingPdfs } from "@/lib/invoices/issue";
import { runRecurring } from "@/lib/invoices/recurring";
import { sendOverdueReminders } from "@/lib/invoices/send";
import { eraseOldChats } from "@/lib/office/retention";
import { forgetQuizEmails } from "@/lib/privacy/quiz-emails";
import { applyRetention } from "@/lib/privacy/retention";
import { expireQuotes } from "@/lib/quotes/service";
import { sendDueReminders, syncReminders } from "@/lib/reminders/service";
import { getSetting } from "@/lib/settings";
import { runOnce } from "./run";

/**
 * The scheduled run. Vercel Cron works in UTC and may be up to an hour late, so
 * vercel.json lists every hour from 06:00 to 18:00 UTC. The first run of the day
 * brings the calendar up to date; every run sends the reminders due within the
 * hour; the first at or after the digest hour (Amsterdam) sends the digests.
 * Each step stands alone: one that fails doesn't stop the rest and is retried
 * by the next run.
 */
export async function runDaily(now = new Date()) {
  const { date: today, hour } = amsterdamParts(now);
  if (hour < 7) return { today, status: "too_early" as const };
  const schedule = await getSetting("digest.schedule");
  const results: Record<string, string> = {};
  const step = async (job: string, key: string, fn: () => Promise<unknown>) => {
    results[`${job}:${key}`] = await runOnce(job, key, fn);
  };
  await step("sync-calendar", today, () => syncReminders(today));
  await step("send-reminders", `${today}T${hour}`, () => sendDueReminders(now));
  await step("recurring-invoices", today, () => runRecurring(today));
  await step("expire-quotes", today, () => expireQuotes(today));
  await step("contract-payments", today, () => prepareDuePayments(today));
  await step("contract-refunds", today, () => remindRefunds(today));
  await step("enquiry-retention", today, () => applyRetention(today));
  await step("office-chats", today, () => eraseOldChats());
  await step("quiz-emails", today, () => forgetQuizEmails(today));
  await step("guide-requests", today, () => forgetGuideRequests(today));
  await step("invoice-pdfs", `${today}T${hour}`, () => storeMissingPdfs());
  await step("tidy-calls", `${today}T${hour}`, () => tidyCalls(now));
  await step("overdue-invoices", today, () => sendOverdueReminders(today));
  if (hour < schedule.dailyHour) return { today, status: "done" as const, results };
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
