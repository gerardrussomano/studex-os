import { Folder } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/brand/page-header";
import { FileRows } from "@/components/documents/file-rows";
import { UploadButton } from "@/components/files/upload-button";
import { ActionButton } from "@/components/forms/action-button";
import { FormDialog } from "@/components/forms/form-dialog";
import { Pagination } from "@/components/ui/param-controls";
import { openFolder, type Place, placeName, placeRef } from "@/lib/documents/service";
import { i18n } from "@/lib/i18n/server";
import { deleteFolderAction, saveFolderAction } from "./actions";
import { DocumentTabs } from "./document-tabs";

const link = "underline underline-offset-4";
const HOME = {
  contact: "/contacts",
  organisation: "/contacts/organisations",
  project: "/projects",
};

/** One customer or project: its folders and files, one level at a time. */
export async function FolderView({
  place,
  folderId,
  page,
}: {
  place: Place;
  folderId: string | null;
  page: number;
}) {
  const [{ t }, name, d] = await Promise.all([
    i18n(),
    placeName(place),
    openFolder(place, folderId, page),
  ]);
  if (!name || !d) notFound();
  const base = `/documents?in=${placeRef(place)}`;
  const here = d.path.at(-1);
  const up = d.path.at(-2);
  const nameField = [{ fields: [{ name: "name", label: t("documents.folderName"), wide: true }] }];
  const empty = !d.folders.length && !d.files.length && !d.projects.length;
  const rows = [
    ...d.projects.map((p) => ({
      id: p.id,
      name: p.name,
      href: `/documents?in=project:${p.id}`,
      note: t("documents.kinds.project"),
    })),
    ...d.folders.map((f) => ({
      id: f.id,
      name: f.name,
      href: `${base}&folder=${f.id}`,
      note: null,
    })),
  ];
  return (
    <>
      <PageHeader
        eyebrow={t(`documents.kinds.${place.kind}`)}
        title={here?.name ?? name}
        actions={
          <>
            {here ? (
              <>
                {empty ? (
                  <ActionButton
                    action={deleteFolderAction}
                    input={{ id: here.id, back: up ? `${base}&folder=${up.id}` : base }}
                    variant="quiet"
                    confirm={t("documents.deleteFolderConfirm")}
                  >
                    {t("common.delete")}
                  </ActionButton>
                ) : null}
                <FormDialog
                  key={here.name}
                  trigger={t("documents.rename")}
                  title={t("documents.rename")}
                  action={saveFolderAction}
                  hidden={{ id: here.id, place: placeRef(place), parentId: here.parentId ?? "" }}
                  defaults={{ name: here.name }}
                  sections={nameField}
                />
              </>
            ) : null}
            <FormDialog
              key={`new-${folderId}-${d.folders.length}`}
              trigger={t("documents.newFolder")}
              title={t("documents.newFolder")}
              action={saveFolderAction}
              hidden={{ id: "", place: placeRef(place), parentId: folderId ?? "" }}
              defaults={{ name: "" }}
              sections={nameField}
            />
            <UploadButton
              multiple
              variant="primary"
              meta={{
                purpose: "attach",
                entityType: place.kind,
                entityId: place.id,
                ...(folderId ? { folderId } : {}),
              }}
            >
              {t("files.upload")}
            </UploadButton>
          </>
        }
      />
      <DocumentTabs current="/documents" />
      <nav aria-label={t("documents.path")} className="mb-6 text-[0.95rem]">
        <ol className="flex flex-wrap gap-x-2 gap-y-1">
          <li>
            <Link href="/documents" className={link}>
              {t("nav.documents")}
            </Link>
          </li>
          {[{ id: "", name }, ...d.path].map((f, i, all) => (
            <li key={f.id} className="flex gap-2">
              <span aria-hidden="true">/</span>
              {i === all.length - 1 ? (
                <span aria-current="page" className="text-navy-ink">
                  {f.name}
                </span>
              ) : (
                <Link href={f.id ? `${base}&folder=${f.id}` : base} className={link}>
                  {f.name}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </nav>
      {rows.length ? (
        <ul className="mb-8 border-t border-line">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 border-b border-line py-3.5">
              <Folder className="size-4 shrink-0 text-sky-ink" aria-hidden="true" />
              <Link
                href={r.href}
                className="min-w-0 flex-1 truncate font-medium text-navy-ink underline-offset-4 hover:underline"
              >
                {r.name}
              </Link>
              {r.note ? <span className="text-sm text-text">{r.note}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {d.files.length ? <FileRows files={d.files} /> : null}
      <Pagination page={d.page} pages={d.pages} />
      {empty ? <p>{t("documents.emptyFolder")}</p> : null}
      <p className="mt-8 text-[0.95rem]">
        <Link href={`${HOME[place.kind]}/${place.id}`} className={link}>
          {t(`documents.open.${place.kind}`)}
        </Link>
      </p>
    </>
  );
}
