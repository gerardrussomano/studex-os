import { inArray } from "drizzle-orm";
import { PageHeader } from "@/components/brand/page-header";
import { ExpenseForm } from "@/components/book/expense-form";
import { expenseSections } from "@/components/book/expense-fields";
import { files } from "@/db/schema";
import { requireUser } from "@/lib/auth/session";
import { getTransaction } from "@/lib/bank/service";
import { db } from "@/lib/db";
import { todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { receiptReader } from "@/lib/ocr/receipt";
import { type Params, readParams } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";

export const generateMetadata = pageTitle("book.newExpense");

/** ?file= a receipt waiting to be registered; ?transaction= a bank payment. */
export default async function NewExpensePage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const fileIds = (p.file ?? "").split(",").filter(isUuid).slice(0, 20);
  const [{ t }, sections, found, txn] = await Promise.all([
    i18n(),
    expenseSections(),
    fileIds.length ? db.select().from(files).where(inArray(files.id, fileIds)) : [],
    p.transaction && isUuid(p.transaction) ? getTransaction(p.transaction) : null,
  ]);
  const open = txn && txn.matchStatus !== "matched" ? txn : null;
  return (
    <>
      <PageHeader eyebrow={t("nav.book")} title={t("book.newExpense")} />
      <ExpenseForm
        canRead={receiptReader() !== null}
        bankTransactionId={open?.id}
        initialFiles={found
          .filter((f) => f.entityType === "expense" && !f.entityId && !f.deletedAt)
          .map((f) => ({ id: f.id, name: f.originalName }))}
        defaults={{
          supplier: open?.counterpartyName ?? "",
          date: open?.bookingDate ?? todayInAmsterdam(),
          categoryId: "",
          tradeNameId: "",
          description: "",
          amountInclCents: open ? moneyInput(-open.amountCents) : "",
          vatCode: "standard_21",
          vatAmountCents: "",
          paidBy: "company",
          paymentMethod: open ? "bank_transfer" : "",
          projectId: "",
          notes: "",
        }}
        sections={sections}
      />
    </>
  );
}
