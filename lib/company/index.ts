import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { company, tradeNames } from "@/db/schema";
import { todayInAmsterdam } from "@/lib/format";

export async function getCompany() {
  const [row] = await db.select().from(company).where(eq(company.id, 1));
  return row ?? null;
}

export async function listTradeNames() {
  return db.select().from(tradeNames).orderBy(asc(tradeNames.sortOrder), asc(tradeNames.name));
}

/**
 * The year whose number series Settings shows and edits: the current year,
 * or the year the business starts if that is later (before day one, the
 * founders set up the first year's numbering).
 */
export async function numberingYear(): Promise<number> {
  const current = Number(todayInAmsterdam().slice(0, 4));
  const c = await getCompany();
  const start = c?.startDate ? Number(c.startDate.slice(0, 4)) : current;
  return Math.max(current, start);
}
