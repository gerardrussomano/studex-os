import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { CONTACT_COLUMNS } from "@/lib/crm/import";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { ImportForm } from "./import-form";

export const generateMetadata = pageTitle("crm.import.title");

export default async function ImportPage() {
  await requireUser();
  const { t } = await i18n();
  return (
    <>
      <PageHeader
        eyebrow={t("nav.contacts")}
        title={t("crm.import.title")}
        lead={t("crm.import.lead")}
      />
      <ImportForm />
      <details className="mt-8 max-w-[44em] border-t border-line py-4">
        <summary className="cursor-pointer font-medium text-navy-ink">
          {t("crm.import.columns")}
        </summary>
        <p className="mt-3 text-[0.95rem] text-text">{t("crm.import.columnsBody")}</p>
        <p className="mt-2 text-[0.95rem] break-words text-navy-ink">
          {CONTACT_COLUMNS.join(", ")}
        </p>
      </details>
    </>
  );
}
