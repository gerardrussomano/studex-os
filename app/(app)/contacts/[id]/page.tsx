import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLink } from "@/components/brand/arrow-link";
import { PageHeader } from "@/components/brand/page-header";
import { ReminderDialog } from "@/components/calendar/reminder-form";
import { Timeline } from "@/components/crm/timeline";
import { FileList } from "@/components/files/file-list";
import { UploadButton } from "@/components/files/upload-button";
import { CustomerProjects } from "@/components/projects-list";
import { ActionButton } from "@/components/forms/action-button";
import { SendActions } from "@/components/send/send-actions";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { QuoteBadge } from "@/components/invoices/badges";
import { Notice } from "@/components/ui/status";
import { contractsOf } from "@/lib/agreements/model";
import { getTeam, requireUser } from "@/lib/auth/session";
import { fullName, getContact } from "@/lib/crm/service";
import { listEntityFiles } from "@/lib/files/service";
import { formatDateLong, formatDateShort, formatMoney } from "@/lib/format";
import { i18n, titleOf } from "@/lib/i18n/server";
import { nameOf } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";
import { deleteContactAction } from "../actions";
import { PrivacyCard } from "./privacy-card";
import { StageControl } from "../stage-control";

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  await requireUser();
  const { id } = await params;
  const c = isUuid(id) ? await getContact(id) : null;
  return titleOf(c && fullName(c));
}

export default async function ContactPage({ params }: Props) {
  await requireUser();
  const { id } = await params;
  const c = isUuid(id) ? await getContact(id) : null;
  if (!c) notFound();
  const [{ t, locale }, team, files, contracts] = await Promise.all([
    i18n(),
    getTeam(),
    listEntityFiles("contact", id),
    contractsOf(id),
  ]);
  const f = (k: string) => t(`crm.fields.${k}`);
  const phone = c.phone?.replace(/[^\d+]/g, "");
  return (
    <>
      <PageHeader
        eyebrow={t(`crm.kinds.${c.kind}`)}
        title={fullName(c)}
        actions={
          c.anonymisedAt ? null : (
            <>
              <ActionButton
                action={deleteContactAction}
                input={{ id }}
                variant="danger"
                confirm={t("crm.deleteConfirm", { name: fullName(c) })}
              >
                {t("common.delete")}
              </ActionButton>
              <ReminderDialog entity={{ type: "contact", id }} />
              <Button asChild variant="ghost" size="sm">
                <Link href={`/contacts/${id}/edit`}>{t("common.edit")}</Link>
              </Button>
              <Button asChild size="sm">
                <Link href={`/projects/new?customer=contact:${id}`}>{t("projects.new")}</Link>
              </Button>
            </>
          )
        }
      />
      {c.anonymisedAt ? null : <SendActions customer={`contact:${id}`} />}
      {c.anonymisedAt ? (
        <Notice tone="info" className="mb-6">
          {t("crm.anonymised", { date: formatDateLong(c.anonymisedAt, locale) })}
        </Notice>
      ) : null}
      {c.kind === "student" && !c.gdprConsentAt && !c.anonymisedAt ? (
        <Notice tone="warning" className="mb-6">
          {t("crm.noConsent")}
        </Notice>
      ) : null}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("crm.sections.basics")}</CardTitle>
              {c.leadStage && !c.anonymisedAt ? <StageControl id={id} stage={c.leadStage} /> : null}
            </CardHeader>
            <Details
              items={[
                [
                  f("email"),
                  c.email ? (
                    <a key="e" href={`mailto:${c.email}`} className="underline underline-offset-4">
                      {c.email}
                    </a>
                  ) : null,
                ],
                [
                  f("phone"),
                  c.phone ? (
                    <a
                      key="p"
                      href={
                        c.phoneIsWhatsapp
                          ? `https://wa.me/${phone?.replace(/^\+|^00/, "")}`
                          : `tel:${phone}`
                      }
                      className="num underline underline-offset-4"
                      {...(c.phoneIsWhatsapp
                        ? { target: "_blank", rel: "noopener noreferrer" }
                        : {})}
                    >
                      {c.phone}
                      {c.phoneIsWhatsapp ? " · WhatsApp" : ""}
                    </a>
                  ) : null,
                ],
                [f("lostReason"), c.leadStage === "lost" ? c.lostReason : null],
                [f("preferredLanguage"), t(`languages.${c.preferredLanguage}`)],
                [
                  f("address"),
                  [
                    c.addressLine1,
                    c.addressLine2,
                    [c.postalCode, c.city].filter(Boolean).join(" "),
                    c.country,
                  ]
                    .filter(Boolean)
                    .join(", "),
                ],
                [f("dateOfBirth"), c.dateOfBirth ? formatDateLong(c.dateOfBirth, locale) : null],
                [f("nationality"), c.nationality],
                [f("school"), [c.school, c.educationLevel].filter(Boolean).join(" · ")],
                [f("target"), [c.targetField, c.targetStartYear].filter(Boolean).join(", ")],
                [f("budget"), c.budgetCents !== null ? formatMoney(c.budgetCents) : null],
                [
                  f("certificates"),
                  c.certificates
                    .map(
                      (x) =>
                        `${t(`crm.certTypes.${x.type}`)} ${x.score ?? ""}${x.takenOn ? ` (${formatDateShort(x.takenOn, locale)})` : ""}`,
                    )
                    .join(", "),
                ],
                [
                  f("source"),
                  [c.source ? t(`crm.sources.${c.source}`) : null, c.sourceDetail]
                    .filter(Boolean)
                    .join(" · "),
                ],
                [f("tags"), c.tags.join(", ")],
                [
                  f("gdprConsent"),
                  c.gdprConsentAt ? formatDateLong(c.gdprConsentAt, locale) : null,
                ],
                [
                  f("customerSince"),
                  c.customerSince ? formatDateLong(c.customerSince, locale) : null,
                ],
                [t("common.owner"), nameOf(team, c.ownerUserId)],
                [
                  f("notes"),
                  c.notes ? (
                    <span key="n" className="whitespace-pre-line">
                      {c.notes}
                    </span>
                  ) : null,
                ],
              ]}
            />
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("crm.sections.payer")}</CardTitle>
            </CardHeader>
            <p className="text-text">
              {c.payerContact ? (
                <ArrowLink href={`/contacts/${c.payerContact.id}`}>
                  {fullName(c.payerContact)}
                </ArrowLink>
              ) : c.payerOrganisation ? (
                <ArrowLink href={`/contacts/organisations/${c.payerOrganisation.id}`}>
                  {c.payerOrganisation.name}
                </ArrowLink>
              ) : (
                t("crm.paysThemselves")
              )}
            </p>
            {c.paysFor.length ? (
              <p className="mt-4 text-text">
                {t("crm.paysFor")}{" "}
                {c.paysFor.map((x, i) => (
                  <span key={x.id}>
                    {i ? ", " : ""}
                    <Link
                      href={`/contacts/${x.id}`}
                      className="text-navy-ink underline underline-offset-4"
                    >
                      {fullName(x)}
                    </Link>
                  </span>
                ))}
              </p>
            ) : null}
            {c.organisation ? (
              <p className="mt-4 text-text">
                {f("organisation")}:{" "}
                <Link
                  href={`/contacts/organisations/${c.organisation.id}`}
                  className="text-navy-ink underline underline-offset-4"
                >
                  {c.organisation.name}
                </Link>
              </p>
            ) : null}
          </Card>
          <CustomerProjects customerContactId={id} />
          {contracts.length ? (
            <Card>
              <CardHeader>
                <CardTitle>{t("agreements.contracts")}</CardTitle>
              </CardHeader>
              <ul className="border-t border-line">
                {contracts.map((q) => (
                  <li
                    key={q.id}
                    className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-3"
                  >
                    <Link
                      href={`/invoices/quotes/${q.id}`}
                      className="num text-navy-ink underline underline-offset-4"
                    >
                      {q.number}
                    </Link>
                    <span className="num">{formatMoney(q.totalInclCents)}</span>
                    <QuoteBadge status={q.status} />
                    <a
                      href={`/api/quotes/${q.id}/pdf`}
                      target="_blank"
                      rel="noopener"
                      className="ml-auto text-sm underline underline-offset-4"
                    >
                      {t(q.signed ? "agreements.pdfSigned" : "agreements.pdfSent")}
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>{t("nav.documents")}</CardTitle>
              {c.anonymisedAt ? null : (
                <UploadButton
                  multiple
                  meta={{ purpose: "attach", entityType: "contact", entityId: id }}
                >
                  {t("files.upload")}
                </UploadButton>
              )}
            </CardHeader>
            <FileList items={files} />
          </Card>
          {c.anonymisedAt ? null : <PrivacyCard id={id} name={fullName(c)} />}
        </div>
        <Timeline subject={{ contactId: id }} readOnly={Boolean(c.anonymisedAt)} />
      </div>
    </>
  );
}
