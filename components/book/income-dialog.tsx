import type { ComponentProps } from "react";
import { saveIncomeAction } from "@/app/(app)/book/actions";
import { FormDialog } from "@/components/forms/form-dialog";
import type { Button } from "@/components/ui/button";
import type { manualIncome } from "@/db/schema";
import { listTradeNames } from "@/lib/company";
import { todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { moneyInput } from "@/lib/money";
import { enumOptions } from "@/lib/ui/options";
import { VAT_CODES } from "@/lib/vat";

export async function IncomeDialog({
  income,
  defaults,
  bankTransactionId,
  variant = "ghost",
}: {
  income?: typeof manualIncome.$inferSelect;
  defaults?: Record<string, string>;
  bankTransactionId?: string;
  variant?: ComponentProps<typeof Button>["variant"];
}) {
  const [{ t }, names] = await Promise.all([i18n(), listTradeNames()]);
  const f = (k: string) => t(`book.fields.${k}`);
  const title = t(income ? "book.editIncome" : "book.newIncome");
  return (
    <FormDialog
      trigger={income ? t("common.edit") : title}
      triggerVariant={variant}
      title={title}
      description={t("book.incomeHelp")}
      action={saveIncomeAction}
      hidden={{ id: income?.id, bankTransactionId }}
      resetOnSuccess={!income}
      defaults={
        income
          ? {
              date: income.date,
              description: income.description,
              tradeNameId: income.tradeNameId ?? "",
              amountInclCents: moneyInput(income.amountExclCents + income.vatAmountCents),
              vatCode: income.vatCode,
              notes: income.notes ?? "",
            }
          : {
              date: todayInAmsterdam(),
              description: "",
              tradeNameId: "",
              amountInclCents: "",
              vatCode: "standard_21",
              notes: "",
              ...defaults,
            }
      }
      sections={[
        {
          fields: [
            { name: "description", label: f("description"), wide: true },
            { name: "date", label: t("common.date"), type: "date" },
            {
              name: "tradeNameId",
              label: f("tradeName"),
              type: "select",
              emptyOption: t("book.shared"),
              options: names.map((n) => ({ value: n.id, label: n.name })),
            },
            { name: "amountInclCents", label: f("amountIncl"), type: "money" },
            {
              name: "vatCode",
              label: f("vatCode"),
              type: "select",
              options: enumOptions(t, "vatCodes", VAT_CODES),
            },
            { name: "notes", label: f("notes"), type: "textarea", optional: true, wide: true },
          ],
        },
      ]}
    />
  );
}
