import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { DocumentForm } from "@/components/invoices/document-form";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { inclPrices, lineDefaults } from "@/lib/invoices/defaults";
import { documentFormData } from "@/lib/invoices/form";
import { customerKey } from "@/lib/invoices/service";
import { defaultSchedule } from "@/lib/agreements/schedule";
import { moneyInput } from "@/lib/money";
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
  // The usual halves are left blank, so that they follow the total when it changes.
  const usual = defaultSchedule(q.totalInclCents, () => "").map((p) => [p.amountCents, p.trigger]);
  const own =
    JSON.stringify(usual) !== JSON.stringify(d.payments.map((p) => [p.amountCents, p.trigger]));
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
          pricesIncludeVat: inclPrices(d.lines),
          lines: lineDefaults(d.lines),
          includesText: q.includesText ?? "",
          excludesText: q.excludesText ?? "",
          guardianContactId: d.signers.find((s) => s.role === "guardian")?.contactId ?? "",
          payments: own
            ? d.payments.map((p) => ({
                label: p.label,
                amountCents: moneyInput(p.amountCents),
                trigger: p.trigger,
                dueDate: p.dueDate ?? "",
                milestone: p.milestone ?? "",
              }))
            : [],
        }}
      />
    </>
  );
}
