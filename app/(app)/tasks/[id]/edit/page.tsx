import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { getTask } from "@/lib/tasks/service";
import { isUuid } from "@/lib/utils";
import { TaskForm } from "../../task-form";

export const generateMetadata = pageTitle("tasks.edit");

export default async function EditTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const task = isUuid(id) ? await getTask(id) : null;
  if (!task) notFound();
  const { t } = await i18n();
  return (
    <>
      <PageHeader eyebrow={t("tasks.edit")} title={task.title} />
      <TaskForm task={task} userId={user.id} />
    </>
  );
}
