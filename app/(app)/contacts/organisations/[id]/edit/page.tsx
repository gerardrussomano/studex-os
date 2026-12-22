import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { getOrganisation } from "@/lib/crm/service";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { isUuid } from "@/lib/utils";
import { OrganisationForm } from "../../organisation-form";

export const generateMetadata = pageTitle("crm.editOrganisation");

export default async function EditOrganisationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const o = isUuid(id) ? await getOrganisation(id) : null;
  if (!o || o.anonymisedAt) notFound();
  const { t } = await i18n();
  return (
    <>
      <PageHeader eyebrow={t("crm.editOrganisation")} title={o.name} />
      <OrganisationForm organisation={o} userId={user.id} />
    </>
  );
}
