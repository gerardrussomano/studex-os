import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { Button } from "@/components/ui/button";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/session";
import { localText } from "@/lib/i18n/local-text";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { listTemplates } from "@/lib/projects/service";
import { ProjectsNav } from "../project-tabs";

export const generateMetadata = pageTitle("projects.templates.title");

export default async function TemplatesPage() {
  await requireUser();
  const [{ t, locale }, rows] = await Promise.all([i18n(), listTemplates()]);
  return (
    <>
      <PageHeader
        title={t("projects.templates.title")}
        lead={t("projects.templates.lead")}
        actions={
          <Button asChild size="sm">
            <Link href="/projects/templates/new">{t("projects.templates.new")}</Link>
          </Button>
        }
      />
      <ProjectsNav current="/projects/templates" />
      {rows.length ? (
        <Table>
          <THead>
            <Tr>
              <Th>{t("projects.templates.name")}</Th>
              <Th>{t("brandFilter.label")}</Th>
              <Th className="hidden md:table-cell">{t("projects.templates.service")}</Th>
              <Th numeric>{t("projects.templates.items")}</Th>
            </Tr>
          </THead>
          <TBody>
            {rows.map((r) => (
              <Tr key={r.template.id}>
                <Td>
                  <Link
                    href={`/projects/templates/${r.template.id}`}
                    className="font-semibold text-navy-ink underline-offset-4 hover:underline"
                  >
                    {r.template.name}
                  </Link>
                  {r.template.active ? null : (
                    <span className="block text-sm text-text">{t("common.inactive")}</span>
                  )}
                </Td>
                <Td>{r.tradeName}</Td>
                <Td className="hidden md:table-cell">{localText(r.service, locale) || "—"}</Td>
                <Td numeric>{r.items}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      ) : (
        <EmptyState
          title={t("projects.templates.emptyTitle")}
          body={t("projects.templates.emptyBody")}
        />
      )}
    </>
  );
}
