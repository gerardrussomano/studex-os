import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { type Params, readParams } from "@/lib/ui/options";
import { TaskForm } from "../task-form";

export const generateMetadata = pageTitle("tasks.new");

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireUser();
  const { t } = await i18n();
  const { project, due } = await readParams(searchParams);
  return (
    <>
      <PageHeader eyebrow={t("nav.tasks")} title={t("tasks.new")} />
      <TaskForm
        userId={user.id}
        presets={{ ...(project ? { projectId: project } : {}), ...(due ? { dueDate: due } : {}) }}
      />
    </>
  );
}
