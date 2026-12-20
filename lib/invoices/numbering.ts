import { and, eq, max, sql } from "drizzle-orm";
import type { Db, Tx } from "@/lib/db";
import { invoices, numberSequences, quotes } from "@/db/schema";

export type SequenceKind = "invoice" | "credit_note" | "quote";

export { formatDocumentNumber } from "./format-number";

export { PREFIX_RE } from "./prefix";

/**
 * Takes the next number of a series inside the caller's transaction.
 * The row lock (SELECT … FOR UPDATE through the upsert) serialises
 * concurrent issuers, and because the increment commits or rolls back with
 * the invoice itself, the series never has gaps or duplicates.
 */
export async function takeNextNumber(
  tx: Tx,
  tradeNameId: string,
  kind: SequenceKind,
  year: number,
): Promise<number> {
  await tx
    .insert(numberSequences)
    .values({ tradeNameId, kind, year, nextNumber: 1 })
    .onConflictDoNothing({
      target: [numberSequences.tradeNameId, numberSequences.kind, numberSequences.year],
    });
  const [row] = await tx
    .update(numberSequences)
    .set({ nextNumber: sql`${numberSequences.nextNumber} + 1` })
    .where(
      and(
        eq(numberSequences.tradeNameId, tradeNameId),
        eq(numberSequences.kind, kind),
        eq(numberSequences.year, year),
      ),
    )
    .returning({ taken: sql<number>`${numberSequences.nextNumber} - 1` });
  if (!row) throw new Error("Number sequence missing");
  return Number(row.taken);
}

/** Next number that would be used (read-only, for previews in Ajustes). */
export async function peekNextNumber(
  db: Db | Tx,
  tradeNameId: string,
  kind: SequenceKind,
  year: number,
) {
  const [row] = await db
    .select({ n: numberSequences.nextNumber })
    .from(numberSequences)
    .where(
      and(
        eq(numberSequences.tradeNameId, tradeNameId),
        eq(numberSequences.kind, kind),
        eq(numberSequences.year, year),
      ),
    );
  return row?.n ?? 1;
}

/** Highest number already used in a series (0 if none). The next number may never go at or below it. */
export async function highestUsedNumber(
  db: Db | Tx,
  tradeNameId: string,
  kind: SequenceKind,
  year: number,
) {
  if (kind === "quote") {
    const [row] = await db
      .select({ n: max(quotes.sequenceNumber) })
      .from(quotes)
      .where(and(eq(quotes.tradeNameId, tradeNameId), eq(quotes.seriesYear, year)));
    return Number(row?.n ?? 0);
  }
  const [row] = await db
    .select({ n: max(invoices.sequenceNumber) })
    .from(invoices)
    .where(
      and(
        eq(invoices.tradeNameId, tradeNameId),
        eq(invoices.kind, kind),
        eq(invoices.seriesYear, year),
      ),
    );
  return Number(row?.n ?? 0);
}

/**
 * Sets the starting number of a series (Ajustes → Marcas), e.g. to continue
 * a numbering from another tool. Only allowed while nothing has been issued
 * in that series and year: afterwards a change would leave a gap or a
 * duplicate, so the system owns the number.
 */
export async function setNextNumber(
  tx: Tx,
  tradeNameId: string,
  kind: SequenceKind,
  year: number,
  next: number,
) {
  if (!Number.isInteger(next) || next < 1)
    return { ok: false as const, reason: "invalid" as const };
  // Lock the sequence row first. takeNextNumber locks the same row, so no number
  // can be issued between the check below and the update.
  await tx
    .insert(numberSequences)
    .values({ tradeNameId, kind, year, nextNumber: 1 })
    .onConflictDoNothing();
  await tx
    .select({ id: numberSequences.id })
    .from(numberSequences)
    .where(
      and(
        eq(numberSequences.tradeNameId, tradeNameId),
        eq(numberSequences.kind, kind),
        eq(numberSequences.year, year),
      ),
    )
    .for("update");
  const used = await highestUsedNumber(tx, tradeNameId, kind, year);
  if (used > 0) return { ok: false as const, reason: "locked" as const, used };
  await tx
    .update(numberSequences)
    .set({ nextNumber: next })
    .where(
      and(
        eq(numberSequences.tradeNameId, tradeNameId),
        eq(numberSequences.kind, kind),
        eq(numberSequences.year, year),
      ),
    );
  return { ok: true as const };
}
