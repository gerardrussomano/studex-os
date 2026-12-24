import { connectTaskAction, disconnectTaskAction } from "@/app/(app)/settings/assistants/actions";
import { ArrowLink } from "@/components/brand/arrow-link";
import { ActionButton } from "@/components/forms/action-button";
import { CopyField } from "@/components/forms/copy-field";
import { FormDialog } from "@/components/forms/form-dialog";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/status";
import { formatDateLong } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { TASK_INSTRUCTIONS } from "@/lib/office/claude-task";
import { CLAUDE_PRIVACY_URL, CLAUDE_TASKS_URL } from "@/lib/office/constants";

const newTab = { target: "_blank", rel: "noopener noreferrer" };

/** Connects this founder's own Claude account to the office on the home page. */
export async function ClaudeAccount({ since }: { since: Date | null }) {
  const { t, locale } = await i18n();
  return (
    <Card id="oficina">
      <CardHeader>
        <CardTitle>{t("office.connect.title")}</CardTitle>
        <FormDialog
          trigger={t(since ? "office.connect.replace" : "office.connect.connect")}
          title={t("office.connect.connect")}
          action={connectTaskAction}
          submitLabel={t("office.connect.connect")}
          resetOnSuccess
          sections={[
            {
              fields: [
                { name: "address", label: t("office.connect.address"), wide: true },
                {
                  name: "token",
                  label: t("office.connect.token"),
                  help: t("office.connect.tokenHelp"),
                  wide: true,
                },
              ],
            },
          ]}
        />
      </CardHeader>
      <p>{t("office.connect.body")}</p>
      {since ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="font-medium text-navy-ink">
            {t("office.connect.since", { date: formatDateLong(since, locale) })}
          </p>
          <ActionButton
            action={disconnectTaskAction}
            input={{}}
            variant="danger"
            confirmTitle={t("office.connect.disconnectTitle")}
            confirm={t("office.connect.disconnectConfirm")}
          >
            {t("office.connect.disconnect")}
          </ActionButton>
        </div>
      ) : (
        <ol className="mt-4 grid list-decimal gap-3 pl-5">
          <li>
            <p>{t("office.connect.steps.1")}</p>
            <ArrowLink href={CLAUDE_TASKS_URL} {...newTab} className="mt-2">
              {t("office.connect.open")}
              <span className="sr-only">{t("office.newTab")}</span>
            </ArrowLink>
          </li>
          <li>
            <p className="mb-2">{t("office.connect.steps.2")}</p>
            <CopyField label={t("office.connect.instructions")} value={TASK_INSTRUCTIONS} />
          </li>
          {["3", "4", "5"].map((n) => (
            <li key={n}>{t(`office.connect.steps.${n}`)}</li>
          ))}
        </ol>
      )}
      <Notice tone="warning" title={t("office.connect.privacyTitle")} className="mt-5">
        <p>{t("office.connect.privacy")}</p>
        <ArrowLink href={CLAUDE_PRIVACY_URL} {...newTab} className="mt-2">
          {t("office.connect.privacyAction")}
          <span className="sr-only">{t("office.newTab")}</span>
        </ArrowLink>
      </Notice>
    </Card>
  );
}
