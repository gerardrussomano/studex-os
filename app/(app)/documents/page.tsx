import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { FileRows } from "@/components/documents/file-rows";
import { Pagination, ParamSearch, ParamSelect } from "@/components/ui/param-controls";
import { requireUser } from "@/lib/auth/session";
import {
  listPlaces,
  parsePlace,
  placeRef,
  type PlaceRow,
  searchFiles,
  usedFileTags,
} from "@/lib/documents/service";
import { formatDateShort } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { pageParam, type Params, readParams } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";
import { DocumentTabs } from "./document-tabs";
import { FolderView } from "./folder-view";

export const generateMetadata = pageTitle("nav.documents");

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const { t } = await i18n();
  if (p.in) {
    const place = parsePlace(p.in);
    if (!place || (p.folder && !isUuid(p.folder))) notFound();
    return <FolderView place={place} folderId={p.folder ?? null} page={pageParam(p.page)} />;
  }
  const page = pageParam(p.page);
  const searching = Boolean(p.q?.trim() || p.tag);
  const [tags, places, found] = await Promise.all([
    usedFileTags(),
    // With a tag only files can match.
    p.tag ? null : listPlaces({ q: p.q, page: searching ? 1 : page }),
    searching ? searchFiles({ q: p.q, tag: p.tag, page }) : null,
  ]);
  const list = (rows: PlaceRow[]) => (
    <ul className="border-t border-line">
      {rows.map((r) => (
        <li key={placeRef(r)} className="flex items-start gap-4 border-b border-line py-3.5">
          <div className="min-w-0 flex-1">
            <Link
              href={`/documents?in=${placeRef(r)}`}
              className="font-medium text-navy-ink underline-offset-4 hover:underline"
            >
              {r.name}
            </Link>
            <p className="text-sm text-text">{t(`documents.kinds.${r.kind}`)}</p>
          </div>
          <p className="num shrink-0 text-right text-sm text-text">
            {t("documents.count", { n: r.files })}
            {r.last ? <span className="block">{formatDateShort(new Date(r.last))}</span> : null}
          </p>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <PageHeader title={t("nav.documents")} />
      <DocumentTabs current="/documents" />
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <ParamSearch value={p.q ?? ""} label={t("documents.search")} />
        {tags.length ? (
          <ParamSelect
            name="tag"
            label={t("crm.fields.tags")}
            value={p.tag ?? ""}
            emptyLabel={t("documents.anyTag")}
            options={tags.map((x) => ({ value: x.name, label: x.name }))}
          />
        ) : null}
      </div>
      {found ? (
        <div className="grid gap-10">
          {places?.rows.length ? (
            <section>
              <h2 className="mb-4 type-subtitle text-navy-ink">{t("documents.places")}</h2>
              {list(places.rows)}
            </section>
          ) : null}
          {found.rows.length ? (
            <section>
              <h2 className="mb-4 type-subtitle text-navy-ink">{t("documents.tabs.files")}</h2>
              <FileRows files={found.rows} />
              <Pagination page={found.page} pages={found.pages} />
            </section>
          ) : null}
          {!places?.rows.length && !found.rows.length ? (
            <EmptyState title={t("common.noResults")} body={t("common.noResultsBody")} />
          ) : null}
        </div>
      ) : places?.rows.length ? (
        <>
          {list(places.rows)}
          <Pagination page={places.page} pages={places.pages} />
        </>
      ) : (
        <EmptyState title={t("documents.empty")} body={t("documents.emptyBody")} />
      )}
    </>
  );
}
