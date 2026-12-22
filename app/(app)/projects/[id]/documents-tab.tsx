import Link from "next/link";
import { ActionSelect } from "@/components/forms/action-select";
import type { FormSection } from "@/components/forms/entity-form";
import { FormDialog } from "@/components/forms/form-dialog";
import { FileList } from "@/components/files/file-list";
import { Button } from "@/components/ui/button";
import { UploadButton } from "@/components/files/upload-button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status";
import { listEntityFiles } from "@/lib/files/service";
import { formatDateLong, todayInAmsterdam } from "@/lib/format";
import { i18n } from "@/lib/i18n/server";
import { DOCUMENT_STATUSES, DOCUMENT_TYPES } from "@/lib/projects/constants";
import { listStudentDocuments } from "@/lib/projects/service";
import { enumOptions } from "@/lib/ui/options";
import { saveDocumentAction, setDocumentStatusAction } from "../actions";
import type { ProjectData } from "./tabs";

const TONE = { missing: "warning", received: "info", approved: "ok" } as const;

export async function DocumentsTab({ data }: { data: ProjectData }) {
  const student = data.contact?.kind === "student" ? data.contact : null;
  const [{ t, locale }, docs, own, contracts] = await Promise.all([
    i18n(),
    student ? listStudentDocuments(student.id) : [],
    listEntityFiles("project", data.project.id),
    listEntityFiles("contract", data.project.id),
  ]);
  const files = [...own, ...contracts].sort((a, b) => +b.createdAt - +a.createdAt);
  const f = (k: string) => t(`projects.documents.${k}`);
  const uploads = docs.length
    ? await listEntityFiles(
        "student_document",
        docs.map((d) => d.id),
      )
    : [];
  const today = todayInAmsterdam();
  const sections: FormSection[] = [
    {
      fields: [
        {
          name: "type",
          label: f("type"),
          type: "select",
          options: enumOptions(t, "projects.documentTypes", DOCUMENT_TYPES),
        },
        { name: "label", label: f("label"), optional: true },
        {
          name: "status",
          label: f("status"),
          type: "select",
          options: enumOptions(t, "projects.documentStatuses", DOCUMENT_STATUSES),
        },
        { name: "expiresOn", label: f("expiresOn"), type: "date", optional: true },
        { name: "notes", label: f("notes"), type: "textarea", optional: true },
      ],
    },
  ];
  return (
    <div className="grid gap-6">
      {student ? (
        <Card>
          <CardHeader>
            <CardTitle>{f("checklist")}</CardTitle>
            <FormDialog
              trigger={f("add")}
              title={f("add")}
              action={saveDocumentAction}
              hidden={{ id: "", contactId: student.id, projectId: data.project.id }}
              defaults={{ type: "other", label: "", status: "missing", expiresOn: "", notes: "" }}
              sections={sections}
            />
          </CardHeader>
          <ul className="border-t border-line">
            {docs.map((d) => {
              const name = d.label || t(`projects.documentTypes.${d.type}`);
              const mine = uploads.filter((u) => u.entityId === d.id);
              return (
                <li key={d.id} className="border-b border-line py-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                    <div className="min-w-48 flex-1">
                      <p className="font-medium text-navy-ink">{name}</p>
                      {d.expiresOn ? (
                        <p className="num text-sm text-text">
                          {t(
                            d.expiresOn < today
                              ? "projects.documents.expired"
                              : "projects.documents.expires",
                            { date: formatDateLong(d.expiresOn, locale) },
                          )}
                        </p>
                      ) : null}
                      {d.notes ? <p className="text-sm text-text">{d.notes}</p> : null}
                    </div>
                    <StatusBadge
                      tone={TONE[d.status]}
                      label={t(`projects.documentStatuses.${d.status}`)}
                    />
                    <ActionSelect
                      action={setDocumentStatusAction}
                      input={{ id: d.id }}
                      field="status"
                      value={d.status}
                      options={enumOptions(t, "projects.documentStatuses", DOCUMENT_STATUSES)}
                      label={`${f("status")}: ${name}`}
                      className="w-auto"
                    />
                    <FormDialog
                      key={d.updatedAt?.getTime()}
                      trigger={t("common.edit")}
                      triggerVariant="quiet"
                      title={name}
                      action={saveDocumentAction}
                      hidden={{ id: d.id, contactId: d.contactId, projectId: d.projectId ?? "" }}
                      defaults={{
                        type: d.type,
                        label: d.label ?? "",
                        status: d.status,
                        expiresOn: d.expiresOn ?? "",
                        notes: d.notes ?? "",
                      }}
                      sections={sections}
                    />
                    <UploadButton
                      meta={{ purpose: "attach", entityType: "student_document", entityId: d.id }}
                    >
                      {t("files.upload")}
                    </UploadButton>
                  </div>
                  {mine.length ? (
                    <div className="mt-3 pl-4">
                      <FileList items={mine} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>{f("projectFiles")}</CardTitle>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="quiet" size="sm">
              <Link href={`/documents?in=project:${data.project.id}`}>
                {t("documents.folders")}
              </Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/documents/contracts/new?project=${data.project.id}`}>
                {t("contracts.new")}
              </Link>
            </Button>
            <UploadButton
              multiple
              meta={{ purpose: "attach", entityType: "project", entityId: data.project.id }}
            >
              {t("files.upload")}
            </UploadButton>
          </div>
        </CardHeader>
        <FileList items={files} />
      </Card>
    </div>
  );
}
