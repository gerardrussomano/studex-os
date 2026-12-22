import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { docTranslator } from "@/lib/i18n/documents";
import {
  docMoney as money,
  docQuantity as quantity,
  lineVatText,
  rateText,
} from "@/lib/invoices/show";
import type { DocumentModel } from "@/lib/pdf/document";

/** Lines, totals and legal notes of a document, in its own language. */
export function DocumentPreview({ model }: { model: DocumentModel }) {
  const t = docTranslator(model.lang);
  const rated = model.vatBreakdown.filter((b) => b.rateBp > 0 || b.vatCode === "zero");
  const row = "flex items-baseline justify-between gap-6 py-2";
  return (
    <div lang={model.lang}>
      {model.intro ? <p className="mb-6 whitespace-pre-line">{model.intro}</p> : null}
      <Table>
        <THead>
          <Tr>
            <Th>{t("columns.description")}</Th>
            <Th numeric className="hidden sm:table-cell">
              {t("columns.quantity")}
            </Th>
            <Th numeric className="hidden sm:table-cell">
              {t("columns.price")}
            </Th>
            <Th numeric className="hidden sm:table-cell">
              {t("columns.vat")}
            </Th>
            <Th numeric>{t("columns.amount")}</Th>
          </Tr>
        </THead>
        <TBody>
          {model.lines.map((l, i) => (
            <Tr key={i}>
              <Td className="whitespace-pre-line text-navy-ink">
                {l.description}
                <span className="num block text-sm text-text sm:hidden">
                  {quantity(l.quantity)} × {money(l.unitPriceCents)} · {lineVatText(l, t)}
                </span>
              </Td>
              <Td numeric className="hidden sm:table-cell">
                {quantity(l.quantity)}
              </Td>
              <Td numeric className="hidden sm:table-cell">
                {money(l.unitPriceCents)}
              </Td>
              <Td numeric className="hidden sm:table-cell">
                {lineVatText(l, t)}
              </Td>
              <Td numeric>{money(l.lineExclCents)}</Td>
            </Tr>
          ))}
        </TBody>
      </Table>
      <dl className="mt-4 ml-auto max-w-sm">
        {rated.length ? (
          <>
            <div className={row}>
              <dt>{t("subtotal")}</dt>
              <dd className="num">{money(model.subtotalExclCents)}</dd>
            </div>
            {rated.map((b) => (
              <div key={`${b.vatCode}${b.rateBp}`} className={row}>
                <dt>
                  {t("vatLine", {
                    rate: rateText(b.rateBp),
                    base: money(b.baseCents),
                  })}
                </dt>
                <dd className="num">{money(b.vatCents)}</dd>
              </div>
            ))}
          </>
        ) : null}
        <div className={cn(row, "mt-1 border-t border-line-strong pt-3 text-navy-ink")}>
          <dt className="font-semibold">{t("total")}</dt>
          <dd className="num type-subtitle">{money(model.totalInclCents)}</dd>
        </div>
      </dl>
      {[...model.legalNotes, model.notes].filter(Boolean).map((n, i) => (
        <p key={i} className="mt-4 text-[0.95rem] whitespace-pre-line">
          {n}
        </p>
      ))}
    </div>
  );
}
