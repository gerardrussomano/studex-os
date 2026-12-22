import Link from "next/link";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { amsterdamParts } from "@/lib/dates";
import { formatDateShort, formatMoney } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { formatDuration } from "@/lib/time/calc";
import type { EntryRow } from "@/lib/time/service";

export async function EntryTable({
  entries,
  showProject = true,
}: {
  entries: EntryRow[];
  showProject?: boolean;
}) {
  const { t, locale } = await i18n();
  return (
    <Table>
      <THead>
        <Tr>
          <Th>{t("common.date")}</Th>
          <Th>{t("time.fields.work")}</Th>
          <Th className="hidden md:table-cell">{t("time.fields.person")}</Th>
          <Th numeric>{t("time.fields.duration")}</Th>
          <Th numeric className="hidden sm:table-cell">
            {t("time.fields.value")}
          </Th>
        </Tr>
      </THead>
      <TBody>
        {entries.map((e) => {
          const [a, b] = [e.startAt, e.endAt].map((x) => (x ? amsterdamParts(x).time : null));
          const what = [
            showProject ? (e.projectName ?? e.customer) : null,
            e.taskTitle,
            t(`time.activities.${e.activity}`),
          ].filter(Boolean);
          return (
            <Tr key={e.id}>
              <Td className="num whitespace-nowrap">
                {formatDateShort(e.date, locale)}
                {a && b ? (
                  <span className="block text-sm">
                    {a}–{b}
                  </span>
                ) : null}
              </Td>
              <Td>
                <Link
                  href={`/time/entries/${e.id}`}
                  className="font-medium text-navy-ink underline-offset-4 hover:underline"
                >
                  {e.notes || what[0]}
                </Link>
                <span className="block text-sm">
                  {(e.notes ? what : what.slice(1)).join(" · ")}
                </span>
                <span className="block text-sm md:hidden">{e.userName}</span>
              </Td>
              <Td className="hidden md:table-cell">{e.userName}</Td>
              <Td numeric>{formatDuration(e.durationMinutes)}</Td>
              <Td numeric className="hidden sm:table-cell">
                {e.billable
                  ? e.rateCents === null
                    ? t("time.noRate")
                    : formatMoney(e.valueCents)
                  : t("time.notBillable")}
                {e.invoiceLineId ? (
                  <span className="block text-sm">{t("time.invoiced")}</span>
                ) : null}
              </Td>
            </Tr>
          );
        })}
      </TBody>
    </Table>
  );
}
