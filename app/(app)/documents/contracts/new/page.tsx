import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/brand/empty-state";
import { PageHeader } from "@/components/brand/page-header";
import { EntityForm } from "@/components/forms/entity-form";
import { Button } from "@/components/ui/button";
import { ParamSelect } from "@/components/ui/param-controls";
import { Notice } from "@/components/ui/status";
import { requireUser } from "@/lib/auth/session";
import { fillContract, listContractTemplates } from "@/lib/contracts/service";
import { i18n, pageTitle } from "@/lib/i18n/server";
import { getProject } from "@/lib/projects/service";
import { type Params, readParams } from "@/lib/ui/options";
import { isUuid } from "@/lib/utils";
import { createContractAction } from "../../actions";

export const generateMetadata = pageTitle("contracts.new");

/** The template filled in for a project: read it, change it, make the PDF. */
export default async function NewContractPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireUser();
  const p = await readParams(searchParams);
  const project = isUuid(p.project ?? "") ? await getProject(p.project!) : null;
  if (!project) notFound();
  const [{ t }, all] = await Promise.all([i18n(), listContractTemplates()]);
  const usable = all.filter(
    ({ template: x }) =>
      x.active && (!x.tradeNameId || x.tradeNameId === project.project.tradeNameId),
  );
  const chosen = usable.find((x) => x.template.id === p.template) ?? usable[0];
  const filled = chosen ? await fillContract(chosen.template.id, project.project.id) : null;
  return (
    <>
      <PageHeader
        eyebrow={
          <Link
            href={`/projects/${project.project.id}?tab=documents`}
            className="underline underline-offset-4"
          >
            {project.project.name}
          </Link>
        }
        title={t("contracts.new")}
      />
      {chosen && filled ? (
        <div className="grid gap-6">
          {usable.length > 1 ? (
            <ParamSelect
              name="template"
              label={t("contracts.template")}
              value={chosen.template.id}
              options={usable.map(({ template: x }) => ({
                value: x.id,
                label: `${x.name} (${t(`languages.${x.language}`)})`,
              }))}
            />
          ) : null}
          {filled.missing.length ? (
            <Notice tone="warning" title={t("contracts.missing")}>
              <p>
                {filled.missing
                  .map((k) =>
                    t.has(`contracts.merge.${k.replace(".", "_")}`)
                      ? t(`contracts.merge.${k.replace(".", "_")}`)
                      : k,
                  )
                  .join(", ")}
              </p>
            </Notice>
          ) : null}
          <EntityForm
            key={chosen.template.id}
            action={createContractAction}
            hidden={{ projectId: project.project.id, templateId: chosen.template.id }}
            defaults={{
              title: `${chosen.template.name} ${project.project.name}`,
              text: filled.text,
            }}
            submitLabel={t("contracts.create")}
            sections={[
              {
                description: t("contracts.checkHelp"),
                fields: [
                  { name: "title", label: t("contracts.title"), wide: true },
                  { name: "text", label: t("contracts.fields.body"), type: "textarea", tall: true },
                ],
              },
            ]}
          />
        </div>
      ) : (
        <EmptyState
          title={t("contracts.empty")}
          body={t("contracts.emptyBody")}
          action={
            <Button asChild>
              <Link href="/documents/templates/new">{t("contracts.newTemplate")}</Link>
            </Button>
          }
        />
      )}
    </>
  );
}
