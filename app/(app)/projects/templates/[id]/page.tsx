import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { getTemplate } from "@/lib/projects/service";
import { isUuid } from "@/lib/utils";
import { TemplateForm } from "../template-form";

export const generateMetadata = pageTitle("projects.templates.title");

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const template = isUuid(id) ? await getTemplate(id) : null;
  if (!template) notFound();
  const { t } = await i18n();
  return (
    <>
      <PageHeader eyebrow={t("projects.templates.title")} title={template.name} />
      <TemplateForm template={template} />
    </>
  );
}
