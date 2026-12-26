import { PageHeader } from "@/components/brand/page-header";
import { DocumentForm } from "@/components/invoices/document-form";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { addDays } from "@/lib/dates";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { newDocumentDefaults } from "@/lib/invoices/defaults";
import { documentFormData } from "@/lib/invoices/form";
import { type Params, readParams } from "@/lib/ui/options";

export const generateMetadata = pageTitle("invoices.newQuote");

export default async function NewQuotePage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, data, d] = await Promise.all([
    i18n(),
    documentFormData(),
    newDocumentDefaults(p, await getBrandFilter(), false),
  ]);
  // To private persons we quote what they pay in the end.
  const pricesIncludeVat = Boolean(
    !d.lines && data.tradeNames.find((n) => n.value === d.tradeNameId)?.contracts,
  );
  return (
    <>
      <PageHeader eyebrow={t("nav.invoices")} title={t("invoices.newQuote")} />
      <DocumentForm
        kind="quote"
        data={data}
        defaults={{ ...d, validUntil: addDays(d.today, 30), introText: "", pricesIncludeVat }}
      />
    </>
  );
}
