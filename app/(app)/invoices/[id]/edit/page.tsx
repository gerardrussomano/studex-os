import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { DocumentForm } from "@/components/invoices/document-form";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { inclPrices, lineDefaults } from "@/lib/invoices/defaults";
import { documentFormData } from "@/lib/invoices/form";
import { customerKey, getInvoice } from "@/lib/invoices/service";
import { isUuid } from "@/lib/utils";

export const generateMetadata = pageTitle("invoices.edit");

export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const d = isUuid(id) ? await getInvoice(id) : null;
  if (!d) notFound();
  // Issued: there is nothing to edit any more.
  if (d.invoice.status !== "draft") redirect(`/invoices/${id}`);
  const [{ t }, data] = await Promise.all([i18n(), documentFormData()]);
  const { invoice: i, original } = d;
  const fixed = {
    tradeNameId: i.tradeNameId,
    customer: customerKey(i),
    language: i.language,
    projectId: i.projectId ?? "",
    serviceDateFrom: i.serviceDateFrom ?? "",
    serviceDateTo: i.serviceDateTo ?? "",
    paymentTermsDays: String(i.paymentTermsDays),
    instalmentLabel: i.instalmentLabel ?? "",
  };
  const own = {
    lines: lineDefaults(d.lines),
    pricesIncludeVat: inclPrices(d.lines),
    notes: i.notes ?? "",
  };
  return (
    <>
      <PageHeader
        eyebrow={t(original ? "invoices.creditNote" : "invoices.invoice")}
        title={t("invoices.edit")}
        lead={original ? t("invoices.creditLead", { number: original.number! }) : undefined}
      />
      {original ? (
        <DocumentForm
          kind="credit_note"
          id={id}
          hidden={fixed}
          defaults={own}
          data={{
            ...data,
            kor: false,
            // It corrects the VAT that was charged, not today's.
            rates: {
              ...data.rates,
              ...Object.fromEntries(original.vatBreakdown.map((b) => [b.vatCode, b.rateBp])),
            },
          }}
        />
      ) : (
        <DocumentForm kind="invoice" id={id} defaults={{ ...fixed, ...own }} data={data} />
      )}
    </>
  );
}
