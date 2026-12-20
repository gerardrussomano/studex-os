import { getTranslations } from "next-intl/server";
import { requireUser } from "@/lib/auth/session";
import { listTradeNames } from "@/lib/company";
import { db } from "@/lib/db";
import { formatDocumentNumber, peekNextNumber } from "@/lib/invoices/numbering";
import { todayInAmsterdam } from "@/lib/format";
import { Table, TBody, THead, Td, Th, Tr } from "@/components/ui/table";
import { StatusBadge } from "@/components/ui/status";
import { ArrowLink } from "@/components/brand/arrow-link";

export async function generateMetadata() {
  const t = await getTranslations("settings.tradeNames");
  return { title: t("title") };
}

export default async function TradeNamesPage() {
  await requireUser();
  const t = await getTranslations("settings.tradeNames");
  const tl = await getTranslations("languages");
  const rows = await listTradeNames();
  const year = Number(todayInAmsterdam().slice(0, 4));
  const next = await Promise.all(rows.map((r) => peekNextNumber(db, r.id, "invoice", year)));
  return (
    <div className="grid gap-6">
      <div className="max-w-[44em]">
        <h2 className="type-subtitle text-navy-ink">{t("title")}</h2>
        <p className="mt-2 text-text">{t("intro")}</p>
      </div>
      <div className="rounded-lg border border-line bg-white px-5 pt-2 pb-1 sm:px-7">
        <Table>
          <THead>
            <Tr className="border-0">
              <Th>{t("columns.name")}</Th>
              <Th>{t("columns.series")}</Th>
              <Th className="hidden sm:table-cell">{t("columns.language")}</Th>
              <Th className="hidden sm:table-cell" numeric>
                {t("columns.terms")}
              </Th>
              <Th>
                <span className="sr-only">{t("edit")}</span>
              </Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map((r, i) => (
              <Tr key={r.id} className="last:border-0">
                <Td>
                  <span className="block font-semibold text-navy-ink">{r.name}</span>
                  <StatusBadge
                    tone={r.active ? "ok" : "neutral"}
                    label={r.active ? t("active") : t("inactive")}
                    className="mt-1"
                  />
                </Td>
                <Td className="num">{formatDocumentNumber(r.invoicePrefix, year, next[i])}</Td>
                <Td className="hidden sm:table-cell">{tl(r.defaultLanguage)}</Td>
                <Td numeric className="hidden sm:table-cell">
                  {t("days", { count: r.paymentTermsDays })}
                </Td>
                <Td className="text-right">
                  <ArrowLink
                    href={`/settings/trade-names/${r.id}`}
                    aria-label={t("editTitle", { name: r.name })}
                  >
                    {t("edit")}
                  </ArrowLink>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </div>
    </div>
  );
}
