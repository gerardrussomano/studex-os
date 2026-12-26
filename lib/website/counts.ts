import "server-only";
import { and, desc, gte, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { siteCounts } from "@/db/schema";
import { addDays, amsterdamParts, startOfWeek } from "@/lib/dates";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

export const SITE_EVENTS = ["view", "whatsapp", "form", "guides"] as const;
export type SiteEvent = (typeof SITE_EVENTS)[number];

/** A campaign tag. Anything that looks like more than a tag (an address, a name) is dropped. */
const tag = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => (/^[a-z0-9][a-z0-9_.-]{0,49}$/.test(v) ? v : ""))
  .default("");

export const siteVisit = z.object({
  event: z.enum(SITE_EVENTS),
  /** The file name without .html: "index", "ca-blog". */
  page: z.string().regex(/^[a-z0-9-]{1,80}$/),
  lang: z.enum(["es", "ca", "en"]),
  /** Host only. The website's own pages don't count as a source. */
  source: z
    .string()
    .toLowerCase()
    .transform((v) => v.replace(/^www\./, ""))
    .transform((v) =>
      /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v) && v.length <= 100 && v !== new URL(env().SITE_URL).host
        ? v
        : "",
    )
    .default(""),
  utmSource: tag,
  utmMedium: tag,
  utmCampaign: tag,
});

/** Kind of device, from what every browser says about itself. Null for robots. */
export function deviceOf(userAgent: string) {
  if (!userAgent || /bot|crawl|spider|slurp|headless|lighthouse|preview/i.test(userAgent))
    return null;
  if (/ipad|tablet|android(?!.*mobile)/i.test(userAgent)) return "tablet" as const;
  return /mobi/i.test(userAgent) ? ("mobile" as const) : ("desktop" as const);
}

export async function addToCounts(
  v: z.infer<typeof siteVisit>,
  device: NonNullable<ReturnType<typeof deviceOf>>,
  now = new Date(),
) {
  const c = siteCounts;
  await db
    .insert(c)
    .values({ ...v, day: amsterdamParts(now).date, device, count: 1 })
    .onConflictDoUpdate({
      target: [
        c.day,
        c.event,
        c.page,
        c.lang,
        c.source,
        c.utmSource,
        c.utmMedium,
        c.utmCampaign,
        c.device,
      ],
      set: { count: sql`${c.count} + 1` },
    });
}

const total = sql<number>`sum(${siteCounts.count})::int`;
const none = (): Record<SiteEvent, number> => ({ view: 0, whatsapp: 0, form: 0, guides: 0 });

/** The totals of the latest weeks (Monday to Sunday), newest first, without gaps. */
export async function weeklyTotals(today: string, weeks = 12) {
  const first = addDays(startOfWeek(today), -7 * (weeks - 1));
  const rows = await db
    .select({ day: siteCounts.day, event: siteCounts.event, n: total })
    .from(siteCounts)
    .where(gte(siteCounts.day, first))
    .groupBy(siteCounts.day, siteCounts.event);
  const list = Array.from({ length: weeks }, (_, i) => ({
    week: addDays(startOfWeek(today), -7 * i),
    totals: none(),
  }));
  for (const r of rows) list.find((w) => w.week === startOfWeek(r.day))!.totals[r.event] += r.n;
  const used = list.findLastIndex((w) => SITE_EVENTS.some((e) => w.totals[e]));
  return list.slice(0, Math.max(used + 1, 1));
}

/** One week split by page, source and so on: each with its totals, most viewed first. */
export async function weekDetail(week: string) {
  const by = {
    page: sql<string>`${siteCounts.page}`,
    source: sql<string>`${siteCounts.source}`,
    campaign: sql<string>`concat_ws(' / ', nullif(${siteCounts.utmSource}, ''), nullif(${siteCounts.utmMedium}, ''), nullif(${siteCounts.utmCampaign}, ''))`,
    lang: sql<string>`${siteCounts.lang}::text`,
    device: sql<string>`${siteCounts.device}::text`,
  };
  const count = (e: SiteEvent) =>
    sql<number>`coalesce(sum(${siteCounts.count}) filter (where ${siteCounts.event} = ${e}), 0)::int`;
  const split = (name: keyof typeof by) =>
    db
      .select({
        name: by[name].as("name"),
        view: count("view"),
        whatsapp: count("whatsapp"),
        form: count("form"),
        guides: count("guides"),
      })
      .from(siteCounts)
      .where(and(gte(siteCounts.day, week), lte(siteCounts.day, addDays(week, 6))))
      .groupBy(sql`1`)
      .orderBy(desc(sql`2`), sql`1`)
      .limit(20);
  const [pages, sources, campaigns, langs, devices] = await Promise.all([
    split("page"),
    split("source"),
    split("campaign"),
    split("lang"),
    split("device"),
  ]);
  return { pages, sources, campaigns: campaigns.filter((c) => c.name), langs, devices };
}
