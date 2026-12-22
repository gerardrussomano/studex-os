import { PageHeader } from "@/components/brand/page-header";
import { BrandFilter } from "@/components/layout/brand-filter";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { fullName, pipeline } from "@/lib/crm/service";
import { formatDateShort } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import Link from "next/link";
import { CrmTabs } from "../crm-tabs";
import { PipelineBoard } from "./board";

export const generateMetadata = pageTitle("crm.tabs.pipeline");

export default async function PipelinePage() {
  await requireUser();
  const [{ t, locale }, brand] = await Promise.all([i18n(), getBrandFilter()]);
  const leads = await pipeline(brand);
  return (
    <>
      <PageHeader
        title={t("crm.pipelineTitle")}
        lead={t("crm.pipelineLead")}
        actions={
          <Button asChild size="sm">
            <Link href="/contacts/new">{t("crm.newContact")}</Link>
          </Button>
        }
      />
      <CrmTabs current="/contacts/pipeline" />
      <div className="mb-6">
        <BrandFilter value={brand} />
      </div>
      <PipelineBoard
        leads={leads.map((l) => ({
          id: l.id,
          name: fullName(l),
          stage: l.stage!,
          detail: [l.targetField, l.targetStartYear].filter(Boolean).join(", "),
          since: l.stageSince ? formatDateShort(l.stageSince, locale) : "",
          note: l.stage === "lost" ? l.lostReason : null,
        }))}
      />
    </>
  );
}
