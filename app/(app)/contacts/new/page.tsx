import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { CONTACT_KINDS } from "@/lib/crm/constants";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { type Params, readParams } from "@/lib/ui/options";
import { ContactForm } from "../contact-form";

export const generateMetadata = pageTitle("crm.newContact");

export default async function NewContactPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const { t } = await i18n();
  const p = await readParams(searchParams);
  const kind = CONTACT_KINDS.find((k) => k === p.kind);
  return (
    <>
      <PageHeader eyebrow={t("nav.contacts")} title={t("crm.newContact")} />
      <ContactForm
        userId={user.id}
        presets={{
          ...(kind ? { kind, isLead: false } : {}),
          ...(p.organisation ? { organisationId: p.organisation } : {}),
        }}
      />
    </>
  );
}
