"use client";

import { useTranslations } from "next-intl";
import { sendMessageAction } from "@/app/(app)/send/actions";
import { EntityForm } from "@/components/forms/entity-form";
import type { EmailLook } from "@/lib/email/customer-html";
import { EmailPreview } from "./email-preview";
import { mailFormFields } from "./mail-fields";

export function ComposeForm({
  hidden,
  defaults,
  look,
  values,
  payer,
}: {
  hidden: { customer: string; tradeNameId: string; language: string; template: string };
  defaults: { to: string; subject: string; body: string };
  look: EmailLook;
  values: Record<string, string>;
  /** Can get a copy. */
  payer: { name: string; email: string } | null;
}) {
  const t = useTranslations();
  return (
    <EntityForm
      action={sendMessageAction}
      hidden={hidden}
      defaults={{ ...defaults, copyPayer: false }}
      submitLabel={t("send.email.submit")}
      pendingLabel={t("send.sending")}
      sections={[{ fields: mailFormFields(t, payer) }]}
      summary={(v) => (
        <EmailPreview
          look={look}
          values={values}
          to={v.to as string}
          cc={v.copyPayer ? payer?.email : null}
          subject={v.subject as string}
          body={v.body as string}
        />
      )}
    />
  );
}
