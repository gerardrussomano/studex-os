"use client";

import { useTranslations } from "next-intl";
import { bookCallAction, cancelCallAction, moveCallAction } from "@/app/(app)/send/actions";
import { EntityForm, type FieldDef } from "@/components/forms/entity-form";
import { FormDialog } from "@/components/forms/form-dialog";
import { callValues } from "@/lib/calls/text";
import type { EmailLook } from "@/lib/email/customer-html";
import { EmailPreview } from "./email-preview";
import { mailFormFields } from "./mail-fields";

const LENGTHS = [15, 20, 30, 45, 60, 90];
interface Mail {
  look: EmailLook;
  /** The name the email starts with. */
  name: string;
  /** Can get a copy. */
  payer: { name: string; email: string } | null;
}
type When = { date: string; time: string; minutes: string };

function useCallFields(minutes: string): FieldDef[] {
  const t = useTranslations();
  const lengths = [...new Set([...LENGTHS, Number(minutes)])].sort((a, b) => a - b);
  return [
    { name: "date", label: t("common.date"), type: "date" },
    { name: "time", label: t("common.time"), type: "time", help: t("calls.timeHelp") },
    {
      name: "minutes",
      label: t("calls.length"),
      type: "select",
      options: lengths.map((n) => ({ value: String(n), label: t("calls.minutes", { n }) })),
    },
  ];
}
/** The email with the day, the time and the person that are chosen right now. */
const preview = ({ look, name, payer }: Mail, fixed: Partial<When> & { person?: string }) =>
  function CallPreview(v: Record<string, unknown>) {
    const call = { date: "", time: "", minutes: "", person: "", ...v, ...fixed };
    return (
      <EmailPreview
        look={look}
        values={callValues({ ...call, name, tradeName: look.tradeName }, look.language)}
        to={v.to as string}
        cc={v.copyPayer ? payer?.email : null}
        subject={v.subject as string}
        body={v.body as string}
      />
    );
  };

export function CallForm({
  hidden,
  people,
  defaults,
  mail,
}: {
  hidden: { customer: string; tradeNameId: string; language: string };
  /** Who can take it; the name is what the customer reads. */
  people: { id: string; name: string }[];
  defaults: When & { userId: string; to: string; subject: string; body: string };
  mail: Mail;
}) {
  const t = useTranslations();
  const when = useCallFields(defaults.minutes);
  return (
    <EntityForm
      action={bookCallAction}
      hidden={hidden}
      defaults={{ ...defaults, copyPayer: false }}
      submitLabel={t("calls.submit")}
      pendingLabel={t("calls.booking")}
      sections={[
        {
          title: t("calls.when"),
          fields: [
            ...when,
            {
              name: "userId",
              label: t("calls.person"),
              type: "select",
              options: people.map((p) => ({ value: p.id, label: p.name })),
            },
          ],
        },
        {
          title: t("calls.email"),
          fields: mailFormFields(t, mail.payer, t("calls.bodyHelp")),
        },
      ]}
      summary={(v) =>
        preview(mail, { person: people.find((p) => p.id === v.userId)?.name ?? "" })(v)
      }
    />
  );
}

interface DialogProps {
  id: string;
  /** As it is now. */
  call: When & { person: string };
  defaults: { to: string; copyPayer: boolean; subject: string; body: string };
  mail: Mail;
}
export function MoveCallDialog({ id, call, defaults, mail }: DialogProps) {
  const t = useTranslations();
  const when = useCallFields(call.minutes);
  const { person, ...now } = call;
  return (
    <FormDialog
      key={`${now.date}${now.time}${now.minutes}`}
      trigger={t("calls.move")}
      title={t("calls.move")}
      description={t("calls.moveHelp")}
      action={moveCallAction}
      hidden={{ id }}
      defaults={{ ...now, ...defaults }}
      submitLabel={t("calls.moveSubmit")}
      pendingLabel={t("send.sending")}
      sections={[{ fields: [...when, ...mailFormFields(t, mail.payer, t("calls.bodyHelp"))] }]}
      summary={preview(mail, { person })}
    />
  );
}
export function CancelCallDialog({ id, call, defaults, mail }: DialogProps) {
  const t = useTranslations();
  return (
    <FormDialog
      trigger={t("calls.cancel")}
      triggerVariant="danger"
      title={t("calls.cancel")}
      description={t("calls.cancelHelp")}
      action={cancelCallAction}
      hidden={{ id }}
      defaults={defaults}
      submitLabel={t("calls.cancelSubmit")}
      pendingLabel={t("send.sending")}
      sections={[{ fields: mailFormFields(t, mail.payer) }]}
      summary={preview(mail, call)}
    />
  );
}
