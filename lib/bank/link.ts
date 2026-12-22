import "server-only";
import { eq } from "drizzle-orm";
import { bankTransactions, expenses, manualIncome, payments } from "@/db/schema";
import type { Tx } from "@/lib/db";
import { UserError } from "@/lib/errors";

/** A bank transaction explains one record: an expense, an invoice payment or other income. */
export async function setMatched(
  tx: Tx,
  transactionId: string,
  to: { expenseId?: string; incomeId?: string },
) {
  const [t] = await tx
    .select()
    .from(bankTransactions)
    .where(eq(bankTransactions.id, transactionId))
    .for("update");
  if (!t) throw new UserError("common.notFound");
  if (t.matchStatus === "matched") throw new UserError("bank.errors.alreadyMatched");
  if (to.expenseId) {
    const [e] = await tx.select().from(expenses).where(eq(expenses.id, to.expenseId)).for("update");
    if (!e || e.archivedAt) throw new UserError("common.notFound");
    if (e.bankTransactionId) throw new UserError("bank.errors.alreadyMatched");
    await tx
      .update(expenses)
      .set({ bankTransactionId: transactionId })
      .where(eq(expenses.id, to.expenseId));
  }
  if (to.incomeId) {
    const [m] = await tx
      .select()
      .from(manualIncome)
      .where(eq(manualIncome.id, to.incomeId))
      .for("update");
    if (!m || m.deletedAt) throw new UserError("common.notFound");
    if (m.bankTransactionId) throw new UserError("bank.errors.alreadyMatched");
    await tx
      .update(manualIncome)
      .set({ bankTransactionId: transactionId })
      .where(eq(manualIncome.id, to.incomeId));
  }
  await tx
    .update(bankTransactions)
    .set({ matchStatus: "matched" })
    .where(eq(bankTransactions.id, transactionId));
  return t;
}

/** Frees the transaction again. Payments made from it are removed by the caller. */
export async function clearMatch(tx: Tx, transactionId: string) {
  await tx
    .update(expenses)
    .set({ bankTransactionId: null })
    .where(eq(expenses.bankTransactionId, transactionId));
  await tx
    .update(manualIncome)
    .set({ bankTransactionId: null })
    .where(eq(manualIncome.bankTransactionId, transactionId));
  await tx
    .update(payments)
    .set({ bankTransactionId: null })
    .where(eq(payments.bankTransactionId, transactionId));
  await tx
    .update(bankTransactions)
    .set({ matchStatus: "unmatched" })
    .where(eq(bankTransactions.id, transactionId));
}
