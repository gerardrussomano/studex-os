import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { getProject } from "@/lib/projects/service";
import { isUuid } from "@/lib/utils";
import { ProjectForm } from "../../project-form";

export const generateMetadata = pageTitle("projects.edit");

export default async function EditProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const p = isUuid(id) ? await getProject(id) : null;
  if (!p) notFound();
  const { t } = await i18n();
  return (
    <>
      <PageHeader eyebrow={t("projects.edit")} title={p.project.name} />
      <ProjectForm project={p.project} userId={user.id} />
    </>
  );
}
