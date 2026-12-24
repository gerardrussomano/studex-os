"use client";

import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { FormDialog } from "@/components/forms/form-dialog";
import { EmailPreview } from "@/components/send/email-preview";
import { mailFormFields } from "@/components/send/mail-fields";
import type { EmailLook } from "@/lib/email/customer-html";

/** The email as it will go out: address, subject and text can still be changed. */
export function SendDialog({
  id,
  mail: { to, subject, body, look },
  values,
  issue,
  action,
  trigger,
  variant,
  disabled,
  kind = "invoice",
}: {
  id: string;
  mail: { to: string; subject: string; body: string; look: EmailLook };
  /** What the preview shows for what the document only gets on sending. */
  values?: Record<string, string>;
  /** Issues the draft too; the total is what the person agreed to. */
  issue?: { expectedTotalCents: number };
  action: ComponentProps<typeof FormDialog>["action"];
  trigger: string;
  variant?: ComponentProps<typeof FormDialog>["triggerVariant"];
  disabled?: boolean;
  kind?: "invoice" | "credit_note" | "quote";
}) {
  const t = useTranslations();
  const open = /\{(number|dueDate)\}/.test(subject + body);
  return (
    <FormDialog
      key={`${to}${subject}${issue?.expectedTotalCents}`}
      trigger={trigger}
      triggerVariant={variant}
      disabled={disabled}
      title={t(issue ? "invoices.issueAndSend" : "invoices.sendTitle")}
      description={t(`invoices.${issue ? "issueAndSendHelp" : "sendHelp"}.${kind}`)}
      action={action}
      hidden={{ id, ...issue }}
      defaults={{ to, subject, body }}
      submitLabel={t(issue ? "invoices.issueAndSend" : "invoices.sendNow")}
      pendingLabel={t("send.sending")}
      sections={[
        { fields: mailFormFields(t, null, open ? t("invoices.gapsOnSending") : undefined) },
      ]}
      summary={(v) => (
        <EmailPreview
          look={look}
          values={values}
          to={v.to as string}
          subject={v.subject as string}
          body={v.body as string}
        />
      )}
    />
  );
}
