import Link from "next/link";
import { z } from "zod";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { BrandFilter } from "@/components/layout/brand-filter";
import { Button } from "@/components/ui/button";
import { Pagination, ParamSearch, ParamSelect } from "@/components/ui/param-controls";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { getTeam, requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { localText } from "@/lib/i18n/local-text";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { PROJECT_STATUSES } from "@/lib/projects/constants";
import { listProjects } from "@/lib/projects/service";
import {
  enumOptions,
  nameOf,
  pageParam,
  type Params,
  teamOptions,
  readParams,
} from "@/lib/ui/options";
import { ProjectsNav } from "./project-tabs";

export const generateMetadata = pageTitle("nav.projects");

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, brand, team] = await Promise.all([i18n(), getBrandFilter(), getTeam()]);
  const status = PROJECT_STATUSES.find((s) => s === p.status);
  const owner = z.string().uuid().safeParse(p.owner).data;
  const { rows, page, pages } = await listProjects({
    q: p.q,
    status,
    owner,
    brand,
    page: pageParam(p.page),
  });
  const filtered = Boolean(p.q || status || owner);
  return (
    <>
      <PageHeader
        title={t("nav.projects")}
        actions={
          <Button asChild size="sm">
            <Link href="/projects/new">{t("projects.new")}</Link>
          </Button>
        }
      />
      <ProjectsNav current="/projects" />
      <div className="mb-6 grid gap-4">
        <BrandFilter value={brand} />
        <div className="flex flex-wrap gap-3">
          <ParamSearch value={p.q ?? ""} label={t("projects.search")} />
          <ParamSelect
            name="status"
            label={t("projects.fields.status")}
            value={status ?? ""}
            emptyLabel={t("projects.allStatuses")}
            options={enumOptions(t, "projects.statuses", PROJECT_STATUSES)}
          />
          <ParamSelect
            name="owner"
            label={t("common.owner")}
            value={owner ?? ""}
            emptyLabel={t("projects.allOwners")}
            options={teamOptions(team)}
          />
        </div>
      </div>
      {rows.length ? (
        <>
          <Table>
            <THead>
              <Tr>
                <Th>{t("projects.fields.name")}</Th>
                <Th className="hidden md:table-cell">{t("brandFilter.label")}</Th>
                <Th>{t("projects.fields.status")}</Th>
                <Th className="hidden md:table-cell">{t("common.owner")}</Th>
                <Th numeric>{t("projects.openTasks")}</Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td>
                    <Link
                      href={`/projects/${r.id}`}
                      className="font-semibold text-navy-ink underline-offset-4 hover:underline"
                    >
                      {r.name}
                    </Link>
                    <span className="block text-sm text-text">
                      {[r.customer, localText(r.service, locale)].filter(Boolean).join(" · ")}
                    </span>
                  </Td>
                  <Td className="hidden md:table-cell">{r.tradeName}</Td>
                  <Td>{t(`projects.statuses.${r.status}`)}</Td>
                  <Td className="hidden md:table-cell">{nameOf(team, r.ownerUserId)}</Td>
                  <Td numeric>{r.openTasks}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={page} pages={pages} />
        </>
      ) : (
        <EmptyState
          title={filtered ? t("common.noResults") : t("projects.emptyTitle")}
          body={filtered ? t("common.noResultsBody") : t("projects.emptyBody")}
        />
      )}
    </>
  );
}
