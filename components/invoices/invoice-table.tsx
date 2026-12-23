import Link from "next/link";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDateShort, formatMoney } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import type { InvoiceListRow } from "@/lib/invoices/service";
import { InvoiceBadge } from "./badges";

export const rowLink = "font-medium text-navy-ink underline-offset-4 hover:underline";

export async function InvoiceTable({ rows }: { rows: InvoiceListRow[] }) {
  const { t, locale } = await i18n();
  return (
    <Table>
      <THead>
        <Tr>
          <Th>{t("invoices.document")}</Th>
          <Th className="hidden md:table-cell">{t("common.date")}</Th>
          <Th className="hidden md:table-cell">{t("invoices.due")}</Th>
          <Th className="hidden sm:table-cell">{t("invoices.status")}</Th>
          <Th numeric>{t("invoices.totals.total")}</Th>
          <Th numeric className="hidden sm:table-cell">
            {t("invoices.open")}
          </Th>
        </Tr>
      </THead>
      <TBody>
        {rows.map((r) => (
          <Tr key={r.id}>
            <Td>
              <Link href={`/invoices/${r.id}`} className={rowLink}>
                {r.number ??
                  t(r.kind === "credit_note" ? "invoices.creditDraft" : "invoices.draft")}
              </Link>
              <span className="block text-sm">
                {[r.customer, r.tradeName, r.projectName].filter(Boolean).join(" · ")}
              </span>
              <span className="mt-1 block sm:hidden">
                <InvoiceBadge status={r.status} kind={r.kind} />
              </span>
            </Td>
            <Td className="num hidden whitespace-nowrap md:table-cell">
              {r.issueDate ? formatDateShort(r.issueDate, locale) : "—"}
            </Td>
            <Td className="num hidden whitespace-nowrap md:table-cell">
              {r.dueDate ? formatDateShort(r.dueDate, locale) : "—"}
            </Td>
            <Td className="hidden sm:table-cell">
              <InvoiceBadge status={r.status} kind={r.kind} />
            </Td>
            <Td numeric>{formatMoney(r.totalInclCents)}</Td>
            <Td numeric className="hidden sm:table-cell">
              {r.openCents ? formatMoney(r.openCents) : "—"}
            </Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}
