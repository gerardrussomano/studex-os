import "server-only";
import { and, desc, eq, max, ne } from "drizzle-orm";
import { z } from "zod";
import { termsVersions, tradeNames } from "@/db/schema";
import { unknownGaps } from "@/lib/agreements/text";
import { recordAudit } from "@/lib/audit";
import { DOC_LOCALES } from "@/lib/crm/constants";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import type { DocLanguage } from "@/lib/i18n/documents";
import { optUuid, reqDate, reqText, reqUuid } from "@/lib/validation/fields";

export type TermsRow = typeof termsVersions.$inferSelect;
export const termsSchema = z.object({
  id: optUuid,
  tradeNameId: reqUuid,
  language: z.enum(DOC_LOCALES),
  versionDate: reqDate,
  body: reqText(60_000),
  withdrawalForm: reqText(10_000),
});

export const listTerms = (tradeNameId: string, language: DocLanguage) =>
  db
    .select()
    .from(termsVersions)
    .where(and(eq(termsVersions.tradeNameId, tradeNameId), eq(termsVersions.language, language)))
    .orderBy(desc(termsVersions.version));
export async function getTerms(id: string) {
  const [row] = await db
    .select({ terms: termsVersions, tradeName: tradeNames })
    .from(termsVersions)
    .innerJoin(tradeNames, eq(tradeNames.id, termsVersions.tradeNameId))
    .where(eq(termsVersions.id, id));
  return row ?? null;
}
/** The version in force: never another trade name's, never another language's. */
export async function activeTerms(
  tx: Tx | typeof db,
  tradeNameId: string,
  language: DocLanguage,
): Promise<TermsRow | null> {
  const [row] = await tx
    .select()
    .from(termsVersions)
    .where(
      and(
        eq(termsVersions.tradeNameId, tradeNameId),
        eq(termsVersions.language, language),
        eq(termsVersions.status, "active"),
      ),
    );
  return row ?? null;
}

async function lock(tx: Tx, id: string) {
  const [row] = await tx.select().from(termsVersions).where(eq(termsVersions.id, id)).for("update");
  if (!row) throw new UserError("common.notFound");
  return row;
}
/** Only a draft can be edited. Anything else becomes a new version, which starts as a draft. */
export async function saveTerms(v: z.output<typeof termsSchema>, userId: string): Promise<string> {
  const { id, ...values } = v;
  return db.transaction(async (tx) => {
    const before = id ? await lock(tx, id) : null;
    const [name] = await tx
      .select()
      .from(tradeNames)
      .where(eq(tradeNames.id, before?.tradeNameId ?? v.tradeNameId))
      .for("update");
    if (!name) throw new UserError("common.notFound");
    const text = {
      versionDate: v.versionDate,
      body: v.body.replace(/\r\n?/g, "\n"),
      withdrawalForm: v.withdrawalForm.replace(/\r\n?/g, "\n"),
    };
    let after: TermsRow;
    if (before?.status === "draft")
      [after] = await tx
        .update(termsVersions)
        .set(text)
        .where(eq(termsVersions.id, before.id))
        .returning();
    else {
      const base = before ?? values;
      const [{ last }] = await tx
        .select({ last: max(termsVersions.version) })
        .from(termsVersions)
        .where(
          and(
            eq(termsVersions.tradeNameId, base.tradeNameId),
            eq(termsVersions.language, base.language),
          ),
        );
      [after] = await tx
        .insert(termsVersions)
        .values({
          ...text,
          tradeNameId: base.tradeNameId,
          language: base.language,
          version: (last ?? 0) + 1,
          createdBy: userId,
        })
        .returning();
    }
    const updated = after.id === before?.id;
    await recordAudit(
      {
        userId,
        action: updated ? "update" : "create",
        entityType: "terms",
        entityId: after.id,
        before: updated ? before : null,
        after,
      },
      tx,
    );
    return after.id;
  });
}
/** Puts a version into force; the one before it goes to the archive. */
export async function activateTerms(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const before = await lock(tx, id);
    if (before.status === "active") return;
    const gaps = unknownGaps(before.body, before.withdrawalForm);
    if (gaps.length) throw new UserError("terms.errors.gaps");
    await tx
      .update(termsVersions)
      .set({ status: "archived" })
      .where(
        and(
          eq(termsVersions.tradeNameId, before.tradeNameId),
          eq(termsVersions.language, before.language),
          eq(termsVersions.status, "active"),
          ne(termsVersions.id, id),
        ),
      );
    const [after] = await tx
      .update(termsVersions)
      .set({ status: "active" })
      .where(eq(termsVersions.id, id))
      .returning();
    await recordAudit(
      {
        userId,
        action: "update",
        entityType: "terms",
        entityId: id,
        before: { status: before.status },
        after: { status: after.status },
      },
      tx,
    );
  });
}
export async function archiveTerms(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const before = await lock(tx, id);
    if (before.status === "archived") return;
    await tx.update(termsVersions).set({ status: "archived" }).where(eq(termsVersions.id, id));
    await recordAudit(
      {
        userId,
        action: "update",
        entityType: "terms",
        entityId: id,
        before: { status: before.status },
        after: { status: "archived" },
      },
      tx,
    );
  });
}
export async function deleteTerms(id: string, userId: string) {
  await db.transaction(async (tx) => {
    const before = await lock(tx, id);
    if (before.status !== "draft" || before.firstSentAt) throw new UserError("terms.errors.used");
    await tx.delete(termsVersions).where(eq(termsVersions.id, id));
    await recordAudit({ userId, action: "delete", entityType: "terms", entityId: id, before }, tx);
  });
}
