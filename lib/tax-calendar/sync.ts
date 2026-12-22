import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  company,
  provisionalAssessmentInstalments,
  provisionalAssessments,
  publicHolidays,
  taxEvents,
  taxRules,
  taxYearOverrides,
  users,
} from "@/db/schema";
import { env } from "@/lib/env";
import { todayInAmsterdam } from "@/lib/format";
import { getSetting } from "@/lib/settings";
import { generateTaxEvents, type GeneratedTaxEvent, type TaxCalendarConfig } from "./generate";
import { dutchHolidays } from "./holidays";

/** The current and next year, or the first two business years before the start. */
export function taxYears(startDate: string | null, today = todayInAmsterdam()): number[] {
  const y = Math.max(Number(today.slice(0, 4)), startDate ? Number(startDate.slice(0, 4)) : 0);
  return [y, y + 1];
}

export async function loadTaxConfig(years: number[]): Promise<TaxCalendarConfig | null> {
  const [c] = await db.select().from(company).where(eq(company.id, 1));
  if (!c?.startDate) return null;
  const allHolidays = [...years, years[0] - 1].flatMap(dutchHolidays);
  await db.insert(publicHolidays).values(allHolidays).onConflictDoNothing();
  const allowed = env().ALLOWED_EMAILS;
  const [rules, overrides, instalments, holidays, team, filingFrequency, kor, shift] =
    await Promise.all([
      db.select().from(taxRules).orderBy(asc(taxRules.code)),
      db.select().from(taxYearOverrides),
      db
        .select({
          id: provisionalAssessmentInstalments.id,
          dueDate: provisionalAssessmentInstalments.dueDate,
          amountCents: provisionalAssessmentInstalments.amountCents,
          userId: provisionalAssessments.userId,
          taxType: provisionalAssessments.taxType,
          year: provisionalAssessments.year,
        })
        .from(provisionalAssessmentInstalments)
        .innerJoin(
          provisionalAssessments,
          eq(provisionalAssessments.id, provisionalAssessmentInstalments.assessmentId),
        ),
      db.select({ date: publicHolidays.date }).from(publicHolidays),
      db.select().from(users).orderBy(asc(users.createdAt)),
      getSetting("vat.filingFrequency"),
      getSetting("vat.kor"),
      getSetting("taxCalendar.shiftToPreviousWorkingDay"),
    ]);
  return {
    rules,
    filingFrequency,
    legalForm: c.legalForm,
    korEnabled: kor.enabled,
    startDate: c.startDate,
    soleProprietorId: c.soleProprietorUserId,
    partnerIds: team.filter((u) => u.isPartner && allowed.includes(u.email)).map((u) => u.id),
    overrides,
    instalments,
    holidays: new Set(holidays.map((h) => h.date)),
    shiftToPreviousWorkingDay: shift,
  };
}

const keyOf = (e: { ruleCode: string; periodKey: string; userId: string | null }) =>
  `${e.ruleCode}|${e.periodKey}|${e.userId ?? "all"}`;

/**
 * Brings `tax_events` in line with the rules for the current and next year:
 * adds, moves and removes events. Events marked done are never removed.
 */
export async function syncTaxEvents(today = todayInAmsterdam()): Promise<GeneratedTaxEvent[]> {
  const [c] = await db.select({ s: company.startDate }).from(company).where(eq(company.id, 1));
  const years = taxYears(c?.s ?? null, today);
  const config = await loadTaxConfig(years);
  if (!config) return [];
  const wanted = generateTaxEvents(config, years);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(727001)`);
    for (const e of wanted) {
      const values = {
        dueDate: e.dueDate,
        effectiveDate: e.effectiveDate,
        title: `${e.ruleCode} ${e.periodKey}`,
        isOfficial: e.isOfficial ? ("official" as const) : ("internal" as const),
        href: e.href,
        meta: e.meta,
      };
      await tx
        .insert(taxEvents)
        .values({ ruleCode: e.ruleCode, periodKey: e.periodKey, userId: e.userId, ...values })
        .onConflictDoUpdate({
          target: [taxEvents.ruleCode, taxEvents.periodKey, taxEvents.userId],
          set: values,
        });
    }
    const keep = new Set(wanted.map(keyOf));
    const inRange = await tx
      .select()
      .from(taxEvents)
      .where(
        and(
          isNull(taxEvents.doneAt),
          inArray(sql`extract(year from ${taxEvents.dueDate})::int`, years),
        ),
      );
    const stale = inRange.filter((e) => !keep.has(keyOf(e))).map((e) => e.id);
    if (stale.length) await tx.delete(taxEvents).where(inArray(taxEvents.id, stale));
  });
  return wanted;
}
