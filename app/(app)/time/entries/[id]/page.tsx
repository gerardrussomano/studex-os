import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { ActionButton } from "@/components/forms/action-button";
import { EntityForm } from "@/components/forms/entity-form";
import { entrySections, entryValues } from "@/components/time/entry-dialog";
import { EntryTable } from "@/components/time/entry-table";
import { Notice } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { getEntry } from "@/lib/time/service";
import { isUuid } from "@/lib/utils";
import { deleteEntryAction, editEntryAction } from "../../actions";

export const generateMetadata = pageTitle("time.edit");

export default async function EntryPage({ params }: { params: Promise<{ id: string }> }) {
  await requireUser();
  const { id } = await params;
  const entry = isUuid(id) ? await getEntry(id) : null;
  if (!entry) notFound();
  const { t } = await i18n();
  if (entry.invoiceLineId)
    return (
      <>
        <PageHeader title={t("time.entry")} />
        <Notice tone="info" className="mb-6">
          {t("time.errors.invoiced")}
        </Notice>
        <EntryTable entries={[entry]} />
      </>
    );
  return (
    <>
      <PageHeader
        title={t("time.edit")}
        actions={
          <ActionButton
            action={deleteEntryAction}
            input={{ id }}
            variant="danger"
            confirm={t("time.deleteConfirm")}
          >
            {t("common.delete")}
          </ActionButton>
        }
      />
      <EntityForm
        action={editEntryAction}
        hidden={{ id }}
        defaults={entryValues(entry)}
        sections={await entrySections(entry)}
      />
    </>
  );
}
