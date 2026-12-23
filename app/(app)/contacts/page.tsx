import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { BrandFilter } from "@/components/layout/brand-filter";
import { Button } from "@/components/ui/button";
import { Pagination, ParamSearch, ParamSelect } from "@/components/ui/param-controls";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { getTeam, requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { CONTACT_KINDS, LEAD_SOURCES, LEAD_STAGES } from "@/lib/crm/constants";
import { allTags, fullName, listContacts, tagsByContact } from "@/lib/crm/service";
import { i18n, pageTitle } from "@/lib/i18n/server";
import {
  enumOptions,
  nameOf,
  pageParam,
  type Params,
  teamOptions,
  readParams,
} from "@/lib/ui/options";
import { z } from "zod";
import { CrmTabs } from "./crm-tabs";

export const generateMetadata = pageTitle("nav.contacts");

const oneOf = <T extends string>(v: string | undefined, list: readonly T[]) =>
  list.find((x) => x === v);

export default async function ContactsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, brand, team, tags] = await Promise.all([
    i18n(),
    getBrandFilter(),
    getTeam(),
    allTags(),
  ]);
  const filters = {
    q: p.q,
    kind: oneOf(p.kind, CONTACT_KINDS),
    stage: oneOf(p.stage, LEAD_STAGES),
    source: oneOf(p.source, LEAD_SOURCES),
    tag: p.tag,
    owner: z.string().uuid().safeParse(p.owner).data,
  };
  const { rows, total, page, pages } = await listContacts({
    ...filters,
    brand,
    page: pageParam(p.page),
  });
  const tagMap = await tagsByContact(rows.map((r) => r.id));
  const active = Object.entries(filters).filter((e): e is [string, string] => Boolean(e[1]));
  return (
    <>
      <PageHeader
        title={t("nav.contacts")}
        actions={
          <>
            <Button asChild variant="ghost" size="sm">
              <Link href="/contacts/import">{t("crm.import.action")}</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <a href={`/api/export/contacts?${new URLSearchParams(active)}`}>
                {t("common.exportCsv")}
              </a>
            </Button>
            <Button asChild size="sm">
              <Link href="/contacts/new">{t("crm.newContact")}</Link>
            </Button>
          </>
        }
      />
      <CrmTabs current="/contacts" />
      <div className="mb-6 grid gap-4">
        <BrandFilter value={brand} />
        <div className="flex flex-wrap gap-3">
          <ParamSearch value={p.q ?? ""} label={t("crm.search")} />
          <ParamSelect
            name="kind"
            label={t("crm.fields.kind")}
            value={filters.kind ?? ""}
            emptyLabel={t("crm.allKinds")}
            options={enumOptions(t, "crm.kinds", CONTACT_KINDS)}
          />
          <ParamSelect
            name="stage"
            label={t("crm.fields.stage")}
            value={filters.stage ?? ""}
            emptyLabel={t("crm.allStages")}
            options={enumOptions(t, "crm.stages", LEAD_STAGES)}
          />
          <ParamSelect
            name="source"
            label={t("crm.fields.source")}
            value={filters.source ?? ""}
            emptyLabel={t("crm.allSources")}
            options={enumOptions(t, "crm.sources", LEAD_SOURCES)}
          />
          <ParamSelect
            name="owner"
            label={t("common.owner")}
            value={filters.owner ?? ""}
            emptyLabel={t("crm.allOwners")}
            options={teamOptions(team)}
          />
          {tags.length ? (
            <ParamSelect
              name="tag"
              label={t("crm.fields.tags")}
              value={p.tag ?? ""}
              emptyLabel={t("crm.allTags")}
              options={tags.map((x) => ({ value: x.name, label: x.name }))}
            />
          ) : null}
        </div>
      </div>
      {rows.length ? (
        <>
          <p className="mb-2 text-[0.94rem] text-text">{t("crm.count", { count: total })}</p>
          <Table>
            <THead>
              <Tr>
                <Th>{t("crm.fields.name")}</Th>
                <Th className="hidden md:table-cell">{t("crm.fields.contact")}</Th>
                <Th>{t("crm.fields.stage")}</Th>
                <Th className="hidden lg:table-cell">{t("crm.fields.target")}</Th>
                <Th className="hidden md:table-cell">{t("common.owner")}</Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((c) => (
                <Tr key={c.id}>
                  <Td>
                    <Link
                      href={`/contacts/${c.id}`}
                      className="font-semibold text-navy-ink underline-offset-4 hover:underline"
                    >
                      {fullName(c)}
                    </Link>
                    <span className="block text-sm text-text">
                      {[t(`crm.kinds.${c.kind}`), ...(tagMap.get(c.id) ?? [])].join(" · ")}
                    </span>
                  </Td>
                  <Td className="hidden md:table-cell">
                    <span className="block">{c.email ?? "—"}</span>
                    <span className="num block text-sm">{c.phone}</span>
                  </Td>
                  <Td>{c.leadStage ? t(`crm.stages.${c.leadStage}`) : "—"}</Td>
                  <Td className="hidden lg:table-cell">
                    {[c.targetField, c.targetStartYear].filter(Boolean).join(", ") || "—"}
                  </Td>
                  <Td className="hidden md:table-cell">{nameOf(team, c.ownerUserId) || "—"}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={page} pages={pages} />
        </>
      ) : (
        <EmptyState
          title={active.length ? t("common.noResults") : t("crm.emptyTitle")}
          body={active.length ? t("common.noResultsBody") : t("crm.emptyBody")}
        />
      )}
    </>
  );
}
