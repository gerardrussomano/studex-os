import "server-only";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { notifications, users } from "@/db/schema";
import { isAllowedEmail } from "@/lib/auth/allow-list";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email/send";
import { renderEmailShell } from "@/lib/email/layout";
import { translatorFor } from "@/lib/i18n/translator";
import { channelPrefs, type NotificationType } from "./types";

export { channelPrefs } from "./types";

/**
 * In-app + email notification, in the recipient's language and following
 * their preferences. A failing email never breaks the action that caused it:
 * it is recorded in email_log and the in-app notification stays.
 */
export async function notify(n: {
  userId: string;
  /** Which preference applies, and the message unless `message` says otherwise. */
  type: NotificationType;
  message?: string;
  /** Values for notifications.<type>.title / .body */
  values: Record<string, string | number>;
  href: string;
  actorId?: string | null;
}) {
  const [user] = await db.select().from(users).where(eq(users.id, n.userId));
  // Assistants watch what they add, but only the founders get messages.
  if (!user || !isAllowedEmail(user.email, env().ALLOWED_EMAILS)) return;
  const t = translatorFor(user.locale);
  const key = `notifications.types.${n.message ?? n.type.replace(".", "_")}`;
  const title = t(`${key}.title`, n.values);
  const body = t(`${key}.body`, n.values);
  const pref = channelPrefs(user.notificationPrefs, n.type);
  let id: string | undefined;
  if (pref.inApp) {
    const [row] = await db
      .insert(notifications)
      .values({ userId: n.userId, type: n.type, title, body, href: n.href, actorId: n.actorId })
      .returning({ id: notifications.id });
    id = row.id;
  }
  if (!pref.email) return;
  const url = `${env().APP_URL}${n.href}`;
  try {
    const res = await sendEmail({
      to: user.email,
      subject: title,
      html: renderEmailShell({
        brand: "studex",
        lang: user.locale,
        eyebrow: "Studex OS",
        heading: title,
        paragraphs: body ? [body] : [],
        cta: { label: t("notifications.open"), url },
        footnote: t("notifications.footnote"),
      }),
      text: `${title}\n\n${body}\n\n${url}`,
      templateKey: `notification.${n.type}`,
      // What it is about, so it can be found when a person's data is erased.
      entityType: "notification",
      entityId: /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/.exec(n.href)?.[0],
    });
    if (res.ok && id)
      await db
        .update(notifications)
        .set({ emailSentAt: new Date() })
        .where(eq(notifications.id, id));
  } catch (e) {
    console.error("notification email failed", e instanceof Error ? e.message : e);
  }
}

export async function unreadCount(userId: string) {
  const [r] = await db
    .select({ n: count() })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return r.n;
}
export const listNotifications = (userId: string, limit = 100) =>
  db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
export async function markRead(userId: string, id?: string) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
        id ? eq(notifications.id, id) : undefined,
      ),
    );
}
