import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/lib/db";
import {
  provisionalAssessmentInstalments,
  provisionalAssessments,
  taxRules,
  taxYearOverrides,
} from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { isTaxRuleCode, taxRuleParams } from "@/lib/tax-calendar/rules";
import type {
  assessmentSchema,
  generalFormSchema,
  overrideSchema,
  vatFormSchema,
} from "./tax-forms";
import { getSetting, setSetting } from "./index";

const langs = (v: Record<string, unknown>, p: string) =>
  Object.fromEntries(
    (["es", "ca", "en", "nl"] as const).flatMap((l) =>
      v[`${p}_${l}`] ? [[l, v[`${p}_${l}`] as string]] : [],
    ),
  );

export async function saveVatSettings(v: z.output<typeof vatFormSchema>, userId: string) {
  await setSetting("vat.filingFrequency", v.filingFrequency, userId);
  await setSetting(
    "vat.rates",
    { standard_21: Math.round(v.standard * 100), reduced_9: Math.round(v.reduced * 100), zero: 0 },
    userId,
  );
  await setSetting(
    "vat.kor",
    {
      enabled: v.korEnabled,
      since: v.korSince,
      until: v.korUntil,
      thresholdCents: v.korThresholdCents,
      warnAtPercent: v.korWarnAt,
      exemptionText: langs(v, "kor"),
    },
    userId,
  );
  await setSetting("vat.reverseChargeText", langs(v, "reverse"), userId);
  await setSetting("vat.exemptText", langs(v, "exempt"), userId);
}

export async function saveGeneralSettings(v: z.output<typeof generalFormSchema>, userId: string) {
  await setSetting("retention.years", v.retentionYears, userId);
  await setSetting("hours.targetPerYear", v.hoursTarget, userId);
  await setSetting("mileage.rate", { centsPerKm: v.mileageCents }, userId);
  await setSetting("invoices.paymentTermsDays", v.paymentTermsDays, userId);
  await setSetting(
    "invoices.overdueReminderDays",
    [...v.overdueDays].filter((d) => d > 0).sort((a, b) => a - b),
    userId,
  );
  await setSetting("reminders.studentOffsets", v.studentOffsets, userId);
  // The common value for every official rule; each rule can still be changed on its own.
  const before = await getSetting("reminders.officialOffsets");
  if (before.join() !== v.officialOffsets.join()) {
    await setSetting("reminders.officialOffsets", v.officialOffsets, userId);
    await db
      .update(taxRules)
      .set({ reminderOffsets: v.officialOffsets, updatedBy: userId })
      .where(eq(taxRules.isOfficial, true));
  }
  await setSetting("taxCalendar.shiftToPreviousWorkingDay", v.shift, userId);
  await setSetting(
    "digest.schedule",
    { dailyHour: v.dailyHour, weeklyWeekday: v.weeklyWeekday },
    userId,
  );
}

export async function saveTaxRule(
  code: string,
  v: { enabled: boolean; reminderOffsets: number[]; params: unknown },
  userId: string,
) {
  if (!isTaxRuleCode(code)) throw new UserError("common.notFound");
  const parsed = taxRuleParams[code].safeParse(v.params);
  if (!parsed.success) throw new UserError("validation.date");
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(taxRules).where(eq(taxRules.code, code)).for("update");
    if (!before) throw new UserError("common.notFound");
    const [after] = await tx
      .update(taxRules)
      .set({
        enabled: v.enabled,
        reminderOffsets: v.reminderOffsets,
        params: parsed.data,
        updatedBy: userId,
      })
      .where(eq(taxRules.code, code))
      .returning();
    await recordAudit(
      { userId, action: "update", entityType: "tax_rule", entityId: code, before, after },
      tx,
    );
  });
}

export const listOverrides = () =>
  db.select().from(taxYearOverrides).orderBy(asc(taxYearOverrides.year));
/** Exact income-tax date from the Belastingdienst letter, for one person or everyone. */
export async function saveOverride(v: z.output<typeof overrideSchema>, userId: string) {
  await db.transaction(async (tx) => {
    const where = and(
      eq(taxYearOverrides.ruleCode, "income_tax"),
      eq(taxYearOverrides.year, v.year),
      v.userId ? eq(taxYearOverrides.userId, v.userId) : isNull(taxYearOverrides.userId),
    );
    const [before] = await tx.select().from(taxYearOverrides).where(where);
    const [after] = before
      ? await tx
          .update(taxYearOverrides)
          .set({ dueDate: v.dueDate, note: v.note })
          .where(eq(taxYearOverrides.id, before.id))
          .returning()
      : await tx
          .insert(taxYearOverrides)
          .values({ ...v, ruleCode: "income_tax" })
          .returning();
    await recordAudit(
      {
        userId,
        action: before ? "update" : "create",
        entityType: "tax_year_override",
        entityId: after.id,
        before,
        after,
      },
      tx,
    );
  });
}
export async function deleteOverride(id: string, userId: string) {
  const [before] = await db.delete(taxYearOverrides).where(eq(taxYearOverrides.id, id)).returning();
  if (before)
    await recordAudit({
      userId,
      action: "delete",
      entityType: "tax_year_override",
      entityId: id,
      before,
    });
}

export async function listAssessments() {
  const [rows, parts] = await Promise.all([
    db.select().from(provisionalAssessments).orderBy(asc(provisionalAssessments.year)),
    db
      .select()
      .from(provisionalAssessmentInstalments)
      .orderBy(asc(provisionalAssessmentInstalments.dueDate)),
  ]);
  return rows.map((r) => ({ ...r, instalments: parts.filter((p) => p.assessmentId === r.id) }));
}
export async function saveAssessment(v: z.output<typeof assessmentSchema>, userId: string) {
  const { id, instalments, ...rest } = v;
  const values = { ...rest, totalCents: instalments.reduce((s, i) => s + i.amountCents, 0) };
  await db.transaction(async (tx) => {
    const [a] = id
      ? await tx
          .update(provisionalAssessments)
          .set(values)
          .where(eq(provisionalAssessments.id, id))
          .returning()
      : await tx.insert(provisionalAssessments).values(values).returning();
    if (!a) throw new UserError("common.notFound");
    // Instalments keep their id: the calendar's "done" marks are tied to it.
    const old = (
      await tx
        .select({ id: provisionalAssessmentInstalments.id })
        .from(provisionalAssessmentInstalments)
        .where(eq(provisionalAssessmentInstalments.assessmentId, a.id))
    ).map((o) => o.id);
    const gone = old.filter((o) => !instalments.some((i) => i.id === o));
    if (gone.length)
      await tx
        .delete(provisionalAssessmentInstalments)
        .where(inArray(provisionalAssessmentInstalments.id, gone));
    for (const { id: instalmentId, ...i } of instalments)
      if (instalmentId && old.includes(instalmentId))
        await tx
          .update(provisionalAssessmentInstalments)
          .set(i)
          .where(eq(provisionalAssessmentInstalments.id, instalmentId));
      else await tx.insert(provisionalAssessmentInstalments).values({ ...i, assessmentId: a.id });
    // Entering a letter means the instalments should be in the calendar.
    await tx
      .update(taxRules)
      .set({ enabled: true, updatedBy: userId })
      .where(eq(taxRules.code, "provisional_assessment"));
    await recordAudit(
      {
        userId,
        action: id ? "update" : "create",
        entityType: "provisional_assessment",
        entityId: a.id,
        after: { ...a, instalments },
      },
      tx,
    );
  });
}
export async function deleteAssessment(id: string, userId: string) {
  const [before] = await db
    .delete(provisionalAssessments)
    .where(eq(provisionalAssessments.id, id))
    .returning();
  if (before)
    await recordAudit({
      userId,
      action: "delete",
      entityType: "provisional_assessment",
      entityId: id,
      before,
    });
}
