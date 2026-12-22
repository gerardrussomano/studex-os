import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { IncomeDialog } from "@/components/book/income-dialog";
import { ActionButton } from "@/components/forms/action-button";
import { EntityForm } from "@/components/forms/entity-form";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { getTransaction, linkedTo, matchOptions, suggestionsFor } from "@/lib/bank/service";
import { formatDateLong, formatDateShort, formatMoney } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { isUuid } from "@/lib/utils";
import { ignoreAction, matchAction, undoMatchAction } from "../../actions";

export const generateMetadata = pageTitle("bank.transaction");

/** One bank transaction: link it, register it, or set it aside. */
export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const txn = isUuid(id) ? await getTransaction(id) : null;
  if (!txn) notFound();
  const { t, locale } = await i18n();
  const open = txn.matchStatus === "unmatched" || txn.matchStatus === "suggested";
  const [options, suggested, links] = await Promise.all([
    open ? matchOptions(txn) : [],
    open ? suggestionsFor([txn]).then((m) => m.get(id)!) : [],
    linkedTo([id]),
  ]);
  const link = links.get(id);
  const details = [
    [t("common.date"), formatDateLong(txn.bookingDate, locale)],
    ["IBAN", txn.counterpartyIban],
    [t("book.fields.description"), txn.description],
    [t("book.fields.reference"), txn.reference],
  ].filter(([, v]) => v);
  return (
    <>
      <PageHeader
        eyebrow={t("bank.transaction")}
        title={txn.counterpartyName ?? t("bank.noName")}
        lead={
          <span className="num font-semibold text-navy-ink">
            {txn.amountCents > 0 ? "+" : ""}
            {formatMoney(txn.amountCents)}
          </span>
        }
        actions={
          open ? (
            <ActionButton
              action={ignoreAction}
              input={{ id }}
              confirm={t("bank.ignoreConfirm")}
              confirmTitle={t("bank.ignore")}
            >
              {t("bank.ignore")}
            </ActionButton>
          ) : (
            <ActionButton
              action={undoMatchAction}
              input={{ id }}
              confirm={link ? t("bank.undoConfirm") : undefined}
            >
              {t(link ? "bank.undo" : "bank.reopen")}
            </ActionButton>
          )
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <dl className="grid gap-4">
            {details.map(([k, v]) => (
              <div key={k}>
                <dt className="type-eyebrow text-muted">{k}</dt>
                <dd className="mt-1 break-words text-navy-ink">{v}</dd>
              </div>
            ))}
            {link ? (
              <div>
                <dt className="type-eyebrow text-muted">{t("bank.link")}</dt>
                <dd className="mt-1">
                  <Link href={link.href} className="text-navy-ink underline underline-offset-4">
                    {link.label}
                  </Link>
                </dd>
              </div>
            ) : null}
          </dl>
        </Card>
        {open ? (
          <div className="grid gap-6">
            <Card>
              <CardTitle className="mb-3">{t("bank.linkExisting")}</CardTitle>
              {options.length ? (
                <EntityForm
                  variant="plain"
                  action={matchAction}
                  hidden={{ id }}
                  submitLabel={t("bank.linkButton")}
                  submitVariant="ghost"
                  defaults={{
                    target: suggested[0] ? `${suggested[0].kind}:${suggested[0].id}` : "",
                  }}
                  sections={[
                    {
                      fields: [
                        {
                          name: "target",
                          label: t(txn.amountCents > 0 ? "bank.invoice" : "bank.expense"),
                          type: "select",
                          wide: true,
                          emptyOption: t("common.choose"),
                          options: options.map((o) => ({
                            value: `${o.kind}:${o.id}`,
                            label: `${o.label} · ${formatDateShort(o.date, locale)} · ${formatMoney(o.amountCents)}`,
                          })),
                        },
                      ],
                    },
                  ]}
                />
              ) : (
                <p className="text-[0.95rem] text-text">{t("bank.nothingOpen")}</p>
              )}
            </Card>
            <Card>
              <CardTitle className="mb-1">{t("bank.registerNew")}</CardTitle>
              <p className="mb-4 text-[0.95rem] text-text">{t("bank.registerHelp")}</p>
              {txn.amountCents < 0 ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/book/expenses/new?transaction=${id}`}>{t("book.newExpense")}</Link>
                </Button>
              ) : (
                <IncomeDialog
                  bankTransactionId={id}
                  defaults={{
                    date: txn.bookingDate,
                    description: (txn.description ?? txn.counterpartyName ?? "").slice(0, 300),
                    amountExclCents: moneyInput(txn.amountCents),
                    vatCode: "exempt",
                  }}
                />
              )}
            </Card>
          </div>
        ) : null}
      </div>
    </>
  );
}
