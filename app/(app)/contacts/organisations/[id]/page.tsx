import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { ReminderDialog } from "@/components/calendar/reminder-form";
import { Timeline } from "@/components/crm/timeline";
import { FileList } from "@/components/files/file-list";
import { UploadButton } from "@/components/files/upload-button";
import { ActionButton } from "@/components/forms/action-button";
import { CustomerProjects } from "@/components/projects-list";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Details } from "@/components/ui/details";
import { getTeam, requireUser } from "@/lib/auth/session";
import { fullName, getOrganisation } from "@/lib/crm/service";
import { listEntityFiles } from "@/lib/files/service";
import { i18n, titleOf } from "@/lib/i18n/server";
import { nameOf } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";
import { deleteOrganisationAction } from "../../actions";

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  await requireUser();
  const { id } = await params;
  return titleOf(isUuid(id) ? (await getOrganisation(id))?.name : null);
}

export default async function OrganisationPage({ params }: Props) {
  await requireUser();
  const { id } = await params;
  const o = isUuid(id) ? await getOrganisation(id) : null;
  if (!o) notFound();
  const [{ t }, team, files] = await Promise.all([
    i18n(),
    getTeam(),
    listEntityFiles("organisation", id),
  ]);
  const f = (k: string) => t(`crm.fields.${k}`);
  return (
    <>
      <PageHeader
        eyebrow={t("crm.fields.organisation")}
        title={o.name}
        actions={
          o.anonymisedAt ? null : (
            <>
              <ActionButton
                action={deleteOrganisationAction}
                input={{ id }}
                variant="danger"
                confirm={t("crm.deleteConfirm", { name: o.name })}
              >
                {t("common.delete")}
              </ActionButton>
              <ReminderDialog entity={{ type: "organisation", id }} />
              <Button asChild variant="ghost" size="sm">
                <Link href={`/contacts/organisations/${id}/edit`}>{t("common.edit")}</Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link href={`/invoices/quotes/new?customer=organisation:${id}`}>
                  {t("invoices.newQuote")}
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link href={`/projects/new?customer=organisation:${id}`}>{t("projects.new")}</Link>
              </Button>
            </>
          )
        }
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("crm.sections.basics")}</CardTitle>
            </CardHeader>
            <Details
              items={[
                [f("legalName"), o.legalName],
                [
                  f("email"),
                  o.email ? (
                    <a key="e" href={`mailto:${o.email}`} className="underline underline-offset-4">
                      {o.email}
                    </a>
                  ) : null,
                ],
                [f("phone"), o.phone],
                [
                  f("website"),
                  o.website ? (
                    <a
                      key="w"
                      href={o.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline underline-offset-4"
                    >
                      {o.website}
                    </a>
                  ) : null,
                ],
                [f("kvkNumber"), o.kvkNumber],
                [f("vatNumber"), o.vatNumber],
                [
                  f("address"),
                  [
                    o.addressLine1,
                    o.addressLine2,
                    [o.postalCode, o.city].filter(Boolean).join(" "),
                    o.country,
                  ]
                    .filter(Boolean)
                    .join(", "),
                ],
                [f("preferredLanguage"), t(`languages.${o.preferredLanguage}`)],
                [f("tags"), o.tags.join(", ")],
                [t("common.owner"), nameOf(team, o.ownerUserId)],
                [
                  f("notes"),
                  o.notes ? (
                    <span key="n" className="whitespace-pre-line">
                      {o.notes}
                    </span>
                  ) : null,
                ],
              ]}
            />
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("crm.people")}</CardTitle>
              <Button asChild variant="ghost" size="sm">
                <Link href={`/contacts/new?kind=business&organisation=${id}`}>
                  {t("crm.addPerson")}
                </Link>
              </Button>
            </CardHeader>
            {o.people.length ? (
              <ul className="border-t border-line">
                {o.people.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap justify-between gap-x-4 border-b border-line py-3"
                  >
                    <Link
                      href={`/contacts/${c.id}`}
                      className="font-medium text-navy-ink underline-offset-4 hover:underline"
                    >
                      {fullName(c)}
                    </Link>
                    <span className="text-sm text-text">{c.email}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[0.95rem] text-muted">{t("crm.noPeople")}</p>
            )}
          </Card>
          <CustomerProjects customerOrganisationId={id} />
          <Card>
            <CardHeader>
              <CardTitle>{t("nav.documents")}</CardTitle>
              <UploadButton
                multiple
                meta={{ purpose: "attach", entityType: "organisation", entityId: id }}
              >
                {t("files.upload")}
              </UploadButton>
            </CardHeader>
            <FileList items={files} />
          </Card>
        </div>
        <Timeline subject={{ organisationId: id }} />
      </div>
    </>
  );
}
