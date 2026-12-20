import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { company, tradeNames } from "@/db/schema";

export async function getCompany() {
  const [row] = await db.select().from(company).where(eq(company.id, 1));
  return row ?? null;
}

export async function listTradeNames() {
  return db.select().from(tradeNames).orderBy(asc(tradeNames.sortOrder), asc(tradeNames.name));
}
