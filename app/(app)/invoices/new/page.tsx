import { PageHeader } from "@/components/brand/page-header";
import { DocumentForm } from "@/components/invoices/document-form";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { newDocumentDefaults } from "@/lib/invoices/defaults";
import { documentFormData } from "@/lib/invoices/form";
import { type Params, readParams } from "@/lib/ui/options";

export const generateMetadata = pageTitle("invoices.new");

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, data, defaults] = await Promise.all([
    i18n(),
    documentFormData(),
    newDocumentDefaults(p, await getBrandFilter(), true),
  ]);
  return (
    <>
      <PageHeader
        eyebrow={t("nav.invoices")}
        title={t("invoices.new")}
        lead={t("invoices.newLead")}
      />
      <DocumentForm
        kind="invoice"
        data={data}
        defaults={{ ...defaults, serviceDateFrom: defaults.today, serviceDateTo: "" }}
      />
    </>
  );
}
