import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { UploadButton } from "@/components/files/upload-button";
import { ActionButton } from "@/components/forms/action-button";
import { EntityForm } from "@/components/forms/entity-form";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/session";
import { getFileDetail, isMovable, placeRef } from "@/lib/documents/service";
import { PREVIEWABLE } from "@/lib/files/types";
import { formatDateShort, formatNumber } from "@/lib/format";
import { i18n, titleOf } from "@/lib/i18n/server";
import { isUuid } from "@/lib/utils";
import { removeAndLeaveAction, updateFileAction } from "../../actions";

type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props) {
  await requireUser();
  const { id } = await params;
  const d = isUuid(id) ? await getFileDetail(id) : null;
  return titleOf(d?.file.originalName);
}

export default async function FilePage({ params }: Props) {
  await requireUser();
  const { id } = await params;
  const [{ t, locale }, d] = await Promise.all([i18n(), isUuid(id) ? getFileDetail(id) : null]);
  if (!d) notFound();
  const { file: f, place, versions } = d;
  const movable = isMovable(f);
  const locked =
    Boolean(f.retainUntil) ||
    ["invoice", "quote", "bank_import"].includes(f.entityType ?? "") ||
    (f.entityType === "expense" && Boolean(f.entityId));
  const src = `/api/files/${f.id}?n=${f.currentVersion}`;
  const back = place
    ? `/documents?in=${placeRef(place)}${f.folderId ? `&folder=${f.folderId}` : ""}`
    : "/documents";
  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={back} className="underline underline-offset-4">
            {place?.name ?? t("nav.documents")}
          </Link>
        }
        title={f.originalName}
        actions={
          <>
            {locked ? null : (
              <>
                <ActionButton
                  action={removeAndLeaveAction}
                  input={{ id: f.id, back }}
                  variant="quiet"
                  confirm={t("files.removeConfirm", { name: f.originalName })}
                >
                  {t("common.delete")}
                </ActionButton>
                <UploadButton meta={{ purpose: "version", fileId: f.id }}>
                  {t("documents.newVersion")}
                </UploadButton>
              </>
            )}
            <Button asChild size="sm">
              <a href={`/api/files/${f.id}?download`}>{t("documents.download")}</a>
            </Button>
          </>
        }
      />
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {f.contentType === "application/pdf" ? (
          <div>
            <iframe
              src={src}
              title={f.originalName}
              className="hidden h-[80vh] w-full rounded-lg border border-line bg-white sm:block"
            />
            {/* Phones show at most the first page of an embedded PDF. */}
            <Button asChild variant="ghost" className="sm:hidden">
              <a href={src} target="_blank" rel="noopener">
                {t("documents.openPdf")}
              </a>
            </Button>
          </div>
        ) : f.contentType.startsWith("image/") && PREVIEWABLE.has(f.contentType) ? (
          // eslint-disable-next-line @next/next/no-img-element -- private file, served by our own route
          <img
            src={src}
            alt={f.originalName}
            className="max-h-[80vh] rounded-lg border border-line bg-white object-contain"
          />
        ) : (
          <p>{t("documents.noPreview")}</p>
        )}
        <div className="grid gap-6">
          <Card>
            <CardTitle className="mb-4">{t("documents.details")}</CardTitle>
            <EntityForm
              key={`${f.originalName}${f.folderId}${f.tags}`}
              variant="plain"
              action={updateFileAction}
              hidden={{ id: f.id, ...(movable ? {} : { name: "", folderId: "" }) }}
              defaults={{
                name: f.originalName,
                folderId: f.folderId ?? "",
                tags: f.tags.join(", "),
              }}
              sections={[
                {
                  fields: [
                    ...(movable
                      ? [
                          { name: "name", label: t("documents.fileName"), wide: true },
                          {
                            name: "folderId",
                            label: t("documents.folder"),
                            type: "select" as const,
                            emptyOption: t("documents.noFolder"),
                            options: d.tree.map((x) => ({ value: x.id, label: x.label })),
                            wide: true,
                          },
                        ]
                      : []),
                    {
                      name: "tags",
                      label: t("crm.fields.tags"),
                      optional: true,
                      help: t("common.commaSeparated"),
                      wide: true,
                    },
                  ],
                },
              ]}
            />
          </Card>
          <Card>
            <CardTitle className="mb-4">{t("documents.versions")}</CardTitle>
            <ul className="border-t border-line">
              {versions.map(({ version: v, by, email }) => (
                <li key={v.id} className="border-b border-line py-3">
                  <a
                    href={`/api/files/${f.id}?v=${v.version}`}
                    target="_blank"
                    rel="noopener"
                    className="font-medium text-navy-ink underline-offset-4 hover:underline"
                  >
                    {t("documents.versionN", { n: v.version })}
                  </a>
                  <p className="num text-sm text-text">
                    {[
                      formatDateShort(v.createdAt, locale),
                      by ?? email,
                      `${formatNumber(Math.max(1, Math.round(v.sizeBytes / 1000)))} kB`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
