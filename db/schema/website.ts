import {
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
} from "drizzle-orm/pg-core";
import { createdAt, id, uiLocale } from "./_shared";

export const siteEvent = pgEnum("site_event", ["view", "whatsapp", "form", "guides"]);
export const siteDevice = pgEnum("site_device", ["mobile", "tablet", "desktop"]);

/**
 * What happens on the public website, as daily totals. There is no row per
 * visit, no time of day and nothing about the visitor, so nobody can be
 * followed or recognised. An empty text means "not known".
 */
export const siteCounts = pgTable(
  "site_counts",
  {
    day: date("day", { mode: "string" }).notNull(),
    event: siteEvent("event").notNull(),
    page: text("page").notNull(),
    lang: uiLocale("lang").notNull(),
    /** Only the host of the website they came from. */
    source: text("source").notNull().default(""),
    utmSource: text("utm_source").notNull().default(""),
    utmMedium: text("utm_medium").notNull().default(""),
    utmCampaign: text("utm_campaign").notNull().default(""),
    device: siteDevice("device").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [
    primaryKey({
      name: "site_counts_pk",
      columns: [
        t.day,
        t.event,
        t.page,
        t.lang,
        t.source,
        t.utmSource,
        t.utmMedium,
        t.utmCampaign,
        t.device,
      ],
    }),
  ],
);

/** Who asked for the free PDF guides. How long they are kept: lib/guides/service.ts. */
export const guideRequests = pgTable(
  "guide_requests",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    study: text("study"),
    lang: uiLocale("lang").notNull(),
    /** Only true allows writing about our services. createdAt says when they agreed. */
    servicesConsent: boolean("services_consent").notNull().default(false),
    /** The words next to the box, as the person saw them. */
    consentText: text("consent_text"),
    createdAt: createdAt(),
  },
  (t) => [index("guide_requests_created_idx").on(t.createdAt)],
);
