import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/db/schema";
import { calendarItems, nextDeadline, overdueDeadlines } from "@/lib/calendar/service";
import { type ProfitAndLoss, profitAndLoss, receivables } from "@/lib/book/reports";
import { addDays, addMonths, startOfMonth } from "@/lib/dates";
import { env } from "@/lib/env";
import { formatDateLong, formatDateShort, formatMoney } from "@/lib/format";
import { translatorFor } from "@/lib/i18n/translator";
import { channelPrefs } from "@/lib/notifications/service";
import { resolvePeriod } from "@/lib/period";
import { remindersForToday } from "@/lib/reminders/service";
import { listTasks } from "@/lib/tasks/service";
import { renderEmailShell } from "./layout";
import { sendEmail } from "./send";

type Section = { title: string; rows: { text: string; detail?: string; url?: string }[] };
const plain = (heading: string, intro: string, sections: Section[]) =>
  [
    heading,
    intro,
    ...sections.map((s) =>
      [s.title, ...s.rows.map((r) => `- ${r.text}${r.detail ? ` (${r.detail})` : ""}`)].join("\n"),
    ),
  ].join("\n\n");

/** Tasks due or overdue, today's reminders, and deadlines of the next 7 days. */
export async function buildDailyDigest(userId: string, today: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user) return null;
  const t = translatorFor(user.locale);
  const url = (href: string | null) => (href ? `${env().APP_URL}${href}` : undefined);
  const [tasks, reminders, late, upcoming] = await Promise.all([
    listTasks({ scope: "mine", userId, state: "open", to: today }),
    remindersForToday(t, userId),
    overdueDeadlines(t, today, { userId }),
    calendarItems(t, {
      from: today,
      to: addDays(today, 7),
      layers: ["student", "finance", "tax"],
      userId,
    }),
  ]);
  const deadlines = [...late, ...upcoming];
  const sections: Section[] = [
    {
      title: t("digest.tasks"),
      rows: tasks.map((x) => ({
        text: x.title,
        detail: x.dueDate
          ? x.dueDate < today
            ? t("tasks.overdueSince", { date: formatDateShort(x.dueDate, user.locale) })
            : t("common.today")
          : undefined,
        url: url(`/tasks/${x.id}`),
      })),
    },
    {
      title: t("digest.reminders"),
      rows: reminders.map((r) => ({
        text: r.title,
        detail: r.deadline ? formatDateLong(r.deadline, user.locale) : (r.notes ?? undefined),
        url: url(r.href),
      })),
    },
    {
      title: t("digest.deadlines"),
      rows: deadlines
        .filter((d) => !d.done)
        .map((d) => ({
          text: d.title,
          detail: `${d.date < today ? `${t("tasks.overdue")}: ` : ""}${formatDateLong(d.date, user.locale)}`,
          url: url(d.href),
        })),
    },
  ].filter((s) => s.rows.length);
  return { user, t, sections };
}

export async function sendDailyDigest(userId: string, today: string) {
  const d = await buildDailyDigest(userId, today);
  if (!d || !channelPrefs(d.user.notificationPrefs, "digest.daily").email) return;
  const { t, user, sections } = d;
  const heading = t("digest.dailyTitle", { date: formatDateLong(today, user.locale) });
  const intro = sections.length ? t("digest.dailyIntro") : t("digest.dailyEmpty");
  const res = await sendEmail({
    to: user.email,
    subject: heading,
    html: renderEmailShell({
      brand: "studex",
      lang: user.locale,
      eyebrow: "Studex OS",
      heading,
      paragraphs: [intro],
      sections,
      cta: { label: t("digest.open"), url: env().APP_URL },
      footnote: t("notifications.footnote"),
    }),
    text: plain(heading, intro, sections),
    templateKey: "digest.daily",
  });
  if (!res.ok) throw new Error(`Digest not sent: ${res.error}`);
}

/** Monday: finance overview and the next tax deadline. */
export async function sendWeeklyDigest(userId: string, today: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId));
  if (!user || !channelPrefs(user.notificationPrefs, "digest.weekly").email) return;
  const t = translatorFor(user.locale);
  const next = await nextDeadline(t, today, "all", true);
  const sections: Section[] = [];
  if (next)
    sections.push({
      title: t("digest.nextTax"),
      rows: [
        {
          text: next.title,
          detail: formatDateLong(next.date, user.locale),
          url: next.href ? `${env().APP_URL}${next.href}` : undefined,
        },
      ],
    });
  const month = resolvePeriod(
    { period: addMonths(startOfMonth(today), -1).slice(0, 7) },
    today,
    "month",
  );
  const [soFar, last, owed] = await Promise.all([
    profitAndLoss({ from: startOfMonth(today), to: today }),
    profitAndLoss(month),
    receivables(today),
  ]);
  const result = (key: string, p: ProfitAndLoss) => ({
    text: `${t(key)}: ${formatMoney(p.total.result)}`,
    detail: t("digest.incomeAndCosts", {
      income: formatMoney(p.total.income),
      costs: formatMoney(p.total.costs),
    }),
    url: `${env().APP_URL}/book/reports`,
  });
  sections.unshift({
    title: t("digest.finance"),
    rows: [
      result("digest.monthSoFar", soFar),
      result("digest.lastMonth", last),
      {
        text: `${t("digest.receivable")}: ${formatMoney(owed.openCents)}`,
        detail: owed.lateCount
          ? t("digest.late", { count: owed.lateCount, amount: formatMoney(owed.lateCents) })
          : undefined,
        url: `${env().APP_URL}/invoices`,
      },
    ],
  });
  const heading = t("digest.weeklyTitle", { date: formatDateLong(today, user.locale) });
  const intro = t("digest.weeklyIntro");
  const res = await sendEmail({
    to: user.email,
    subject: heading,
    html: renderEmailShell({
      brand: "studex",
      lang: user.locale,
      eyebrow: "Studex OS",
      heading,
      paragraphs: [intro],
      sections,
      cta: { label: t("digest.open"), url: env().APP_URL },
      footnote: next?.official ? t("calendar.officialFootnote") : undefined,
    }),
    text: plain(heading, intro, sections),
    templateKey: "digest.weekly",
  });
  if (!res.ok) throw new Error(`Weekly email not sent: ${res.error}`);
}
