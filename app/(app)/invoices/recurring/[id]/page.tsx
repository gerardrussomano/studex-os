import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { ActionButton } from "@/components/forms/action-button";
import { InvoiceBadge } from "@/components/invoices/badges";
import { DocumentForm } from "@/components/invoices/document-form";
import { Card, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { formatDateShort, formatMoney } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { documentFormData } from "@/lib/invoices/form";
import { getRecurring } from "@/lib/invoices/recurring";
import { customerKey } from "@/lib/invoices/service";
import { moneyInput } from "@/lib/money";
import { isUuid } from "@/lib/utils";
import { recurringStateAction } from "../../actions";

export const generateMetadata = pageTitle("invoices.tabs.recurring");

export default async function RecurringDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const r = isUuid(id) ? await getRecurring(id) : null;
  if (!r) notFound();
  const [{ t, locale }, data] = await Promise.all([i18n(), documentFormData()]);
  const active = r.active === "active";
  return (
    <>
      <PageHeader
        eyebrow={t("invoices.tabs.recurring")}
        title={r.name}
        lead={
          active
            ? t("invoices.recurringNext", { date: formatDateShort(r.nextRunDate, locale) })
            : undefined
        }
        actions={
          <>
            {r.active !== "ended" ? (
              <ActionButton
                action={recurringStateAction}
                input={{ id, active: "ended" }}
                variant="quiet"
                confirm={t("invoices.endConfirm")}
              >
                {t("invoices.end")}
              </ActionButton>
            ) : null}
            <ActionButton
              action={recurringStateAction}
              input={{ id, active: active ? "paused" : "active" }}
            >
              {t(active ? "invoices.pause" : "invoices.resume")}
            </ActionButton>
          </>
        }
      />
      <div className="grid gap-6">
        {active ? null : <Notice tone="info">{t(`invoices.recurringNotice.${r.active}`)}</Notice>}
        <DocumentForm
          key={`${r.active}${r.nextRunDate}`}
          kind="recurring"
          id={id}
          data={data}
          defaults={{
            name: r.name,
            tradeNameId: r.tradeNameId,
            customer: customerKey(r),
            language: r.language,
            projectId: r.projectId ?? "",
            interval: r.interval,
            nextRunDate: r.nextRunDate,
            endDate: r.endDate ?? "",
            autoSend: r.autoSend,
            lines: r.lines.map((l) => ({
              id: "",
              serviceId: l.serviceId ?? "",
              description: l.description,
              quantity: l.quantity.replace(".", ","),
              unitPriceCents: moneyInput(l.unitPriceCents),
              vatCode: l.vatCode,
            })),
          }}
        />
        <Card>
          <CardTitle className="mb-4">{t("invoices.madeInvoices")}</CardTitle>
          {r.invoices.length ? (
            <ul className="border-t border-line">
              {r.invoices.map((i) => (
                <li
                  key={i.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-3"
                >
                  <Link
                    href={`/invoices/${i.id}`}
                    className="flex-1 font-medium text-navy-ink underline-offset-4 hover:underline"
                  >
                    {i.number ?? t("invoices.draft")}
                    {i.serviceDateFrom ? ` · ${formatDateShort(i.serviceDateFrom, locale)}` : ""}
                  </Link>
                  <InvoiceBadge status={i.status} />
                  <span className="num">{formatMoney(i.totalInclCents)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">{t("invoices.noneMadeYet")}</p>
          )}
        </Card>
      </div>
    </>
  );
}
