import { Notice } from "@/components/ui/status";
import { i18n } from "@/lib/i18n/server";
import type { SendTarget } from "@/lib/send/customer";

/** Says why the address isn't the student's own, or that a parent's is missing. */
export async function Under16Notice({ target }: { target: SendTarget }) {
  if (!target.under16) return null;
  const { t } = await i18n();
  return target.proposed.payer ? (
    <Notice tone="info">{t("send.under16", { name: target.payer!.name })}</Notice>
  ) : (
    <Notice tone="warning">{t("send.under16NoParent")}</Notice>
  );
}
