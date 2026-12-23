import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { services, tradeNames } from "@/db/schema";
import { localText } from "@/lib/i18n/local-text";
import { i18n } from "@/lib/i18n/server";

/** Active services for select fields, with their trade name. */
export async function serviceOptions() {
  const { locale } = await i18n();
  const rows = await db
    .select({ id: services.id, name: services.name, tradeName: tradeNames.name })
    .from(services)
    .innerJoin(tradeNames, eq(tradeNames.id, services.tradeNameId))
    .where(and(eq(services.active, true), isNull(services.deletedAt)))
    .orderBy(asc(tradeNames.sortOrder), asc(services.sortOrder));
  return rows.map((s) => ({ value: s.id, label: `${s.tradeName} · ${localText(s.name, locale)}` }));
}
