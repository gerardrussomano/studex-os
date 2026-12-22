import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { type Params, readParams } from "@/lib/ui/options";
import { ProjectForm } from "../project-form";

export const generateMetadata = pageTitle("projects.new");

export default async function NewProjectPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const { t } = await i18n();
  return (
    <>
      <PageHeader eyebrow={t("nav.projects")} title={t("projects.new")} />
      <ProjectForm userId={user.id} customer={(await readParams(searchParams)).customer} />
    </>
  );
}
