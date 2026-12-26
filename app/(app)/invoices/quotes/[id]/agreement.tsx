import Link from "next/link";
import { ContractView } from "@/components/agreements/contract-view";
import { NewLinkButton } from "@/components/agreements/new-link-button";
import { PaperDialog } from "@/components/agreements/paper-dialog";
import { PageHeader } from "@/components/brand/page-header";
import { ActionButton } from "@/components/forms/action-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { QuoteBadge } from "@/components/invoices/badges";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { Notice, StatusBadge } from "@/components/ui/status";
import { draftAgreement, type SignerRow } from "@/lib/agreements/model";
import { holdUntil } from "@/lib/agreements/period";
import { isOpen, signingPower } from "@/lib/agreements/service";
import { canWithdraw, paidOn, withdrawalOf } from "@/lib/agreements/withdrawal";
import { requireUser } from "@/lib/auth/session";
import { amsterdamParts } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatDateLong, formatMoney, todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import type { getQuote } from "@/lib/quotes/service";
import { deleteQuoteAction, rejectQuoteAction } from "../../actions";
import {
  birthDateAction,
  cancelLinksAction,
  copyAgreementAction,
  decideRefundAction,
  markAgreementSentAction,
  markRefundedAction,
  newVersionAction,
  paymentInvoiceAction,
  recordWithdrawalAction,
  resendLinkAction,
  sendAgreementAction,
  sendCopiesAction,
  signForStudexAction,
} from "../agreement-actions";

const link = "underline underline-offset-4";

/** A quote that is signed as a contract: what is missing, who signed, and what comes next. */
export async function AgreementPage({
  d,
}: {
  d: NonNullable<Awaited<ReturnType<typeof getQuote>>>;
}) {
  const user = await requireUser();
  const { quote: q } = d;
  const id = q.id;
  const today = todayInAmsterdam();
  const draft = q.status === "draft" ? await draftAgreement(db, q, today) : null;
  const [{ t, locale }, withdrawal, paid, owner] = await Promise.all([
    i18n(),
    withdrawalOf(id),
    paidOn(id),
    signingPower(user.id),
  ]);
  const contract = q.contractSnapshot ?? draft!.contract;
  const date = (v: string) => formatDateLong(v, locale);
  const moment = (v: Date) => {
    const p = amsterdamParts(v);
    return `${date(p.date)}, ${p.time}`;
  };
  const money = (n: number) => formatMoney(n, { decimals: "always" });
  const open = isOpen(q.status);
  const accepted = q.status === "accepted";
  const clients = d.signers.filter((s) => s.role !== "studex");
  const pending = open ? clients.filter((s) => !s.signedAt) : [];
  const ready = open && clients.length > 0 && !pending.length;
  const hold = holdUntil(q, today);
  const blockers = draft?.blockers ?? [];
  const recipients = [contract.student, ...(contract.guardian ? [contract.guardian] : [])]
    .map((p) => `${p.name} (${p.email})`)
    .join(", ");
  const state = (s: SignerRow) =>
    s.signedAt
      ? ({ tone: "ok", label: t("agreements.signedAt", { at: moment(s.signedAt) }) } as const)
      : s.firstViewedAt
        ? ({
            tone: "info",
            label: t("agreements.seenAt", { at: moment(s.firstViewedAt) }),
          } as const)
        : ({ tone: "neutral", label: t("agreements.notSeen") } as const);
  return (
    <>
      <PageHeader
        eyebrow={t("agreements.title")}
        title={q.number ?? t("invoices.quoteDraft")}
        lead={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <QuoteBadge status={q.status} />
            <span>
              {contract.student.name} · {money(contract.totalInclCents)}
            </span>
          </span>
        }
        actions={
          draft ? (
            <>
              <ActionButton
                action={q.number ? rejectQuoteAction : deleteQuoteAction}
                input={{ id }}
                variant="quiet"
                confirm={t(q.number ? "invoices.withdrawConfirm" : "invoices.deleteQuoteConfirm")}
              >
                {t(q.number ? "invoices.withdraw" : "common.delete")}
              </ActionButton>
              <Button asChild variant="ghost" size="sm">
                <Link href={`/invoices/quotes/${id}/edit`}>{t("common.edit")}</Link>
              </Button>
              <ActionButton
                action={sendAgreementAction}
                input={{ id }}
                variant="primary"
                disabled={blockers.length > 0}
                confirm={t("agreements.sendConfirm", { people: recipients })}
              >
                {t("agreements.send")}
              </ActionButton>
            </>
          ) : (
            <>
              {accepted ? (
                <ActionButton action={copyAgreementAction} input={{ id }} variant="quiet">
                  {t("invoices.duplicate")}
                </ActionButton>
              ) : null}
              {open ? (
                <ActionButton
                  action={rejectQuoteAction}
                  input={{ id }}
                  variant="quiet"
                  confirm={t("invoices.rejectConfirm")}
                >
                  {t("invoices.reject")}
                </ActionButton>
              ) : null}
              <ActionButton
                action={newVersionAction}
                input={{ id }}
                confirm={
                  open || accepted
                    ? t(accepted ? "agreements.newVersionSigned" : "agreements.newVersionConfirm")
                    : undefined
                }
              >
                {t("agreements.newVersion")}
              </ActionButton>
              {ready ? (
                <ActionButton
                  action={signForStudexAction}
                  input={{ id }}
                  variant="primary"
                  confirm={
                    owner
                      ? t("agreements.signUsNotOwner", { owner, name: user.name ?? user.email })
                      : t("agreements.signUsConfirm", { name: user.name ?? user.email })
                  }
                >
                  {t("agreements.signUs")}
                </ActionButton>
              ) : null}
            </>
          )
        }
      />
      <div className="grid gap-6">
        {hold ? (
          <Notice tone="warning" title={t("agreements.hold", { date: date(hold) })}>
            {t("agreements.holdBody")}
          </Notice>
        ) : null}
        {draft && d.replaces ? (
          <Notice tone="info">
            {t("agreements.replaces", { number: d.replaces.number ?? "" })}
          </Notice>
        ) : null}
        {draft && blockers.length ? (
          <Notice tone="warning" title={t("agreements.missing")}>
            <ul className="mt-1 grid list-disc gap-1 pl-5">
              {blockers.map((b, i) => (
                <li key={i}>
                  {t(`agreements.problems.${b.key}`, {
                    ...b.values,
                    ...(b.values?.lang ? { lang: t(`languages.${b.values.lang}`) } : {}),
                  })}{" "}
                  {b.key === "birth" ? (
                    <FormDialog
                      trigger={t("agreements.askBirth")}
                      triggerVariant="quiet"
                      title={t("agreements.askBirth")}
                      description={t("agreements.askBirthHelp")}
                      action={birthDateAction}
                      hidden={{ id: draft.student.id }}
                      defaults={{ dateOfBirth: "" }}
                      sections={[
                        {
                          fields: [
                            {
                              name: "dateOfBirth",
                              label: t("crm.fields.dateOfBirth"),
                              type: "date",
                              wide: true,
                            },
                          ],
                        },
                      ]}
                    />
                  ) : b.href ? (
                    <Link href={b.href} className={link}>
                      {t("invoices.fix")}
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          </Notice>
        ) : null}
        {draft && !blockers.length ? (
          <Notice tone="ok">{t("agreements.readyToSend")}</Notice>
        ) : null}
        {open ? (
          <Notice tone="info" title={t("agreements.incomplete")}>
            {t("agreements.missingSignatures", {
              names: [...pending.map((s) => s.name), t("agreements.ours")].join(", "),
            })}
          </Notice>
        ) : null}
        {accepted ? (
          <Notice tone="ok" title={t("agreements.complete")}>
            {t("agreements.concluded", {
              date: date(q.concludedOn!),
              until: date(q.withdrawUntil!),
            })}
          </Notice>
        ) : null}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="grid min-w-0 gap-6">
            {clients.length && !draft ? (
              <Card>
                <CardHeader>
                  <CardTitle>{t("agreements.signatures")}</CardTitle>
                  {pending.length ? (
                    <div className="flex flex-wrap gap-2">
                      <ActionButton
                        action={cancelLinksAction}
                        input={{ id }}
                        variant="quiet"
                        confirm={t("agreements.cancelConfirm")}
                      >
                        {t("agreements.cancelLinks")}
                      </ActionButton>
                      <PaperDialog
                        quoteId={id}
                        today={today}
                        signers={pending.map((s) => ({ id: s.id, name: s.name }))}
                      />
                    </div>
                  ) : null}
                </CardHeader>
                <ul className="border-t border-line">
                  {d.signers.map((s) => (
                    <li key={s.id} className="border-b border-line py-4">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                        <div>
                          <p className="font-medium text-navy-ink">{s.name}</p>
                          <p className="text-sm break-all">
                            {t(`agreements.roles.${s.role}`)} · {s.email}
                          </p>
                        </div>
                        <StatusBadge {...state(s)} className="whitespace-normal" />
                      </div>
                      {!s.signedAt && open ? (
                        <div className="mt-2 -ml-3 flex flex-wrap gap-2">
                          <ActionButton
                            action={resendLinkAction}
                            input={{ id: s.id }}
                            variant="quiet"
                            confirm={t("agreements.resendConfirm", { email: s.email })}
                          >
                            {t("agreements.resend")}
                          </ActionButton>
                          <NewLinkButton signerId={s.id} />
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {q.signedFileId ? (
                  <div className="mt-4">
                    <ActionButton
                      action={sendCopiesAction}
                      input={{ id }}
                      confirm={t("agreements.copiesConfirm")}
                    >
                      {t("agreements.sendCopies")}
                    </ActionButton>
                  </div>
                ) : null}
              </Card>
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle>{t("invoices.document")}</CardTitle>
                <div className="flex flex-wrap gap-2">
                  {q.signedFileId ? (
                    <Button asChild variant="quiet" size="sm">
                      <a href={`/api/quotes/${id}/pdf?version=sent`} target="_blank" rel="noopener">
                        {t("agreements.pdfSent")}
                      </a>
                    </Button>
                  ) : null}
                  <Button asChild variant="ghost" size="sm">
                    <a href={`/api/quotes/${id}/pdf`} target="_blank" rel="noopener">
                      {t(
                        draft
                          ? "invoices.previewPdf"
                          : q.signedFileId
                            ? "agreements.pdfSigned"
                            : "invoices.openPdf",
                      )}
                    </a>
                  </Button>
                </div>
              </CardHeader>
              <details>
                <summary className="cursor-pointer font-medium text-navy-ink">
                  {t("agreements.readHere")}
                </summary>
                <div className="mt-8" lang={q.language}>
                  <ContractView contract={contract} lang={q.language} />
                </div>
              </details>
            </Card>
            {d.signers.some((s) => s.signedAt) ? (
              <Card>
                <CardTitle className="mb-1">{t("agreements.proof")}</CardTitle>
                <p className="mb-5 text-[0.95rem]">{t("agreements.proofHelp")}</p>
                <div className="grid gap-8">
                  <Details
                    items={[
                      [
                        t("agreements.termsUsed"),
                        t("terms.versionOf", {
                          version: contract.terms.version,
                          date: date(contract.terms.date),
                        }),
                      ],
                      [
                        t("agreements.hashSent"),
                        <code key="h" className="text-sm break-all">
                          {q.documentSha256}
                        </code>,
                      ],
                      [
                        t("agreements.hashSigned"),
                        q.signedSha256 && (
                          <code key="s" className="text-sm break-all">
                            {q.signedSha256}
                          </code>
                        ),
                      ],
                    ]}
                  />
                  {d.signers
                    .filter((s) => s.signedAt)
                    .map((s) => (
                      <div key={s.id}>
                        <h3 className="mb-3 font-semibold text-navy-ink">{s.typedName}</h3>
                        <Details
                          items={[
                            [t("agreements.role"), t(`agreements.roles.${s.role}`)],
                            [t("agreements.email"), s.email],
                            [t("agreements.when"), `${moment(s.signedAt!)} (Europe/Amsterdam)`],
                            [
                              t("agreements.how"),
                              t(`agreements.methods.${s.role === "studex" ? "app" : s.method}`),
                            ],
                            [
                              t("agreements.boxes"),
                              s.statements?.length ? (
                                <ul key="b" className="grid gap-2" lang={q.language}>
                                  {s.statements.map((x) => (
                                    <li key={x.key}>
                                      <span className="font-semibold">
                                        {t(x.accepted ? "common.yes" : "common.no")}.
                                      </span>{" "}
                                      {x.text}
                                    </li>
                                  ))}
                                </ul>
                              ) : null,
                            ],
                          ]}
                        />
                      </div>
                    ))}
                </div>
              </Card>
            ) : null}
          </div>
          <div className="grid min-w-0 gap-6">
            <Card>
              <CardTitle className="mb-4">{t("invoices.details")}</CardTitle>
              <Details
                items={[
                  [
                    t("invoices.fields.customer"),
                    <Link key="c" href={`/contacts/${q.customerContactId}`} className={link}>
                      {contract.student.name}
                    </Link>,
                  ],
                  [t("invoices.fields.guardian"), contract.guardian?.name],
                  [
                    t("invoices.fields.project"),
                    q.projectId ? (
                      <Link key="p" href={`/projects/${q.projectId}?tab=invoices`} className={link}>
                        {d.projectName}
                      </Link>
                    ) : null,
                  ],
                  [t("invoices.validUntil"), q.validUntil && date(q.validUntil)],
                  [t("invoices.sentOn"), q.sentAt && moment(q.sentAt)],
                  [t("agreements.concludedOn"), q.concludedOn && date(q.concludedOn)],
                  [t("agreements.withdrawUntil"), q.withdrawUntil && date(q.withdrawUntil)],
                  [
                    t("agreements.early"),
                    q.earlyStart === null ? null : t(q.earlyStart ? "common.yes" : "common.no"),
                  ],
                ]}
              />
              {draft && !blockers.length ? (
                <div className="mt-4">
                  <ActionButton
                    action={markAgreementSentAction}
                    input={{ id }}
                    confirm={t("agreements.markSentConfirm")}
                  >
                    {t("agreements.markSent")}
                  </ActionButton>
                </div>
              ) : null}
            </Card>
            <Card>
              <CardTitle className="mb-4">{t("agreements.payments")}</CardTitle>
              <ul className="border-t border-line">
                {d.payments.map((p, i) => (
                  <li key={p.id} className="border-b border-line py-3">
                    <div className="flex justify-between gap-4">
                      <span className="font-medium text-navy-ink">{p.label}</span>
                      <span className="num text-navy-ink">{money(p.amountCents)}</span>
                    </div>
                    <p className="text-sm">{contract.payments[i]?.when}</p>
                    {p.invoiceId ? (
                      <Link href={`/invoices/${p.invoiceId}`} className={`text-sm ${link}`}>
                        {t("invoices.seeInvoice")}
                      </Link>
                    ) : accepted ? (
                      <div className="-ml-3">
                        <ActionButton
                          action={paymentInvoiceAction}
                          input={{ id: p.id }}
                          variant="quiet"
                          confirm={
                            p.trigger === "start" && hold
                              ? t("agreements.paymentEarly", { date: date(hold) })
                              : t("agreements.paymentConfirm")
                          }
                        >
                          {t(
                            p.trigger === "application_submitted"
                              ? "agreements.applicationSent"
                              : "agreements.paymentDraft",
                          )}
                        </ActionButton>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm">{t("agreements.paymentsNote")}</p>
            </Card>
            {withdrawal ? (
              <Card>
                <CardTitle className="mb-4">{t("agreements.withdrawal")}</CardTitle>
                {withdrawal.inTime ? null : (
                  <Notice tone="warning" className="mb-4">
                    {t("agreements.late")}
                  </Notice>
                )}
                <Details
                  items={[
                    [t("agreements.receivedAt"), moment(withdrawal.receivedAt)],
                    [t("agreements.by"), `${withdrawal.name}, ${withdrawal.email}`],
                    [
                      t("agreements.receipt"),
                      withdrawal.receiptSentAt
                        ? moment(withdrawal.receiptSentAt)
                        : t("agreements.receiptFailed"),
                    ],
                    [t("agreements.paid"), money(paid)],
                    [t("agreements.refundBy"), date(withdrawal.refundDueOn)],
                    [
                      t("agreements.refundAmount"),
                      withdrawal.refundCents === null
                        ? t("agreements.undecided")
                        : money(withdrawal.refundCents),
                    ],
                    [
                      t("agreements.refundedOn"),
                      withdrawal.refundedAt && moment(withdrawal.refundedAt),
                    ],
                  ]}
                />
                <p className="mt-3 text-sm">
                  {t(q.earlyStart ? "agreements.refundEarly" : "agreements.refundHelp")}
                </p>
                {withdrawal.refundedAt ? null : (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <FormDialog
                      trigger={t("agreements.decide")}
                      title={t("agreements.decide")}
                      description={t("agreements.decideHelp")}
                      action={decideRefundAction}
                      hidden={{ id: withdrawal.id }}
                      defaults={{ refundCents: moneyInput(withdrawal.refundCents) }}
                      sections={[
                        {
                          fields: [
                            {
                              name: "refundCents",
                              label: t("agreements.refundAmount"),
                              type: "money",
                              wide: true,
                            },
                          ],
                        },
                      ]}
                    />
                    {withdrawal.refundCents === null ? null : (
                      <ActionButton
                        action={markRefundedAction}
                        input={{ id: withdrawal.id }}
                        confirm={t("agreements.refundedConfirm")}
                      >
                        {t("agreements.markRefunded")}
                      </ActionButton>
                    )}
                  </div>
                )}
              </Card>
            ) : accepted || canWithdraw(q, today) ? (
              <Card>
                <CardTitle className="mb-2">{t("agreements.withdrawal")}</CardTitle>
                <p className="mb-4">{t("agreements.recordHelp")}</p>
                <FormDialog
                  trigger={t("agreements.record")}
                  title={t("agreements.record")}
                  description={t("agreements.recordBody")}
                  action={recordWithdrawalAction}
                  hidden={{ quoteId: id }}
                  defaults={{ receivedOn: today }}
                  sections={[
                    {
                      fields: [
                        {
                          name: "receivedOn",
                          label: t("agreements.receivedOn"),
                          type: "date",
                          wide: true,
                        },
                      ],
                    },
                  ]}
                />
              </Card>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
