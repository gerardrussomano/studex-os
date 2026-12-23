import Link from "next/link";
import { ActionButton } from "@/components/forms/action-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { QuoteBadge } from "@/components/invoices/badges";
import { InvoiceTable } from "@/components/invoices/invoice-table";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/status";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDateShort, formatMoney, formatNumber } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { listInstalments } from "@/lib/projects/service";
import { listInvoices } from "@/lib/invoices/service";
import { instalmentAmounts } from "@/lib/invoices/sources";
import { listQuotes } from "@/lib/quotes/service";
import { instalmentInvoiceAction } from "@/app/(app)/invoices/actions";
import { enumOptions } from "@/lib/ui/options";
import { saveInstalmentsAction } from "../actions";
import type { ProjectData } from "./tabs";

const percent = (bp: number) => formatNumber(bp / 100, bp % 100 ? 2 : 0);

export async function InvoicesTab({ data }: { data: ProjectData }) {
  const { project } = data;
  const [{ t, locale }, rows, invoices, quotes] = await Promise.all([
    i18n(),
    listInstalments(project.id),
    listInvoices({ projectId: project.id, limit: 100 }),
    listQuotes({ projectId: project.id }),
  ]);
  const amounts = instalmentAmounts(rows, project.fixedPriceCents);
  /** What to do with one part of the plan: invoice it, or open the invoice it has. */
  const next = (r: (typeof rows)[number]) =>
    r.invoiceId ? (
      <Link
        href={`/invoices/${r.invoiceId}`}
        className="px-4 py-2.5 text-[0.94rem] font-semibold text-navy-ink underline-offset-4 hover:underline"
      >
        {t("invoices.seeInvoice")}
      </Link>
    ) : amounts.get(r.id) ? (
      <ActionButton action={instalmentInvoiceAction} input={{ id: r.id }} variant="quiet">
        {t("invoices.makeInvoice")}
      </ActionButton>
    ) : null;
  const f = (k: string) => t(`projects.instalments.${k}`);
  // Only a plan made of percentages can be checked against the whole price.
  const total = rows.reduce((n, r) => n + (r.percentBp ?? 0), 0);
  const odd = rows.length > 0 && rows.every((r) => r.percentBp !== null) && total !== 10_000;
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{f("title")}</CardTitle>
          <FormDialog
            key={rows.map((r) => r.id).join()}
            trigger={f("edit")}
            title={f("title")}
            description={f("help")}
            action={saveInstalmentsAction}
            hidden={{ projectId: project.id }}
            defaults={{
              instalments: rows.length
                ? rows.map((r) => ({
                    id: r.id,
                    label: r.label,
                    percent: r.percentBp === null ? "" : percent(r.percentBp),
                    amountCents: moneyInput(r.amountCents),
                    trigger: r.trigger,
                    dueDate: r.dueDate ?? "",
                  }))
                : [
                    {
                      id: "",
                      label: t("projects.instalments.atStart"),
                      percent: "50",
                      amountCents: "",
                      trigger: "start",
                      dueDate: project.startDate ?? "",
                    },
                    {
                      id: "",
                      label: t("projects.instalments.atAdmission"),
                      percent: "50",
                      amountCents: "",
                      trigger: "admission",
                      dueDate: "",
                    },
                  ],
            }}
            sections={[
              {
                fields: [
                  {
                    name: "instalments",
                    label: f("title"),
                    type: "rows",
                    addLabel: f("add"),
                    newRow: {
                      id: "",
                      label: "",
                      percent: "",
                      amountCents: "",
                      trigger: "manual",
                      dueDate: "",
                    },
                    fields: [
                      { name: "label", label: f("label"), wide: true },
                      {
                        name: "percent",
                        label: f("percent"),
                        type: "decimal",
                        optional: true,
                        suffix: "%",
                      },
                      { name: "amountCents", label: f("amount"), type: "money", optional: true },
                      {
                        name: "trigger",
                        label: f("trigger"),
                        type: "select",
                        options: enumOptions(t, "projects.instalments.triggers", [
                          "start",
                          "admission",
                          "date",
                          "manual",
                        ]),
                      },
                      { name: "dueDate", label: t("common.date"), type: "date", optional: true },
                    ],
                  },
                ],
              },
            ]}
          />
        </CardHeader>
        {odd ? (
          <Notice tone="warning" className="mb-4">
            {t("projects.instalments.total", { percent: percent(total) })}
          </Notice>
        ) : null}
        {rows.length ? (
          <Table>
            <THead>
              <Tr>
                <Th>{f("label")}</Th>
                <Th className="hidden sm:table-cell">{f("trigger")}</Th>
                <Th>{t("common.date")}</Th>
                <Th numeric>{f("amount")}</Th>
                <Th className="hidden sm:table-cell">
                  <span className="sr-only">{t("invoices.invoice")}</span>
                </Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td className="font-medium text-navy-ink">
                    {r.label}
                    <span className="-ml-4 flex sm:hidden">{next(r)}</span>
                  </Td>
                  <Td className="hidden sm:table-cell">
                    {t(`projects.instalments.triggers.${r.trigger}`)}
                  </Td>
                  <Td className="num">{r.dueDate ? formatDateShort(r.dueDate, locale) : "—"}</Td>
                  <Td numeric>
                    {amounts.get(r.id) != null
                      ? formatMoney(amounts.get(r.id)!)
                      : `${percent(r.percentBp ?? 0)} %`}
                    {r.percentBp !== null && amounts.get(r.id) != null ? (
                      <span className="block text-sm">{percent(r.percentBp)} %</span>
                    ) : null}
                  </Td>
                  <Td className="hidden text-right whitespace-nowrap sm:table-cell">{next(r)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <p className="text-muted">{f("empty")}</p>
        )}
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("invoices.tabs.invoices")}</CardTitle>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="ghost" size="sm">
              <Link href={`/invoices/quotes/new?project=${project.id}`}>
                {t("invoices.newQuote")}
              </Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/invoices/new?project=${project.id}`}>{t("invoices.new")}</Link>
            </Button>
          </div>
        </CardHeader>
        {invoices.rows.length ? (
          <InvoiceTable rows={invoices.rows} />
        ) : (
          <p className="text-muted">{t("invoices.projectEmpty")}</p>
        )}
        {quotes.rows.length ? (
          <ul className="mt-6 border-t border-line">
            {quotes.rows.map((q) => (
              <li
                key={q.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line py-3"
              >
                <Link
                  href={`/invoices/quotes/${q.id}`}
                  className="flex-1 font-medium text-navy-ink underline-offset-4 hover:underline"
                >
                  {t("invoices.quote")} {q.number ?? ""}
                </Link>
                <QuoteBadge status={q.status} />
                <span className="num">{formatMoney(q.totalInclCents)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
    </div>
  );
}
