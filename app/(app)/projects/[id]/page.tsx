import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { ReminderDialog } from "@/components/calendar/reminder-form";
import { ActionButton } from "@/components/forms/action-button";
import { Button } from "@/components/ui/button";
import { LinkTabs } from "@/components/ui/link-tabs";
import { Notice } from "@/components/ui/status";
import { formatDateLong } from "@/lib/format";
import { requireUser } from "@/lib/auth/session";
import { i18n, titleOf } from "@/lib/i18n/server";
import { projectHolds } from "@/lib/agreements/withdrawal";
import { getProject } from "@/lib/projects/service";
import { type Params, readParams } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";
import { deleteProjectAction } from "../actions";
import { ApplicationsTab } from "./applications-tab";
import { DocumentsTab } from "./documents-tab";
import { HoursTab } from "./hours-tab";
import { InvoicesTab } from "./invoices-tab";
import { NotesTab, SummaryTab, TasksTab } from "./tabs";

const TABS = [
  "summary",
  "tasks",
  "applications",
  "documents",
  "hours",
  "invoices",
  "notes",
] as const;
type Props = { params: Promise<{ id: string }>; searchParams: Promise<Params> };

export async function generateMetadata({ params }: Props) {
  await requireUser();
  const { id } = await params;
  return titleOf(isUuid(id) ? (await getProject(id))?.project.name : null);
}

export default async function ProjectPage({ params, searchParams }: Props) {
  await requireUser();
  const { id } = await params;
  const data = isUuid(id) ? await getProject(id) : null;
  if (!data) notFound();
  const [{ t, locale }, holds] = await Promise.all([i18n(), projectHolds([id])]);
  const hold = holds.get(id);
  // University applications belong to a student; a Faro project for a company has none.
  const tabs = TABS.filter((x) => x !== "applications" || data.contact);
  const requested = (await readParams(searchParams)).tab;
  const tab = tabs.find((x) => x === requested) ?? "summary";
  const Tab = {
    summary: SummaryTab,
    tasks: TasksTab,
    applications: ApplicationsTab,
    documents: DocumentsTab,
    hours: HoursTab,
    invoices: InvoicesTab,
    notes: NotesTab,
  }[tab];
  return (
    <>
      <PageHeader
        eyebrow={`${data.tradeName.name} · ${t(`projects.statuses.${data.project.status}`)}`}
        title={data.project.name}
        actions={
          <>
            <ActionButton
              action={deleteProjectAction}
              input={{ id }}
              variant="danger"
              confirm={t("projects.deleteConfirm")}
            >
              {t("common.delete")}
            </ActionButton>
            <ReminderDialog entity={{ type: "project", id }} />
            <Button asChild variant="ghost" size="sm">
              <Link href={`/projects/${id}/edit`}>{t("common.edit")}</Link>
            </Button>
          </>
        }
      />
      {hold ? (
        <Notice
          tone="warning"
          className="mb-6"
          title={t("agreements.hold", { date: formatDateLong(hold, locale) })}
        >
          {t("agreements.holdBody")}
        </Notice>
      ) : null}
      <LinkTabs
        label={t("projects.sections")}
        current={tab}
        hrefPrefix={`/projects/${id}?tab=`}
        items={tabs.map((x) => ({ href: x, label: t(`projects.tabs.${x}`) }))}
      />
      <Tab data={data} />
    </>
  );
}
