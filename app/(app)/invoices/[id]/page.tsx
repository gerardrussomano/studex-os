import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { ActionButton } from "@/components/forms/action-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { InvoiceBadge } from "@/components/invoices/badges";
import { CopyLink } from "@/components/invoices/copy-link";
import { DocumentPreview } from "@/components/invoices/document-preview";
import { SendDialog } from "@/components/invoices/send-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { Notice } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { PAYMENT_METHODS } from "@/lib/book/constants";
import { db } from "@/lib/db";
import { formatDateShort, formatMoney, todayInAmsterdam } from "@/lib/format";
import { formatDocDate } from "@/lib/i18n/documents";
import { i18n, pageTitle } from "@/lib/i18n/server";
import type { Problem } from "@/lib/invoices/check";
import { documentModel, prepare } from "@/lib/invoices/issue";
import { draftInvoiceEmail, invoiceEmail, remindersOf } from "@/lib/invoices/send";
import { customerKey, getInvoice } from "@/lib/invoices/service";
import { payUrl } from "@/lib/links";
import { moneyInput } from "@/lib/money";
import { enumOptions } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";
import {
  creditNoteAction,
  deleteDraftAction,
  deletePaymentAction,
  issueAndSendAction,
  issueInvoiceAction,
  markSentAction,
  pauseRemindersAction,
  recordPaymentAction,
  sendInvoiceAction,
} from "../actions";

export const generateMetadata = pageTitle("invoices.invoice");

const link = "underline underline-offset-4";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const d = isUuid(id) ? await getInvoice(id) : null;
  if (!d) notFound();
  const { invoice: i } = d;
  const today = todayInAmsterdam();
  const draft = i.status === "draft";
  const credit = i.kind === "credit_note";
  const [{ t, locale }, { model }, problems, mail, reminders] = await Promise.all([
    i18n(),
    documentModel(id, today),
    draft ? db.transaction(async (tx) => (await prepare(tx, i, today)).problems) : [],
    draft ? draftInvoiceEmail(id) : invoiceEmail(id),
    remindersOf(id),
  ]);
  const date = (v: string) => formatDateShort(v, locale);
  const [kind, party] = customerKey(i).split(":");
  const customerHref =
    kind === "contact" ? `/contacts/${party}` : `/contacts/organisations/${party}`;
  /** Where each missing thing is filled in. */
  const fix: Partial<Record<Problem, string>> = {
    company: "/settings/company",
    customerName: `${customerHref}/edit`,
    customerAddress: `${customerHref}/edit`,
    customerVat: `${customerHref}/edit`,
    korText: "/settings/tax",
    reverseText: "/settings/tax",
    exemptText: "/settings/tax",
  };
  const openCents = d.openCents;
  const payment = (
    <FormDialog
      key={openCents}
      trigger={t(credit ? "invoices.registerRefund" : "invoices.registerPayment")}
      title={t(credit ? "invoices.registerRefund" : "invoices.registerPayment")}
      description={t(credit ? "invoices.refundHelp" : "invoices.paymentHelp")}
      action={recordPaymentAction}
      hidden={{ invoiceId: id }}
      defaults={{
        amountCents: moneyInput(openCents),
        date: today,
        method: "bank_transfer",
        notes: "",
      }}
      sections={[
        {
          fields: [
            { name: "amountCents", label: t("common.amount"), type: "money" },
            { name: "date", label: t("common.date"), type: "date" },
            {
              name: "method",
              label: t("invoices.fields.method"),
              type: "select",
              options: enumOptions(t, "paymentMethods", PAYMENT_METHODS),
            },
            { name: "notes", label: t("invoices.fields.paymentNotes"), optional: true },
          ],
        },
      ]}
    />
  );
  return (
    <>
      <PageHeader
        eyebrow={t(credit ? "invoices.creditNote" : "invoices.invoice")}
        title={i.number ?? t(credit ? "invoices.creditDraft" : "invoices.draft")}
        lead={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <InvoiceBadge status={i.status} kind={i.kind} />
            <span>
              {d.customer} · {formatMoney(model.totalInclCents)}
            </span>
          </span>
        }
        actions={
          draft ? (
            <>
              <ActionButton
                action={deleteDraftAction}
                input={{ id }}
                variant="quiet"
                confirm={t("invoices.deleteDraftConfirm")}
              >
                {t("common.delete")}
              </ActionButton>
              <Button asChild variant="ghost" size="sm">
                <Link href={`/invoices/${id}/edit`}>{t("common.edit")}</Link>
              </Button>
              <ActionButton
                action={issueInvoiceAction}
                input={{ id, expectedTotalCents: model.totalInclCents }}
                disabled={problems.length > 0}
                confirmTitle={t("invoices.issueTitle")}
                confirm={t("invoices.issueConfirm", { total: formatMoney(model.totalInclCents) })}
              >
                {t(credit ? "invoices.issueCredit" : "invoices.issue")}
              </ActionButton>
              <SendDialog
                id={id}
                mail={mail}
                values={{
                  number: t("invoices.numberLater"),
                  dueDate: model.dueDate ? formatDocDate(model.dueDate, i.language) : "",
                }}
                issue={{ expectedTotalCents: model.totalInclCents }}
                kind={i.kind}
                action={issueAndSendAction}
                trigger={t("invoices.issueAndSend")}
                variant="primary"
                disabled={problems.length > 0}
              />
            </>
          ) : (
            <>
              {!credit && i.status !== "credited" ? (
                <ActionButton
                  action={creditNoteAction}
                  input={{ id }}
                  variant="quiet"
                  confirm={t("invoices.creditConfirm")}
                >
                  {t("invoices.makeCredit")}
                </ActionButton>
              ) : null}
              {openCents ? payment : null}
              <SendDialog
                id={id}
                mail={mail}
                kind={i.kind}
                action={sendInvoiceAction}
                trigger={t(i.sentAt ? "invoices.sendAgain" : "invoices.send")}
                variant={i.sentAt ? "ghost" : "primary"}
              />
            </>
          )
        }
      />
      <div className="grid gap-6">
        {problems.length ? (
          <Notice tone="warning" title={t("invoices.missing")}>
            <ul className="mt-1 list-disc pl-5">
              {problems.map((p) => (
                <li key={p}>
                  {t(`invoices.problems.${p}`)}{" "}
                  <Link href={fix[p] ?? `/invoices/${id}/edit`} className={link}>
                    {t("invoices.fix")}
                  </Link>
                </li>
              ))}
            </ul>
          </Notice>
        ) : null}
        {draft && d.planned ? (
          <Notice tone="warning">
            {t("invoices.planAlso")}{" "}
            <Link href={`/projects/${i.projectId}?tab=invoices`} className={link}>
              {t("invoices.seePlan")}
            </Link>
          </Notice>
        ) : null}
        {d.overpaidCents ? (
          <Notice tone="warning">
            {t("invoices.overpaid", { amount: formatMoney(d.overpaidCents) })}
          </Notice>
        ) : null}
        {!draft && !i.sentAt ? <Notice tone="info">{t("invoices.notSentYet")}</Notice> : null}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>{t("invoices.document")}</CardTitle>
              <Button asChild variant="ghost" size="sm">
                <a href={`/api/invoices/${id}/pdf`} target="_blank" rel="noopener">
                  {t(draft ? "invoices.previewPdf" : "invoices.openPdf")}
                </a>
              </Button>
            </CardHeader>
            <DocumentPreview model={model} />
          </Card>
          <div className="grid gap-6">
            <Card>
              <CardTitle className="mb-4">{t("invoices.details")}</CardTitle>
              <Details
                items={[
                  [
                    t("invoices.fields.customer"),
                    <Link key="c" href={customerHref} className={link}>
                      {d.customer}
                    </Link>,
                  ],
                  [t("invoices.fields.tradeName"), d.tradeName.name],
                  [
                    t("invoices.fields.project"),
                    i.projectId ? (
                      <Link key="p" href={`/projects/${i.projectId}?tab=invoices`} className={link}>
                        {d.projectName}
                      </Link>
                    ) : null,
                  ],
                  [
                    t("invoices.corrects"),
                    d.original ? (
                      <Link key="o" href={`/invoices/${d.original.id}`} className={link}>
                        {d.original.number}
                      </Link>
                    ) : null,
                  ],
                  [
                    t("invoices.creditNotes"),
                    d.creditNotes.length ? (
                      <span key="n" className="grid gap-1">
                        {d.creditNotes.map((n) => (
                          <Link key={n.id} href={`/invoices/${n.id}`} className={link}>
                            {n.number ?? t("invoices.creditDraft")}
                          </Link>
                        ))}
                      </span>
                    ) : null,
                  ],
                  [
                    t("invoices.quote"),
                    i.quoteId ? (
                      <Link key="q" href={`/invoices/quotes/${i.quoteId}`} className={link}>
                        {d.quoteNumber}
                      </Link>
                    ) : null,
                  ],
                  [t("invoices.issueDate"), i.issueDate && date(i.issueDate)],
                  [t("invoices.due"), i.dueDate && date(i.dueDate)],
                  [t("invoices.sentOn"), i.sentAt && date(todayInAmsterdam(i.sentAt))],
                  [t("invoices.open"), !draft && openCents ? formatMoney(openCents) : null],
                ]}
              />
              {!draft ? (
                <div className="mt-4 flex flex-wrap gap-3">
                  {!credit && openCents > 0 ? (
                    <CopyLink url={payUrl(id)}>{t("invoices.copyPayLink")}</CopyLink>
                  ) : null}
                  {!i.sentAt ? (
                    <ActionButton action={markSentAction} input={{ id }}>
                      {t("invoices.markSent")}
                    </ActionButton>
                  ) : null}
                </div>
              ) : null}
            </Card>
            {!draft ? (
              <Card>
                <CardTitle className="mb-4">
                  {t(credit ? "invoices.refunds" : "invoices.payments")}
                </CardTitle>
                {d.payments.length ? (
                  <ul className="border-t border-line">
                    {d.payments.map((p) => (
                      <li key={p.id} className="flex items-center gap-3 border-b border-line py-3">
                        <span className="min-w-0 flex-1">
                          <span className="num block font-medium text-navy-ink">
                            {formatMoney(p.amountCents)}
                          </span>
                          <span className="block text-sm">
                            {date(todayInAmsterdam(p.paidAt))} · {t(`paymentMethods.${p.method}`)}
                            {p.notes ? ` · ${p.notes}` : ""}
                          </span>
                        </span>
                        {p.provider === "mollie" ? null : (
                          <ActionButton
                            action={deletePaymentAction}
                            input={{ id: p.id }}
                            variant="quiet"
                            confirm={t("invoices.deletePaymentConfirm")}
                          >
                            {t("common.delete")}
                          </ActionButton>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted">{t("invoices.noPayments")}</p>
                )}
              </Card>
            ) : null}
            {!draft && !credit && openCents > 0 ? (
              <Card>
                <CardTitle className="mb-2">{t("invoices.reminders")}</CardTitle>
                <p className="mb-4 text-[0.95rem]">
                  {reminders.length
                    ? t("invoices.remindersSent", {
                        dates: reminders.map((r) => date(todayInAmsterdam(r.sentAt))).join(", "),
                      })
                    : t(i.remindersPaused ? "invoices.remindersOffHelp" : "invoices.remindersHelp")}
                </p>
                <ActionButton
                  action={pauseRemindersAction}
                  input={{ id, paused: !i.remindersPaused }}
                >
                  {t(i.remindersPaused ? "invoices.resumeReminders" : "invoices.pauseReminders")}
                </ActionButton>
              </Card>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
