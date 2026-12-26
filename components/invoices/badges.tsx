import { StatusBadge, type StatusTone } from "@/components/ui/status";
import { i18n } from "@/lib/i18n/server";
import type { InvoiceStatus } from "@/lib/invoices/status";
import type { QUOTE_STATUSES } from "@/lib/quotes/service";

const INVOICE: Record<InvoiceStatus, StatusTone> = {
  draft: "neutral",
  issued: "info",
  sent: "info",
  partially_paid: "warning",
  paid: "ok",
  overdue: "overdue",
  credited: "neutral",
};
const QUOTE: Record<(typeof QUOTE_STATUSES)[number], StatusTone> = {
  draft: "neutral",
  sent: "info",
  viewed: "info",
  partially_signed: "warning",
  accepted: "ok",
  converted: "ok",
  rejected: "error",
  expired: "overdue",
  withdrawn: "error",
};
export async function InvoiceBadge({
  status,
  kind = "invoice",
}: {
  status: InvoiceStatus;
  kind?: "invoice" | "credit_note";
}) {
  const { t } = await i18n();
  const label =
    kind === "credit_note" && status === "paid"
      ? t("invoices.refunded")
      : t(`invoiceStatus.${status}`);
  return <StatusBadge tone={INVOICE[status]} label={label} />;
}
export async function QuoteBadge({ status }: { status: keyof typeof QUOTE }) {
  const { t } = await i18n();
  return <StatusBadge tone={QUOTE[status]} label={t(`invoices.quoteStatus.${status}`)} />;
}
