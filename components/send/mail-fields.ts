import type { useTranslations } from "next-intl";
import type { FieldDef } from "@/components/forms/entity-form";

/** To, copy, subject and text: the same in every email that is written in the app. */
export const mailFormFields = (
  t: ReturnType<typeof useTranslations>,
  payer: { name: string; email: string } | null,
  bodyHelp?: string,
): FieldDef[] => [
  { name: "to", label: t("invoices.fields.to"), type: "email", wide: true },
  ...(payer
    ? [
        {
          name: "copyPayer",
          label: t("send.copyPayer", { name: payer.name }),
          help: payer.email,
          type: "checkbox" as const,
          wide: true,
        },
      ]
    : []),
  { name: "subject", label: t("invoices.fields.subject"), wide: true },
  {
    name: "body",
    label: t("invoices.fields.body"),
    help: bodyHelp,
    type: "textarea",
    roomy: true,
    wide: true,
  },
];
