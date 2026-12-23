import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { fullName, getContact } from "@/lib/crm/service";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { isUuid } from "@/lib/utils";
import { ContactForm } from "../../contact-form";

export const generateMetadata = pageTitle("crm.editContact");

export default async function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const contact = isUuid(id) ? await getContact(id) : null;
  if (!contact || contact.anonymisedAt) notFound();
  const { t } = await i18n();
  return (
    <>
      <PageHeader eyebrow={t("crm.editContact")} title={fullName(contact)} />
      <ContactForm contact={contact} userId={user.id} />
    </>
  );
}
