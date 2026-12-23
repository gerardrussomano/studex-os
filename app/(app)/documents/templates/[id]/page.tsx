import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { getContractTemplate } from "@/lib/contracts/service";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { isUuid } from "@/lib/utils";
import { TemplateForm } from "../template-form";

export const generateMetadata = pageTitle("documents.tabs.templates");

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const template = isUuid(id) ? await getContractTemplate(id) : null;
  if (!template) notFound();
  const { t } = await i18n();
  return (
    <>
      <PageHeader eyebrow={t("documents.tabs.templates")} title={template.name} />
      <TemplateForm key={template.updatedAt?.getTime()} template={template} />
    </>
  );
}
