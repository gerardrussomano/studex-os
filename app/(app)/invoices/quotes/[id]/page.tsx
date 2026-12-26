import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { ActionButton } from "@/components/forms/action-button";
import { QuoteBadge } from "@/components/invoices/badges";
import { CopyLink } from "@/components/invoices/copy-link";
import { DocumentPreview } from "@/components/invoices/document-preview";
import { SendDialog } from "@/components/invoices/send-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { Notice } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { formatDateShort, formatMoney, todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { customerKey } from "@/lib/invoices/service";
import { quoteUrl } from "@/lib/links";
import { getQuote, quoteEmail, quoteModel } from "@/lib/quotes/service";
import { isUuid } from "@/lib/utils";
import { AgreementPage } from "./agreement";
import {
  acceptQuoteAction,
  deleteQuoteAction,
  duplicateQuoteAction,
  markQuoteSentAction,
  quoteInvoiceAction,
  rejectQuoteAction,
  sendQuoteAction,
} from "../../actions";

export const generateMetadata = pageTitle("invoices.quote");
const link = "underline underline-offset-4";

export default async function QuotePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const d = isUuid(id) ? await getQuote(id) : null;
  if (!d) notFound();
  if (d.quote.flow === "contract") return <AgreementPage d={d} />;
  const { quote: q, invoice } = d;
  const [{ t, locale }, m, mail] = await Promise.all([i18n(), quoteModel(id), quoteEmail(id)]);
  const problems = q.status === "draft" ? m.problems : [];
  const date = (v: string | Date) =>
    formatDateShort(typeof v === "string" ? v : todayInAmsterdam(v), locale);
  const [kind, party] = customerKey(q).split(":");
  const customerHref =
    kind === "contact" ? `/contacts/${party}` : `/contacts/organisations/${party}`;
  const open = q.status === "sent" || q.status === "expired";
  const accepted = q.status === "accepted" || q.status === "converted";
  const send = (
    <SendDialog
      id={id}
      mail={mail}
      values={{ number: t("invoices.numberLater") }}
      action={sendQuoteAction}
      trigger={t(q.status === "draft" ? "invoices.sendQuote" : "invoices.sendAgain")}
      variant={q.status === "draft" ? "primary" : "ghost"}
      kind="quote"
    />
  );
  return (
    <>
      <PageHeader
        eyebrow={t("invoices.quote")}
        title={q.number ?? t("invoices.quoteDraft")}
        lead={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <QuoteBadge status={q.status} />
            <span>
              {m.model.customer.name} · {formatMoney(m.model.totalInclCents)}
            </span>
          </span>
        }
        actions={
          <>
            {q.status === "draft" ? (
              <>
                {q.number ? (
                  <ActionButton
                    action={rejectQuoteAction}
                    input={{ id }}
                    variant="quiet"
                    confirm={t("invoices.withdrawConfirm")}
                  >
                    {t("invoices.withdraw")}
                  </ActionButton>
                ) : (
                  <ActionButton
                    action={deleteQuoteAction}
                    input={{ id }}
                    variant="quiet"
                    confirm={t("invoices.deleteQuoteConfirm")}
                  >
                    {t("common.delete")}
                  </ActionButton>
                )}
                <Button asChild variant="ghost" size="sm">
                  <Link href={`/invoices/quotes/${id}/edit`}>{t("common.edit")}</Link>
                </Button>
                {problems.length ? null : send}
              </>
            ) : (
              <ActionButton action={duplicateQuoteAction} input={{ id }} variant="quiet">
                {t("invoices.duplicate")}
              </ActionButton>
            )}
            {open ? (
              <>
                <ActionButton
                  action={rejectQuoteAction}
                  input={{ id }}
                  variant="quiet"
                  confirm={t("invoices.rejectConfirm")}
                >
                  {t("invoices.reject")}
                </ActionButton>
                {q.status === "sent" ? send : null}
                <ActionButton
                  action={acceptQuoteAction}
                  input={{ id }}
                  variant="primary"
                  confirm={t("invoices.acceptConfirm")}
                >
                  {t("invoices.accept")}
                </ActionButton>
              </>
            ) : null}
            {accepted ? (
              invoice ? (
                <Button asChild size="sm">
                  <Link href={`/invoices/${invoice.id}`}>{t("invoices.seeInvoice")}</Link>
                </Button>
              ) : q.totalInclCents === 0 ? null : (
                <ActionButton action={quoteInvoiceAction} input={{ id }} variant="primary">
                  {t("invoices.makeInvoice")}
                </ActionButton>
              )
            ) : null}
          </>
        }
      />
      <div className="grid gap-6">
        {q.status === "draft" && d.replaces ? (
          <Notice tone="info">
            {t("invoices.replacesQuote", { number: d.replaces.number ?? "" })}
          </Notice>
        ) : null}
        {problems.length ? (
          <Notice tone="warning" title={t("invoices.missingQuote")}>
            <ul className="mt-1 list-disc pl-5">
              {problems.map((p) => (
                <li key={p}>
                  {t(`invoices.problems.${p}`)}{" "}
                  <Link
                    href={
                      p === "company"
                        ? "/settings/company"
                        : p.endsWith("Text")
                          ? "/settings/tax"
                          : `/invoices/quotes/${id}/edit`
                    }
                    className={link}
                  >
                    {t("invoices.fix")}
                  </Link>
                </li>
              ))}
            </ul>
          </Notice>
        ) : null}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader>
              <CardTitle>{t("invoices.document")}</CardTitle>
              <Button asChild variant="ghost" size="sm">
                <a href={`/api/quotes/${id}/pdf`} target="_blank" rel="noopener">
                  {t(q.status === "draft" ? "invoices.previewPdf" : "invoices.openPdf")}
                </a>
              </Button>
            </CardHeader>
            <DocumentPreview model={m.model} />
          </Card>
          <Card>
            <CardTitle className="mb-4">{t("invoices.details")}</CardTitle>
            <Details
              items={[
                [
                  t("invoices.fields.customer"),
                  <Link key="c" href={customerHref} className={link}>
                    {m.model.customer.name}
                  </Link>,
                ],
                [t("invoices.fields.tradeName"), m.tradeName.name],
                [
                  t("invoices.fields.project"),
                  q.projectId ? (
                    <Link key="p" href={`/projects/${q.projectId}?tab=invoices`} className={link}>
                      {d.projectName}
                    </Link>
                  ) : null,
                ],
                [t("invoices.validUntil"), q.validUntil && date(q.validUntil)],
                [t("invoices.sentOn"), q.sentAt && date(q.sentAt)],
                [t("invoices.acceptedOn"), q.acceptedAt && date(q.acceptedAt)],
                [t("invoices.acceptedBy"), q.acceptedByName],
              ]}
            />
            <div className="mt-4 flex flex-wrap gap-3">
              {q.status === "sent" ? (
                <CopyLink url={quoteUrl(id)}>{t("invoices.copyQuoteLink")}</CopyLink>
              ) : null}
              {q.status === "draft" && !problems.length ? (
                <ActionButton
                  action={markQuoteSentAction}
                  input={{ id }}
                  confirm={t("invoices.markQuoteSentConfirm")}
                >
                  {t("invoices.markSent")}
                </ActionButton>
              ) : null}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
