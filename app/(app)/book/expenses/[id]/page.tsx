import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { ExpenseForm } from "@/components/book/expense-form";
import { expenseSections } from "@/components/book/expense-fields";
import { FileList } from "@/components/files/file-list";
import { ActionButton } from "@/components/forms/action-button";
import { Card, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { getExpense } from "@/lib/book/expenses";
import { formatMoney } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { receiptReader } from "@/lib/ocr/receipt";
import { getSetting } from "@/lib/settings";
import { isUuid } from "@/lib/utils";
import { rateOf, vatFromInclusive } from "@/lib/vat";
import { archiveExpenseAction, reimburseAction } from "../../actions";

export const generateMetadata = pageTitle("book.expense");

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const e = isUuid(id) ? await getExpense(id) : null;
  if (!e) notFound();
  const [{ t }, sections, rates] = await Promise.all([
    i18n(),
    expenseSections(e.categoryId),
    getSetting("vat.rates"),
  ]);
  const usual = vatFromInclusive(e.amountInclCents, rateOf(e.vatCode, rates));
  const archived = Boolean(e.archivedAt);
  return (
    <>
      <PageHeader
        eyebrow={t("book.expense")}
        title={e.supplier}
        lead={t("book.expenseLead", {
          amount: formatMoney(e.amountInclCents),
          vat: formatMoney(e.vatAmountCents),
        })}
        actions={
          <>
            {e.paidBy === "user" ? (
              <ActionButton action={reimburseAction} input={{ ids: [id], done: !e.reimbursedAt }}>
                {t(e.reimbursedAt ? "book.undoReimbursed" : "book.markReimbursed")}
              </ActionButton>
            ) : null}
            {e.bankTransactionId ? null : (
              <ActionButton
                action={archiveExpenseAction}
                input={{ id, archived: !archived }}
                confirm={archived ? undefined : t("book.archiveConfirm")}
              >
                {t(archived ? "book.restore" : "book.archive")}
              </ActionButton>
            )}
          </>
        }
      />
      <div className="grid gap-6">
        {archived ? <Notice tone="info">{t("book.isArchived")}</Notice> : null}
        {e.bankTransactionId ? (
          <Notice tone="info">
            {t("book.isMatched")}{" "}
            <Link href={`/book/bank/${e.bankTransactionId}`} className="underline">
              {t("book.seeTransaction")}
            </Link>
          </Notice>
        ) : null}
        {e.files.length ? (
          <Card>
            <CardTitle className="mb-3">{t("book.savedReceipts")}</CardTitle>
            <FileList items={e.files} removable={false} />
          </Card>
        ) : null}
        <ExpenseForm
          id={id}
          canRead={receiptReader() !== null}
          defaults={{
            supplier: e.supplier,
            date: e.date,
            categoryId: e.categoryId,
            tradeNameId: e.tradeNameId ?? "",
            description: e.description ?? "",
            amountInclCents: moneyInput(e.amountInclCents),
            vatCode: e.vatCode,
            // Empty when it is the calculated amount, so it follows the total and the rate.
            vatAmountCents: e.vatAmountCents === usual ? "" : moneyInput(e.vatAmountCents),
            paidBy: e.paidByUserId ?? "company",
            paymentMethod: e.paymentMethod ?? "",
            projectId: e.projectId ?? "",
            notes: e.notes ?? "",
          }}
          sections={sections}
        />
      </div>
    </>
  );
}
