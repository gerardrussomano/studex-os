import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { BrandFilter } from "@/components/layout/brand-filter";
import { Button } from "@/components/ui/button";
import { Pagination, ParamSearch } from "@/components/ui/param-controls";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { listOrganisations } from "@/lib/crm/service";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { pageParam, type Params, readParams } from "@/lib/ui/options";
import { CrmTabs } from "../crm-tabs";

export const generateMetadata = pageTitle("crm.tabs.organisations");

export default async function OrganisationsPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t }, brand] = await Promise.all([i18n(), getBrandFilter()]);
  const { rows, page, pages } = await listOrganisations({ q: p.q, brand, page: pageParam(p.page) });
  return (
    <>
      <PageHeader
        title={t("crm.tabs.organisations")}
        actions={
          <Button asChild size="sm">
            <Link href="/contacts/organisations/new">{t("crm.newOrganisation")}</Link>
          </Button>
        }
      />
      <CrmTabs current="/contacts/organisations" />
      <div className="mb-6 grid gap-4">
        <BrandFilter value={brand} />
        <ParamSearch value={p.q ?? ""} label={t("crm.search")} />
      </div>
      {rows.length ? (
        <>
          <Table>
            <THead>
              <Tr>
                <Th>{t("crm.fields.name")}</Th>
                <Th className="hidden md:table-cell">{t("crm.fields.contact")}</Th>
                <Th>{t("crm.fields.city")}</Th>
              </Tr>
            </THead>
            <TBody>
              {rows.map((o) => (
                <Tr key={o.id}>
                  <Td>
                    <Link
                      href={`/contacts/organisations/${o.id}`}
                      className="font-semibold text-navy-ink underline-offset-4 hover:underline"
                    >
                      {o.name}
                    </Link>
                  </Td>
                  <Td className="hidden md:table-cell">{o.email ?? "—"}</Td>
                  <Td>{[o.city, o.country].filter(Boolean).join(", ") || "—"}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
          <Pagination page={page} pages={pages} />
        </>
      ) : (
        <EmptyState
          title={p.q ? t("common.noResults") : t("crm.emptyOrganisationsTitle")}
          body={p.q ? t("common.noResultsBody") : t("crm.emptyOrganisationsBody")}
        />
      )}
    </>
  );
}
