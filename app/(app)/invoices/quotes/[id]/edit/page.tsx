import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { DocumentForm } from "@/components/invoices/document-form";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { lineDefaults } from "@/lib/invoices/defaults";
import { documentFormData } from "@/lib/invoices/form";
import { customerKey } from "@/lib/invoices/service";
import { getQuote } from "@/lib/quotes/service";
import { isUuid } from "@/lib/utils";

export const generateMetadata = pageTitle("invoices.editQuote");

export default async function EditQuotePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const d = isUuid(id) ? await getQuote(id) : null;
  if (!d) notFound();
  const { quote: q } = d;
  if (q.status !== "draft") redirect(`/invoices/quotes/${id}`);
  const [{ t }, data] = await Promise.all([i18n(), documentFormData()]);
  return (
    <>
      <PageHeader eyebrow={t("invoices.quote")} title={t("invoices.editQuote")} />
      <DocumentForm
        kind="quote"
        id={id}
        data={data}
        defaults={{
          tradeNameId: q.tradeNameId,
          customer: customerKey(q),
          language: q.language,
          projectId: q.projectId ?? "",
          validUntil: q.validUntil ?? "",
          introText: q.introText ?? "",
          notes: q.notes ?? "",
          lines: lineDefaults(d.lines),
        }}
      />
    </>
  );
}
