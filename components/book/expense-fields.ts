import "server-only";
import type { FormSection } from "@/components/forms/entity-form";
import { getTeam } from "@/lib/auth/session";
import { PAYMENT_METHODS } from "@/lib/book/constants";
import { listCategories } from "@/lib/book/expenses";
import { listTradeNames } from "@/lib/company";
import { localText } from "@/lib/i18n/local-text";
import { i18n } from "@/lib/i18n/server";
import { projectOptions } from "@/lib/projects/service";
import { enumOptions, teamOptions } from "@/lib/ui/options";
import { VAT_CODES } from "@/lib/vat";

export async function expenseSections(currentCategory?: string): Promise<FormSection[]> {
  const [{ t, locale }, categories, names, projects, team] = await Promise.all([
    i18n(),
    listCategories(),
    listTradeNames(),
    projectOptions(),
    getTeam(),
  ]);
  const f = (k: string) => t(`book.fields.${k}`);
  return [
    {
      title: t("book.what"),
      fields: [
        { name: "supplier", label: f("supplier") },
        { name: "date", label: f("receiptDate"), type: "date" },
        {
          name: "categoryId",
          label: f("category"),
          type: "select",
          emptyOption: t("common.choose"),
          options: categories
            .filter((c) => c.active || c.id === currentCategory)
            .map((c) => ({ value: c.id, label: localText(c.name, locale) })),
        },
        {
          name: "tradeNameId",
          label: f("tradeName"),
          type: "select",
          emptyOption: t("book.shared"),
          options: names.map((n) => ({ value: n.id, label: n.name })),
        },
        { name: "description", label: f("description"), optional: true, wide: true },
      ],
    },
    {
      title: t("book.howMuch"),
      fields: [
        { name: "amountInclCents", label: f("amountIncl"), type: "money", help: f("amountHelp") },
        {
          name: "vatCode",
          label: f("vatCode"),
          type: "select",
          options: enumOptions(t, "vatCodes", VAT_CODES),
        },
        {
          name: "vatAmountCents",
          label: f("vatAmount"),
          type: "money",
          optional: true,
          help: f("vatAmountHelp"),
          showIf: { name: "vatCode", in: ["standard_21", "reduced_9"] },
        },
        {
          name: "paidBy",
          label: f("paidBy"),
          type: "select",
          help: f("paidByHelp"),
          options: [{ value: "company", label: t("book.company") }, ...teamOptions(team)],
        },
        {
          name: "paymentMethod",
          label: f("paymentMethod"),
          type: "select",
          optional: true,
          emptyOption: t("common.unknown"),
          options: enumOptions(t, "paymentMethods", PAYMENT_METHODS),
        },
        {
          name: "projectId",
          label: f("project"),
          type: "select",
          optional: true,
          emptyOption: t("common.none"),
          options: projects,
        },
        { name: "notes", label: f("notes"), type: "textarea", optional: true, wide: true },
      ],
    },
  ];
}
