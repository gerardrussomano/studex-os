import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { TemplateForm } from "../template-form";

export const generateMetadata = pageTitle("contracts.newTemplate");

export default async function NewTemplatePage() {
  await requireUser();
  const { t } = await i18n();
  return (
    <>
      <PageHeader eyebrow={t("documents.tabs.templates")} title={t("contracts.newTemplate")} />
      <TemplateForm />
    </>
  );
}
