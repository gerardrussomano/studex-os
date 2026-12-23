"use client";

import { useTranslations } from "next-intl";
import { EntityForm, type Option } from "@/components/forms/entity-form";
import { ASSISTANT_KINDS } from "@/lib/assistants/constants";
import { approveAction } from "./actions";

export function ConnectForm({
  params,
  who,
  defaults,
}: {
  params: Record<string, string>;
  who: Option[];
  defaults: { who: string; name: string };
}) {
  const t = useTranslations("assistants");
  return (
    <EntityForm
      variant="plain"
      action={approveAction}
      hidden={{ params }}
      defaults={{ ...defaults, canWrite: true }}
      submitLabel={t("connect.allow")}
      // The address was checked on the server: https, or a program on this computer.
      onDone={(res) => window.location.assign((res.data as { url: string }).url)}
      sections={[
        {
          fields: [
            { name: "who", label: t("connect.who"), type: "select", options: who, wide: true },
            {
              name: "name",
              label: t("name"),
              help: t("nameHelp"),
              wide: true,
              showIf: { name: "who", in: ["other"] },
            },
            {
              name: "canWrite",
              label: t("canWrite"),
              help: t("canWriteHelp"),
              type: "checkbox",
              wide: true,
              showIf: { name: "who", in: [...ASSISTANT_KINDS] },
            },
          ],
        },
      ]}
    />
  );
}
