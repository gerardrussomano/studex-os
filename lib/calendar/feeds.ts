import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { calendarFeeds, users } from "@/db/schema";
import { isAllowedEmail } from "@/lib/auth/allow-list";
import { addDays, amsterdamToUtc } from "@/lib/dates";
import { env } from "@/lib/env";
import { todayInAmsterdam } from "@/lib/format";
import { translatorFor } from "@/lib/i18n/translator";
import { buildIcal } from "./ical";
import { isLayer, type Layer } from "./layers";
import { calendarItems } from "./service";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function currentFeed(userId: string) {
  const [f] = await db
    .select()
    .from(calendarFeeds)
    .where(and(eq(calendarFeeds.userId, userId), isNull(calendarFeeds.revokedAt)));
  return f ?? null;
}
/** Creates a new secret address and revokes the old one. The address is shown once. */
export async function regenerateFeed(userId: string, layers: Layer[]): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.transaction(async (tx) => {
    await tx
      .update(calendarFeeds)
      .set({ revokedAt: new Date() })
      .where(and(eq(calendarFeeds.userId, userId), isNull(calendarFeeds.revokedAt)));
    await tx.insert(calendarFeeds).values({ userId, tokenHash: hash(token), layers });
  });
  return `${env().APP_URL}/api/ical/${token}`;
}
export const setFeedLayers = (userId: string, layers: Layer[]) =>
  db
    .update(calendarFeeds)
    .set({ layers })
    .where(and(eq(calendarFeeds.userId, userId), isNull(calendarFeeds.revokedAt)));
export const revokeFeed = (userId: string) =>
  db
    .update(calendarFeeds)
    .set({ revokedAt: new Date() })
    .where(and(eq(calendarFeeds.userId, userId), isNull(calendarFeeds.revokedAt)));

/** The feed behind a secret token, or null (unknown, revoked, or no longer allowed). */
export async function renderFeed(token: string): Promise<string | null> {
  const [row] = await db
    .select({ feed: calendarFeeds, user: users })
    .from(calendarFeeds)
    .innerJoin(users, eq(users.id, calendarFeeds.userId))
    .where(and(eq(calendarFeeds.tokenHash, hash(token)), isNull(calendarFeeds.revokedAt)));
  if (!row || !isAllowedEmail(row.user.email, env().ALLOWED_EMAILS)) return null;
  const t = translatorFor(row.user.locale);
  const today = todayInAmsterdam();
  const items = await calendarItems(t, {
    from: addDays(today, -60),
    to: addDays(today, 550),
    layers: row.feed.layers.filter(isLayer),
    userId: row.user.id,
  });
  await db
    .update(calendarFeeds)
    .set({ lastAccessedAt: new Date() })
    .where(eq(calendarFeeds.id, row.feed.id));
  return buildIcal(
    items
      .filter((i) => !i.done)
      .map((i) => ({
        ...i,
        startsAt: i.time ? amsterdamToUtc(i.date, i.time) : undefined,
        layerLabel: t(`calendar.layers.${i.layer}`),
        note: i.official ? t("calendar.officialFootnote") : undefined,
      })),
    { name: "Studex OS", appUrl: env().APP_URL, now: new Date() },
  );
}
