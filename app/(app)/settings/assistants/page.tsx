import Link from "next/link";
import { ClaudeAccount } from "@/components/assistants/claude-account";
import { KeyButton } from "@/components/assistants/key-button";
import { ActionButton } from "@/components/forms/action-button";
import { CopyField } from "@/components/forms/copy-field";
import { FormDialog } from "@/components/forms/form-dialog";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice, StatusBadge } from "@/components/ui/status";
import { ASSISTANT_KINDS } from "@/lib/assistants/constants";
import { listAssistants, mcpUrl, recentActions } from "@/lib/assistants/service";
import { requireUser } from "@/lib/auth/session";
import { formatDateLong, formatDateShort, formatTime } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { taskSince } from "@/lib/office/claude-task";
import { enumOptions } from "@/lib/ui/options";
import { addAssistantAction, removeAssistantAction, setCanWriteAction } from "./actions";

export const generateMetadata = pageTitle("settings.nav.assistants");

export default async function AssistantsPage() {
  const user = await requireUser();
  const [{ t, locale }, list, actions, since] = await Promise.all([
    i18n(),
    listAssistants(),
    recentActions(),
    taskSince(user.id),
  ]);
  return (
    <div className="grid max-w-[52rem] gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{t("assistants.title")}</CardTitle>
          <FormDialog
            trigger={t("assistants.add")}
            title={t("assistants.add")}
            description={t("assistants.addBody")}
            action={addAssistantAction}
            submitLabel={t("assistants.add")}
            resetOnSuccess
            defaults={{ kind: "claude", name: "Claude", canWrite: true }}
            sections={[
              {
                fields: [
                  {
                    name: "kind",
                    label: t("assistants.kind"),
                    type: "select",
                    options: enumOptions(t, "assistants.kinds", ASSISTANT_KINDS),
                  },
                  { name: "name", label: t("assistants.name"), help: t("assistants.nameHelp") },
                  {
                    name: "canWrite",
                    label: t("assistants.canWrite"),
                    help: t("assistants.canWriteHelp"),
                    type: "checkbox",
                    wide: true,
                  },
                ],
              },
            ]}
          />
        </CardHeader>
        <p className="mb-5">{t("assistants.body")}</p>
        {list.length ? (
          <ul className="border-t border-line">
            {list.map((a) => (
              <li key={a.id} className="grid gap-3 border-b border-line py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <p className="font-medium text-navy-ink">{a.name}</p>
                  <StatusBadge
                    tone={a.connected || a.keyExpiresAt ? "ok" : "neutral"}
                    label={
                      a.connected
                        ? t("assistants.connected")
                        : a.keyExpiresAt
                          ? t("assistants.withKey", {
                              date: formatDateLong(a.keyExpiresAt, locale),
                            })
                          : t("assistants.notConnected")
                    }
                  />
                </div>
                <p className="text-sm">
                  {t(a.canWrite ? "assistants.readWrite" : "assistants.readOnly")}
                  {". "}
                  {a.lastUsedAt
                    ? t("assistants.lastUsed", {
                        date: `${formatDateShort(a.lastUsedAt, locale)}, ${formatTime(a.lastUsedAt)}`,
                      })
                    : t("assistants.neverUsed")}
                </p>
                <div className="flex flex-wrap gap-3">
                  <ActionButton
                    action={setCanWriteAction}
                    input={{ id: a.id, canWrite: !a.canWrite }}
                  >
                    {t(a.canWrite ? "assistants.denyWrite" : "assistants.allowWrite")}
                  </ActionButton>
                  <KeyButton id={a.id} name={a.name} hasKey={Boolean(a.keyExpiresAt)} />
                  <ActionButton
                    action={removeAssistantAction}
                    input={{ id: a.id }}
                    variant="danger"
                    confirmTitle={t("assistants.removeTitle", { name: a.name })}
                    confirm={t("assistants.removeConfirm")}
                  >
                    {t("assistants.remove")}
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-medium text-navy-ink">{t("assistants.none")}</p>
        )}
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("assistants.howTitle")}</CardTitle>
        </CardHeader>
        <p className="mb-2 type-label text-navy-ink">{t("assistants.address")}</p>
        <CopyField label={t("assistants.address")} value={mcpUrl()} />
        <ol className="mt-5 grid list-decimal gap-2 pl-5">
          {["1", "2", "3"].map((n) => (
            <li key={n}>{t(`assistants.steps.${n}`)}</li>
          ))}
        </ol>
        <p className="mt-4 text-sm">{t("assistants.keyHint")}</p>
      </Card>
      <ClaudeAccount since={since} />
      <Card>
        <CardHeader>
          <CardTitle>{t("assistants.canTitle")}</CardTitle>
        </CardHeader>
        <p>{t("assistants.can")}</p>
        <p className="mt-3 mb-5">{t("assistants.cannot")}</p>
        <Notice tone="warning" title={t("assistants.privacyTitle")}>
          {t("assistants.privacy")}
        </Notice>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("assistants.activityTitle")}</CardTitle>
        </CardHeader>
        {actions.length ? (
          <ul className="border-t border-line">
            {actions.map((a) => (
              <li
                key={a.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line py-3"
              >
                <p>
                  <span className="font-medium text-navy-ink">{a.name}</span>
                  {" · "}
                  {t(`assistants.tools.${a.tool}`)}
                </p>
                <p className="num text-sm">
                  {formatDateShort(a.at, locale)}, {formatTime(a.at)}
                  {a.href ? (
                    <Link
                      href={a.href}
                      aria-label={`${t("assistants.open")}: ${t(`assistants.tools.${a.tool}`)}`}
                      className="ml-4 text-navy-ink underline underline-offset-4"
                    >
                      {t("assistants.open")}
                    </Link>
                  ) : null}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-medium text-navy-ink">{t("assistants.activityNone")}</p>
        )}
      </Card>
    </div>
  );
}
