import { PageHeader } from "@/components/brand/page-header";
import { DocumentForm } from "@/components/invoices/document-form";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { addDays } from "@/lib/dates";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { newDocumentDefaults } from "@/lib/invoices/defaults";
import { documentFormData } from "@/lib/invoices/form";
import { type Params, readParams } from "@/lib/ui/options";

export const generateMetadata = pageTitle("invoices.newRecurring");

export default async function NewRecurringPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, data, d] = await Promise.all([
    i18n(),
    documentFormData(),
    newDocumentDefaults(p, await getBrandFilter(), true),
  ]);
  return (
    <>
      <PageHeader eyebrow={t("nav.invoices")} title={t("invoices.newRecurring")} />
      <DocumentForm
        kind="recurring"
        data={data}
        defaults={{
          ...d,
          name: "",
          interval: "monthly",
          // The run of today may be over already.
          nextRunDate: addDays(d.today, 1),
          endDate: "",
          autoSend: "draft",
        }}
      />
    </>
  );
}
