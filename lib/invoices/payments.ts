import "server-only";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { invoices, payments } from "@/db/schema";
import { recordAudit } from "@/lib/audit";
import { clearMatch } from "@/lib/bank/link";
import type { PaymentMethod } from "@/lib/book/constants";
import { amsterdamToUtc } from "@/lib/dates";
import { db, type Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { todayInAmsterdam } from "@/lib/format";
import { invoiceStatusOf } from "./status";

/** What credit notes have taken off an invoice (zero or negative). */
export async function creditedCents(tx: Tx | typeof db, invoiceId: string): Promise<number> {
  const [{ n }] = await tx
    .select({ n: sql<number>`coalesce(sum(${invoices.totalInclCents}), 0)::int` })
    .from(invoices)
    .where(
      and(
        eq(invoices.creditedInvoiceId, invoiceId),
        eq(invoices.kind, "credit_note"),
        ne(invoices.status, "draft"),
        isNull(invoices.deletedAt),
      ),
    );
  return n;
}

/** Recomputes the paid amount and the status from the payments and credit notes. */
export async function syncInvoice(tx: Tx, invoiceId: string, today = todayInAmsterdam()) {
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).for("update");
  if (!inv || inv.status === "draft") return;
  const [{ paid, last }] = await tx
    .select({
      paid: sql<number>`coalesce(sum(${payments.amountCents}), 0)::int`,
      last: sql<string | null>`max(${payments.paidAt})`,
    })
    .from(payments)
    .where(and(eq(payments.invoiceId, invoiceId), isNull(payments.deletedAt)));
  const credited = inv.kind === "invoice" ? await creditedCents(tx, invoiceId) : 0;
  const status = invoiceStatusOf(
    {
      kind: inv.kind,
      totalCents: inv.totalInclCents,
      paidCents: paid,
      creditedCents: credited,
      dueDate: inv.dueDate,
      sent: Boolean(inv.sentAt),
    },
    today,
  );
  const settled = status === "paid";
  await tx
    .update(invoices)
    .set({
      amountPaidCents: paid,
      status,
      paidAt: settled ? (last ? new Date(last) : (inv.paidAt ?? new Date())) : null,
    })
    .where(eq(invoices.id, invoiceId));
}

export interface PaymentInput {
  invoiceId: string;
  amountCents: number;
  /** ISO date in Amsterdam. */
  date: string;
  method: PaymentMethod;
  provider?: "manual" | "bank" | "mollie";
  providerPaymentId?: string | null;
  bankTransactionId?: string | null;
  notes?: string | null;
}
/** Registers money received (or, on a credit note, paid back: a negative amount). */
export async function recordPayment(tx: Tx, p: PaymentInput, userId: string | null) {
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, p.invoiceId)).for("update");
  if (!inv || inv.deletedAt) throw new UserError("common.notFound");
  if (inv.status === "draft") throw new UserError("payments.errors.draft");
  const credited = inv.kind === "invoice" ? await creditedCents(tx, inv.id) : 0;
  const open = inv.totalInclCents + credited - inv.amountPaidCents;
  // An online refund or chargeback takes back money of an invoice.
  const wrongSign =
    p.amountCents === 0 ||
    (p.provider !== "mollie" && p.amountCents < 0 !== inv.totalInclCents < 0);
  // Money that really arrived is always recorded; a typed amount can't exceed what is open.
  if (
    wrongSign ||
    ((p.provider ?? "manual") === "manual" && Math.abs(p.amountCents) > Math.abs(open))
  )
    throw new UserError("payments.errors.amount", "amountCents");
  const [row] = await tx
    .insert(payments)
    .values({
      invoiceId: p.invoiceId,
      amountCents: p.amountCents,
      paidAt: amsterdamToUtc(p.date, "12:00"),
      method: p.method,
      provider: p.provider ?? "manual",
      providerPaymentId: p.providerPaymentId,
      bankTransactionId: p.bankTransactionId,
      notes: p.notes,
      createdBy: userId,
    })
    .returning();
  await recordAudit(
    { userId, action: "create", entityType: "payment", entityId: row.id, after: row },
    tx,
  );
  await syncInvoice(tx, p.invoiceId);
  return row;
}

export async function deletePaymentIn(tx: Tx, id: string, userId: string) {
  const [before] = await tx.select().from(payments).where(eq(payments.id, id)).for("update");
  if (!before || before.deletedAt) throw new UserError("common.notFound");
  if (before.provider === "mollie") throw new UserError("payments.errors.provider");
  await tx.update(payments).set({ deletedAt: new Date() }).where(eq(payments.id, id));
  if (before.bankTransactionId) await clearMatch(tx, before.bankTransactionId);
  await recordAudit({ userId, action: "delete", entityType: "payment", entityId: id, before }, tx);
  await syncInvoice(tx, before.invoiceId);
}
export const deletePayment = (id: string, userId: string) =>
  db.transaction((tx) => deletePaymentIn(tx, id, userId));
