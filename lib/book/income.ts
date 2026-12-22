import "server-only";
import { and, desc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { manualIncome, tradeNames } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { clearMatch, setMatched } from "@/lib/bank/link";
import type { BrandFilter } from "@/lib/brand-filter";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { getSetting } from "@/lib/settings";
import { rateOf, vatFromInclusive } from "@/lib/vat";
import type { IncomeValues } from "./schemas";

export async function saveIncome(v: IncomeValues, userId: string): Promise<string> {
  const rate = rateOf(v.vatCode, await getSetting("vat.rates"));
  const vat = vatFromInclusive(v.amountInclCents, rate);
  const values = {
    date: v.date,
    description: v.description,
    tradeNameId: v.tradeNameId,
    amountExclCents: v.amountInclCents - vat,
    vatCode: v.vatCode,
    vatAmountCents: vat,
    notes: v.notes,
  };
  return db.transaction(async (tx) => {
    if (v.id) {
      const [before] = await tx
        .select()
        .from(manualIncome)
        .where(eq(manualIncome.id, v.id))
        .for("update");
      if (!before || before.deletedAt) throw new UserError("common.notFound");
      const [after] = await tx
        .update(manualIncome)
        .set(values)
        .where(eq(manualIncome.id, v.id))
        .returning();
      await recordAudit(
        { userId, action: "update", entityType: "manual_income", entityId: v.id, before, after },
        tx,
      );
      return v.id;
    }
    const [row] = await tx
      .insert(manualIncome)
      .values({ ...values, createdBy: userId })
      .returning();
    await recordAudit(
      { userId, action: "create", entityType: "manual_income", entityId: row.id, after: row },
      tx,
    );
    if (v.bankTransactionId) await setMatched(tx, v.bankTransactionId, { incomeId: row.id });
    return row.id;
  });
}

export async function deleteIncome(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx
      .select()
      .from(manualIncome)
      .where(eq(manualIncome.id, id))
      .for("update");
    if (!before || before.deletedAt) throw new UserError("common.notFound");
    if (before.bankTransactionId) await clearMatch(tx, before.bankTransactionId);
    await tx.update(manualIncome).set({ deletedAt: new Date() }).where(eq(manualIncome.id, id));
    await recordAudit(
      { userId, action: "delete", entityType: "manual_income", entityId: id, before },
      tx,
    );
  });
}

export const listIncome = async (f: { from: string; to: string; brand?: BrandFilter }) =>
  (
    await db
      .select({ income: manualIncome, tradeName: tradeNames.name })
      .from(manualIncome)
      .leftJoin(tradeNames, eq(tradeNames.id, manualIncome.tradeNameId))
      .where(
        and(
          isNull(manualIncome.deletedAt),
          gte(manualIncome.date, f.from),
          lte(manualIncome.date, f.to),
          f.brand && f.brand !== "all"
            ? or(isNull(manualIncome.tradeNameId), eq(tradeNames.brand, f.brand))
            : undefined,
        ),
      )
      .orderBy(desc(manualIncome.date), desc(manualIncome.createdAt))
  ).map((r) => ({ ...r.income, tradeName: r.tradeName }));
