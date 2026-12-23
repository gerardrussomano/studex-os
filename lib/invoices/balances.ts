import "server-only";
import { and, isNull, ne } from "drizzle-orm";
import { invoices } from "@/db/schema";
import { db } from "@/lib/db";

export type InvoiceRow = typeof invoices.$inferSelect;

/**
 * What is still to be paid on each issued document. An invoice and its credit
 * notes are settled together: the invoice is open for what is left after them,
 * and a credit note only for money that has to go back (negative).
 */
export async function openBalances(): Promise<{ invoice: InvoiceRow; openCents: number }[]> {
  const rows = await db
    .select()
    .from(invoices)
    .where(and(ne(invoices.status, "draft"), isNull(invoices.deletedAt)));
  return balancesOf(rows);
}

/** Pure part of `openBalances`, for documents already read. */
export function balancesOf<
  T extends Pick<
    InvoiceRow,
    "id" | "kind" | "creditedInvoiceId" | "totalInclCents" | "amountPaidCents"
  >,
>(rows: T[]): { invoice: T; openCents: number }[] {
  const notes = new Map<string, T[]>();
  for (const r of rows)
    if (r.kind === "credit_note") {
      const list = notes.get(r.creditedInvoiceId!) ?? [];
      list.push(r);
      notes.set(r.creditedInvoiceId!, list);
    }
  return rows
    .filter((r) => r.kind === "invoice")
    .flatMap((invoice) => {
      const own = notes.get(invoice.id) ?? [];
      const open = [invoice, ...own].reduce((n, r) => n + r.totalInclCents - r.amountPaidCents, 0);
      if (open > 0) return [{ invoice, openCents: open }];
      let back = open;
      return own.flatMap((note) => {
        const part = Math.max(back, Math.min(0, note.totalInclCents - note.amountPaidCents));
        back -= part;
        return part < 0 ? [{ invoice: note, openCents: part }] : [];
      });
    });
}
