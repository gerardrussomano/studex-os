import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { OrganisationForm } from "../organisation-form";

export const generateMetadata = pageTitle("crm.newOrganisation");

export default async function NewOrganisationPage() {
  const user = await requireUser();
  const { t } = await i18n();
  return (
    <>
      <PageHeader eyebrow={t("crm.tabs.organisations")} title={t("crm.newOrganisation")} />
      <OrganisationForm userId={user.id} />
    </>
  );
}
