import { PageHeader } from "@/components/brand/page-header";
import { BrandFilter } from "@/components/layout/brand-filter";
import { Button } from "@/components/ui/button";
import { ParamSelect } from "@/components/ui/param-controls";
import { getTeam, requireUser } from "@/lib/auth/session";
import { getBrandFilter } from "@/lib/brand-filter";
import { fullName, pipeline } from "@/lib/crm/service";
import { formatDateShort } from "@/lib/format";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { type Params, teamOptions, readParams } from "@/lib/ui/options";
import Link from "next/link";
import { CrmTabs } from "../crm-tabs";
import { PipelineBoard } from "./board";

export const generateMetadata = pageTitle("crm.tabs.pipeline");

export default async function PipelinePage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const [{ t, locale }, brand, team] = await Promise.all([i18n(), getBrandFilter(), getTeam()]);
  const owner = team.find((u) => u.id === p.owner)?.id;
  const leads = await pipeline(brand, owner);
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
      <div className="mb-6 flex flex-wrap items-center gap-x-8 gap-y-3">
        <BrandFilter value={brand} />
        <ParamSelect
          name="owner"
          label={t("common.owner")}
          value={owner ?? ""}
          emptyLabel={t("crm.allOwners")}
          options={teamOptions(team)}
        />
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
