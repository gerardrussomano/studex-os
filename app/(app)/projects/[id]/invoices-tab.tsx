import { FormDialog } from "@/components/forms/form-dialog";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { formatDateShort, formatMoney, formatNumber } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { listInstalments } from "@/lib/projects/service";
import { enumOptions } from "@/lib/ui/options";
import { saveInstalmentsAction } from "../actions";
import type { ProjectData } from "./tabs";

export async function InvoicesTab({ data }: { data: ProjectData }) {
  const { project } = data;
  const [{ t, locale }, rows] = await Promise.all([i18n(), listInstalments(project.id)]);
  const f = (k: string) => t(`projects.instalments.${k}`);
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
                    percent:
                      r.percentBp === null
                        ? ""
                        : formatNumber(r.percentBp / 100, r.percentBp % 100 ? 2 : 0),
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
        {rows.length ? (
          <Table>
            <THead>
              <Tr>
                <Th>{f("label")}</Th>
                <Th>{f("trigger")}</Th>
                <Th>{t("common.date")}</Th>
                <Th numeric>{f("amount")}</Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td className="font-medium text-navy-ink">{r.label}</Td>
                  <Td>{t(`projects.instalments.triggers.${r.trigger}`)}</Td>
                  <Td className="num">{r.dueDate ? formatDateShort(r.dueDate, locale) : "—"}</Td>
                  <Td numeric>
                    {r.amountCents !== null
                      ? formatMoney(r.amountCents)
                      : `${formatNumber((r.percentBp ?? 0) / 100)} %${project.fixedPriceCents !== null ? ` · ${formatMoney(Math.round((project.fixedPriceCents * (r.percentBp ?? 0)) / 10_000))}` : ""}`}
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        ) : (
          <p className="text-muted">{f("empty")}</p>
        )}
      </Card>
    </div>
  );
}
