"use client";

import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { FormDialog } from "@/components/forms/form-dialog";

/** The email as it will go out: address, subject and text can still be changed. */
export function SendDialog({
  id,
  mail,
  action,
  trigger,
  variant,
  kind = "invoice",
}: {
  id: string;
  mail: { to: string; subject: string; body: string };
  action: ComponentProps<typeof FormDialog>["action"];
  trigger: string;
  variant?: ComponentProps<typeof FormDialog>["triggerVariant"];
  kind?: "invoice" | "credit_note" | "quote";
}) {
  const t = useTranslations("invoices");
  return (
    <FormDialog
      key={`${mail.to}${mail.subject}`}
      trigger={trigger}
      triggerVariant={variant}
      title={t("sendTitle")}
      description={t(`sendHelp.${kind}`)}
      action={action}
      hidden={{ id }}
      defaults={mail}
      submitLabel={t("sendNow")}
      sections={[
        {
          fields: [
            { name: "to", label: t("fields.to"), type: "email", wide: true },
            { name: "subject", label: t("fields.subject"), wide: true },
            { name: "body", label: t("fields.body"), type: "textarea", wide: true },
          ],
        },
      ]}
    />
  );
}
