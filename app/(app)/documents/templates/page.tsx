import Link from "next/link";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { listContractTemplates } from "@/lib/contracts/service";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { DocumentTabs } from "../document-tabs";

export const generateMetadata = pageTitle("documents.tabs.templates");

export default async function TemplatesPage() {
  await requireUser();
  const [{ t }, rows] = await Promise.all([i18n(), listContractTemplates()]);
  return (
    <>
      <PageHeader
        title={t("nav.documents")}
        lead={t("contracts.lead")}
        actions={
          <Button asChild size="sm">
            <Link href="/documents/templates/new">{t("contracts.newTemplate")}</Link>
          </Button>
        }
      />
      <DocumentTabs current="/documents/templates" />
      {rows.length ? (
        <ul className="border-t border-line">
          {rows.map(({ template: x, tradeName }) => (
            <li key={x.id} className="flex items-center gap-4 border-b border-line py-3.5">
              <div className="min-w-0 flex-1">
                <Link
                  href={`/documents/templates/${x.id}`}
                  className="font-medium text-navy-ink underline-offset-4 hover:underline"
                >
                  {x.name}
                </Link>
                <p className="text-sm text-text">
                  {t(`languages.${x.language}`)} · {tradeName ?? t("contracts.anyBrand")}
                </p>
              </div>
              {x.active ? null : <StatusBadge tone="neutral" label={t("contracts.inactive")} />}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={t("contracts.empty")} body={t("contracts.emptyBody")} />
      )}
    </>
  );
}
