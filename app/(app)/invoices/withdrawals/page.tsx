import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { FormDialog } from "@/components/forms/form-dialog";
import { StatusBadge } from "@/components/ui/status";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { listWithdrawals, signedContracts } from "@/lib/agreements/withdrawal";
import { requireUser } from "@/lib/auth/session";
import { amsterdamParts } from "@/lib/dates";
import { formatDateShort, todayInAmsterdam } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { InvoiceTabs } from "../invoice-tabs";
import { matchWithdrawalAction } from "../quotes/agreement-actions";

export const generateMetadata = pageTitle("invoices.tabs.withdrawals");

export default async function WithdrawalsPage() {
  await requireUser();
  const [{ t, locale }, rows, contracts] = await Promise.all([
    i18n(),
    listWithdrawals(),
    signedContracts(),
  ]);
  const today = todayInAmsterdam();
  return (
    <>
      <PageHeader title={t("nav.invoices")} lead={t("agreements.withdrawalsLead")} />
      <InvoiceTabs current="/invoices/withdrawals" />
      {rows.length ? (
        <Table>
          <THead>
            <Tr>
              <Th>{t("agreements.by")}</Th>
              <Th>{t("agreements.contract")}</Th>
              <Th className="hidden sm:table-cell">{t("agreements.receivedAt")}</Th>
              <Th>{t("agreements.refundBy")}</Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map(({ withdrawal: w, number }) => {
              const at = amsterdamParts(w.receivedAt);
              const late = !w.refundedAt && w.refundDueOn < today;
              return (
                <Tr key={w.id}>
                  <Td>
                    <span className="font-medium text-navy-ink">{w.name}</span>
                    <span className="block text-sm break-all">{w.email}</span>
                  </Td>
                  <Td>
                    {w.quoteId ? (
                      <Link
                        href={`/invoices/quotes/${w.quoteId}`}
                        className="underline underline-offset-4"
                      >
                        {number}
                      </Link>
                    ) : (
                      <>
                        <span className="block">{w.contractReference}</span>
                        <FormDialog
                          trigger={t("agreements.match")}
                          triggerVariant="quiet"
                          title={t("agreements.match")}
                          description={t("agreements.matchHelp")}
                          action={matchWithdrawalAction}
                          hidden={{ id: w.id }}
                          defaults={{ quoteId: "" }}
                          sections={[
                            {
                              fields: [
                                {
                                  name: "quoteId",
                                  label: t("agreements.contract"),
                                  type: "select",
                                  emptyOption: t("common.choose"),
                                  options: contracts.map((c) => ({
                                    value: c.id,
                                    label: [c.number, [c.name, c.last].filter(Boolean).join(" ")]
                                      .filter(Boolean)
                                      .join(" · "),
                                  })),
                                  wide: true,
                                },
                              ],
                            },
                          ]}
                        />
                      </>
                    )}
                  </Td>
                  <Td className="hidden sm:table-cell">
                    {formatDateShort(at.date, locale)}, {at.time}
                  </Td>
                  <Td>
                    <StatusBadge
                      tone={w.refundedAt ? "ok" : late ? "overdue" : "warning"}
                      label={
                        w.refundedAt
                          ? t("agreements.refunded")
                          : formatDateShort(w.refundDueOn, locale)
                      }
                    />
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      ) : (
        <EmptyState
          title={t("agreements.noWithdrawals")}
          body={t("agreements.noWithdrawalsBody")}
        />
      )}
    </>
  );
}
